import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { DateTime } from 'luxon';
import { EmployeeServiceRepositoryV2 } from './employee-service..repository.v2';
import { CompOffDocumentV2 } from './schemas/comp-off-request.schema.v2';
import { CompOffStatusCodeV2, CompOffStatusLabelV2 } from '../common/constants';
import {
  CompOffListItemDtoV2,
  CompOffListResponseDtoV2,
  CreateCompOffDtoV2,
  FilterCompOffDtoV2,
} from './dto/index';
import { LeaveServiceV2 } from '../leave/leave.service.v2';
import { UsersRepositoryV2 } from '../users/users.repository.v2';
import { UserRole } from '../users/schemas';
import { MasterConfigRepositoryV2 } from '../master-config/master-config.repository.v2';
import { computeFullName } from '../users/mappers/user.mapper';
import { OrganizationRepositoryV2 } from '../organization/organization.repository.v2';
import { isWeekOffDate, WeekOffConfig } from '../common/week-off';

export interface EmployeeServiceUserContext {
  sub: string;
  email?: string;
  role?: string;
  organizationId?: string | null;
}

const COMPENSATORY_LEAVE_FILTER_CODE = 'compensatory_leave';

/**
 * EmployeeServiceServiceV2
 *
 * Handles employee-related services: create, list, approve, reject, pull-back.
 */
@Injectable()
export class EmployeeServiceServiceV2 {
  constructor(
    private readonly employeeServiceRepository: EmployeeServiceRepositoryV2,
    private readonly leaveService: LeaveServiceV2,
    private readonly usersRepository: UsersRepositoryV2,
    private readonly masterConfigRepository: MasterConfigRepositoryV2,
    private readonly organizationRepository: OrganizationRepositoryV2,
  ) {}

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  async createCompOff(
    dto: CreateCompOffDtoV2,
    user: EmployeeServiceUserContext,
  ): Promise<{ results: CompOffListItemDtoV2[]; skipped: string[] }> {
    const { userIds, leaveDate, ...data } = dto;

    if (!user.organizationId) {
      throw new BadRequestException('organizationId is required to create a comp-off request.');
    }

    const historyRecord = await this.organizationRepository.resolveWeekOffConfigAtDate(
      user.organizationId,
      leaveDate,
    );
    const compOffWeekOffConfig = historyRecord
      ? { rules: historyRecord.rules, label: historyRecord.label }
      : ((await this.organizationRepository.findById(user.organizationId))?.weekOffConfig ?? null);
    this.validateLeaveDateForCompOff(leaveDate, compOffWeekOffConfig);

    const isAdmin = this.isAdminUser(user);
    const actorId = user.sub;
    const organizationId = user.organizationId;
    const skipped: string[] = [];
    const results: CompOffDocumentV2[] = [];

    const settled = await Promise.allSettled(
      userIds.map((userObjectId) =>
        this.processSingleUserCompOff({
          userObjectId,
          leaveDate,
          data: { ...data, isAdmin, actorId, organizationId },
          skipped,
        }),
      ),
    );

    for (const res of settled) {
      if (res.status === 'fulfilled' && res.value) {
        results.push(res.value);
      }
    }

    const createdForUserIds = results.map((r) => r.userId.toString());
    const fullNameMap = await this.buildFullNameMapForUserIds(createdForUserIds);
    return {
      results: results.map((r) => this.toCompOffListItemDto(r, fullNameMap)),
      skipped,
    };
  }

  async findAllCompOff(
    filterDto: FilterCompOffDtoV2,
    organizationId?: string | null,
  ): Promise<CompOffListResponseDtoV2> {
    const statusArray = this.parseStatusFilter(filterDto.status);
    const page = this.getValidPage(filterDto.page);
    const limit = this.getValidLimit(filterDto.limit);

    const { data, total } = await this.employeeServiceRepository.findAllCompOff({
      organizationId,
      status: statusArray.length > 0 ? statusArray : undefined,
      userId: filterDto.userId,
      page,
      limit,
    });

    const userIds = [...new Set(data.map((d) => d.userId?.toString()).filter(Boolean))] as string[];
    const profiles = userIds.length
      ? await this.usersRepository.findProfilesByUserIds(userIds)
      : [];
    const fullNameMap = new Map<string, string>();
    for (const profile of profiles) {
      const id = profile.userId?.toString();
      if (id) fullNameMap.set(id, computeFullName(profile) || '');
    }

    const listData: CompOffListItemDtoV2[] = data.map((row) => ({
      id: row._id.toString(),
      userId: row.userId.toString(),
      fullName: fullNameMap.get(row.userId.toString()) ?? '',
      leaveDate: row.leaveDate,
      isFirstHalf: row.isFirstHalf,
      isSecondHalf: row.isSecondHalf,
      comment: row.comment,
      status: row.status,
      statusLabel: this.compOffStatusLabel(row.status),
      actorId: row.actorId?.toString(),
      approvedDate: row.approvedDate,
      rejectionReason: row.rejectionReason,
      cancelledDate: row.cancelledDate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));

    return {
      data: listData,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async findOneCompOff(id: string, organizationId?: string | null): Promise<CompOffListItemDtoV2> {
    const request = await this.employeeServiceRepository.findByIdWithUserAndActor(
      id,
      organizationId,
    );
    if (!request) {
      throw new NotFoundException(`Comp-off request with ID ${id} not found`);
    }
    const fullNameMap = await this.buildFullNameMapForUserIds([request.userId.toString()]);
    return this.toCompOffListItemDto(request, fullNameMap);
  }

  async approveCompOff(
    id: string,
    actorId: string,
    organizationId?: string | null,
  ): Promise<CompOffListItemDtoV2> {
    const request = await this.employeeServiceRepository.findByIdWithUserAndActor(
      id,
      organizationId,
    );
    if (!request) {
      throw new NotFoundException(`Comp-off request with ID ${id} not found`);
    }
    if (request.status !== CompOffStatusCodeV2.PENDING) {
      throw new BadRequestException('Only PENDING requests can be approved');
    }

    const creditAmount = this.computeCreditAmount(request.isFirstHalf, request.isSecondHalf);
    const actorContext = {
      sub: actorId,
      workEmail: '',
      role: UserRole.ADMIN as const,
      organizationId: organizationId ?? null,
    };

    const updated = await this.employeeServiceRepository.updateApproval(id, {
      status: CompOffStatusCodeV2.APPROVED,
      actorId: new Types.ObjectId(actorId),
      approvedDate: new Date(),
    });

    if (updated) {
      await this.triggerLeaveCredit(updated, creditAmount, actorContext);
    }

    const fullNameMap = await this.buildFullNameMapForUserIds([updated!.userId.toString()]);
    return this.toCompOffListItemDto(updated!, fullNameMap);
  }

  async rejectCompOff(
    id: string,
    actorId: string,
    reason: string,
    organizationId?: string | null,
  ): Promise<CompOffListItemDtoV2> {
    const requestDoc = await this.employeeServiceRepository.findByIdWithUserAndActor(
      id,
      organizationId,
    );
    if (!requestDoc) {
      throw new NotFoundException(`Comp-off request with ID ${id} not found`);
    }
    if (requestDoc.status !== CompOffStatusCodeV2.PENDING) {
      throw new BadRequestException('Only PENDING requests can be rejected');
    }

    const updated = await this.employeeServiceRepository.updateRejection(id, {
      status: CompOffStatusCodeV2.REJECTED,
      actorId: new Types.ObjectId(actorId),
      rejectionReason: reason,
    });
    const fullNameMap = await this.buildFullNameMapForUserIds([updated!.userId.toString()]);
    return this.toCompOffListItemDto(updated!, fullNameMap);
  }

  async pullBackCompOff(
    id: string,
    userId: string,
    organizationId?: string | null,
  ): Promise<CompOffListItemDtoV2> {
    const request = await this.employeeServiceRepository.findByIdWithUserAndActor(
      id,
      organizationId,
    );
    if (!request) {
      throw new NotFoundException(`Comp-off request with ID ${id} not found`);
    }
    const requestUserId = this.extractUserIdFromRef(request.userId);
    if (requestUserId !== userId) {
      throw new BadRequestException('You can only pull back your own requests');
    }
    if (request.status !== CompOffStatusCodeV2.PENDING) {
      throw new BadRequestException('Cannot pull back a request that is already processed');
    }

    const updated = await this.employeeServiceRepository.updateCancelled(id, new Date());
    const fullNameMap = await this.buildFullNameMapForUserIds([updated!.userId.toString()]);
    return this.toCompOffListItemDto(updated!, fullNameMap);
  }

  // ---------------------------------------------------------------------------
  // Validation and helpers
  // ---------------------------------------------------------------------------

  private compOffStatusLabel(status: string): string {
    return CompOffStatusLabelV2[status as CompOffStatusCodeV2] ?? status;
  }

  private toCompOffListItemDto(
    doc: CompOffDocumentV2,
    fullNameMap: Map<string, string>,
  ): CompOffListItemDtoV2 {
    const uid = doc.userId.toString();
    return {
      id: (doc._id as Types.ObjectId).toString(),
      userId: uid,
      fullName: fullNameMap.get(uid) ?? '',
      leaveDate: doc.leaveDate,
      isFirstHalf: doc.isFirstHalf,
      isSecondHalf: doc.isSecondHalf,
      comment: doc.comment,
      status: doc.status,
      statusLabel: this.compOffStatusLabel(doc.status),
      actorId: doc.actorId?.toString(),
      approvedDate: doc.approvedDate,
      rejectionReason: doc.rejectionReason,
      cancelledDate: doc.cancelledDate,
      createdAt: (doc as unknown as { createdAt: Date }).createdAt,
      updatedAt: (doc as unknown as { updatedAt?: Date }).updatedAt,
    };
  }

  private async buildFullNameMapForUserIds(userIds: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(userIds)].filter(Boolean);
    const map = new Map<string, string>();
    if (unique.length === 0) return map;
    const profiles = await this.usersRepository.findProfilesByUserIds(unique);
    for (const profile of profiles) {
      const id = profile.userId?.toString();
      if (id) map.set(id, computeFullName(profile) || '');
    }
    return map;
  }

  isAdminUser(user: EmployeeServiceUserContext): boolean {
    if (!user) return false;
    return user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN;
  }

  /**
   * Comp-off is allowed only on configured week-off days for the organization.
   * Falls back to default config (every Sunday + 2nd Saturday) when org has no config.
   */
  validateLeaveDateForCompOff(
    leaveDate: Date,
    weekOffConfig: WeekOffConfig | null | undefined,
  ): void {
    const dt = DateTime.fromJSDate(leaveDate, { zone: 'utc' });

    if (!isWeekOffDate(dt, weekOffConfig)) {
      throw new BadRequestException('Comp-Off can only be requested for configured week-off days.');
    }
  }

  /** Parse status query into array (comma-separated or single) */
  parseStatusFilter(status?: string): string[] {
    if (!status) return [];
    return Array.isArray(status)
      ? status
      : status
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
  }

  getValidPage(page?: number): number {
    return page !== undefined && !isNaN(page) && page > 0 ? page : 1;
  }

  getValidLimit(limit?: number): number {
    return limit !== undefined && !isNaN(limit) && limit > 0 ? limit : 10;
  }

  /** Credit amount: 1.0 if both halves, else 0.5 */
  computeCreditAmount(isFirstHalf?: boolean, isSecondHalf?: boolean): number {
    return isFirstHalf && isSecondHalf ? 1.0 : 0.5;
  }

  /**
   * Credit compensatory leave via LeaveServiceV2 (v2 path: service -> repository -> transaction).
   * Uses MasterConfig v2 for compensatory leave type; actorContext must satisfy LeaveServiceV2 UserContext (admin).
   */
  private async triggerLeaveCredit(
    request: CompOffDocumentV2,
    amount: number,
    actorContext: {
      sub: string;
      workEmail: string;
      role: string;
      organizationId: string | null;
    },
  ): Promise<void> {
    const userId = this.extractUserIdFromRef(request.userId);
    if (!userId) throw new BadRequestException('Invalid user on comp-off request');
    const leaveTypeConfig = await this.masterConfigRepository.findByCategoryAndFilterCode(
      'leave_type',
      COMPENSATORY_LEAVE_FILTER_CODE,
      actorContext.organizationId,
      true,
    );
    if (!leaveTypeConfig?._id) {
      throw new BadRequestException(
        'Compensatory leave type not found in master config (leave_type / compensatory_leave)',
      );
    }
    const now = new Date();
    await this.leaveService.creditLeave(
      {
        userIds: [userId],
        leaveType: String(leaveTypeConfig._id),
        credited: amount,
        creditedOn: now,
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        reason: 'Comp-off approved',
      },
      actorContext,
    );
  }

  /**
   * Process one user in a bulk create. Returns created document or undefined if skipped.
   * Validates user belongs to org via users table; organizationId is not stored in comp-off.
   */
  private async processSingleUserCompOff(params: {
    userObjectId: Types.ObjectId;
    leaveDate: Date;
    data: Partial<CreateCompOffDtoV2> & {
      isAdmin?: boolean;
      actorId?: string;
      organizationId?: string | null;
      comment: string;
      isFirstHalf?: boolean;
      isSecondHalf?: boolean;
    };
    skipped: string[];
  }): Promise<CompOffDocumentV2 | undefined> {
    const { userObjectId, leaveDate, data, skipped } = params;
    const profile = await this.usersRepository.findProfileByUserId(userObjectId);
    if (!profile) return undefined;

    const fullName = computeFullName(profile) || 'Unknown';

    if (data.organizationId) {
      const orgUserIds = await this.usersRepository.getUserIdsByOrganization(data.organizationId);
      if (!orgUserIds.includes(userObjectId.toString())) {
        skipped.push(`${fullName} (Not in organization)`);
        return undefined;
      }
    }

    const existing = await this.employeeServiceRepository.findExistingRequest(
      userObjectId,
      leaveDate,
    );
    if (existing) {
      skipped.push(`${fullName} (Date: ${leaveDate.toISOString()})`);
      return undefined;
    }

    const newRequest = await this.employeeServiceRepository.createRequest({
      userId: userObjectId,
      leaveDate,
      comment: data.comment,
      isFirstHalf: data.isFirstHalf,
      isSecondHalf: data.isSecondHalf,
      status: data.isAdmin ? CompOffStatusCodeV2.APPROVED : CompOffStatusCodeV2.PENDING,
      ...(data.isAdmin &&
        data.actorId && {
          actorId: new Types.ObjectId(data.actorId),
          approvedDate: new Date(),
        }),
    });

    if (data.isAdmin && data.actorId) {
      const creditAmount = this.computeCreditAmount(
        newRequest.isFirstHalf,
        newRequest.isSecondHalf,
      );
      const actorContext = {
        sub: data.actorId,
        workEmail: '',
        role: UserRole.ADMIN as const,
        organizationId: data.organizationId ?? null,
      };
      await this.triggerLeaveCredit(newRequest, creditAmount, actorContext);
    }

    return newRequest;
  }

  private extractUserIdFromRef(value: unknown): string | null {
    if (value == null) return null;
    if (typeof value === 'string' && Types.ObjectId.isValid(value)) return value;
    if (value instanceof Types.ObjectId) return value.toString();
    if (typeof value === 'object' && value !== null) {
      const o = value as Record<string, unknown>;
      if (o._id != null) {
        const id = o._id instanceof Types.ObjectId ? o._id.toString() : String(o._id);
        if (Types.ObjectId.isValid(id)) return id;
      }
      if ('id' in o && typeof o.id === 'string' && Types.ObjectId.isValid(o.id)) return o.id;
    }
    return null;
  }
}
