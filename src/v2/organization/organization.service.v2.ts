import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Types } from 'mongoose';
import { OrganizationRepositoryV2 } from './organization.repository.v2';
import { OrganizationUserRequestRepositoryV2 } from './organization-user-request.repository.v2';
import {
  CreateOrganizationDtoV2,
  LocationConfigDtoV2,
  OrganizationExcelQueryDtoV2,
  OrganizationFilterItemDtoV2,
  OrganizationFilterQueryDtoV2,
  OrganizationListItemDtoV2,
  OrganizationPocItemDtoV2,
  OrganizationStatsResponseDtoV2,
  PointOfContactDtoV2,
  RequestUsersDtoV2,
  UpdateOrganizationDtoV2,
  UpdateWeekOffConfigDtoV2,
} from './dto';
import { OrganizationDocumentV2 } from './schemas/organization.schema.v2';
import type { WeekOffConfig } from '../common/week-off';
import { BadRequestException } from 'src/common/exceptions/api.exception';
import { MasterConfigServiceV2 } from '../master-config/master-config.service.v2';
import { PermissionCheckServiceV2 } from '../rbac/services/permission-check.service.v2';
import { RoleServiceV2 } from '../rbac/services/role.service.v2';
import { RoleType } from '../rbac/enums';
import { CreateRoleDtoV2 } from '../rbac/dto';
import { TemplateMailerServiceV2 } from '../email/template-mailer.service.v2';
import { FilesServiceV2 } from '../files/files.service.v2';
import { ApprovalGroupRepositoryV2 } from '../workflow/approval-group.repository.v2';
import {
  ApprovalGroupType,
  SYSTEM_GROUP_DEFINITIONS,
} from '../common/constants/workflow.constants';
import { LicensesServiceV2 } from '../billing/licenses.service.v2';
import {
  MIN_LICENSES_PER_PLAN,
  SubscriptionPlanType,
} from '../common/constants/subscription-plan.constants';
import * as ExcelJS from 'exceljs';

const ORG_STATUS_CATEGORY_CODE = 'organization_status';
const EMPLOYMENT_STATUS_CATEGORY_CODE = 'employment_status';

@Injectable()
export class OrganizationServiceV2 {
  private _masterConfigService: MasterConfigServiceV2 | null = null;
  private _permissionCheckService: PermissionCheckServiceV2 | null = null;
  private _roleService: RoleServiceV2 | null = null;
  private _approvalGroupRepository: ApprovalGroupRepositoryV2 | null = null;
  private _licensesService: LicensesServiceV2 | null = null;

  constructor(
    private readonly organizationRepository: OrganizationRepositoryV2,
    private readonly organizationUserRequestRepository: OrganizationUserRequestRepositoryV2,
    private readonly templateMailerService: TemplateMailerServiceV2,
    private readonly filesService: FilesServiceV2,
    private readonly moduleRef: ModuleRef,
  ) {}

  private get masterConfigService(): MasterConfigServiceV2 {
    if (!this._masterConfigService) {
      this._masterConfigService = this.moduleRef.get(MasterConfigServiceV2, {
        strict: false,
      });
    }
    return this._masterConfigService!;
  }

  private get permissionCheckService(): PermissionCheckServiceV2 {
    if (!this._permissionCheckService) {
      this._permissionCheckService = this.moduleRef.get(PermissionCheckServiceV2, {
        strict: false,
      });
    }
    return this._permissionCheckService!;
  }

  private get roleService(): RoleServiceV2 {
    if (!this._roleService) {
      this._roleService = this.moduleRef.get(RoleServiceV2, { strict: false });
    }
    return this._roleService!;
  }

  private get approvalGroupRepository(): ApprovalGroupRepositoryV2 {
    if (!this._approvalGroupRepository) {
      this._approvalGroupRepository = this.moduleRef.get(ApprovalGroupRepositoryV2, {
        strict: false,
      });
    }
    return this._approvalGroupRepository!;
  }

  private get licensesService(): LicensesServiceV2 {
    if (!this._licensesService) {
      this._licensesService = this.moduleRef.get(LicensesServiceV2, {
        strict: false,
      });
    }
    return this._licensesService!;
  }

  private toListItem(
    doc: OrganizationDocumentV2 | Record<string, unknown>,
    extra?: { currentUserCount?: number; includePermissions?: boolean },
  ): Omit<OrganizationListItemDtoV2, 'permissions'> & {
    permissions?: string[];
  } {
    const d = doc as Record<string, unknown>;
    const id = (d._id as { toString(): string })?.toString?.() ?? (d.id as string);
    const base = {
      id,
      name: d.name as string,
      code: (d.code as string) ?? '',
      tagline: (d.tagline as string | null | undefined) ?? null,
      email: d.email as string,
      website: d.website as string | undefined,
      status: (d.statusDisplayName as string) ?? 'N/A',
      poc: d.poc as PointOfContactDtoV2,
      address: d.address as OrganizationListItemDtoV2['address'],
      createdAt: (d.createdAt as Date)?.toISOString?.() ?? new Date().toISOString(),
      updatedAt: (d.updatedAt as Date)?.toISOString?.(),
      userLimit: (d.userLimit as number | null | undefined) ?? null,
      subscriptionPlan: (d.subscriptionPlan as string | null | undefined) ?? null,
      employeeIdFormat: (d.employeeIdFormat as string | null | undefined) ?? null,
      logo: (d.logo as string | null | undefined) ?? null,
      locationConfig: (d.locationConfig as LocationConfigDtoV2 | null | undefined) ?? null,
      ...(extra?.currentUserCount !== undefined && {
        currentUserCount: extra.currentUserCount,
      }),
    };
    if (extra?.includePermissions !== false) {
      return { ...base, permissions: (d.permissions as string[]) || [] };
    }
    return base;
  }

  private async validateStatusId(statusId: string): Promise<void> {
    const valid = await this.masterConfigService.isActiveMasterConfig(
      statusId,
      undefined,
      ORG_STATUS_CATEGORY_CODE,
    );
    if (!valid) {
      throw new NotFoundException(
        `Status master config not found or not active (${ORG_STATUS_CATEGORY_CODE}).`,
      );
    }
  }

  async create(dto: CreateOrganizationDtoV2, createdBy: string) {
    await this.validateStatusId(dto.status);
    const planType = dto.subscriptionPlan ?? SubscriptionPlanType.STARTER;
    if (dto.userLimit < MIN_LICENSES_PER_PLAN) {
      throw new BadRequestException(
        `userLimit must be at least ${MIN_LICENSES_PER_PLAN} (minimum licenses per organization)`,
      );
    }
    const created = await this.organizationRepository.create(dto, createdBy);
    const orgId = (created._id as Types.ObjectId).toString();
    await Promise.all([
      this.createDefaultAdminRole(created, createdBy),
      this.seedDefaultMasterConfigs(orgId),
      this.licensesService.createInitialSubscriptionRecord(
        orgId,
        planType,
        dto.userLimit,
        createdBy,
      ),
    ]);
    await this.seedDefaultApprovalGroups(orgId);

    return this.toListItem(created as unknown as Record<string, unknown>);
  }

  /**
   * Seed default master config entries for the newly created organization
   * so that dropdowns (department, designation, etc.) are immediately available.
   */
  private async seedDefaultMasterConfigs(organizationId: string): Promise<void> {
    try {
      const count =
        await this.masterConfigService.seedDefaultConfigsForOrganization(organizationId);
      console.log(
        `[OrganizationService] Seeded ${count} master config entries for org ${organizationId}`,
      );
    } catch (err) {
      console.error(
        '[OrganizationService] Failed to seed master configs for org:',
        organizationId,
        err,
      );
    }
  }

  /**
   * Create a default Admin role for the organization with permissions inherited from the org.
   * This avoids the manual step of creating a role when onboarding a new organization.
   * If role creation fails, the org is still created; the Admin role can be added manually.
   */
  private async createDefaultAdminRole(
    createdOrg: { _id: Types.ObjectId; permissions?: string[] },
    createdBy: string,
  ): Promise<void> {
    try {
      const orgId = (createdOrg._id as Types.ObjectId).toString();
      const orgPermissions = (createdOrg.permissions ?? []) as string[];

      const createRoleDto: CreateRoleDtoV2 = {
        name: 'Admin',
        type: RoleType.ADMIN,
        description: 'Default Admin role with permissions',
        permissionIds: orgPermissions.length > 0 ? orgPermissions : [],
        isActive: true,
        organizationId: orgId,
      };

      await this.roleService.create(createRoleDto, createdBy, orgId);
    } catch (err) {
      console.error(
        '[OrganizationService] Failed to create default Admin role for org:',
        (createdOrg._id as Types.ObjectId).toString(),
        err,
      );
    }
  }

  /**
   * Seed the two default system approval groups (Reporting Authority & Functional Authority)
   * for a newly created organization. These groups use dynamic member resolution
   * and cannot be edited or deleted by the organization.
   */
  private async seedDefaultApprovalGroups(organizationId: string): Promise<void> {
    try {
      const orgObjectId = new Types.ObjectId(organizationId);

      const activeStatusId = await this.masterConfigService.getConfigIdByCategoryAndFilterCode(
        EMPLOYMENT_STATUS_CATEGORY_CODE,
        'active',
        organizationId,
      );

      if (!activeStatusId) {
        console.warn(
          `[OrganizationService] Could not find active status for org ${organizationId}; skipping approval group seed`,
        );
        return;
      }

      const groupTypes = [
        ApprovalGroupType.REPORTING_AUTHORITY,
        ApprovalGroupType.FUNCTIONAL_AUTHORITY,
      ] as const;

      for (const groupType of groupTypes) {
        const def = SYSTEM_GROUP_DEFINITIONS[groupType];
        await this.approvalGroupRepository.create({
          name: def.name,
          description: def.description,
          status: new Types.ObjectId(activeStatusId),
          memberIds: [],
          organizationId: orgObjectId,
          groupType,
          isSystemGroup: true,
        });
      }
    } catch (err) {
      console.error(
        '[OrganizationService] Failed to seed default approval groups for org:',
        organizationId,
        err,
      );
    }
  }

  async findAll(query: OrganizationFilterQueryDtoV2) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
    const { results, total } = await this.organizationRepository.findAll(query);
    const totalPages = Math.ceil(total / limit);

    return {
      data: results.map((r) => this.toListItem(r as unknown as Record<string, unknown>)),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async findById(id: string) {
    const doc = await this.organizationRepository.findById(id);
    if (!doc) {
      throw new NotFoundException(`Organization not found`);
    }
    const currentUserCount = await this.organizationRepository.countTotalUsersInOrg(id);
    return this.toListItem(doc as unknown as Record<string, unknown>, {
      currentUserCount,
      includePermissions: true,
    });
  }

  /**
   * Get organization by code (case-insensitive). Returns branding fields + weekOffConfig.
   * Logo is returned as a signed URL so it can be viewed (bucket is private).
   */
  async findByCode(code: string): Promise<{
    name: string;
    code: string;
    tagline: string | null;
    status: string;
    logo: string | null;
    weekOffConfig: WeekOffConfig | null;
  }> {
    const trimmed = code?.trim();
    if (!trimmed) {
      throw new BadRequestException('Organization code is required');
    }
    const decoded = decodeURIComponent(trimmed);
    const doc = await this.organizationRepository.findByCode(decoded);
    if (!doc) {
      throw new NotFoundException(`Organization with code "${decoded}" not found`);
    }
    let logo: string | null = doc.logo ?? null;
    if (logo) {
      const signedUrl = await this.filesService.getSignedUrlForProfileUrl(logo);
      if (signedUrl) logo = signedUrl;
    }
    return {
      name: doc.name ?? '',
      code: doc.code ?? '',
      tagline: doc.tagline ?? null,
      status: doc.statusDisplayName ?? 'N/A',
      logo,
      weekOffConfig: doc.weekOffConfig ?? null,
    };
  }

  async update(id: string, dto: UpdateOrganizationDtoV2, updatedBy: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    if (dto.status) {
      await this.validateStatusId(dto.status);
    }
    if (
      dto.userLimit !== undefined &&
      dto.userLimit !== null &&
      dto.userLimit < MIN_LICENSES_PER_PLAN
    ) {
      throw new BadRequestException(
        `userLimit must be at least ${MIN_LICENSES_PER_PLAN} (minimum licenses per organization)`,
      );
    }
    const updated = await this.organizationRepository.update(id, dto, updatedBy);
    if (!updated) {
      throw new NotFoundException(`Organization with ID ${id} not found`);
    }

    if (dto.permissions) {
      await this.permissionCheckService.invalidateOrganization(id);
    }

    return this.toListItem(updated as unknown as Record<string, unknown>);
  }

  async remove(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid organization ID format');
    }

    const activeCount = await this.organizationRepository.countActiveEmployeesInOrg(id);
    if (activeCount > 0) {
      throw new BadRequestException(
        `Cannot delete organization: ${activeCount} active employee(s) exist. Deactivate or transfer them first.`,
      );
    }

    const deleted = await this.organizationRepository.softDelete(id);
    if (!deleted) {
      throw new NotFoundException(`Organization with ID ${id} not found`);
    }

    const deactivated = await this.organizationRepository.deactivateAllUsersInOrg(id);
    if (deactivated > 0) {
      console.log(`[OrganizationService] Deactivated ${deactivated} user(s) for deleted org ${id}`);
    }

    return { success: true, message: 'Organization deleted successfully' };
  }

  async getStats(): Promise<OrganizationStatsResponseDtoV2> {
    const activeStatusId = await this.masterConfigService.getConfigIdByCategoryAndFilterCode(
      ORG_STATUS_CATEGORY_CODE,
      'active',
    );
    const inactiveStatusId = await this.masterConfigService.getConfigIdByCategoryAndFilterCode(
      ORG_STATUS_CATEGORY_CODE,
      'inactive',
    );
    const { total, active, inactive } = await this.organizationRepository.getStats(
      activeStatusId ?? undefined,
      inactiveStatusId ?? undefined,
    );
    return { total, active, inactive };
  }

  /**
   * POC list for dropdowns: array of { id, name } only.
   */
  async getPocList(): Promise<OrganizationPocItemDtoV2[]> {
    return this.organizationRepository.getPocList();
  }

  /**
   * Filter list: all organizations with id and organizationName only (no pagination).
   */
  async getFilterList(): Promise<OrganizationFilterItemDtoV2[]> {
    const rows = await this.organizationRepository.getFilterList();
    return rows.map((r) => ({
      organizationName: r.name,
      id: r.id?.toString(),
    }));
  }

  /**
   * Request additional users for an organization.
   * Creates a record in organization_user_requests_v2 and sends email to HR and Ops.
   */
  async requestMoreUsers(
    organizationId: string,
    dto: RequestUsersDtoV2,
    requestedBy: string,
  ): Promise<{ success: boolean; message: string }> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    const org = await this.organizationRepository.findById(organizationId);
    if (!org) {
      throw new NotFoundException(`Organization with ID ${organizationId} not found`);
    }
    await this.organizationUserRequestRepository.create({
      organizationId,
      requestedCount: dto.requestedCount,
      requestedBy,
    });

    const orgRaw = org as { name?: string; email?: string };
    await this.templateMailerService.sendUserRequestEmail({
      orgName: orgRaw.name ?? 'Unknown',
      orgEmail: orgRaw.email ?? '',
      requestedCount: dto.requestedCount,
      requestedByUserId: requestedBy,
    });

    return { success: true, message: 'Request submitted successfully' };
  }

  /**
   * Get organization details for onboarding/forms: next employee ID, user count, org name, org image.
   */
  async getOrgDetails(organizationId: string): Promise<{
    nextEmployeeId: string | null;
    numberOfUsers: number;
    orgName: string;
    orgImage: string | null;
  }> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    const org = await this.organizationRepository.findById(organizationId);
    if (!org) {
      throw new NotFoundException(`Organization with ID ${organizationId} not found`);
    }
    const orgRaw = org as unknown as {
      name?: string;
      employeeIdFormat?: string | null;
      logo?: string | null;
    };
    const orgName = orgRaw.name ?? '';
    const numberOfUsers = await this.organizationRepository.countTotalUsersInOrg(organizationId);
    const orgImage = orgRaw.logo ?? null;

    const format = orgRaw.employeeIdFormat;
    let nextEmployeeId: string | null = null;
    if (format && typeof format === 'string' && format.trim()) {
      const prefix = format.trim();
      const nextNum = numberOfUsers + 1;
      const padded = String(nextNum).padStart(3, '0');
      nextEmployeeId = `${prefix}${padded}`;
    }

    return { nextEmployeeId, numberOfUsers, orgName, orgImage };
  }

  /**
   * Get paginated request history for an organization.
   */
  async getRequestHistory(
    organizationId: string,
    page: number = 1,
    limit: number = 10,
  ): Promise<{
    data: Array<{
      id: string;
      requestedCount: number;
      requestedBy: string;
      status: string;
      requestedAt: string;
      processedAt?: string | null;
    }>;
    total: number;
  }> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    const org = await this.organizationRepository.findById(organizationId);
    if (!org) {
      throw new NotFoundException(`Organization with ID ${organizationId} not found`);
    }
    return this.organizationUserRequestRepository.findPaginatedByOrganization(
      organizationId,
      page,
      limit,
    );
  }

  async downloadExcel(query: OrganizationExcelQueryDtoV2): Promise<Buffer> {
    try {
      const rows = await this.organizationRepository.getDataForExcel(query);

      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Organizations');

      const titleRow = sheet.addRow(['ORGANIZATION LIST']);
      sheet.mergeCells('A1:H1');
      titleRow.font = { bold: true, size: 16 };
      titleRow.alignment = { horizontal: 'center', vertical: 'middle' };
      titleRow.height = 28;

      const filterParts: string[] = [];
      if (query.search) filterParts.push(`Search: "${query.search}"`);
      if (query.status) {
        const statusName = await this.masterConfigService.getDisplayNameById(query.status);
        filterParts.push(`Status: ${statusName ?? query.status}`);
      }
      const filterText = filterParts.length > 0 ? filterParts.join(' | ') : 'None';
      const metaRow = sheet.addRow([
        `Filters: ${filterText} | Generated: ${new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kolkata' })}`,
      ]);
      sheet.mergeCells('A2:H2');
      metaRow.font = { size: 9, color: { argb: 'FF888888' } };
      sheet.addRow([]);

      const headers = [
        'Name',
        'Email',
        'Website',
        'Status',
        'POC Name',
        'POC Email',
        'POC Phone',
        'Address',
      ];
      const headerRow = sheet.addRow(headers);
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF4F81BD' },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      });

      sheet.columns = [
        { width: 28 },
        { width: 28 },
        { width: 22 },
        { width: 12 },
        { width: 20 },
        { width: 24 },
        { width: 18 },
        { width: 40 },
      ];

      const fmt = (v: unknown): string => {
        if (v == null) return '—';
        if (typeof v === 'string') return v.trim() || '—';
        return String(v);
      };

      const formatAddress = (
        addr:
          | {
              street?: string;
              city?: string;
              state?: string;
              zipCode?: string;
              country?: string;
            }
          | undefined,
      ): string => {
        if (!addr) return '—';
        const parts = [addr.street, addr.city, addr.state, addr.zipCode, addr.country].filter(
          Boolean,
        );
        return parts.length ? parts.join(', ') : '—';
      };

      for (const row of rows) {
        const r = row as unknown as Record<string, unknown>;
        const poc = r.poc as { name?: string; email?: string; phone?: string } | undefined;
        sheet.addRow([
          fmt(r.name),
          fmt(r.email),
          fmt(r.website),
          fmt(r.statusDisplayName),
          fmt(poc?.name),
          fmt(poc?.email),
          fmt(poc?.phone),
          formatAddress(
            r.address as {
              street?: string;
              city?: string;
              state?: string;
              zipCode?: string;
              country?: string;
            },
          ),
        ]);
      }

      const dataStart = 5;
      const lastRow = sheet.rowCount;
      for (let i = dataStart; i <= lastRow; i++) {
        const row = sheet.getRow(i);
        for (let j = 1; j <= 8; j++) {
          const cell = row.getCell(j);
          cell.border = {
            top: { style: 'thin' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' },
          };
        }
      }

      const buffer = await workbook.xlsx.writeBuffer();
      return buffer as unknown as Buffer;
    } catch (err) {
      console.error('Organization Excel export error:', err);
      throw new InternalServerErrorException('Failed to generate organization Excel report.');
    }
  }

  // ---------------------------------------------------------------------------
  // Week-off config
  // ---------------------------------------------------------------------------

  async getWeekOffConfig(organizationId: string): Promise<WeekOffConfig | null> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    const doc = await this.organizationRepository.findById(organizationId);
    if (!doc) {
      throw new NotFoundException('Organization not found');
    }

    const allRecords = await this.organizationRepository.findWeekOffHistoryByOrg(organizationId);
    const latestRecord = allRecords[0];

    if (latestRecord) {
      return {
        rules: latestRecord.rules,
        label: latestRecord.label,
        effectiveFrom:
          latestRecord.effectiveFrom instanceof Date
            ? latestRecord.effectiveFrom.toISOString()
            : String(latestRecord.effectiveFrom),
      };
    }

    const embedded = doc.weekOffConfig;
    if (!embedded) return null;

    return {
      rules: embedded.rules,
      label: embedded.label,
    };
  }

  async updateWeekOffConfig(
    organizationId: string,
    dto: UpdateWeekOffConfigDtoV2,
    changedBy: string,
  ): Promise<{ message: string }> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    const doc = await this.organizationRepository.findById(organizationId);
    if (!doc) {
      throw new NotFoundException('Organization not found');
    }

    const effectiveFrom = new Date(dto.effectiveFrom);
    effectiveFrom.setHours(0, 0, 0, 0);

    const existingRecords =
      await this.organizationRepository.findWeekOffHistoryByOrg(organizationId);

    const latestHistory = existingRecords[0];
    if (latestHistory) {
      const latestDate = new Date(latestHistory.effectiveFrom);
      latestDate.setHours(0, 0, 0, 0);

      if (effectiveFrom.getTime() <= latestDate.getTime()) {
        throw new BadRequestException(
          `Effective-from date must be after ${latestDate.toISOString().slice(0, 10)} (the latest existing config date). ` +
            'Please choose a date at least one day later.',
        );
      }
    }

    await this.organizationRepository.closeActiveWeekOffRecord(organizationId, effectiveFrom);

    await this.organizationRepository.createWeekOffHistoryRecord({
      organizationId,
      rules: dto.rules,
      label: dto.label,
      effectiveFrom,
      changedBy,
      changeReason: dto.changeReason,
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (effectiveFrom <= today) {
      await this.organizationRepository.updateWeekOffConfig(organizationId, {
        rules: dto.rules,
        label: dto.label,
      });
    }

    return { message: 'Week-off config updated successfully' };
  }

  // ---------------------------------------------------------------------------
  // Week-off config history & resolution
  // ---------------------------------------------------------------------------

  async getWeekOffConfigHistory(organizationId: string): Promise<Record<string, unknown>[]> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    const doc = await this.organizationRepository.findById(organizationId);
    if (!doc) {
      throw new NotFoundException('Organization not found');
    }
    const records = await this.organizationRepository.findWeekOffHistoryByOrg(organizationId);
    return records.map((r) => {
      const plain = r as unknown as Record<string, unknown>;
      const { _id, ...rest } = plain;
      return { id: String(_id), ...rest };
    });
  }

  async resolveWeekOffConfig(organizationId: string, date: Date): Promise<WeekOffConfig | null> {
    const historyRecord = await this.organizationRepository.resolveWeekOffConfigAtDate(
      organizationId,
      date,
    );
    if (historyRecord) {
      return { rules: historyRecord.rules, label: historyRecord.label };
    }
    const doc = await this.organizationRepository.findById(organizationId);
    return doc?.weekOffConfig ?? null;
  }

  async resolveWeekOffConfigsForRange(
    organizationId: string,
    rangeStart: Date,
    rangeEnd: Date,
  ): Promise<{ effectiveFrom: Date; effectiveTo: Date | null; config: WeekOffConfig }[]> {
    const records = await this.organizationRepository.findWeekOffHistoryForRange(
      organizationId,
      rangeStart,
      rangeEnd,
    );

    if (records.length === 0) {
      const doc = await this.organizationRepository.findById(organizationId);
      const fallback = doc?.weekOffConfig ?? null;
      if (!fallback) return [];
      return [
        {
          effectiveFrom: rangeStart,
          effectiveTo: null,
          config: { rules: fallback.rules, label: fallback.label },
        },
      ];
    }

    return records.map((r) => ({
      effectiveFrom: r.effectiveFrom,
      effectiveTo: r.effectiveTo ?? null,
      config: { rules: r.rules, label: r.label },
    }));
  }

  async deleteWeekOffConfigHistory(
    organizationId: string,
    historyId: string,
  ): Promise<{ message: string }> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    if (!Types.ObjectId.isValid(historyId)) {
      throw new BadRequestException('Invalid history record ID format');
    }
    const doc = await this.organizationRepository.findById(organizationId);
    if (!doc) {
      throw new NotFoundException('Organization not found');
    }

    const deleted = await this.organizationRepository.deleteWeekOffHistoryRecord(
      historyId,
      organizationId,
    );
    if (!deleted) {
      throw new NotFoundException('Week-off config history record not found');
    }

    const remaining = await this.organizationRepository.findWeekOffHistoryByOrg(organizationId);
    const latestRecord = remaining[0];
    if (latestRecord) {
      await this.organizationRepository.updateWeekOffConfig(organizationId, {
        rules: latestRecord.rules,
        label: latestRecord.label,
      });
    } else {
      await this.organizationRepository.updateWeekOffConfig(organizationId, {
        rules: [],
        label: 'Week off',
      });
    }

    return { message: 'Week-off config history record deleted successfully' };
  }
}
