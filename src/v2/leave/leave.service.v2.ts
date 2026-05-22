import { OrganizationRepositoryV2 } from '../organization/organization.repository.v2';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { LEAVE_APPROVED_STATUSES, LeaveRepositoryV2 } from './leave.repository.v2';
import { LeaveRequestDocumentV2, LeaveTransactionType } from './schemas';
import {
  CreateLeaveRequestDtoV2,
  CreditLeaveDtoV2,
  DebitLeaveDtoV2,
  LeaveActionDtoV2,
  LeaveBalanceQueryDtoV2,
  LeaveBalanceReportItemDtoV2,
  LeaveBalanceReportQueryDtoV2,
  LeaveBalanceReportResponseDtoV2,
  LeaveBalanceResponseDtoV2,
  LeaveBalanceSummaryResponseDtoV2,
  LeaveQueryDtoV2,
  LeaveRequestResponseDtoV2,
  LeaveTransactionDtoV2,
} from './dto';
import { WorkflowServiceV2 } from '../workflow/workflow.service.v2';
import { WorkflowRepositoryV2 } from '../workflow/workflow.repository.v2';
import { PermissionRepositoryV2 } from '../rbac/repositories/permission.repository.v2';
import { FeatureFlagsServiceV2 } from '../feature-flags/feature-flags.service.v2';
import { UsersRepositoryV2 } from '../users/users.repository.v2';
import { MasterConfigServiceV2 } from '../master-config/master-config.service.v2';
import { HolidayRepositoryV2 } from '../holiday/holiday.repository.v2';
import {
  ApprovalInstanceDocumentV2,
  ApprovalStepV2,
} from '../workflow/schemas/approval-instance.schema.v2';
import {
  isLeaveWithoutPay,
  isOptionalHoliday,
  isPendingStatus,
  isWorkFromHome,
  TERMINAL_WORKFLOW_STATUSES,
  WORKFLOW_STATUS_LABELS,
  WorkflowDecision,
  WorkflowFeatureFlags,
  WorkflowQueryStatus,
  WorkflowStatus,
} from '../common/constants';
import { formatIST } from '../../common/utils/timezone.util';
import { computeFullName } from '../users/mappers/user.mapper';
import { UserProfileDocumentV2, UserRole } from '../users/schemas';
import { UserContext } from '../users/users.service.v2';
import { TemplateMailerServiceV2 } from '../email';

/**
 * Transaction data after transformation
 */
interface TransactionData {
  id: Types.ObjectId;
  type: LeaveTransactionType;
  fullName: string;
  userName?: string; // backward compat: same as fullName
  leaveTypeName: string;
  leaveTypeCode?: string;
  days: number;
  month: number;
  year: number;
  notes?: string;
  createdAt: Date;
  createdBy?: string | null;
}

interface WorkflowStep {
  sequence: number;
  groupId: string;
  groupName?: string;
  actorId: string;
  actorName: string;
  decision: 'pending' | 'approved' | 'rejected' | 'skipped' | string;
  decidedAt: Date;
}

interface metaData {
  regularizationType: Types.ObjectId;
  regularizationTypeName: string;
  regularizationTypeCode: string;
  date: Date;
  reason: string;
}

// 2. Update the ApprovalInstance to include the steps
export interface ApprovalInstance {
  _id: Types.ObjectId;
  currentSequence: number;
  requestType: 'leave' | string;
  requestId: Types.ObjectId;
  requesterId: Types.ObjectId;
  workflowDefinitionId: Types.ObjectId;
  status: string;
  statusLabel: string;
  currentStep: number;
  currentActorIds: Types.ObjectId[];
  currentActorName: string | null;
  steps: WorkflowStep[];
  isCompleted: boolean;
  isRejected: boolean;
  isCancelled: boolean;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  metadata: metaData;
}

// 3. User & LeaveType (from previous step)
export interface User {
  id: string;
  email: string;
  workEmail: string;
  role: string;
  roleId: Types.ObjectId;
  functionalManagerId: string;
}

interface LeaveType {
  id: string;
  displayName: string;
  categoryCode: string;
  // ... rest of the fields
}

// 4. The Main Populated Interface
interface PopulatedLeave {
  id?: string;
  userId: User;
  leaveType: LeaveType;
  approvalInstanceId: ApprovalInstance;
  startDate: Date;
  endDate: Date;
  days: number;
  reason: string;
  isHalfDay: boolean;
}

/**
 * LeaveServiceV2
 *
 * Manages leave requests with workflow integration and feature flag control.
 * Handles leave balance calculations, request validations, and approval processes.
 */
@Injectable()
export class LeaveServiceV2 {
  private readonly logger = new Logger(LeaveServiceV2.name);

  constructor(
    private readonly leaveRepository: LeaveRepositoryV2,
    private readonly workflowService: WorkflowServiceV2,
    private readonly workflowRepository: WorkflowRepositoryV2,
    private readonly permissionRepository: PermissionRepositoryV2,
    private readonly featureFlagsService: FeatureFlagsServiceV2,
    private readonly usersRepository: UsersRepositoryV2,
    private readonly masterConfigService: MasterConfigServiceV2,
    private readonly holidayRepository: HolidayRepositoryV2,
    private readonly templateMailerService: TemplateMailerServiceV2,
    private readonly organizationRepository: OrganizationRepositoryV2,
  ) {}

  /**
   * Resolves organization code for tenant-specific email links (e.g. `{code}-hrms.{host}`).
   */
  private async getOrgCodeForEmail(organizationId?: string | null): Promise<string | undefined> {
    if (!organizationId) return undefined;
    const org = await this.organizationRepository.findById(organizationId);
    return org?.code?.trim();
  }

  /**
   * Create a new leave request
   */
  async createLeaveRequest(
    dto: CreateLeaveRequestDtoV2,
    user: UserContext,
  ): Promise<LeaveRequestResponseDtoV2> {
    const userId = new Types.ObjectId(user.sub);
    const organizationId = user.organizationId;

    this.validateDateRange(dto.startDate, dto.endDate);

    const numberOfDays =
      Math.floor((dto.endDate.getTime() - dto.startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;

    if (dto.isHalfDay) {
      const expectedDays = numberOfDays * 0.5;
      if (Math.abs(dto.days - expectedDays) > 0.001) {
        throw new BadRequestException(
          `Half-day leave for ${numberOfDays} day(s) must be ${expectedDays} days, but got ${dto.days}`,
        );
      }
    }

    const overlapping = await this.leaveRepository.findOverlappingLeaves(
      userId,
      dto.startDate,
      dto.endDate,
    );

    if (overlapping.length > 0) {
      throw new ConflictException(
        'Leave request overlaps with existing pending or approved leaves',
      );
    }

    const leaveTypeConfig = await this.masterConfigService.findById(dto.leaveType);

    if (!leaveTypeConfig) {
      throw new BadRequestException('Invalid leave type');
    }

    const filterCode = leaveTypeConfig.filterCode;

    // Handle Optional Holiday leave type
    if (isOptionalHoliday(filterCode)) {
      // Validation for Optional Holiday:
      // 1. User can only apply for a single optional holiday leave in one year (Jan to Dec)
      // 2. Leave can only be applied for dates marked as optional holidays (isMandatory: false)
      // 3. No leave balance required

      const leaveYear = dto.startDate.getUTCFullYear();

      // Check if user has already taken an optional holiday this year
      // Count only approved and pending leaves (exclude rejected and cancelled)
      const existingOptionalHolidayLeaves = await this.leaveRepository.findMany(
        {
          userId,
          leaveType: new Types.ObjectId(dto.leaveType),
          startDate: {
            $gte: new Date(Date.UTC(leaveYear, 0, 1)),
            $lte: new Date(Date.UTC(leaveYear, 11, 31, 23, 59, 59, 999)),
          },
        },
        {
          populate: 'approvalInstanceId',
        },
      );

      // Filter to only count approved and pending leaves
      const activeOptionalHolidayLeaves = existingOptionalHolidayLeaves.filter((leave) => {
        const instance = (leave as unknown as { approvalInstanceId?: { status?: string } })
          .approvalInstanceId;
        if (instance && typeof instance === 'object') {
          const status = instance.status as string | undefined;
          if (!status) return false;
          return (
            LEAVE_APPROVED_STATUSES.includes(status as (typeof LEAVE_APPROVED_STATUSES)[number]) ||
            isPendingStatus(status)
          );
        }
        return false;
      });

      if (activeOptionalHolidayLeaves.length > 0) {
        throw new BadRequestException(
          `You have already availed an optional holiday for year ${leaveYear}. Only one optional holiday is allowed per year.`,
        );
      }

      // Verify that the leave date(s) are actual optional holidays
      const optionalHolidayFilter: Record<string, unknown> = {
        date: {
          $gte: dto.startDate,
          $lte: dto.endDate,
        },
        year: leaveYear,
        isMandatory: false,
      };
      if (user.organizationId) {
        optionalHolidayFilter.organizationId = new Types.ObjectId(user.organizationId);
      }
      const optionalHolidays = await this.holidayRepository.findMany(optionalHolidayFilter);

      if (optionalHolidays.length === 0) {
        throw new BadRequestException(
          `No optional holidays found for the selected date range. Please select dates that fall on optional holidays.`,
        );
      }

      // Optional: Verify that all leave dates are covered by optional holidays
      // (if the leave spans multiple days, ensure all days are optional holidays)
      const leaveDays =
        Math.floor((dto.endDate.getTime() - dto.startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;

      if (leaveDays > 1) {
        throw new BadRequestException(
          `Optional holiday leave can only be applied for a single day. Please select only one optional holiday date.`,
        );
      }

      // Skip balance check for optional holiday (no balance required)
    } else if (!isLeaveWithoutPay(filterCode) && !isWorkFromHome(filterCode)) {
      const { available, pending } = await this.leaveRepository.getLeaveBalance(
        userId,
        dto.leaveType,
      );

      if (available < dto.days) {
        throw new BadRequestException(
          `Insufficient leave balance. Available: ${available.toFixed(2)} days, Pending: ${pending.toFixed(2)} days, Requested: ${dto.days.toFixed(2)} days. You do not have enough leave balance to complete this request.`,
        );
      }
    }
    // LWP and WFH leaves skip balance check (already handled above)

    const workflowEnabled = await this.isWorkflowEnabled();

    const isHalfDay = dto.isHalfDay ?? false;
    const leaveData: Partial<LeaveRequestDocumentV2> = {
      userId,
      leaveType: new Types.ObjectId(dto.leaveType),
      startDate: dto.startDate,
      endDate: dto.endDate,
      days: dto.days,
      reason: dto.reason,
      isHalfDay,
      halfDayType: isHalfDay ? dto.halfDayType : undefined,
    };

    const leaveRequest = await this.leaveRepository.create(leaveData);
    const metadata = {
      leaveType: dto.leaveType,
      days: dto.days,
      startDate: dto.startDate.toISOString(),
      endDate: dto.endDate.toISOString(),
    };

    try {
      const moduleId = await this.getLeaveModuleId();
      let instance: ApprovalInstanceDocumentV2;

      if (this.isAdminUser(user)) {
        // Admin/SuperAdmin: auto-approve, skip approval flow
        instance = await this.workflowService.initializeAutoApprovedWorkflow({
          organizationId: organizationId,
          moduleId,
          requestId: leaveRequest._id as Types.ObjectId,
          requesterId: userId,
          approvedByUserId: userId,
          metadata,
        });
      } else {
        // Normal flow: initialize workflow (simplified if feature flag is OFF, full if ON)
        instance = await this.workflowService.initializeWorkflow({
          organizationId: organizationId,
          moduleId,
          requestId: leaveRequest._id as Types.ObjectId,
          requesterId: userId,
          useSimplifiedFlow: !workflowEnabled,
          metadata,
        });
      }

      await this.leaveRepository.updateApprovalInstance(
        leaveRequest._id as Types.ObjectId,
        instance._id as Types.ObjectId,
      );

      if (this.isAdminUser(user)) {
        await this.syncWithWorkflowResult(leaveRequest, instance);
      }

      const leaveRequestId = (leaveRequest._id as Types.ObjectId).toString();
      const updated = await this.leaveRepository.findByIdWithPopulate(leaveRequestId, [
        'approvalInstanceId',
        'userId',
        'leaveType',
      ]);

      if (!updated) {
        throw new NotFoundException('Leave request not found');
      }

      const final = updated as unknown as PopulatedLeave;

      const leaveDates = `${this.formatDateToDDMMYYYY(final.startDate)} - ${this.formatDateToDDMMYYYY(final.endDate)}`;

      try {
        const isAutoApproved = instance.isCompleted && !instance.isRejected;
        const orgCode = await this.getOrgCodeForEmail(organizationId);
        if (isAutoApproved) {
          await this.templateMailerService.sendLeaveAutoApprovedEmail(
            `${final.userId.id}`,
            leaveDates,
            final.leaveType.displayName,
          );
        } else {
          const approverIds = (instance.currentActorIds ?? []).map((id) => id.toString());
          await this.templateMailerService.sendLeaveApplyEmail(
            `${final.userId.id}`,
            leaveDates,
            final.leaveType.displayName,
            process.env.HR_EMAIL,
            final.userId.functionalManagerId ? [`${final.userId.functionalManagerId}`] : [],
            approverIds,
            orgCode,
          );
        }
      } catch (err) {
        this.logger.warn('Leave application email could not be sent');
      }

      if (!final) {
        throw new NotFoundException('Leave request not found after creation');
      }

      const responses = await this.mapToResponseWithPopulatedData([updated]);
      return responses[0]!;
    } catch (error) {
      // Rollback: delete the leave request if workflow initialization fails
      await this.leaveRepository.deleteById(leaveRequest._id as Types.ObjectId);
      throw error;
    }
  }

  private formatDateToDDMMYYYY(dateInput: string | Date): string {
    const date = new Date(dateInput);
    return date.toLocaleDateString('en-GB');
  }

  /**
   * Get leave requests with filtering and pagination
   */
  async getLeaveRequests(
    query: LeaveQueryDtoV2,
    user: UserContext,
  ): Promise<{
    data: LeaveRequestResponseDtoV2[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const isAdmin = this.isAdminUser(user);
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const organizationId = user.organizationId;

    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;

    // Build filter
    const filter: Record<string, unknown> = {};

    let allowedUserIds: Types.ObjectId[] | undefined;
    let allowedUserIdsForActorOr: Types.ObjectId[] | undefined;

    // Filter by user access:
    // - Admin: See all leaves (no userId filter unless searching)
    // - Managers/Employees: See reportees' leaves OR items pending their approval (L3 admin pool etc.)
    if (!isAdmin || query.reporteesOnly) {
      // Get only reportees (excluding self) - both functional and reporting managers
      allowedUserIds = await this.getReporteeIdsOnly(user.sub, organizationId ?? undefined);
      allowedUserIdsForActorOr = allowedUserIds;
    }

    // Handle search by user name
    if (query.search && query.search.trim()) {
      // Search for users by name (firstName, lastName, or full name)
      const matchingProfiles = await this.usersRepository.searchProfiles({
        name: query.search.trim(),
        organizationId: organizationId ?? undefined,
      });
      const matchingUserIds = matchingProfiles.map((p) => p.userId.toString());

      if (matchingUserIds.length === 0) {
        // No users found with that name
        if (allowedUserIdsForActorOr !== undefined) {
          allowedUserIdsForActorOr = [];
        } else {
          filter.userId = { $in: [] };
        }
      } else {
        // Filter to only users within jurisdiction
        const matchingUserObjectIds = matchingUserIds.map((id) => new Types.ObjectId(id));

        if (allowedUserIds !== undefined) {
          // Intersect with allowed user IDs (reportees for managers/employees)
          const allowedSet = new Set(allowedUserIds.map((id) => id.toString()));
          const filteredUserIds = matchingUserObjectIds.filter((id) =>
            allowedSet.has(id.toString()),
          );
          if (allowedUserIdsForActorOr !== undefined) {
            allowedUserIdsForActorOr = filteredUserIds;
          } else {
            filter.userId = filteredUserIds.length === 0 ? { $in: [] } : { $in: filteredUserIds };
          }
        } else {
          // Admin: can search all users
          filter.userId = { $in: matchingUserObjectIds };
        }
      }
    } else if (allowedUserIds !== undefined) {
      // No search, but access control in effect (managers/employees) - use allowedUserIdsForActorOr
      if (allowedUserIds.length === 0) {
        allowedUserIdsForActorOr = [];
      }
    }
    // Admins without search and without reporteesOnly see all leaves (no userId filter)

    // Filter by department: restrict to users in this department
    if (query.department) {
      const departmentUserIds = await this.usersRepository.findUserIdsByDepartment(
        new Types.ObjectId(query.department),
      );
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

    if (query.leaveType) {
      filter.leaveType = new Types.ObjectId(query.leaveType);
    }

    if (query.startDate) {
      filter.startDate = { $gte: query.startDate };
    }

    if (query.endDate) {
      filter.endDate = { $lte: query.endDate };
    }

    const repoOptions: Parameters<typeof this.leaveRepository.findLeaveRequests>[2] = {
      page,
      limit,
      sortBy: query.sortBy ?? 'createdAt',
      sortOrder: query.sortOrder ?? 'desc',
      populate: ['approvalInstanceId', 'userId', 'leaveType'],
      statuses:
        query.status === WorkflowQueryStatus.PENDING
          ? ['pending']
          : query.status === WorkflowQueryStatus.HISTORY
            ? [...TERMINAL_WORKFLOW_STATUSES]
            : undefined,
    };
    // L3 approvers: show reportees' leaves OR items pending current user's approval
    if (allowedUserIdsForActorOr !== undefined) {
      repoOptions.actorId = new Types.ObjectId(user.sub);
      repoOptions.allowedUserIdsForActorOr = allowedUserIdsForActorOr;
    }

    const { data, total } = await this.leaveRepository.findLeaveRequests(
      filter,
      organizationIdObj,
      repoOptions,
    );

    // Map to response with populated data
    return {
      data: await this.mapToResponseWithPopulatedData(data),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Get my leave requests (own leaves only)
   * Returns all leave requests for the authenticated user
   * Only supports pagination (page and limit)
   */
  async getMyLeaves(
    user: UserContext,
    page = 1,
    limit = 10,
  ): Promise<{
    data: LeaveRequestResponseDtoV2[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const organizationId = user.organizationId;

    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;

    // Build filter - only for the authenticated user
    const filter: Record<string, unknown> = {
      userId: new Types.ObjectId(user.sub),
    };

    // Get leave requests for the user
    const { data, total } = await this.leaveRepository.findLeaveRequests(
      filter,
      organizationIdObj,
      {
        page,
        limit,
        sortBy: 'createdAt',
        sortOrder: 'desc',
        populate: ['approvalInstanceId', 'userId', 'leaveType'],
      },
    );

    // Map to response with populated data
    return {
      data: await this.mapToResponseWithPopulatedData(data),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Perform action on a leave request (approve/reject)
   */
  async performAction(
    requestId: string,
    dto: LeaveActionDtoV2,
    user: UserContext,
  ): Promise<LeaveRequestResponseDtoV2> {
    const leaveRequest = await this.leaveRepository.findByIdWithPopulate(
      requestId,
      'approvalInstanceId',
    );

    if (!leaveRequest) {
      throw new NotFoundException('Leave request not found');
    }

    // Validate the user can act on this request
    this.validateActionAccess(leaveRequest, user);

    // ApprovalInstance is always created now (simplified or full workflow)
    if (!leaveRequest.approvalInstanceId) {
      throw new BadRequestException('Approval instance not found for this leave request');
    }

    // Use instanceId when available (like Timesheet) — avoids moduleId mismatch from frontend
    const instanceId = this.resolveApprovalInstanceId(leaveRequest.approvalInstanceId);
    const instance = await this.workflowService.performAction({
      instanceId,
      actorId: new Types.ObjectId(user.sub),
      decision: dto.decision,
      remarks: dto.remarks,
    });

    // Sync leave request with workflow result
    await this.syncWithWorkflowResult(leaveRequest, instance);

    const updated = await this.leaveRepository.findByIdWithPopulate(requestId, [
      'approvalInstanceId',
      'userId',
      'leaveType',
    ]);

    if (!updated) {
      throw new NotFoundException('Leave request not found');
    }

    const final = updated as unknown as PopulatedLeave;

    const leaveDates = `${this.formatDateToDDMMYYYY(final.startDate)} - ${this.formatDateToDDMMYYYY(final.endDate)}`;

    if (
      final.approvalInstanceId.steps?.length > 0 &&
      final.approvalInstanceId.steps[0]?.sequence === 1 &&
      final.approvalInstanceId.steps[0]?.decision === WorkflowDecision.APPROVED
    ) {
      try {
        const orgCode = await this.getOrgCodeForEmail(user.organizationId);
        await this.templateMailerService.sendL1LeaveApplyEmail(
          `${final.userId.id}`,
          final.userId.functionalManagerId ? [`${final.userId.functionalManagerId}`] : [],
          `${leaveDates}`,
          final.leaveType.displayName,
          orgCode,
        );
      } catch (err) {
        this.logger.warn('Leave L1 application email could not be sent');
      }
    } else if (final.approvalInstanceId.status === 'approved') {
      try {
        await this.templateMailerService.sendLeaveApproveEmail(
          `${final.userId.id}`,
          process.env.HR_EMAIL,
        );
      } catch (err) {
        this.logger.warn('Leave Approve email could not be sent');
      }
    } else if (final.approvalInstanceId.isRejected && updated.rejectionReason) {
      try {
        await this.templateMailerService.sendLeaveRejectedEmail(
          `${final.userId.id}`,
          `${updated.rejectionReason}`,
          process.env.HR_EMAIL,
        );
      } catch (err) {
        this.logger.warn('Leave Rejected email could not be sent');
      }
    }

    const responses = await this.mapToResponseWithPopulatedData([updated]);
    return responses[0]!;
  }

  /**
   * Pullback a leave request.
   * Only the requester can pullback, and only until the leave end date.
   * Only if the request is not approved yet.
   * Balance is restored automatically because the pending leave request is no longer counted.
   */
  async pullbackLeaveRequest(
    requestId: string,
    reason: string | undefined,
    user: UserContext,
  ): Promise<LeaveRequestResponseDtoV2> {
    const leaveRequest = await this.leaveRepository.findByIdWithPopulate(
      requestId,
      'approvalInstanceId',
    );

    if (!leaveRequest) {
      throw new NotFoundException('Leave request not found');
    }

    // Only the requester (owner) can pullback - no admin access
    const isOwner = this.extractId(leaveRequest.userId) === user.sub;
    if (!isOwner) {
      throw new ForbiddenException('Only the requester can pullback their own leave request');
    }

    // Check if pullback date has passed - can only pullback until the leave end date (inclusive)
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const endDate = new Date(leaveRequest.endDate);
    endDate.setUTCHours(0, 0, 0, 0);

    if (today > endDate) {
      throw new BadRequestException(
        `Cannot pullback leave after the leave end date (${endDate.toISOString().split('T')[0]})`,
      );
    }

    // Check status from ApprovalInstance - can only pullback if not approved
    const instance = (
      leaveRequest as LeaveRequestDocumentV2 & {
        approvalInstanceId?: ApprovalInstanceDocumentV2;
      }
    ).approvalInstanceId;

    if (instance) {
      // Check if already pulled back or cancelled
      if (
        instance.status === WorkflowStatus.PULLED_BACK ||
        instance.status === WorkflowStatus.CANCELLED
      ) {
        throw new BadRequestException('Leave request has already been cancelled/pulled back');
      }

      // Check if the request is approved (completed and not rejected)
      if (instance.isCompleted && !instance.isRejected) {
        throw new BadRequestException('Cannot pullback an approved leave request');
      }

      // Check if status is not pending
      if (!isPendingStatus(instance.status) || instance.isCompleted) {
        throw new BadRequestException('Cannot pullback a non-pending leave request');
      }
    }

    // Update rejection reason
    await this.leaveRepository.updateById(leaveRequest._id as Types.ObjectId, {
      rejectionReason: reason || 'Pulled back by requester',
    });

    // Update approval instance to pulled-back status if it exists
    if (instance && leaveRequest.approvalInstanceId) {
      const approvalInstanceIdResolved = this.resolveApprovalInstanceId(
        leaveRequest.approvalInstanceId,
      );
      await this.workflowRepository.updateInstance(approvalInstanceIdResolved, {
        status: WorkflowStatus.PULLED_BACK,
        statusLabel: WORKFLOW_STATUS_LABELS[WorkflowStatus.PULLED_BACK],
        currentActorIds: [],
        isCompleted: true,
        completedAt: new Date(),
      });
    }

    const final = await this.leaveRepository.findByIdWithPopulate(requestId, [
      'approvalInstanceId',
      'userId',
      'leaveType',
    ]);
    if (!final) {
      throw new NotFoundException('Leave request not found');
    }
    const responses = await this.mapToResponseWithPopulatedData([final]);
    return responses[0]!;
  }

  // ============================================
  // LEAVE BALANCE OPERATIONS
  // ============================================

  /**
   * Get leave balance for a user
   */
  async getLeaveBalance(
    userId: string,
    query: LeaveBalanceQueryDtoV2,
    user: UserContext,
  ): Promise<LeaveBalanceSummaryResponseDtoV2> {
    // Validate access
    if (userId !== user.sub && !this.isAdminUser(user)) {
      // Check if the user is a manager of the target
      const isManager = await this.isManagerOf(user.sub, userId, user.organizationId ?? undefined);
      if (!isManager) {
        throw new ForbiddenException('You can only view balance of yourself or your reportees');
      }
    }

    // When year is not provided, compute all-time balance (match V1 behavior). When provided, filter by that year.
    const year = query.year;
    const balances: LeaveBalanceResponseDtoV2[] = [];

    if (query.leaveType) {
      // Specific leave type requested
      const { credited, used, pending, available } = await this.leaveRepository.getLeaveBalance(
        userId,
        query.leaveType,
        year,
      );

      // Get leave type name from master config
      const leaveTypeConfig = await this.masterConfigService.findById(query.leaveType);
      const leaveTypeName = leaveTypeConfig?.displayName || 'Unknown Leave Type';
      const leaveTypeCode = leaveTypeConfig?.filterCode || '';

      balances.push({
        leaveType: query.leaveType,
        leaveTypeName,
        leaveTypeCode,
        credited,
        used,
        pending,
        available,
        year,
      });
    } else {
      // Fetch all active leave types from Master Config (category code: 'leave_type')
      const allLeaveTypes = await this.masterConfigService.findByCategoryCode(
        'leave_type',
        user.organizationId ?? undefined,
        true, // activeOnly
      );

      // For each leave type, calculate balance (default to 0 if no credits)
      const balancePromises = allLeaveTypes.map(async (leaveType) => {
        const leaveTypeId = (leaveType._id as Types.ObjectId).toString();

        const { credited, used, pending, available } = await this.leaveRepository.getLeaveBalance(
          userId,
          leaveTypeId,
          year,
        );

        return {
          leaveType: leaveTypeId,
          leaveTypeName: leaveType.displayName,
          leaveTypeCode: leaveType.filterCode || '',
          credited,
          used,
          pending,
          available,
          year,
        };
      });

      const resolvedBalances = await Promise.all(balancePromises);
      balances.push(...resolvedBalances);
    }

    return {
      userId,
      year,
      balances,
    };
  }

  /**
   * Leave balance report: paginated list of active employees with leave balances.
   * Admin only. Only active employees; data: fullName, employeeId, workEmail, departmentName,
   * leaveBalances (label + value), pendingRequests count, totalBalance.
   */
  async getLeaveBalanceReport(
    query: LeaveBalanceReportQueryDtoV2,
    _user: UserContext,
  ): Promise<LeaveBalanceReportResponseDtoV2> {
    const year = query.year ?? new Date().getUTCFullYear();
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const { users, total } = await this.usersRepository.findAllUsersForReport(
      _user.organizationId ?? undefined,
      {
        statuses: 'active',
        page,
        limit,
        search: query.search?.trim() || undefined,
        sortBy: 'name',
        department: query.department?.trim() || undefined,
      },
    );

    if (users.length === 0) {
      return {
        data: [],
        total: 0,
        page,
        limit,
        totalPages: 0,
        year,
      };
    }

    const userIds = users.map((u) => (u as { _id: Types.ObjectId })._id.toString());
    const profiles = await this.usersRepository.findProfilesByUserIds(userIds);
    const profileByUserId = new Map<string | Types.ObjectId, (typeof profiles)[0]>();
    for (const p of profiles) {
      const uid =
        p.userId instanceof Types.ObjectId ? p.userId.toString() : (p.userId as unknown as string);
      profileByUserId.set(uid, p);
    }

    const departmentIds = [
      ...new Set(users.map((u) => u.department).filter(Boolean)),
    ] as Types.ObjectId[];
    const departmentNames = new Map<string, string>();
    for (const deptId of departmentIds) {
      const config = await this.masterConfigService.findById(deptId);
      departmentNames.set(deptId.toString(), config?.displayName ?? '');
    }

    const allLeaveTypes = await this.masterConfigService.findByCategoryCode(
      'leave_type',
      _user.organizationId ?? undefined,
      true,
    );

    const data: LeaveBalanceReportItemDtoV2[] = [];

    for (const u of users) {
      const uid = (u as { _id: Types.ObjectId })._id.toString();
      const profile = profileByUserId.get(uid);
      const fullName = profile ? computeFullName(profile) : '';
      const employeeId = profile?.employeeId ?? '';
      const workEmail = u.workEmail ?? '';
      const deptId = u.department;
      const departmentName = deptId ? (departmentNames.get(deptId.toString()) ?? '') : '';

      const leaveBalances: { label: string; value: number }[] = [];
      let totalBalance = 0;

      // Use all-time balance (pass undefined for year) so report shows overall credited - used, not just current year
      for (const lt of allLeaveTypes) {
        const leaveTypeId = (lt._id as Types.ObjectId).toString();
        const { available } = await this.leaveRepository.getLeaveBalance(
          uid,
          leaveTypeId,
          undefined,
        );
        const value = Math.max(0, available);
        leaveBalances.push({ label: lt.displayName ?? '', value });
        totalBalance += value;
      }

      const pendingRequests = await this.leaveRepository.getPendingRequestCount(uid, undefined);

      data.push({
        fullName,
        employeeId,
        workEmail,
        departmentName,
        leaveBalances,
        pendingRequests,
        totalBalance,
      });
    }

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      data,
      total,
      page,
      limit,
      totalPages,
      year,
    };
  }

  /** Max rows for CSV export. */
  private static readonly LEAVE_BALANCE_REPORT_CSV_MAX_ROWS = 10000;

  /**
   * Build CSV for leave balance report download (all active employees, no pagination).
   * Admin only.
   */
  async getLeaveBalanceReportCsv(
    query: { year?: number; search?: string; department?: string },
    user: UserContext,
  ): Promise<string> {
    if (!this.isAdminUser(user)) {
      throw new ForbiddenException('Only admins can download the leave balance report');
    }

    const year = query.year ?? new Date().getUTCFullYear();

    const { users } = await this.usersRepository.findAllUsersForReport(
      user.organizationId ?? undefined,
      {
        statuses: 'active',
        page: 1,
        limit: LeaveServiceV2.LEAVE_BALANCE_REPORT_CSV_MAX_ROWS,
        search: query.search?.trim() || undefined,
        sortBy: 'name',
        department: query.department?.trim() || undefined,
      },
    );

    if (users.length === 0) {
      return this.buildLeaveBalanceReportCsvRows([], year);
    }

    const userIds = users.map((u) => (u as { _id: Types.ObjectId })._id.toString());
    const profiles = await this.usersRepository.findProfilesByUserIds(userIds);
    const profileByUserId = new Map<string, (typeof profiles)[0]>();
    for (const p of profiles) {
      const uid =
        p.userId instanceof Types.ObjectId ? p.userId.toString() : (p.userId as unknown as string);
      profileByUserId.set(uid, p);
    }

    const departmentIds = [
      ...new Set(users.map((u) => u.department).filter(Boolean)),
    ] as Types.ObjectId[];
    const departmentNames = new Map<string, string>();
    for (const deptId of departmentIds) {
      const config = await this.masterConfigService.findById(deptId);
      departmentNames.set(deptId.toString(), config?.displayName ?? '');
    }

    const allLeaveTypes = await this.masterConfigService.findByCategoryCode(
      'leave_type',
      user.organizationId ?? undefined,
      true,
    );

    const data: LeaveBalanceReportItemDtoV2[] = [];

    for (const u of users) {
      const uid = (u as { _id: Types.ObjectId })._id.toString();
      const profile = profileByUserId.get(uid);
      const fullName = profile ? computeFullName(profile) : '';
      const employeeId = profile?.employeeId ?? '';
      const workEmail = u.workEmail ?? '';
      const deptId = u.department;
      const departmentName = deptId ? (departmentNames.get(deptId.toString()) ?? '') : '';

      const leaveBalances: { label: string; value: number }[] = [];
      let totalBalance = 0;

      // Use all-time balance (pass undefined for year) so CSV shows overall values
      for (const lt of allLeaveTypes) {
        const leaveTypeId = (lt._id as Types.ObjectId).toString();
        const { available } = await this.leaveRepository.getLeaveBalance(
          uid,
          leaveTypeId,
          undefined,
        );
        const value = Math.max(0, available);
        leaveBalances.push({ label: lt.displayName ?? '', value });
        totalBalance += value;
      }

      const pendingRequests = await this.leaveRepository.getPendingRequestCount(uid, undefined);

      data.push({
        fullName,
        employeeId,
        workEmail,
        departmentName,
        leaveBalances,
        pendingRequests,
        totalBalance,
      });
    }

    return this.buildLeaveBalanceReportCsvRows(data, year);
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

  private buildLeaveBalanceReportCsvRows(
    rows: LeaveBalanceReportItemDtoV2[],
    _year: number,
  ): string {
    const escape = (v: string | number | undefined | null): string => {
      if (v === undefined || v === null) return '';
      const s = String(v);
      if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const reportGeneratedAtIst = this.formatUtcToIstDateTime(new Date());

    const headers = [
      'Full Name',
      'Employee ID',
      'Work Email',
      'Department Name',
      ...(rows[0]?.leaveBalances.map((b) => b.label) ?? []),
      'Pending Requests',
      'Total Balance',
      'Report Generated At (IST)',
    ];
    const headerLine = headers.map(escape).join(',');

    if (rows.length === 0) {
      return headerLine + '\n';
    }

    const lines = rows.map((row) => {
      const leaveValues = row.leaveBalances.map((b) => escape(b.value));
      return [
        escape(row.fullName),
        escape(row.employeeId),
        escape(row.workEmail),
        escape(row.departmentName),
        ...leaveValues,
        escape(row.pendingRequests),
        escape(row.totalBalance),
        escape(reportGeneratedAtIst),
      ].join(',');
    });

    return [headerLine, ...lines].join('\n');
  }

  /**
   * Credit leave to one or more users (admin only).
   * Uses month and year from payload to indicate for which period the balance was credited.
   */
  async creditLeave(
    dto: CreditLeaveDtoV2,
    user: UserContext,
  ): Promise<{
    credited: number;
    count: number;
    results: { userId: string; newBalance: number }[];
  }> {
    if (!this.isAdminUser(user)) {
      throw new ForbiddenException('Only admins can credit leave');
    }

    const createdBy = new Types.ObjectId(user.sub);
    const leaveTypeId = new Types.ObjectId(dto.leaveType);
    const results: { userId: string; newBalance: number }[] = [];

    for (const userId of dto.userIds) {
      await this.leaveRepository.createTransaction(
        {
          userId: new Types.ObjectId(userId),
          leaveType: leaveTypeId,
          days: dto.credited,
          reason: dto.reason,
          month: dto.month,
          year: dto.year,
          creditedOn: dto.creditedOn,
          createdBy,
        },
        LeaveTransactionType.CREDIT,
      );

      const { available } = await this.leaveRepository.getLeaveBalance(userId, dto.leaveType);
      results.push({ userId, newBalance: available });
    }

    return {
      credited: dto.credited,
      count: dto.userIds.length,
      results,
    };
  }

  /**
   * Create a leave transaction (credit or debit) from unified payload.
   * Uses same schema/table; transactionType determines whether credit or debit logic is called.
   */
  async createLeaveTransaction(
    dto: LeaveTransactionDtoV2,
    user: UserContext,
  ): Promise<{
    transactionType: LeaveTransactionType;
    amount: number;
    count: number;
    results: { userId: string; newBalance: number }[];
  }> {
    if (dto.transactionType === LeaveTransactionType.CREDIT) {
      const creditDto: CreditLeaveDtoV2 = {
        userIds: dto.userIds,
        leaveType: dto.leaveType,
        credited: dto.days,
        creditedOn: dto.transactionOn,
        month: dto.month,
        year: dto.year,
        reason: dto.reason,
      };
      const result = await this.creditLeave(creditDto, user);
      return {
        transactionType: LeaveTransactionType.CREDIT,
        amount: result.credited,
        count: result.count,
        results: result.results,
      };
    }
    const debitDto: DebitLeaveDtoV2 = {
      userIds: dto.userIds,
      leaveType: dto.leaveType,
      debited: dto.days,
      debitedOn: dto.transactionOn,
      month: dto.month,
      year: dto.year,
      reason: dto.reason,
    };
    const result = await this.createDebit(debitDto, user);
    return {
      transactionType: LeaveTransactionType.DEBIT,
      amount: result.debited,
      count: result.count,
      results: result.results,
    };
  }

  // ============================================
  // PRIVATE HELPER METHODS
  // ============================================

  /**
   * Extract ID string from ObjectId or populated object
   * Handles both ObjectId instances and populated documents (with _id or id property)
   * This is the standard way to extract IDs throughout the service
   */
  private extractId(value: Types.ObjectId | unknown): string {
    if (value == null) return '';
    if (value instanceof Types.ObjectId) {
      return value.toString();
    }
    if (typeof value === 'object') {
      // Populated document with _id (Mongoose document)
      if ('_id' in value && value._id instanceof Types.ObjectId) {
        return value._id.toString();
      }
      // Aggregation result with string _id
      if ('_id' in value && typeof (value as Record<string, unknown>)._id === 'string') {
        return (value as Record<string, unknown>)._id as string;
      }
      // Transformed document with id (from toJSON/toObject transform)
      if ('id' in value && typeof value.id === 'string') {
        return value.id;
      }
    }
    const str = String(value);
    return Types.ObjectId.isValid(str) ? str : '';
  }

  /**
   * Check if workflow is enabled via feature flag
   */
  private async isWorkflowEnabled(): Promise<boolean> {
    return this.featureFlagsService.isEnabled(WorkflowFeatureFlags.LEAVE_WORKFLOW);
  }

  /**
   * Check if user is admin or super admin
   */
  private isAdminUser(user?: UserContext): boolean {
    if (!user) return false;
    return user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN;
  }

  /**
   * Validate date range
   */
  private validateDateRange(startDate: Date, endDate: Date): void {
    if (startDate > endDate) {
      throw new BadRequestException('Start date cannot be after end date');
    }

    // Allow past dates for backdated leaves (configurable)
    // const today = new Date();
    // today.setUTCHours(0, 0, 0, 0);
    // if (startDate < today) {
    //   throw new BadRequestException('Start date cannot be in the past');
    // }
  }

  /**
   * Validate user has read access to leave request
   */
  /**
   * Validate user can perform action on leave request
   */
  private validateActionAccess(leaveRequest: LeaveRequestDocumentV2, user: UserContext): void {
    if (this.isAdminUser(user)) {
      return; // Admin can act on any request
    }

    // Check if user is the current actor from ApprovalInstance
    const instance = (
      leaveRequest as LeaveRequestDocumentV2 & {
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
   * Get only reportee IDs (excluding self)
   * Used for managers and employees to see only their reportees' leaves
   * @param organizationId - When set (e.g. for Admin), restrict to reportees in this organization
   */
  private async getReporteeIdsOnly(
    userId: string,
    organizationId?: string,
  ): Promise<Types.ObjectId[]> {
    return this.usersRepository.findReporteeObjectIds(userId, {
      organizationId,
    });
  }

  /**
   * Check if user is a manager of another user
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
   * Sync leave request with workflow result.
   * Ensures approvalInstanceId is set and persists rejectionReason when rejected.
   */
  private async syncWithWorkflowResult(
    leaveRequest: LeaveRequestDocumentV2,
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

    const update: Record<string, unknown> = {
      rejectionReason: instance.isRejected ? rejectionReason : null,
    };
    if (!leaveRequest.approvalInstanceId) {
      update.approvalInstanceId = instanceId;
    }

    await this.leaveRepository.updateById(leaveRequest._id as Types.ObjectId, {
      $set: update,
    });
  }

  /**
   * Resolve Leave workflow moduleId from PermissionV2 (backend context).
   */
  private async getLeaveModuleId(): Promise<Types.ObjectId> {
    const permission = await this.permissionRepository.findByCode('LEAVE_APPROVALS');
    if (!permission?._id) {
      throw new NotFoundException(
        'APPLY_LEAVE permission not found. Ensure workflow definitions are configured.',
      );
    }
    return permission._id as Types.ObjectId;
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
   * Extract a valid user id string from a populated ref (ObjectId or plain object with _id/id).
   * Returns null if value is not a valid id (avoids passing "[object Object]" to repository).
   */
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
      if (typeof o.id === 'string' && Types.ObjectId.isValid(o.id)) return o.id;
    }
    return null;
  }

  /**
   * Build a map of userId -> profile for resolving full names (User has no firstName/lastName; they live in UserProfile).
   */
  private async getProfileMapForUserIds(
    userIds: string[],
  ): Promise<Map<string, UserProfileDocumentV2>> {
    const validIds = userIds.filter((id) => typeof id === 'string' && Types.ObjectId.isValid(id));
    if (validIds.length === 0) return new Map();
    const profiles = await this.usersRepository.findProfilesByUserIds(validIds);
    const map = new Map<string, UserProfileDocumentV2>();
    profiles.forEach((p) => map.set(p.userId.toString(), p));
    return map;
  }

  /**
   * Map leave requests to response DTOs with populated user and leave type data
   * Batch fetches user profiles and master configs for efficiency
   */
  private async mapToResponseWithPopulatedData(
    docs: LeaveRequestDocumentV2[],
  ): Promise<LeaveRequestResponseDtoV2[]> {
    if (docs.length === 0) {
      return [];
    }

    // Collect all unique user IDs, leave type IDs, and manager IDs (for reporting/functional manager names)
    const userIds = new Set<string>();
    const leaveTypeIds = new Set<string>();
    const approvedByUserIds = new Set<string>();
    const currentActorUserIds = new Set<string>();
    const managerUserIds = new Set<string>();

    docs.forEach((doc) => {
      // Extract userId using standard helper
      userIds.add(this.extractId(doc.userId));

      // Collect reporting and functional manager IDs from populated userId (user document)
      const userDoc = doc.userId as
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
          managerUserIds.add(userDoc.reportingManagerId.toString());
        }
        if (
          userDoc.functionalManagerId &&
          Types.ObjectId.isValid(userDoc.functionalManagerId.toString())
        ) {
          managerUserIds.add(userDoc.functionalManagerId.toString());
        }
      }

      // Get approvedBy and currentActorIds from ApprovalInstance
      const approvalInstance = (
        doc as LeaveRequestDocumentV2 & {
          approvalInstanceId?: ApprovalInstanceDocumentV2;
        }
      ).approvalInstanceId;

      if (approvalInstance && typeof approvalInstance === 'object') {
        if (approvalInstance.currentActorIds) {
          for (const actorId of approvalInstance.currentActorIds) {
            currentActorUserIds.add(actorId.toString());
          }
        }
        if (approvalInstance.isCompleted && !approvalInstance.isRejected) {
          const completedStep = approvalInstance.steps?.find(
            (step: ApprovalStepV2) => step.decision === WorkflowDecision.APPROVED && step.decidedAt,
          );
          if (completedStep?.actorId) {
            approvedByUserIds.add(completedStep.actorId.toString());
          }
        }
      }

      // Extract leaveType using standard helper
      leaveTypeIds.add(this.extractId(doc.leaveType));
    });

    // Batch fetch user profiles and master configs (filter to valid ObjectIds)
    const leaveTypeIdsArray = Array.from(leaveTypeIds).filter(
      (id) => id && Types.ObjectId.isValid(id),
    );
    const validUserIds = Array.from(userIds).filter((id) => id && Types.ObjectId.isValid(id));
    const managerIdsArray = Array.from(managerUserIds).filter(
      (id) => id && Types.ObjectId.isValid(id),
    );
    const [
      userProfiles,
      leaveTypeConfigs,
      approvedByProfiles,
      currentActorProfiles,
      departmentMap,
      managerProfiles,
    ] = await Promise.all([
      this.usersRepository.findProfilesByUserIds(validUserIds),
      Promise.all(leaveTypeIdsArray.map((id) => this.masterConfigService.findById(id))),
      approvedByUserIds.size > 0
        ? this.usersRepository.findProfilesByUserIds(Array.from(approvedByUserIds))
        : Promise.resolve([]),
      currentActorUserIds.size > 0
        ? this.usersRepository.findProfilesByUserIds(Array.from(currentActorUserIds))
        : Promise.resolve([]),
      this.usersRepository.findDepartmentAndDesignationByUserIds(validUserIds),
      managerIdsArray.length > 0
        ? this.usersRepository.findProfilesByUserIds(managerIdsArray)
        : Promise.resolve([]),
    ]);

    // Create maps for quick lookup
    const userProfileMap = new Map<string, { fullName: string; employeeId?: string }>();
    userProfiles.forEach((profile) => {
      const userId = profile.userId.toString();
      const firstName = profile.firstName ?? '';
      const lastName = profile.lastName ?? '';
      const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || '';
      userProfileMap.set(userId, { fullName, employeeId: profile.employeeId });
    });

    const approvedByProfileMap = new Map<string, string>();
    approvedByProfiles.forEach((profile) => {
      const userId = profile.userId.toString();
      const firstName = profile.firstName ?? '';
      const lastName = profile.lastName ?? '';
      const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || '';
      approvedByProfileMap.set(userId, fullName);
    });

    const currentActorProfileMap = new Map<string, string>();
    currentActorProfiles.forEach((profile) => {
      const userId = profile.userId.toString();
      const firstName = profile.firstName ?? '';
      const lastName = profile.lastName ?? '';
      const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || '';
      currentActorProfileMap.set(userId, fullName);
    });

    const managerProfileMap = new Map<string, string>();
    managerProfiles.forEach((profile) => {
      const userId = profile.userId.toString();
      const firstName = profile.firstName ?? '';
      const lastName = profile.lastName ?? '';
      const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || '';
      managerProfileMap.set(userId, fullName);
    });

    const leaveTypeMap = new Map<string, string>();
    leaveTypeConfigs.forEach((config, index) => {
      if (config) {
        // Map using the ID from the array we fetched with
        const configId = leaveTypeIdsArray[index];
        if (configId && config.displayName) {
          leaveTypeMap.set(configId, config.displayName);
        }
      }
    });

    // Map each document to response
    return docs.map((doc) => {
      const response = this.mapToResponse(doc);

      // Add user details (full name from profile; fallback to workEmail from populated userId)
      const userProfile = userProfileMap.get(response.userId);
      const workEmailFromDoc =
        doc.userId &&
        typeof doc.userId === 'object' &&
        'workEmail' in doc.userId &&
        typeof (doc.userId as { workEmail?: string }).workEmail === 'string'
          ? (doc.userId as { workEmail: string }).workEmail
          : undefined;
      const fullName = userProfile?.fullName?.trim();
      response.userName = fullName || workEmailFromDoc || '';
      if (userProfile?.employeeId != null) {
        response.employeeId = userProfile.employeeId;
      }

      // Add leave type name
      const leaveTypeName = leaveTypeMap.get(response.leaveType);
      if (leaveTypeName) {
        response.leaveTypeName = leaveTypeName;
      }

      // Add approved by user name
      if (response.approvedBy) {
        const approvedByName = approvedByProfileMap.get(response.approvedBy);
        if (approvedByName) {
          response.approvedByName = approvedByName;
        }
      }

      // Set department and departmentName from user when not on leave doc
      const userDept = departmentMap.get(response.userId);
      if (userDept) {
        if (userDept.department) {
          response.departmentName = userDept.department;
        }
        if (!response.department && userDept.departmentId) {
          response.department = userDept.departmentId;
        }
      }

      // Set reporting and functional manager id/name from populated userId
      const userDoc = doc.userId as
        | {
            reportingManagerId?: Types.ObjectId;
            functionalManagerId?: Types.ObjectId;
          }
        | undefined;
      if (userDoc && typeof userDoc === 'object') {
        if (userDoc.reportingManagerId) {
          const rmId = userDoc.reportingManagerId.toString();
          response.reportingManagerId = rmId;
          response.reportingManagerName = managerProfileMap.get(rmId) ?? undefined;
        }
        if (userDoc.functionalManagerId) {
          const fmId = userDoc.functionalManagerId.toString();
          response.functionalManagerId = fmId;
          response.functionalManagerName = managerProfileMap.get(fmId) ?? undefined;
        }
      }

      return response;
    });
  }

  /**
   * Map leave request document to response DTO
   * Gets status and actor info from populated ApprovalInstance
   */
  private mapToResponse(doc: LeaveRequestDocumentV2): LeaveRequestResponseDtoV2 {
    // Get ApprovalInstance data if populated
    const approvalInstance = (
      doc as LeaveRequestDocumentV2 & {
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

    const createdAt = (doc as unknown as { createdAt: Date }).createdAt;
    const base: LeaveRequestResponseDtoV2 = {
      id: (doc._id as Types.ObjectId).toString(),
      userId: this.extractId(doc.userId),
      leaveType: this.extractId(doc.leaveType),
      startDate: doc.startDate,
      endDate: doc.endDate,
      days: doc.days,
      reason: doc.reason,
      status,
      statusLabel,
      currentActorIds,
      currentActorName,
      approvedBy,
      approvedDate,
      rejectionReason: doc.rejectionReason,
      department: doc.department ? this.extractId(doc.department) : undefined,
      appliedDate: createdAt,
      createdAt,
      updatedAt: (doc as unknown as { updatedAt: Date }).updatedAt,
    };
    // Only include isHalfDay and halfDayType when it is a half-day leave; omit when false
    if (doc.isHalfDay) {
      base.isHalfDay = true;
      base.halfDayType = doc.halfDayType;
    }
    return base as LeaveRequestResponseDtoV2;
  }

  /**
   * Get all leave transactions (both credits and debits) with populated data.
   * Filter by userName: resolved from user profile (firstName/lastName).
   */
  async getLeaveTransactions(
    _user: UserContext,
    page: number = 1,
    limit: number = 10,
    filters?: {
      userName?: string;
      leaveType?: string;
      year?: number;
      month?: number;
    },
  ): Promise<{
    data: TransactionData[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    let filterUserIds: string[] | undefined;

    if (filters?.userName?.trim()) {
      const profiles = await this.usersRepository.searchProfiles({
        name: filters.userName.trim(),
        organizationId: _user?.organizationId ?? undefined,
      });
      const ids = profiles.map((p) => p.userId.toString()).filter(Boolean);
      filterUserIds = ids.length ? ids : [];
    }

    const transactions = await this.leaveRepository.findAllTransactions(_user.organizationId, {
      userIds: filterUserIds,
      leaveType: filters?.leaveType,
      year: filters?.year,
      month: filters?.month,
      populate: true,
    });

    // Collect user ids for profile lookup (fullName is from UserProfile, not User)
    type PopulatedTransaction = {
      _id: Types.ObjectId;
      userId?: { _id?: Types.ObjectId; workEmail?: string } | Types.ObjectId;
      createdBy?: { _id?: Types.ObjectId; workEmail?: string } | Types.ObjectId;
      leaveType?: { displayName?: string; filterCode?: string };
      [key: string]: unknown;
    };
    const userIds = new Set<string>();
    transactions.forEach((doc) => {
      const uid = this.extractUserIdFromRef(doc.userId);
      if (uid) userIds.add(uid);
      const cid = this.extractUserIdFromRef(doc.createdBy);
      if (cid) userIds.add(cid);
    });
    const profileMap = await this.getProfileMapForUserIds(Array.from(userIds));

    const formattedData: TransactionData[] = transactions.map((doc: PopulatedTransaction) => {
      const userIdStr = this.extractUserIdFromRef(doc.userId);
      const createdByIdStr = this.extractUserIdFromRef(doc.createdBy);
      const userEmail =
        typeof doc.userId === 'object' && doc.userId !== null && 'workEmail' in doc.userId
          ? (doc.userId as { workEmail?: string }).workEmail
          : undefined;
      const createdByEmail =
        typeof doc.createdBy === 'object' && doc.createdBy !== null && 'workEmail' in doc.createdBy
          ? (doc.createdBy as { workEmail?: string }).workEmail
          : undefined;
      const fullName =
        (userIdStr ? computeFullName(profileMap.get(userIdStr)) : '') || userEmail || 'Unknown';
      const createdByDisplay = createdByIdStr
        ? computeFullName(profileMap.get(createdByIdStr)) || createdByEmail || null
        : null;
      return {
        id: doc._id,
        type: doc.type as LeaveTransactionType,
        fullName,
        userName: fullName,
        leaveTypeName: doc.leaveType?.displayName || 'Unknown',
        leaveTypeCode: doc.leaveType?.filterCode,
        days: doc.days as number,
        month: doc.month as number,
        year: doc.year as number,
        notes: doc.notes as string | undefined,
        createdAt: doc.createdAt as Date,
        createdBy: createdByDisplay ?? undefined,
      };
    });

    // Apply pagination
    const total = formattedData.length;
    const totalPages = Math.ceil(total / limit);
    const start = (page - 1) * limit;
    const end = start + limit;
    const paginatedData = formattedData.slice(start, end);

    return {
      data: paginatedData,
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Get leave credits (transactions with type = credit)
   */
  async getLeaveCredits(
    page: number = 1,
    limit: number = 10,
    filters?: {
      userId?: string;
      leaveType?: string;
      year?: number;
      month?: number;
    },
    user?: UserContext,
  ): Promise<{
    data: TransactionData[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const filterUserId = filters?.userId;

    // Verify access
    if (filterUserId) {
      if (!this.isAdminUser(user) && user?.sub !== filterUserId) {
        throw new ForbiddenException('You can only view your own credits');
      }
    }

    const targetUserId = filterUserId || user?.sub;
    if (!targetUserId) {
      throw new ForbiddenException('User ID is required');
    }

    const credits = await this.leaveRepository.findTransactions(
      targetUserId,
      LeaveTransactionType.CREDIT,
      {
        leaveType: filters?.leaveType,
        year: filters?.year,
        month: filters?.month,
        populate: true,
      },
    );

    type PopulatedCredit = {
      _id: Types.ObjectId;
      userId?: { _id?: Types.ObjectId; workEmail?: string } | Types.ObjectId;
      createdBy?: { _id?: Types.ObjectId; workEmail?: string } | Types.ObjectId;
      leaveType?: { displayName?: string; filterCode?: string };
      [key: string]: unknown;
    };
    const creditUserIds = new Set<string>();
    credits.forEach((t) => {
      const doc = t.toObject() as PopulatedCredit;
      const uid = this.extractUserIdFromRef(doc.userId);
      if (uid) creditUserIds.add(uid);
      const cid = this.extractUserIdFromRef(doc.createdBy);
      if (cid) creditUserIds.add(cid);
    });
    const creditProfileMap = await this.getProfileMapForUserIds(Array.from(creditUserIds));

    const formattedData: TransactionData[] = credits.map((transaction) => {
      const doc = transaction.toObject() as PopulatedCredit;
      const userIdStr = this.extractUserIdFromRef(doc.userId);
      const createdByIdStr = this.extractUserIdFromRef(doc.createdBy);
      const userEmail =
        typeof doc.userId === 'object' && doc.userId !== null && 'workEmail' in doc.userId
          ? (doc.userId as { workEmail?: string }).workEmail
          : undefined;
      const createdByEmail =
        typeof doc.createdBy === 'object' && doc.createdBy !== null && 'workEmail' in doc.createdBy
          ? (doc.createdBy as { workEmail?: string }).workEmail
          : undefined;
      const fullName =
        (userIdStr ? computeFullName(creditProfileMap.get(userIdStr)) : '') ||
        userEmail ||
        'Unknown';
      const createdByDisplay = createdByIdStr
        ? computeFullName(creditProfileMap.get(createdByIdStr)) || createdByEmail || null
        : null;
      return {
        id: doc._id,
        type: doc.type as LeaveTransactionType,
        fullName,
        userName: fullName,
        leaveTypeName: doc.leaveType?.displayName || 'Unknown',
        leaveTypeCode: doc.leaveType?.filterCode,
        days: doc.days as number,
        month: doc.month as number,
        year: doc.year as number,
        notes: doc.notes as string | undefined,
        createdAt: doc.createdAt as Date,
        createdBy: createdByDisplay ?? undefined,
      };
    });

    // Apply pagination
    const total = formattedData.length;
    const totalPages = Math.ceil(total / limit);
    const start = (page - 1) * limit;
    const end = start + limit;
    const paginatedData = formattedData.slice(start, end);

    return {
      data: paginatedData,
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Get leave debits (transactions with type = debit)
   */
  async getLeaveDebits(
    page: number = 1,
    limit: number = 10,
    filters?: {
      userId?: string;
      leaveType?: string;
      year?: number;
      month?: number;
    },
    user?: UserContext,
  ): Promise<{
    data: TransactionData[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    // Verify access
    const filterUserId = filters?.userId;
    if (filterUserId) {
      if (!this.isAdminUser(user) && user?.sub !== filterUserId) {
        throw new ForbiddenException('You can only view your own debits');
      }
    }

    const targetUserId = filterUserId || user?.sub;
    if (!targetUserId) {
      throw new ForbiddenException('User ID is required');
    }

    const debits = await this.leaveRepository.findTransactions(
      targetUserId,
      LeaveTransactionType.DEBIT,
      {
        leaveType: filters?.leaveType,
        year: filters?.year,
        month: filters?.month,
        populate: true,
      },
    );

    type PopulatedDebit = {
      _id: Types.ObjectId;
      userId?: { _id?: Types.ObjectId; workEmail?: string } | Types.ObjectId;
      createdBy?: { _id?: Types.ObjectId; workEmail?: string } | Types.ObjectId;
      leaveType?: { displayName?: string; filterCode?: string };
      [key: string]: unknown;
    };
    const debitUserIds = new Set<string>();
    debits.forEach((t) => {
      const doc = t.toObject() as PopulatedDebit;
      const uid = this.extractUserIdFromRef(doc.userId);
      if (uid) debitUserIds.add(uid);
      const cid = this.extractUserIdFromRef(doc.createdBy);
      if (cid) debitUserIds.add(cid);
    });
    const debitProfileMap = await this.getProfileMapForUserIds(Array.from(debitUserIds));

    const formattedData: TransactionData[] = debits.map((transaction) => {
      const doc = transaction.toObject() as PopulatedDebit;
      const userIdStr = this.extractUserIdFromRef(doc.userId);
      const createdByIdStr = this.extractUserIdFromRef(doc.createdBy);
      const userEmail =
        typeof doc.userId === 'object' && doc.userId !== null && 'workEmail' in doc.userId
          ? (doc.userId as { workEmail?: string }).workEmail
          : undefined;
      const createdByEmail =
        typeof doc.createdBy === 'object' && doc.createdBy !== null && 'workEmail' in doc.createdBy
          ? (doc.createdBy as { workEmail?: string }).workEmail
          : undefined;
      const fullName =
        (userIdStr ? computeFullName(debitProfileMap.get(userIdStr)) : '') ||
        userEmail ||
        'Unknown';
      const createdByDisplay = createdByIdStr
        ? computeFullName(debitProfileMap.get(createdByIdStr)) || createdByEmail || null
        : null;
      return {
        id: doc._id,
        type: doc.type as LeaveTransactionType,
        fullName,
        userName: fullName,
        leaveTypeName: doc.leaveType?.displayName || 'Unknown',
        leaveTypeCode: doc.leaveType?.filterCode,
        days: doc.days as number,
        month: doc.month as number,
        year: doc.year as number,
        notes: doc.notes as string | undefined,
        createdAt: doc.createdAt as Date,
        createdBy: createdByDisplay ?? undefined,
      };
    });

    // Apply pagination
    const total = formattedData.length;
    const totalPages = Math.ceil(total / limit);
    const start = (page - 1) * limit;
    const end = start + limit;
    const paginatedData = formattedData.slice(start, end);

    return {
      data: paginatedData,
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Debit leave from one or more users (Admin only).
   * Uses month and year from payload to indicate for which period the balance was debited.
   */
  async createDebit(
    dto: DebitLeaveDtoV2,
    user: UserContext,
  ): Promise<{
    debited: number;
    count: number;
    results: { userId: string; newBalance: number }[];
  }> {
    if (!this.isAdminUser(user)) {
      throw new ForbiddenException('Only admins can manually debit leave');
    }

    const createdBy = new Types.ObjectId(user.sub);
    const leaveTypeId = new Types.ObjectId(dto.leaveType);
    const results: { userId: string; newBalance: number }[] = [];

    for (const userId of dto.userIds) {
      await this.leaveRepository.createTransaction(
        {
          userId: new Types.ObjectId(userId),
          leaveType: leaveTypeId,
          days: dto.debited,
          reason: dto.reason,
          month: dto.month,
          year: dto.year,
          debitedOn: dto.debitedOn,
          createdBy,
        },
        LeaveTransactionType.DEBIT,
      );

      const { available } = await this.leaveRepository.getLeaveBalance(userId, dto.leaveType);
      results.push({ userId, newBalance: available });
    }

    return {
      debited: dto.debited,
      count: dto.userIds.length,
      results,
    };
  }
}
