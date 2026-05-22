import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { formatIST } from '../../common/utils/timezone.util';
import {
  AttendanceStatus,
  isPendingStatus,
  TERMINAL_WORKFLOW_STATUSES,
  WORK_HOURS_THRESHOLDS,
  WORKFLOW_STATUS_LABELS,
  WorkflowDecision,
  WorkflowFeatureFlags,
  WorkflowQueryStatus,
  WorkflowStatus,
} from '../common/constants';
import { ApiResponseDto } from '../common/dto';
import { FeatureFlagsServiceV2 } from '../feature-flags/feature-flags.service.v2';
import { MasterConfigServiceV2 } from '../master-config/master-config.service.v2';
import { UserRole } from '../users/schemas';
import { UsersRepositoryV2 } from '../users/users.repository.v2';
import { UserContext } from '../users/users.service.v2';
import { TemplateMailerServiceV2 } from '../email';
import { ApprovalInstance, User } from '../leave';
import {
  ApprovalInstanceDocumentV2,
  ApprovalStepV2,
} from '../workflow/schemas/approval-instance.schema.v2';
import { WorkflowRepositoryV2 } from '../workflow/workflow.repository.v2';
import { WorkflowServiceV2 } from '../workflow/workflow.service.v2';
import { PermissionRepositoryV2 } from '../rbac/repositories/permission.repository.v2';
import { AttendanceRepositoryV2 } from './attendance.repository.v2';
import {
  CreateRegularizationDtoV2,
  RegularizationActionDtoV2,
  RegularizationQueryDtoV2,
  RegularizationReportQueryDtoV2,
  RegularizationReportResponseDtoV2,
  RegularizationResponseDtoV2,
  RegularizationStatsResponseDtoV2,
} from './dto';
import { RegularizationRepositoryV2 } from './regularization.repository.v2';
import {
  AttendanceRegularizationDocumentV2,
  REGULARIZATION_TYPE_CATEGORY,
} from './schemas/attendance-regularization.schema.v2';
import { AttendanceDocumentV2, BreakV2 } from './schemas/attendance.schema.v2';

/**
 * Maximum days in past for which regularization can be requested
 */
const MAX_REGULARIZATION_DAYS_BACK = 360;

/**
 * RegularizationServiceV2
 *
 * Manages attendance regularization requests with workflow integration
 * and feature flag control.
 */

interface RegularizationType {
  id: string;
  categoryName: string;
  categoryCode: string;
  displayName: string;
  filterCode: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// 2. The Main Populated Regularization Interface
interface PopulatedRegularization {
  id: string;
  userId: User; // Reusing the User interface from earlier
  date: Date;
  regularizationType: RegularizationType;
  requestedCheckInTime: Date;
  requestedCheckOutTime: Date;
  reason: string;
  attendanceUpdated: boolean;
  approvalInstanceId: ApprovalInstance; // Reusing the ApprovalInstance from earlier
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class RegularizationServiceV2 {
  private readonly logger = new Logger(RegularizationServiceV2.name);

  constructor(
    private readonly regularizationRepository: RegularizationRepositoryV2,
    private readonly attendanceRepository: AttendanceRepositoryV2,
    private readonly workflowService: WorkflowServiceV2,
    private readonly workflowRepository: WorkflowRepositoryV2,
    private readonly permissionRepository: PermissionRepositoryV2,
    private readonly featureFlagsService: FeatureFlagsServiceV2,
    private readonly usersRepository: UsersRepositoryV2,
    private readonly masterConfigService: MasterConfigServiceV2,
    private readonly templateMailerService: TemplateMailerServiceV2,
  ) {}

  private formatDateToDDMMYYYY(dateInput: string | Date): string {
    const date = new Date(dateInput);
    return date.toLocaleDateString('en-GB');
  }

  private formatTimeTo12Hour(dateInput: string | Date): string {
    const date = new Date(dateInput);

    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  }

  // ============================================
  // REGULARIZATION REQUEST OPERATIONS
  // ============================================

  /**
   * Create a new attendance regularization request
   */
  async createRegularization(
    dto: CreateRegularizationDtoV2,
    user: UserContext,
  ): Promise<RegularizationResponseDtoV2> {
    const userId = new Types.ObjectId(user.sub);
    const organizationId = user.organizationId;

    // Validate date
    this.validateDate(dto.date);

    if (dto.requestedCheckInTime == null || dto.requestedCheckOutTime == null) {
      throw new BadRequestException('Requested check-in and check-out times are required');
    }

    // Validate check-in is before check-out
    if (dto.requestedCheckInTime >= dto.requestedCheckOutTime) {
      throw new BadRequestException('Check-in time must be before check-out time');
    }

    // Validate regularization type from master config
    const regularizationType = await this.masterConfigService.findById(dto.regularizationType);
    if (!regularizationType || !regularizationType.isActive) {
      throw new BadRequestException('Invalid or inactive regularization type');
    }
    if (regularizationType.categoryCode !== REGULARIZATION_TYPE_CATEGORY) {
      throw new BadRequestException(
        `Invalid regularization type category. Expected '${REGULARIZATION_TYPE_CATEGORY}', got '${regularizationType.categoryCode}'`,
      );
    }

    // Auto-fetch attendance by date (always)
    const attendance = await this.attendanceRepository.findAttendanceByDate(userId, dto.date);

    // Validate that AR period doesn't completely encompass any break
    if (attendance) {
      this.validateBreakOverlap(attendance, dto.requestedCheckInTime, dto.requestedCheckOutTime);
    }
    // Check if workflow is enabled
    const workflowEnabled = await this.isWorkflowEnabled();

    const regularizationData: Partial<AttendanceRegularizationDocumentV2> = {
      userId,
      date: dto.date,
      regularizationType: new Types.ObjectId(dto.regularizationType),
      requestedCheckInTime: dto.requestedCheckInTime,
      requestedCheckOutTime: dto.requestedCheckOutTime,
      actualCheckInTime: attendance?.checkInTime || undefined,
      actualCheckOutTime: attendance?.checkOutTime || undefined,
      reason: dto.reason,
      originalAttendanceId: attendance ? (attendance._id as Types.ObjectId) : undefined,
      attendanceUpdated: false,
    };

    const regularization = await this.regularizationRepository.create(regularizationData);
    const metadata = {
      regularizationType: dto.regularizationType,
      regularizationTypeName: regularizationType.displayName,
      regularizationTypeCode: regularizationType.filterCode,
      date: dto.date.toISOString(),
      reason: dto.reason,
    };

    try {
      const moduleId = await this.getArModuleId();
      let instance: ApprovalInstanceDocumentV2;

      if (this.isAdminUser(user)) {
        instance = await this.workflowService.initializeAutoApprovedWorkflow({
          organizationId: organizationId,
          moduleId,
          requestId: regularization._id as Types.ObjectId,
          requesterId: userId,
          approvedByUserId: userId,
          metadata,
        });
      } else {
        // Normal flow: initialize workflow (simplified if feature flag is OFF, full if ON)
        instance = await this.workflowService.initializeWorkflow({
          organizationId: organizationId,
          moduleId,
          requestId: regularization._id as Types.ObjectId,
          requesterId: userId,
          useSimplifiedFlow: !workflowEnabled,
          metadata,
        });
      }

      // Update regularization with approval instance reference
      const updated = await this.regularizationRepository.updateApprovalInstance(
        regularization._id as Types.ObjectId,
        instance._id as Types.ObjectId,
      );

      // For auto-approved (Admin/SuperAdmin), sync and apply attendance update immediately
      if (this.isAdminUser(user)) {
        await this.syncWithWorkflowResult(updated!, instance);
        await this.updateAttendanceRecord(updated!);
      }

      const final = (await this.regularizationRepository.findByIdWithPopulate(
        regularization._id as Types.ObjectId,
        ['approvalInstanceId', 'regularizationType', 'userId'],
      )) as unknown as PopulatedRegularization;

      if (!updated) {
        throw new NotFoundException('Regularization record not found');
      }

      const date = this.formatDateToDDMMYYYY(updated.date);
      const checkInTime = this.formatTimeTo12Hour(updated.requestedCheckInTime ?? new Date());
      const checkoutTime = this.formatTimeTo12Hour(updated.requestedCheckOutTime ?? new Date());
      const regularizationTypeName = final?.approvalInstanceId?.metadata?.regularizationTypeName;
      const regularizationReason = updated?.reason;

      try {
        await this.templateMailerService.sendAttendanceRegularizationEmail(
          `${updated.userId}`,
          date,
          checkInTime,
          checkoutTime,
          regularizationTypeName ?? '',
          regularizationReason ?? '',
          process.env.HR_EMAIL,
          final.approvalInstanceId.currentActorIds?.map(String) ?? [],
        );
      } catch (err) {
        this.logger.warn('AR submission email could not be sent');
      }

      const uid = (updated!.userId as Types.ObjectId).toString();
      const departmentMap = await this.usersRepository.findDepartmentAndDesignationByUserIds([uid]);
      return this.mapToResponse(updated!, departmentMap);
    } catch (error) {
      if (regularization?._id) {
        await this.regularizationRepository.deleteById(regularization._id as Types.ObjectId);
      }
      throw error;
    }
  }

  /**
   * Get regularization request by ID
   */
  async getRegularizationById(
    requestId: string,
    user: UserContext,
  ): Promise<RegularizationResponseDtoV2> {
    const regularization = await this.regularizationRepository.findByIdWithPopulate(requestId, [
      'approvalInstanceId',
      'regularizationType',
      'userId',
    ]);

    if (!regularization) {
      throw new NotFoundException('Regularization request not found');
    }

    // Check access
    await this.validateReadAccess(regularization, user);

    const userId =
      typeof regularization.userId === 'object' &&
      regularization.userId &&
      '_id' in regularization.userId
        ? (regularization.userId as { _id: Types.ObjectId })._id.toString()
        : (regularization.userId as Types.ObjectId).toString();
    const [departmentMap, managerProfileMap] = await Promise.all([
      this.usersRepository.findDepartmentAndDesignationByUserIds([userId]),
      this.buildManagerProfileMapFromRegularizationData([regularization]),
    ]);
    return this.mapToResponse(regularization, departmentMap, managerProfileMap);
  }

  /**
   * Get regularization requests with filtering and pagination
   */
  async getRegularizations(
    query: RegularizationQueryDtoV2,
    user: UserContext,
  ): Promise<{
    data: RegularizationResponseDtoV2[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const isAdmin = this.isAdminUser(user);
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    // Build filter
    const filter: Record<string, unknown> = {};

    // Non-admin users see own + reportees' requests OR items pending their approval (L3 etc.)
    // Admin users see all unless reporteesOnly is true
    let allowedUserIds: Types.ObjectId[] | undefined;
    let allowedUserIdsForActorOr: Types.ObjectId[] | undefined;
    if (!isAdmin || query.reporteesOnly) {
      allowedUserIds = await this.getAllowedUserIds(user);
      allowedUserIdsForActorOr = allowedUserIds;
    }

    // Search by user full name (firstName, lastName, or full name)
    if (query.search && query.search.trim()) {
      const matchingProfiles = await this.usersRepository.searchProfiles({
        name: query.search.trim(),
        organizationId: user.organizationId ?? undefined,
      });
      const matchingUserIds = matchingProfiles.map((p) => p.userId.toString());
      if (matchingUserIds.length === 0) {
        if (allowedUserIdsForActorOr !== undefined) {
          allowedUserIdsForActorOr = [];
        } else {
          filter.userId = { $in: [] };
        }
      } else {
        const matchingUserObjectIds = matchingUserIds.map((id) => new Types.ObjectId(id));
        if (allowedUserIds !== undefined) {
          const allowedSet = new Set(allowedUserIds.map((id) => id.toString()));
          const filteredUserIds = matchingUserObjectIds.filter((id) =>
            allowedSet.has(id.toString()),
          );
          if (allowedUserIdsForActorOr !== undefined) {
            allowedUserIdsForActorOr = filteredUserIds.length > 0 ? filteredUserIds : [];
          } else {
            filter.userId = {
              $in: filteredUserIds.length > 0 ? filteredUserIds : [],
            };
          }
        } else {
          filter.userId = { $in: matchingUserObjectIds };
        }
      }
    }

    if (query.regularizationType) {
      filter.regularizationType = query.regularizationType;
    }

    if (query.dateFrom) {
      filter.date = {
        ...((filter.date as object) || {}),
        $gte: query.dateFrom,
      };
    }

    if (query.dateTo) {
      filter.date = { ...((filter.date as object) || {}), $lte: query.dateTo };
    }

    // Filter by department (ObjectId): restrict to users in that department
    if (query.department) {
      const departmentId = new Types.ObjectId(query.department);
      const departmentUserIds = await this.usersRepository.findUserIdsByDepartment(departmentId);
      const departmentSet = new Set(departmentUserIds.map((id) => id.toString()));

      if (departmentUserIds.length === 0) {
        if (allowedUserIdsForActorOr !== undefined) {
          allowedUserIdsForActorOr = [];
        } else {
          filter.userId = { $in: [] };
        }
      } else if (allowedUserIdsForActorOr !== undefined) {
        const intersected = allowedUserIdsForActorOr.filter((id) =>
          departmentSet.has(id instanceof Types.ObjectId ? id.toString() : (id as string)),
        );
        allowedUserIdsForActorOr = intersected;
      } else if (filter.userId && typeof filter.userId === 'object' && '$in' in filter.userId) {
        const existingIds = (filter.userId as { $in: Types.ObjectId[] }).$in;
        const intersected = existingIds.filter((id) =>
          departmentSet.has(id instanceof Types.ObjectId ? id.toString() : (id as string)),
        );
        filter.userId = { $in: intersected };
      } else {
        filter.userId = { $in: departmentUserIds };
      }
    }

    const organizationId = user.organizationId;
    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;

    const repoOptions: Parameters<typeof this.regularizationRepository.findRegularizations>[2] = {
      page,
      limit,
      sortBy: query.sortBy ?? 'createdAt',
      sortOrder: query.sortOrder ?? 'desc',
      populate: ['approvalInstanceId', 'regularizationType', 'userId'],
      statuses:
        query.status === WorkflowQueryStatus.PENDING
          ? ['pending']
          : query.status === WorkflowQueryStatus.HISTORY
            ? [...TERMINAL_WORKFLOW_STATUSES]
            : undefined,
    };
    if (allowedUserIdsForActorOr !== undefined) {
      repoOptions.actorId = new Types.ObjectId(user.sub);
      repoOptions.allowedUserIdsForActorOr = allowedUserIdsForActorOr;
    }

    const { data, total } = await this.regularizationRepository.findRegularizations(
      organizationIdObj,
      filter,
      repoOptions,
    );

    const userIds = data.map((r) =>
      typeof r.userId === 'object' && r.userId && '_id' in r.userId
        ? (r.userId as { _id: Types.ObjectId })._id.toString()
        : (r.userId as Types.ObjectId).toString(),
    );
    const [departmentMap, managerProfileMap] = await Promise.all([
      this.usersRepository.findDepartmentAndDesignationByUserIds(userIds),
      this.buildManagerProfileMapFromRegularizationData(data),
    ]);

    return {
      data: data.map((r) => this.mapToResponse(r, departmentMap, managerProfileMap)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Get regularization requests for the current logged-in user
   * Returns only the authenticated user's own regularization requests with pagination
   */
  async getMyRegularizations(
    user: UserContext,
    page = 1,
    limit = 10,
  ): Promise<{
    data: RegularizationResponseDtoV2[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const userId = new Types.ObjectId(user.sub);
    const organizationId = user.organizationId;
    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;

    // Build filter for current user only
    const filter: Record<string, unknown> = {
      userId,
    };

    // Get regularizations for the current user
    const { data, total } = await this.regularizationRepository.findRegularizations(
      organizationIdObj,
      filter,
      {
        page,
        limit,
        sortBy: 'createdAt',
        sortOrder: 'desc',
        populate: ['approvalInstanceId', 'regularizationType', 'userId'],
      },
    );

    const userIds = data.map((r) =>
      typeof r.userId === 'object' && r.userId && '_id' in r.userId
        ? (r.userId as { _id: Types.ObjectId })._id.toString()
        : (r.userId as Types.ObjectId).toString(),
    );
    const [departmentMap, managerProfileMap] = await Promise.all([
      this.usersRepository.findDepartmentAndDesignationByUserIds(userIds),
      this.buildManagerProfileMapFromRegularizationData(data),
    ]);

    return {
      data: data.map((r) => this.mapToResponse(r, departmentMap, managerProfileMap)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Get regularization report (paginated list without stats).
   * Permission-gated by REPORTS_REGULARIZATION_VIEW (enforced at controller).
   */
  async getRegularizationReport(
    organizationId: string | null,
    query: RegularizationReportQueryDtoV2,
  ): Promise<ApiResponseDto<RegularizationReportResponseDtoV2>> {
    const filter = await this.buildReportFilter(query);

    // If department filter yields no users, return empty report
    if (filter.userId && (filter.userId as { $in: Types.ObjectId[] }).$in?.length === 0) {
      const empty = this.buildEmptyReportResponse(query);
      return ApiResponseDto.success(empty, 'Regularization report retrieved successfully');
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const statusList = query.status
      ? query.status
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    // When no status filter: pass all workflow statuses so aggregation runs and returns fullName/workEmail from user+profile lookup
    const statuses = statusList.length > 0 ? statusList : undefined;

    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;

    const { data, total } = await this.regularizationRepository.findRegularizations(
      organizationIdObj,
      filter,
      {
        page,
        limit,
        sortBy: 'date',
        sortOrder: 'desc',
        populate: ['approvalInstanceId', 'regularizationType', 'userId'],
        statuses,
      },
    );

    const totalPages = Math.ceil(total / limit) || 1;

    const userIds = data.map((r) =>
      typeof r.userId === 'object' && r.userId && '_id' in r.userId
        ? (r.userId as { _id: Types.ObjectId })._id.toString()
        : (r.userId as Types.ObjectId).toString(),
    );
    const [departmentMap, managerProfileMap] = await Promise.all([
      this.usersRepository.findDepartmentAndDesignationByUserIds(userIds),
      this.buildManagerProfileMapFromRegularizationData(data),
    ]);

    const response: RegularizationReportResponseDtoV2 = {
      requests: data.map((r) => this.mapToResponse(r, departmentMap, managerProfileMap)),
      pagination: {
        total,
        page,
        limit,
        totalPages,
      },
    };

    return ApiResponseDto.success(response, 'Regularization report retrieved successfully');
  }

  /**
   * Get overall regularization statistics without filters.
   * Returns aggregated counts for all time data.
   * Permission-gated by REPORTS_REGULARIZATION_VIEW (enforced at controller).
   */
  async getRegularizationStats(
    organizationId: string | null,
  ): Promise<ApiResponseDto<RegularizationStatsResponseDtoV2>> {
    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;

    const stats = await this.regularizationRepository.getReportStats(organizationIdObj);

    const approvalRate =
      stats.total > 0 ? ((stats.approved / stats.total) * 100).toFixed(2) : '0.00';

    const response: RegularizationStatsResponseDtoV2 = {
      total: stats.total,
      pending: stats.pending,
      approved: stats.approved,
      rejected: stats.rejected,
      approvalRate: `${approvalRate}%`,
    };

    return ApiResponseDto.success(response, 'Regularization statistics retrieved successfully');
  }

  /** Max rows for CSV export to avoid excessive memory use */
  private static readonly CSV_EXPORT_MAX_ROWS = 10000;

  /**
   * Build CSV string for regularization report download.
   * Uses same filters as report; fetches up to CSV_EXPORT_MAX_ROWS rows.
   */
  async getRegularizationReportCsv(
    organizationId: string | null,
    query: RegularizationReportQueryDtoV2,
  ): Promise<string> {
    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;
    const filter = await this.buildReportFilter(query);

    if (filter.userId && (filter.userId as { $in: Types.ObjectId[] }).$in?.length === 0) {
      return this.buildCsvFromRows([]);
    }

    const statusList = query.status
      ? query.status
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const statuses = statusList.length > 0 ? statusList : undefined;

    const { data } = await this.regularizationRepository.findRegularizations(
      organizationIdObj,
      filter,
      {
        page: 1,
        limit: RegularizationServiceV2.CSV_EXPORT_MAX_ROWS,
        sortBy: 'date',
        sortOrder: 'desc',
        populate: ['approvalInstanceId', 'regularizationType', 'userId'],
        statuses,
      },
    );

    const userIds = data.map((r) =>
      typeof r.userId === 'object' && r.userId && '_id' in r.userId
        ? (r.userId as { _id: Types.ObjectId })._id.toString()
        : (r.userId as Types.ObjectId).toString(),
    );
    const [departmentMap, managerProfileMap] = await Promise.all([
      this.usersRepository.findDepartmentAndDesignationByUserIds(userIds),
      this.buildManagerProfileMapFromRegularizationData(data),
    ]);
    const rows = data.map((r) => this.mapToResponse(r, departmentMap, managerProfileMap));
    return this.buildCsvFromRows(rows);
  }

  /**
   * Escape a CSV field (wrap in quotes if needed, escape internal quotes).
   */
  private escapeCsvField(value: string | number | Date | undefined | null): string {
    if (value === undefined || value === null) return '';
    const str = value instanceof Date ? value.toISOString() : String(value);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  /**
   * Format a UTC Date to IST for CSV export (date only: YYYY-MM-DD).
   * Data is stored in UTC in DB; we convert to IST only when sending the export file.
   */
  private formatUtcToIstDate(utc: Date | string | undefined | null): string {
    if (utc == null) return '';
    const d = typeof utc === 'string' ? new Date(utc) : utc;
    if (Number.isNaN(d.getTime())) return '';
    return formatIST(d, 'yyyy-MM-dd');
  }

  /**
   * Format a UTC Date to IST for CSV export (date-time: YYYY-MM-DD HH:mm:ss).
   * Data is stored in UTC in DB; we convert to IST only when sending the export file.
   */
  private formatUtcToIstDateTime(utc: Date | string | undefined | null): string {
    if (utc == null) return '';
    const d = typeof utc === 'string' ? new Date(utc) : utc;
    if (Number.isNaN(d.getTime())) return '';
    return formatIST(d, 'yyyy-MM-dd HH:mm:ss');
  }

  private buildCsvFromRows(rows: RegularizationResponseDtoV2[]): string {
    const headers = [
      'Employee Name',
      'Employee ID',
      'Work Email',
      'Department',
      'Date',
      'Applied Date',
      'Type',
      'Requested Check-in',
      'Requested Check-out',
      'Reason',
      'Status',
      'Status Label',
      'Approved By',
      'Rejection Reason',
      'Created At',
    ];

    const headerLine = headers.map((h) => this.escapeCsvField(h)).join(',');

    if (rows.length === 0) {
      return headerLine + '\n';
    }

    const dataLines = rows.map((row) => {
      const dateStr = this.formatUtcToIstDate(row.date);
      const appliedDateStr = this.formatUtcToIstDateTime(row.appliedDate);
      const checkInStr = this.formatUtcToIstDateTime(row.requestedCheckInTime);
      const checkOutStr = this.formatUtcToIstDateTime(row.requestedCheckOutTime);
      const createdAtStr = this.formatUtcToIstDateTime(row.createdAt);

      return [
        this.escapeCsvField(row.fullName),
        this.escapeCsvField(row.employeeId),
        this.escapeCsvField(row.workEmail),
        this.escapeCsvField(row.departmentName),
        this.escapeCsvField(dateStr),
        this.escapeCsvField(appliedDateStr),
        this.escapeCsvField(row.regularizationTypeName),
        this.escapeCsvField(checkInStr),
        this.escapeCsvField(checkOutStr),
        this.escapeCsvField(row.reason),
        this.escapeCsvField(row.status),
        this.escapeCsvField(row.statusLabel),
        this.escapeCsvField(row.approvedByName),
        this.escapeCsvField(row.rejectionReason),
        this.escapeCsvField(createdAtStr),
      ].join(',');
    });

    return [headerLine, ...dataLines].join('\n');
  }

  /**
   * Build filter for report from query (userId, department, regularizationType, date range).
   */
  private async buildReportFilter(
    query: RegularizationReportQueryDtoV2,
  ): Promise<Record<string, unknown>> {
    const filter: Record<string, unknown> = {};

    if (query.userId) {
      filter.userId = new Types.ObjectId(query.userId);
    }

    if (query.department) {
      const departmentId = new Types.ObjectId(query.department);
      const userIds = await this.usersRepository.findUserIdsByDepartment(departmentId);
      if (userIds.length === 0) {
        filter.userId = { $in: [] };
        return filter;
      }
      filter.userId = { $in: userIds };
    }

    if (query.regularizationType) {
      filter.regularizationType = new Types.ObjectId(query.regularizationType);
    }

    if (query.startDate && query.endDate) {
      filter.date = {
        $gte: query.startDate,
        $lte: query.endDate,
      };
    } else if (query.month) {
      const parts = query.month.split('-').map((s) => Number.parseInt(s, 10));
      const y = parts[0];
      const m = parts[1];
      if (
        y !== undefined &&
        m !== undefined &&
        !Number.isNaN(y) &&
        !Number.isNaN(m) &&
        m >= 1 &&
        m <= 12
      ) {
        const startDate = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
        const endDate = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
        filter.date = { $gte: startDate, $lte: endDate };
      }
    } else if (query.year) {
      const y = Number.parseInt(query.year, 10);
      if (!Number.isNaN(y)) {
        const startDate = new Date(Date.UTC(y, 0, 1, 0, 0, 0, 0));
        const endDate = new Date(Date.UTC(y, 11, 31, 23, 59, 59, 999));
        filter.date = { $gte: startDate, $lte: endDate };
      }
    }

    return filter;
  }

  private buildEmptyReportResponse(
    query: RegularizationReportQueryDtoV2,
  ): RegularizationReportResponseDtoV2 {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    return {
      requests: [],
      pagination: { total: 0, page, limit, totalPages: 0 },
    };
  }

  /**
   * Perform action on a regularization request (approve/reject)
   */
  async performAction(
    requestId: string,
    dto: RegularizationActionDtoV2,
    user: UserContext,
  ): Promise<RegularizationResponseDtoV2> {
    const regularization = await this.regularizationRepository.findByIdWithPopulate(requestId, [
      'approvalInstanceId',
      'regularizationType',
    ]);

    if (!regularization) {
      throw new NotFoundException('Regularization request not found');
    }

    // Validate the user can act on this request
    this.validateActionAccess(regularization, user);

    // Use instanceId when available (like Timesheet) — avoids moduleId mismatch from frontend
    const instanceId = this.resolveApprovalInstanceId(regularization.approvalInstanceId);
    const instance = await this.workflowService.performAction({
      instanceId,
      actorId: new Types.ObjectId(user.sub),
      decision: dto.decision,
      remarks: dto.remarks,
    });

    // Sync regularization with workflow result
    await this.syncWithWorkflowResult(regularization, instance);

    // If approved, update attendance
    if (instance.isCompleted && !instance.isRejected) {
      await this.updateAttendanceRecord(regularization);
    }

    const updated = await this.regularizationRepository.findByIdWithPopulate(requestId, [
      'approvalInstanceId',
      'userId',
      'regularizationType',
    ]);

    const final = updated as unknown as PopulatedRegularization;

    const uid = this.getUserIdString(updated!);

    if (!updated) {
      throw new NotFoundException('Regularization record not found');
    }

    const date = this.formatDateToDDMMYYYY(updated.date);
    const checkInTime = this.formatTimeTo12Hour(updated.requestedCheckInTime ?? new Date());
    const checkoutTime = this.formatTimeTo12Hour(updated.requestedCheckOutTime ?? new Date());
    const regularizationTypeName = final?.approvalInstanceId?.metadata?.regularizationTypeName;
    const regularizationReason = updated?.reason;

    if (
      final.approvalInstanceId.steps?.length > 0 &&
      final.approvalInstanceId.steps[0]?.sequence === 1
    ) {
      try {
        await this.templateMailerService.sendL1AttendanceRegularizationEmail(
          `${updated.userId.id}`,
          final.approvalInstanceId.currentActorIds?.map((id) => id.toString()) || [],
          `${date}`,
          `${checkInTime}`,
          `${checkoutTime}`,
          regularizationTypeName,
          regularizationReason ?? '',
        );
      } catch (err) {
        this.logger.warn('Leave L1 application email could not be sent');
      }
    } else if (final.approvalInstanceId.status === 'approved') {
      try {
        await this.templateMailerService.sendAttendanceRegularizationApproveEmail(
          `${updated.userId.id}`,
          process.env.HR_EMAIL,
        );
      } catch (err) {
        this.logger.warn('Leave Approve email could not be sent');
      }
    } else if (final.approvalInstanceId.isRejected && updated.rejectionReason) {
      try {
        await this.templateMailerService.sendAttendanceRegularizationRejectedEmail(
          `${updated.userId.id}`,
          `${updated.rejectionReason}`,
          process.env.HR_EMAIL,
        );
      } catch (err) {
        this.logger.warn('Leave Rejected email could not be sent');
      }
    }

    const departmentMap = await this.usersRepository.findDepartmentAndDesignationByUserIds([uid]);
    return this.mapToResponse(updated!, departmentMap);
  }

  /**
   * Pullback a regularization request
   * Only the requester can pullback their own pending requests before approval
   */
  async pullbackRegularization(
    requestId: string,
    user: UserContext,
  ): Promise<RegularizationResponseDtoV2> {
    const regularization = await this.regularizationRepository.findByIdWithPopulate(requestId, [
      'approvalInstanceId',
      'regularizationType',
    ]);

    if (!regularization) {
      throw new NotFoundException('Regularization request not found');
    }

    // Only the requester can pullback (not admin)
    const isOwner = regularization.userId.toString() === user.sub;
    if (!isOwner) {
      throw new ForbiddenException('You can only pullback your own regularization requests');
    }

    // Check status from ApprovalInstance
    const instance = (
      regularization as AttendanceRegularizationDocumentV2 & {
        approvalInstanceId?: ApprovalInstanceDocumentV2;
      }
    ).approvalInstanceId;

    if (!instance || !regularization.approvalInstanceId) {
      throw new BadRequestException('Regularization request does not have an approval instance');
    }

    if (
      instance.status === WorkflowStatus.PULLED_BACK ||
      instance.status === WorkflowStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Regularization request has already been cancelled or pulled back',
      );
    }

    // Can only pullback if request is still pending and not completed
    if (!isPendingStatus(instance.status) || instance.isCompleted) {
      throw new BadRequestException(
        'Cannot pullback a request that is not pending or has already been processed',
      );
    }

    // Update approval instance to pulled-back status
    const approvalInstanceIdResolved = this.resolveApprovalInstanceId(
      regularization.approvalInstanceId,
    );
    await this.workflowRepository.updateInstance(approvalInstanceIdResolved, {
      status: WorkflowStatus.PULLED_BACK,
      statusLabel: WORKFLOW_STATUS_LABELS[WorkflowStatus.PULLED_BACK],
      currentActorIds: [],
      isCompleted: true,
      completedAt: new Date(),
    });

    // Update regularization cancellation fields
    await this.regularizationRepository.updateById(regularization._id as Types.ObjectId, {
      cancelledBy: new Types.ObjectId(user.sub),
      cancelledDate: new Date(),
    });

    const final = await this.regularizationRepository.findByIdWithPopulate(requestId, [
      'approvalInstanceId',
      'regularizationType',
    ]);
    const uid = this.getUserIdString(final!);
    const departmentMap = await this.usersRepository.findDepartmentAndDesignationByUserIds([uid]);
    return this.mapToResponse(final!, departmentMap);
  }

  /**
   * Cancel a regularization request
   */
  async cancelRegularization(
    requestId: string,
    reason: string | undefined,
    user: UserContext,
  ): Promise<RegularizationResponseDtoV2> {
    const regularization = await this.regularizationRepository.findByIdWithPopulate(requestId, [
      'approvalInstanceId',
      'regularizationType',
    ]);

    if (!regularization) {
      throw new NotFoundException('Regularization request not found');
    }

    // Only the requester or admin can cancel
    const isOwner = regularization.userId.toString() === user.sub;
    const isAdmin = this.isAdminUser(user);

    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('You can only cancel your own regularization requests');
    }

    // Check status from ApprovalInstance
    const instance = (
      regularization as AttendanceRegularizationDocumentV2 & {
        approvalInstanceId?: ApprovalInstanceDocumentV2;
      }
    ).approvalInstanceId;
    if (instance) {
      if (
        instance.status === WorkflowStatus.PULLED_BACK ||
        instance.status === WorkflowStatus.CANCELLED
      ) {
        throw new BadRequestException(
          'Regularization request has already been cancelled or pulled back',
        );
      }
      if (!isPendingStatus(instance.status) || instance.isCompleted) {
        throw new BadRequestException('Cannot cancel a non-pending regularization request');
      }
    }

    // Update cancellation fields only
    await this.regularizationRepository.updateById(regularization._id as Types.ObjectId, {
      cancelledBy: new Types.ObjectId(user.sub),
      cancelledDate: new Date(),
      rejectionReason: reason,
    });

    // Cancel the workflow instance if it exists
    if (instance && regularization.approvalInstanceId) {
      const approvalInstanceIdResolved = this.resolveApprovalInstanceId(
        regularization.approvalInstanceId,
      );
      await this.workflowService.performAction({
        instanceId: approvalInstanceIdResolved,
        actorId: new Types.ObjectId(user.sub),
        decision: WorkflowDecision.CANCELLED,
        remarks: reason, // This is the workflow action remarks, not regularization reason
      });
    }

    const final = await this.regularizationRepository.findByIdWithPopulate(requestId, [
      'approvalInstanceId',
      'regularizationType',
    ]);
    const uid = this.getUserIdString(final!);
    const departmentMap = await this.usersRepository.findDepartmentAndDesignationByUserIds([uid]);
    return this.mapToResponse(final!, departmentMap);
  }

  // ============================================
  // PRIVATE HELPER METHODS
  // ============================================

  /**
   * Check if workflow is enabled via feature flag
   */
  private async isWorkflowEnabled(): Promise<boolean> {
    return this.featureFlagsService.isEnabled(WorkflowFeatureFlags.AR_WORKFLOW);
  }

  /**
   * Resolve moduleId from APPLY_AR permission for workflow initialization
   */
  private async getArModuleId(): Promise<Types.ObjectId> {
    const permission = await this.permissionRepository.findByCode('REGULARIZATION_MANAGEMENT');
    if (!permission?._id) {
      throw new NotFoundException(
        'APPLY_AR permission not found. Ensure workflow definitions are configured.',
      );
    }
    return permission._id as Types.ObjectId;
  }

  /**
   * Check if user is admin or super admin
   */
  private isAdminUser(user: UserContext): boolean {
    return user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN;
  }

  /**
   * Get user id string from a regularization doc whose userId may be ObjectId or populated document.
   */
  private getUserIdString(doc: { userId: Types.ObjectId | { _id: Types.ObjectId } }): string {
    const u = doc.userId;
    if (typeof u === 'object' && u !== null && '_id' in u) {
      return (u as { _id: Types.ObjectId })._id.toString();
    }
    return (u as Types.ObjectId).toString();
  }

  /**
   * Validate date is not too far in the past
   */
  private validateDate(date: Date): void {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const requestDate = new Date(date);
    requestDate.setUTCHours(0, 0, 0, 0);

    const diffDays = Math.floor((today.getTime() - requestDate.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays > MAX_REGULARIZATION_DAYS_BACK) {
      throw new BadRequestException(
        `Cannot request regularization for dates more than ${MAX_REGULARIZATION_DAYS_BACK} days ago`,
      );
    }

    if (diffDays < 0) {
      throw new BadRequestException('Cannot request regularization for future dates');
    }
  }

  /**
   * Validate that AR period doesn't completely encompass any break
   *
   * Rules:
   * - If a break has both startTime and endTime, and AR period completely encompasses it
   *   (AR start <= break start AND AR end >= break end), throw error
   * - Partial overlaps are allowed (e.g., break 4-8, AR 5-8 or AR 3-7 is OK)
   * - If break is ongoing (no endTime), check if AR period would encompass it
   *   (AR start <= break start AND AR end would be after break start)
   *
   * Examples:
   * - Break 4-8 PM, AR 3-8 PM -> ERROR (completely encompasses)
   * - Break 4-8 PM, AR 3-9 PM -> ERROR (completely encompasses)
   * - Break 4-8 PM, AR 5-8 PM -> OK (partial overlap, doesn't encompass)
   * - Break 4-8 PM, AR 3-7 PM -> OK (partial overlap, doesn't encompass)
   * - Break 4 PM (ongoing), AR 3-8 PM -> ERROR (would encompass if break ends at 8)
   */
  private validateBreakOverlap(
    attendance: AttendanceDocumentV2,
    arCheckIn: Date,
    arCheckOut: Date,
  ): void {
    if (!attendance.breaks || attendance.breaks.length === 0) {
      return; // No breaks to check
    }

    for (const brk of attendance.breaks) {
      const breakStart = new Date(brk.startTime);
      const breakEnd = brk.endTime ? new Date(brk.endTime) : null;

      if (breakEnd) {
        // Break has both start and end time
        // Check if AR period completely encompasses the break
        if (arCheckIn <= breakStart && arCheckOut >= breakEnd) {
          const breakStartStr = breakStart.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          });
          const breakEndStr = breakEnd.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          });
          throw new BadRequestException(
            `Cannot create AR request that completely encompasses a break period (${breakStartStr} - ${breakEndStr}). ` +
              `You can regularize periods that partially overlap with breaks, but not periods that include the entire break.`,
          );
        }
      } else {
        // Break is ongoing (no endTime)
        // Check if AR period would completely encompass the break
        // If AR starts before or at break start and AR ends after break start, it would encompass
        if (arCheckIn <= breakStart && arCheckOut > breakStart) {
          const breakStartStr = breakStart.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          });
          throw new BadRequestException(
            `Cannot create AR request that encompasses an ongoing break period (started at ${breakStartStr}). ` +
              `You can regularize periods that partially overlap with breaks, but not periods that include the entire break.`,
          );
        }
      }
    }
  }

  /**
   * Validate user has read access to regularization request
   */
  private async validateReadAccess(
    regularization: AttendanceRegularizationDocumentV2,
    user: UserContext,
  ): Promise<void> {
    if (this.isAdminUser(user)) {
      return; // Admin has full access
    }

    const isOwner = regularization.userId.toString() === user.sub;
    if (isOwner) {
      return;
    }

    // Check if user is a manager of the requester
    const isManager = await this.isManagerOf(
      user.sub,
      regularization.userId.toString(),
      user.organizationId ?? undefined,
    );
    if (!isManager) {
      throw new ForbiddenException('You do not have access to this regularization request');
    }
  }

  /**
   * Validate user can perform action on regularization request
   */
  private validateActionAccess(
    regularization: AttendanceRegularizationDocumentV2,
    user: UserContext,
  ): void {
    if (this.isAdminUser(user)) {
      return; // Admin can act on any request
    }

    // Check if user is the current actor from ApprovalInstance
    const instance = (
      regularization as AttendanceRegularizationDocumentV2 & {
        approvalInstanceId?: ApprovalInstanceDocumentV2;
      }
    ).approvalInstanceId;
    if (
      instance &&
      instance.currentActorIds?.some((id: Types.ObjectId) => id.toString() === user.sub)
    ) {
      return;
    }
    throw new ForbiddenException('You are not authorized to act on this request');
  }

  /**
   * Get all user IDs that the current user can view (self + reportees)
   */
  private async getAllowedUserIds(user: UserContext): Promise<Types.ObjectId[]> {
    const userId = new Types.ObjectId(user.sub);
    const allowed = [userId];

    const reportees = await this.usersRepository.findReporteeObjectIds(user.sub, {
      organizationId: user.organizationId ?? undefined,
    });
    allowed.push(...reportees);

    return allowed;
  }

  /**
   * Check if user is a manager of another user
   * @param organizationId - When set, restrict reportees to this organization
   */
  private async isManagerOf(
    managerId: string,
    userId: string,
    organizationId?: string,
  ): Promise<boolean> {
    const reportees = await this.usersRepository.findDirectReportees(managerId, {
      organizationId,
    });
    return reportees.includes(userId);
  }

  /**
   * Resolve approval instance ObjectId from approvalInstanceId ref (populated or ObjectId).
   */
  private resolveApprovalInstanceId(
    approvalInstanceId: Types.ObjectId | ApprovalInstanceDocumentV2 | undefined,
  ): Types.ObjectId {
    if (!approvalInstanceId) {
      throw new BadRequestException('Approval instance not found');
    }
    return approvalInstanceId instanceof Types.ObjectId
      ? approvalInstanceId
      : ((approvalInstanceId as ApprovalInstanceDocumentV2)._id as Types.ObjectId);
  }

  /**
   * Sync regularization request with workflow result.
   * Sets approval instance reference if needed and persists rejection reason from workflow when rejected.
   */
  private async syncWithWorkflowResult(
    regularization: AttendanceRegularizationDocumentV2,
    instance: ApprovalInstanceDocumentV2,
  ): Promise<void> {
    const instanceId =
      instance._id instanceof Types.ObjectId
        ? instance._id
        : new Types.ObjectId(instance._id as string);

    let rejectionReason: string | null = null;
    if (instance.isRejected && instance.steps?.length) {
      const rejectingStep = instance.steps.find(
        (step: ApprovalStepV2) => step.decision === WorkflowDecision.REJECTED,
      );
      if (rejectingStep?.remarks) {
        rejectionReason = rejectingStep.remarks;
      }
    }

    const update: {
      approvalInstanceId?: Types.ObjectId;
      rejectionReason?: string | null;
    } = {
      rejectionReason: instance.isRejected ? rejectionReason : null,
    };
    if (!regularization.approvalInstanceId) {
      update.approvalInstanceId = instanceId;
    }

    await this.regularizationRepository.updateAfterWorkflowAction(
      regularization._id as Types.ObjectId,
      update,
    );
  }

  /**
   * Update attendance record after regularization approval
   *
   * Rules for break handling:
   * 1. If checkout is set and there's an ongoing break (no endTime), end the break at checkout time
   * 2. If regularizing a time period that overlaps with an ongoing break, end the break at the start of the new period
   * 3. Calculate working hours by excluding break periods (not just subtracting total break duration)
   */
  private async updateAttendanceRecord(
    regularization: AttendanceRegularizationDocumentV2,
  ): Promise<void> {
    // Check if already updated
    if (regularization.attendanceUpdated) {
      return;
    }

    const existingAttendance = regularization.originalAttendanceId
      ? await this.attendanceRepository.findById(regularization.originalAttendanceId)
      : await this.attendanceRepository.findAttendanceByDate(
          regularization.userId,
          regularization.date,
        );

    if (existingAttendance) {
      // Update existing attendance
      const updates: Record<string, unknown> = {};
      const breaksToUpdate: BreakV2[] = [...(existingAttendance.breaks || [])];

      // Determine final check-in and check-out times
      let finalCheckIn = existingAttendance.checkInTime;
      let finalCheckOut = existingAttendance.checkOutTime;

      if (regularization.requestedCheckInTime) {
        // Use the earlier check-in time
        if (!finalCheckIn || regularization.requestedCheckInTime < finalCheckIn) {
          finalCheckIn = regularization.requestedCheckInTime;
          updates.checkInTime = finalCheckIn;
        }
      }

      if (regularization.requestedCheckOutTime) {
        // Use the requested checkout time if it's later than existing (or if no existing checkout)
        if (!finalCheckOut || regularization.requestedCheckOutTime > finalCheckOut) {
          finalCheckOut = regularization.requestedCheckOutTime;
          updates.checkOutTime = finalCheckOut;
        }
      }

      // RULE 1: Handle ongoing breaks when checkout is set
      // If checkout is being set/updated and there's an ongoing break, end it at checkout time
      if (finalCheckOut && updates.checkOutTime) {
        const ongoingBreakIndex = breaksToUpdate.findIndex((brk) => !brk.endTime);
        if (ongoingBreakIndex !== -1) {
          const ongoingBreak = breaksToUpdate[ongoingBreakIndex]!;
          // End the break at checkout time
          ongoingBreak.endTime = finalCheckOut;
          const durationMs = finalCheckOut.getTime() - new Date(ongoingBreak.startTime).getTime();
          ongoingBreak.duration = Number((durationMs / (1000 * 60)).toFixed(2)); // Duration in minutes
        }
      }

      // RULE 2: Handle breaks when regularizing overlapping time periods
      // If regularizing a time period that overlaps with a break (ongoing or ended),
      // end/shorten the break at the start of the new period
      // Example: Break 4-8 PM, Regularize 5-8 PM -> Break becomes 4-5 PM, Work period 5-8 PM
      // Example: Break 4 PM (ongoing), Regularize 5-8 PM -> Break becomes 4-5 PM, Work period 5-8 PM
      if (regularization.requestedCheckInTime || regularization.requestedCheckOutTime) {
        const regStart = regularization.requestedCheckInTime || finalCheckIn;
        const regEnd = regularization.requestedCheckOutTime || finalCheckOut;

        if (regStart && regEnd) {
          // Find breaks that overlap with the regularization period
          for (let i = 0; i < breaksToUpdate.length; i++) {
            const brk = breaksToUpdate[i]!;
            const breakStart = new Date(brk.startTime);
            // For ongoing breaks, use regStart as the effective end (we'll end it at regStart)
            // For ended breaks, use the actual endTime
            const breakEnd = brk.endTime
              ? new Date(brk.endTime)
              : regStart > breakStart
                ? regStart
                : finalCheckOut || new Date();

            // Check if regularization period overlaps with this break
            // Overlap occurs if regStart is between breakStart and breakEnd
            // This handles both ongoing breaks (no endTime) and ended breaks
            if (regStart > breakStart && regStart <= breakEnd) {
              // Shorten/end the break at regStart (start of new work period)
              // This applies to both ongoing breaks and breaks that extend beyond regStart
              if (!brk.endTime || new Date(brk.endTime) > regStart) {
                brk.endTime = regStart;
                const durationMs = regStart.getTime() - breakStart.getTime();
                brk.duration = Number((durationMs / (1000 * 60)).toFixed(2));
              }
            }
            // If regStart is before or equal to breakStart, the break remains unchanged
            // If regStart is after breakEnd, the break remains unchanged
          }
        }
      }

      if (Object.keys(updates).length > 0 || breaksToUpdate !== existingAttendance.breaks) {
        // Update breaks if they were modified
        if (breaksToUpdate !== existingAttendance.breaks) {
          updates.breaks = breaksToUpdate;
        }

        // RULE 3: Calculate working hours correctly by excluding break periods
        if (finalCheckIn && finalCheckOut) {
          // Calculate total time span
          const totalTimeSpan =
            (finalCheckOut.getTime() - finalCheckIn.getTime()) / (1000 * 60 * 60);

          // Calculate total break duration from all breaks (now all should have endTime)
          let totalBreakHours = 0;
          for (const brk of breaksToUpdate) {
            if (brk.endTime) {
              const breakMs = new Date(brk.endTime).getTime() - new Date(brk.startTime).getTime();
              totalBreakHours += breakMs / (1000 * 60 * 60);
            } else if (brk.duration) {
              // Fallback to duration if endTime is missing
              totalBreakHours += brk.duration / 60;
            }
          }

          // Net work hours = total time span - break hours
          const netWorkHours = totalTimeSpan - totalBreakHours;

          updates.totalWorkHours = Number(totalTimeSpan.toFixed(2));
          updates.netWorkHours = Number(netWorkHours.toFixed(2));

          // Determine status based on net work hours
          if (netWorkHours >= WORK_HOURS_THRESHOLDS.FULL_DAY) {
            updates.status = AttendanceStatus.PRESENT;
          } else if (netWorkHours >= WORK_HOURS_THRESHOLDS.HALF_DAY) {
            updates.status = AttendanceStatus.HALF_DAY;
          } else {
            updates.status = AttendanceStatus.ABSENT;
          }
        }

        updates.isRegularized = true;

        // Build notes from regularization type and reason
        let notesText = 'Regularized';
        if (regularization.regularizationType) {
          // Fetch master config for regularization type
          const typeConfig = await this.masterConfigService.findById(
            regularization.regularizationType as Types.ObjectId,
          );
          notesText = `Regularized: ${typeConfig?.displayName || 'Unknown type'}`;
          if (regularization.reason) {
            notesText += ` - ${regularization.reason}`;
          }
        } else if (regularization.reason) {
          // Fallback: use reason field only
          notesText = `Regularized: ${regularization.reason}`;
        }
        updates.notes = notesText;

        await this.attendanceRepository.updateById(
          existingAttendance._id as Types.ObjectId,
          updates,
        );
      }
    } else {
      // Create new attendance record
      const checkIn = regularization.requestedCheckInTime;
      const checkOut = regularization.requestedCheckOutTime;

      if (checkIn || checkOut) {
        let totalWorkHours = 0;
        let netWorkHours = 0;
        let status = AttendanceStatus.ABSENT;

        if (checkIn && checkOut) {
          // For new records, no breaks exist yet, so total = net
          totalWorkHours = (checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60);
          netWorkHours = totalWorkHours;

          if (netWorkHours >= WORK_HOURS_THRESHOLDS.FULL_DAY) {
            status = AttendanceStatus.PRESENT;
          } else if (netWorkHours >= WORK_HOURS_THRESHOLDS.HALF_DAY) {
            status = AttendanceStatus.HALF_DAY;
          }
        }

        await this.attendanceRepository.createAttendance({
          userId: regularization.userId,
          date: regularization.date,
          checkInTime: checkIn!,
          status,
        });

        // Update with checkout and other fields after creation
        const newAttendance = await this.attendanceRepository.findAttendanceByDate(
          regularization.userId,
          regularization.date,
        );
        if (newAttendance) {
          // Build notes from regularization type and reason
          let notesText = 'Created via regularization';
          if (regularization.regularizationType) {
            // Fetch master config for regularization type
            const typeConfig = await this.masterConfigService.findById(
              regularization.regularizationType as Types.ObjectId,
            );
            notesText = `Created via regularization: ${typeConfig?.displayName || 'Unknown type'}`;
            if (regularization.reason) {
              notesText += ` - ${regularization.reason}`;
            }
          } else if (regularization.reason) {
            // Fallback: use reason field only
            notesText = `Created via regularization: ${regularization.reason}`;
          }

          await this.attendanceRepository.updateById(newAttendance._id as Types.ObjectId, {
            checkOutTime: checkOut,
            totalWorkHours: Number(totalWorkHours.toFixed(2)),
            netWorkHours: Number(netWorkHours.toFixed(2)),
            isRegularized: true,
            notes: notesText,
          });
        }
      }
    }

    // Mark as updated
    await this.regularizationRepository.markAttendanceUpdated(regularization._id as Types.ObjectId);
  }

  /**
   * Collect reporting/functional manager IDs from regularization docs (with populated userId) and
   * return a map of manager userId -> full name.
   */
  private async buildManagerProfileMapFromRegularizationData(
    data: AttendanceRegularizationDocumentV2[],
  ): Promise<Map<string, string>> {
    const managerIds = new Set<string>();
    for (const r of data) {
      const userDoc = r.userId as
        | {
            reportingManagerId?: Types.ObjectId;
            functionalManagerId?: Types.ObjectId;
          }
        | undefined;
      if (userDoc && typeof userDoc === 'object') {
        if (
          userDoc.reportingManagerId &&
          Types.ObjectId.isValid(userDoc.reportingManagerId.toString())
        ) {
          managerIds.add(userDoc.reportingManagerId.toString());
        }
        if (
          userDoc.functionalManagerId &&
          Types.ObjectId.isValid(userDoc.functionalManagerId.toString())
        ) {
          managerIds.add(userDoc.functionalManagerId.toString());
        }
      }
    }
    if (managerIds.size === 0) return new Map();
    const profiles = await this.usersRepository.findProfilesByUserIds(Array.from(managerIds));
    const map = new Map<string, string>();
    for (const profile of profiles) {
      const uid = profile.userId.toString();
      const fullName = [profile.firstName ?? '', profile.lastName ?? '']
        .filter(Boolean)
        .join(' ')
        .trim();
      map.set(uid, fullName || '');
    }
    return map;
  }

  /**
   * Map regularization document to response DTO
   * Gets status and actor info from populated ApprovalInstance.
   * Optional departmentMap: userId -> { department (name), departmentId } for including department in response.
   * Optional managerProfileMap: manager userId -> full name for reporting/functional manager names.
   */
  private mapToResponse(
    doc: AttendanceRegularizationDocumentV2,
    departmentMap?: Map<string, { department: string; departmentId?: string }>,
    managerProfileMap?: Map<string, string>,
  ): RegularizationResponseDtoV2 {
    // Get ApprovalInstance data if populated
    const approvalInstance = (
      doc as AttendanceRegularizationDocumentV2 & {
        approvalInstanceId?: ApprovalInstanceDocumentV2;
      }
    ).approvalInstanceId;
    let status: string = 'pending_seq_1';
    let statusLabel: string = 'Pending';
    let currentActorIds: string[] | undefined;
    let currentActorName: string | undefined;
    let approvedBy: string | undefined;
    let approvedDate: Date | undefined;

    if (approvalInstance && typeof approvalInstance === 'object') {
      status = approvalInstance.status;
      statusLabel = approvalInstance.statusLabel ?? WORKFLOW_STATUS_LABELS[status] ?? status;
      currentActorIds = (approvalInstance.currentActorIds ?? []).map((id: Types.ObjectId) =>
        id.toString(),
      );
      currentActorName = undefined;
      if (!approvalInstance.isCompleted) {
        const currentStep = approvalInstance.steps?.find(
          (step: ApprovalStepV2) => step.sequence === approvalInstance.currentSequence,
        );
        if (currentStep?.groupName) {
          currentActorName = currentStep.groupName;
        }
      }

      if (approvalInstance.isCompleted && !approvalInstance.isRejected) {
        // Get final approver from steps
        const completedStep = approvalInstance.steps?.find(
          (step: ApprovalStepV2) => step.decision === WorkflowDecision.APPROVED && step.decidedAt,
        );
        if (completedStep) {
          approvedBy = completedStep.actorId?.toString();
          approvedDate = completedStep.decidedAt;
        }
      }
    }

    // Handle userId - can be ObjectId or populated user object
    const docWithUser = doc as AttendanceRegularizationDocumentV2 & {
      userId?: {
        _id: Types.ObjectId;
        workEmail?: string;
        profileId?: {
          firstName?: string;
          lastName?: string;
          employeeId?: string;
        };
      };
    };
    let userId: string;
    let fullName: string | undefined;
    let workEmail: string | undefined;
    let employeeId: string | undefined;

    if (docWithUser.userId && typeof docWithUser.userId === 'object' && docWithUser.userId._id) {
      // userId is populated as user object
      userId = docWithUser.userId._id.toString();
      workEmail = docWithUser.userId.workEmail;
      // Check if user profile is also populated (profileId field in user)
      if (docWithUser.userId.profileId && typeof docWithUser.userId.profileId === 'object') {
        const profile = docWithUser.userId.profileId;
        const firstName = profile.firstName || '';
        const lastName = profile.lastName || '';
        fullName = `${firstName} ${lastName}`.trim() || undefined;
        employeeId = profile.employeeId;
      }
    } else {
      // userId is just ObjectId
      userId = (doc.userId as Types.ObjectId).toString();
    }

    // Department from optional map (id and name)
    let departmentId: string | undefined;
    let departmentName: string | undefined;
    if (departmentMap) {
      const dept = departmentMap.get(userId);
      if (dept) {
        departmentName = dept.department;
        departmentId = dept.departmentId;
      }
    }

    // Handle regularizationType - can be ObjectId or populated MasterConfig object (no code in response)
    let regularizationType = '';
    let regularizationTypeName: string | undefined;

    const docWithType = doc as unknown as {
      regularizationType?: {
        _id: Types.ObjectId;
        displayName?: string;
      };
    };
    if (
      docWithType.regularizationType &&
      typeof docWithType.regularizationType === 'object' &&
      docWithType.regularizationType._id
    ) {
      regularizationType = docWithType.regularizationType._id.toString();
      regularizationTypeName = docWithType.regularizationType.displayName;
    } else if (doc.regularizationType) {
      regularizationType = (doc.regularizationType as Types.ObjectId).toString();
    }

    // Reporting and functional manager id/name from populated userId
    let reportingManagerId: string | undefined;
    let reportingManagerName: string | undefined;
    let functionalManagerId: string | undefined;
    let functionalManagerName: string | undefined;
    const userDoc = doc as AttendanceRegularizationDocumentV2 & {
      userId?: {
        reportingManagerId?: Types.ObjectId;
        functionalManagerId?: Types.ObjectId;
      };
    };
    if (userDoc.userId && typeof userDoc.userId === 'object') {
      if (userDoc.userId.reportingManagerId) {
        reportingManagerId = userDoc.userId.reportingManagerId.toString();
        reportingManagerName = managerProfileMap?.get(reportingManagerId);
      }
      if (userDoc.userId.functionalManagerId) {
        functionalManagerId = userDoc.userId.functionalManagerId.toString();
        functionalManagerName = managerProfileMap?.get(functionalManagerId);
      }
    }

    return {
      id: (doc._id as Types.ObjectId).toString(),
      userId,
      fullName,
      workEmail,
      employeeId,
      departmentId,
      departmentName,
      reportingManagerId,
      reportingManagerName,
      functionalManagerId,
      functionalManagerName,
      date: doc.date,
      regularizationType,
      regularizationTypeName,
      requestedCheckInTime: doc.requestedCheckInTime,
      requestedCheckOutTime: doc.requestedCheckOutTime,
      actualCheckInTime: doc.actualCheckInTime,
      actualCheckOutTime: doc.actualCheckOutTime,
      reason: doc.reason,
      status,
      statusLabel,
      currentActorIds,
      currentActorName,
      approvedBy,
      approvedDate,
      rejectionReason: doc.rejectionReason,
      attendanceUpdated: doc.attendanceUpdated,
      appliedDate:
        (doc as unknown as { appliedDate?: Date }).appliedDate ??
        (doc as unknown as { createdAt: Date }).createdAt,
      createdAt: (doc as unknown as { createdAt: Date }).createdAt,
      updatedAt: (doc as unknown as { updatedAt: Date }).updatedAt,
    };
  }
}
