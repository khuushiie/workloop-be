import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { TimesheetRepositoryV2 } from './timesheet.repository.v2';
import { TimesheetDocumentV2, TimesheetTaskV2, TimesheetV2 } from './schemas';
import {
  CreateTimesheetDtoV2,
  TimesheetActionDtoV2,
  TimesheetListResponseDtoV2,
  TimesheetQueryDtoV2,
  TimesheetResponseDtoV2,
  TimesheetStatsResponseDtoV2,
  TimesheetTaskDtoV2,
  UpdateTimesheetDtoV2,
} from './dto';
import {
  isPendingStatus,
  WORKFLOW_STATUS_LABELS,
  WorkflowDecision,
  WorkflowFeatureFlags,
  WorkflowStatus,
} from '../common/constants';
import {
  TIMESHEET_DRAFT,
  TimesheetQueryStatus,
  TimesheetStatusCode,
} from '../common/constants/timesheet.constants';
import { UsersServiceV2 } from '../users/users.service.v2';
import { UserRole } from '../users/schemas';
import { FeatureFlagsServiceV2 } from '../feature-flags/feature-flags.service.v2';
import { WorkflowServiceV2 } from '../workflow/workflow.service.v2';
import { PermissionRepositoryV2 } from '../rbac/repositories/permission.repository.v2';
import {
  ApprovalInstanceDocumentV2,
  ApprovalStepV2,
} from '../workflow/schemas/approval-instance.schema.v2';
import { sanitizeRegexInput } from '../../common/utils/regex-sanitizer';

interface UserContext {
  sub: string;
  workEmail: string;
  role: UserRole | string;
  organizationId: string | null;
}

@Injectable()
export class TimesheetServiceV2 {
  constructor(
    private readonly timesheetRepository: TimesheetRepositoryV2,
    private readonly usersService: UsersServiceV2,
    private readonly featureFlagsService: FeatureFlagsServiceV2,
    private readonly workflowService: WorkflowServiceV2,
    private readonly permissionRepository: PermissionRepositoryV2,
  ) {}

  /**
   * Create a timesheet (draft)
   */
  async create(dto: CreateTimesheetDtoV2, user: UserContext): Promise<TimesheetResponseDtoV2> {
    const userId = new Types.ObjectId(user.sub);
    const date = this.normalizeToStartOfDayUTC(dto.date);

    // Validate user belongs to the organization (if orgId present)
    await this.validateUserOrganization(user.sub, user.organizationId);

    const existing = await this.timesheetRepository.findByUserIdAndDate(
      userId,
      date,
      user.organizationId,
    );
    if (existing) {
      throw new ConflictException('A timesheet already exists for this date');
    }

    const tasks = this.mapTasksFromDto(dto.tasks);
    const computedTotal = this.computeTotalHours(tasks);
    const totalHours =
      dto.totalHours !== undefined && dto.totalHours !== null
        ? Number(dto.totalHours)
        : computedTotal;
    if (
      dto.totalHours !== undefined &&
      dto.totalHours !== null &&
      Math.abs(totalHours - computedTotal) > 0.01
    ) {
      throw new BadRequestException('totalHours does not match the sum of task hours');
    }

    const timesheet = await this.timesheetRepository.createTimesheet({
      userId,
      organizationId: user.organizationId!,
      date,
      tasks,
      totalHours,
    });

    const userIdStr = timesheet.userId.toString();
    const [displayMap, managerInfoMap] = await Promise.all([
      this.usersService.getDisplayInfoForUserIds([userIdStr]),
      this.usersService.getManagerInfoForUserIds([userIdStr]),
    ]);
    return this.mapToResponse(
      timesheet as TimesheetDocumentV2 & { createdAt: Date; updatedAt: Date },
      displayMap.get(userIdStr),
      managerInfoMap.get(userIdStr),
    );
  }

  /**
   * Update a timesheet (draft only)
   */
  async update(
    id: string,
    dto: UpdateTimesheetDtoV2,
    user: UserContext,
  ): Promise<TimesheetResponseDtoV2> {
    const timesheet = await this.timesheetRepository.findById(id);
    if (!timesheet) {
      throw new NotFoundException('Timesheet not found');
    }

    await this.validateWriteAccess(timesheet, user);
    // Validate the timesheet's user belongs to the caller's organization
    await this.validateUserOrganization(timesheet.userId.toString(), user.organizationId);

    if (timesheet.status !== TIMESHEET_DRAFT) {
      throw new BadRequestException('Only draft timesheets can be updated');
    }

    const updates: Partial<TimesheetV2> = {};

    if (dto.date !== undefined) {
      const newDate = this.normalizeToStartOfDayUTC(dto.date);
      if (newDate.getTime() !== timesheet.date.getTime()) {
        const existingForDate = await this.timesheetRepository.findByUserIdAndDate(
          timesheet.userId,
          newDate,
          user.organizationId,
        );
        const existingId = existingForDate?._id as Types.ObjectId | undefined;
        if (existingId && existingId.toString() !== id) {
          throw new ConflictException('A timesheet already exists for this date');
        }
        updates.date = newDate;
      }
    }

    if (dto.tasks !== undefined) {
      updates.tasks = this.mapTasksFromDto(dto.tasks);
      updates.totalHours = this.computeTotalHours(updates.tasks);
    }

    const updated = await this.timesheetRepository.updateTimesheetById(id, updates);
    if (!updated) {
      throw new NotFoundException('Failed to update timesheet');
    }

    const userIdStr = updated.userId.toString();
    const [displayMap, managerInfoMap] = await Promise.all([
      this.usersService.getDisplayInfoForUserIds([userIdStr]),
      this.usersService.getManagerInfoForUserIds([userIdStr]),
    ]);
    return this.mapToResponse(
      updated as TimesheetDocumentV2 & { createdAt: Date; updatedAt: Date },
      displayMap.get(userIdStr),
      managerInfoMap.get(userIdStr),
    );
  }

  /**
   * Delete a timesheet (draft only)
   */
  async delete(id: string, user: UserContext): Promise<void> {
    const timesheet = await this.timesheetRepository.findById(id);
    if (!timesheet) {
      throw new NotFoundException('Timesheet not found');
    }

    await this.validateWriteAccess(timesheet, user);
    // Validate the timesheet's user belongs to the caller's organization
    await this.validateUserOrganization(timesheet.userId.toString(), user.organizationId);

    if (timesheet.status !== TIMESHEET_DRAFT) {
      throw new BadRequestException('Only draft timesheets can be deleted');
    }

    const deleted = await this.timesheetRepository.deleteById(id);
    if (!deleted) {
      throw new NotFoundException('Failed to delete timesheet');
    }
  }

  /**
   * Submit timesheet for approval
   */
  async submit(id: string, user: UserContext): Promise<TimesheetResponseDtoV2> {
    const timesheet = await this.timesheetRepository.findById(id);
    if (!timesheet) {
      throw new NotFoundException('Timesheet not found');
    }

    if (timesheet.userId.toString() !== user.sub) {
      throw new ForbiddenException('You can only submit your own timesheet');
    }
    // Validate the timesheet's user belongs to the caller's organization
    await this.validateUserOrganization(timesheet.userId.toString(), user.organizationId);

    if (timesheet.status !== TIMESHEET_DRAFT) {
      throw new BadRequestException('Only draft timesheets can be submitted');
    }

    const workflowEnabled = await this.featureFlagsService.isEnabled(
      WorkflowFeatureFlags.TIMESHEET_WORKFLOW,
    );

    try {
      const moduleId = await this.getTimesheetModuleId();
      const instance = await this.workflowService.initializeWorkflow({
        organizationId: user.organizationId,
        moduleId,
        requestId: timesheet._id as Types.ObjectId,
        requesterId: timesheet.userId,
        useSimplifiedFlow: !workflowEnabled,
        metadata: {
          date: timesheet.date.toISOString(),
          totalHours: timesheet.totalHours,
        },
      });

      await this.timesheetRepository.updateTimesheetById(id, {
        approvalInstanceId: instance._id as Types.ObjectId,
        status: instance.status as TimesheetStatusCode,
        statusLabel: instance.statusLabel,
        actorId: undefined,
      });
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Failed to initialize approval workflow',
      );
    }

    const updated = await this.timesheetRepository.findById(id);
    const userIdStr = updated!.userId.toString();
    const [displayMap, managerInfoMap] = await Promise.all([
      this.usersService.getDisplayInfoForUserIds([userIdStr]),
      this.usersService.getManagerInfoForUserIds([userIdStr]),
    ]);
    return this.mapToResponse(
      updated! as TimesheetDocumentV2 & { createdAt: Date; updatedAt: Date },
      displayMap.get(userIdStr),
      managerInfoMap.get(userIdStr),
    );
  }

  /**
   * Approve or reject a timesheet
   */
  async performAction(
    id: string,
    dto: TimesheetActionDtoV2,
    user: UserContext,
  ): Promise<TimesheetResponseDtoV2> {
    const timesheet = await this.timesheetRepository.findById(id);
    if (!timesheet) {
      throw new NotFoundException('Timesheet not found');
    }

    // Authorization is handled by workflowService.performAction() which checks
    // currentActorIds (group members + skippable groups), admin mid-flow, and
    // requester cancellation — same pattern as leave and AR modules.

    if (!isPendingStatus(timesheet.status) && timesheet.status !== 'submitted') {
      throw new BadRequestException('Timesheet is not in a pending state');
    }
    // Validate the timesheet's user belongs to the caller's organization
    await this.validateUserOrganization(timesheet.userId.toString(), user.organizationId);

    if (timesheet.approvalInstanceId) {
      const instance = await this.workflowService.performAction({
        instanceId: timesheet.approvalInstanceId,
        actorId: new Types.ObjectId(user.sub),
        decision: dto.decision,
        remarks: dto.remarks,
      });

      await this.syncTimesheetFromInstance(timesheet._id as Types.ObjectId, instance);
    } else {
      if (!this.isAdminUser(user)) {
        throw new ForbiddenException('Only an admin can approve/reject when workflow is disabled');
      }
      const status =
        dto.decision === WorkflowDecision.APPROVED
          ? (WorkflowStatus.APPROVED as TimesheetStatusCode)
          : (WorkflowStatus.REJECTED as TimesheetStatusCode);
      await this.timesheetRepository.updateTimesheetById(id, {
        status,
        actorId: undefined,
        approvedById:
          dto.decision === WorkflowDecision.APPROVED ? new Types.ObjectId(user.sub) : undefined,
        approvedAt: dto.decision === WorkflowDecision.APPROVED ? new Date() : undefined,
        rejectedReason: dto.decision === WorkflowDecision.REJECTED ? dto.remarks : undefined,
      });
    }

    const updated = await this.timesheetRepository.findById(id);
    const userIdStr = updated!.userId.toString();
    const [displayMap, managerInfoMap] = await Promise.all([
      this.usersService.getDisplayInfoForUserIds([userIdStr]),
      this.usersService.getManagerInfoForUserIds([userIdStr]),
    ]);
    return this.mapToResponse(
      updated! as TimesheetDocumentV2 & { createdAt: Date; updatedAt: Date },
      displayMap.get(userIdStr),
      managerInfoMap.get(userIdStr),
    );
  }

  /**
   * Get timesheet by ID
   */
  async getById(id: string, user: UserContext): Promise<TimesheetResponseDtoV2> {
    const timesheet = await this.timesheetRepository.findById(id);
    if (!timesheet) {
      throw new NotFoundException('Timesheet not found');
    }

    await this.validateReadAccess(timesheet, user);
    // Validate the timesheet's user belongs to the caller's organization
    await this.validateUserOrganization(timesheet.userId.toString(), user.organizationId);

    const userIdStr = timesheet.userId.toString();
    const [displayMap, managerInfoMap] = await Promise.all([
      this.usersService.getDisplayInfoForUserIds([userIdStr]),
      this.usersService.getManagerInfoForUserIds([userIdStr]),
    ]);
    const userDisplay = displayMap.get(userIdStr);
    const managerInfo = managerInfoMap.get(userIdStr);

    return this.mapToResponse(
      timesheet as TimesheetDocumentV2 & { createdAt: Date; updatedAt: Date },
      userDisplay,
      managerInfo,
    );
  }

  /**
   * List timesheets with filters and access control
   */
  async list(query: TimesheetQueryDtoV2, user: UserContext): Promise<TimesheetListResponseDtoV2> {
    const filter = await this.buildListFilter(query, user);

    // Search by task name (case-insensitive, safe regex)
    if (query.search?.trim()) {
      const sanitized = sanitizeRegexInput(query.search.trim());
      if (sanitized) {
        (filter as Record<string, unknown>)['tasks.name'] = {
          $regex: new RegExp(sanitized, 'i'),
        };
      }
    }

    // Organization scoping: always use caller's organizationId from JWT context.
    // The repository performs a $lookup on users_v2 to return only timesheets
    // whose userId belongs to the given organization. When organizationId is
    // null (superadmin), no org filter is applied.
    const { data, total } = await this.timesheetRepository.findWithFilters(
      filter,
      user.organizationId,
      {
        page: query.page ?? 1,
        limit: query.limit ?? 10,
        sortBy: query.sortBy ?? 'date',
        sortOrder: query.sortOrder ?? 'desc',
        statuses: query.status
          ? query.status === TimesheetQueryStatus.HISTORY
            ? ['approved', 'rejected', 'cancelled', 'pulled-back']
            : [query.status]
          : undefined,
      },
    );

    const limit = query.limit ?? 10;
    return {
      data,
      total,
      page: query.page ?? 1,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * My timesheets (current user only)
   */
  async getMy(query: TimesheetQueryDtoV2, user: UserContext): Promise<TimesheetListResponseDtoV2> {
    const myQuery = { ...query, userId: user.sub, reporteesOnly: false };
    return this.list(myQuery, user);
  }

  /**
   * Get timesheet stats for dashboard.
   * Always returns the current user's own stats only (regardless of role).
   */
  async getStats(user: UserContext): Promise<TimesheetStatsResponseDtoV2> {
    const filter = { userId: new Types.ObjectId(user.sub) };
    const raw = await this.timesheetRepository.getStats(filter, user.organizationId);
    const changeNumerator = raw.pendingThisMonth - raw.pendingLastMonth;
    const changeDenominator =
      raw.pendingLastMonth === 0
        ? raw.pendingThisMonth === 0
          ? 1
          : raw.pendingThisMonth
        : raw.pendingLastMonth;
    const pendingChangePct = Math.round((changeNumerator / changeDenominator) * 100);
    const change = `${pendingChangePct > 0 ? '+' : ''}${pendingChangePct}%`;

    return {
      totalHours: raw.totalHours,
      approvedHours: raw.approvedHours,
      thisMonthHours: raw.thisMonthHours,
      totalEntries: raw.totalEntries,
      pending: raw.pendingTotal,
      change,
    };
  }

  // ========== Private helpers ==========

  /**
   * Normalize a Date to start of day in UTC (00:00:00.000).
   * Use for logical date comparison and storage.
   */
  private normalizeToStartOfDayUTC(date: Date): Date {
    return new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0),
    );
  }
  private mapTasksFromDto(tasks: TimesheetTaskDtoV2[]): TimesheetTaskV2[] {
    return tasks.map((t) => ({
      name: t.name,
      startTime: t.startTime,
      endTime: t.endTime,
      hours: t.hours,
      description: t.description,
      project: t.project,
    }));
  }

  private computeTotalHours(tasks: TimesheetTaskV2[]): number {
    const sum = tasks.reduce((acc, t) => acc + t.hours, 0);
    return Number(sum.toFixed(2));
  }

  private async syncTimesheetFromInstance(
    timesheetId: Types.ObjectId,
    instance: ApprovalInstanceDocumentV2,
  ): Promise<void> {
    let newStatus = instance.status as TimesheetStatusCode;
    let newStatusLabel = instance.statusLabel;

    if (instance.isCompleted) {
      if (instance.isRejected) {
        newStatus = WorkflowStatus.REJECTED as TimesheetStatusCode;
        newStatusLabel = instance.statusLabel || WORKFLOW_STATUS_LABELS[WorkflowStatus.REJECTED]!;
      } else {
        newStatus = WorkflowStatus.APPROVED as TimesheetStatusCode;
        newStatusLabel = instance.statusLabel || WORKFLOW_STATUS_LABELS[WorkflowStatus.APPROVED]!;
      }
    }

    const updates: Partial<TimesheetV2> = {
      status: newStatus,
      statusLabel: newStatusLabel,
      actorId: undefined,
    };

    if (instance.isCompleted) {
      if (instance.isRejected) {
        const lastStep = [...(instance.steps || [])]
          .reverse()
          .find((s: ApprovalStepV2) => s.decision === WorkflowDecision.REJECTED);
        updates.rejectedReason = lastStep?.remarks;
        updates.approvedById = undefined;
        updates.approvedAt = undefined;
      } else {
        const approvedStep = [...(instance.steps || [])]
          .reverse()
          .find((s: ApprovalStepV2) => s.decision === WorkflowDecision.APPROVED);
        updates.approvedById = approvedStep?.actorId;
        updates.approvedAt = approvedStep?.decidedAt;
        updates.rejectedReason = undefined;
      }
    }

    await this.timesheetRepository.updateTimesheetById(timesheetId, updates);
  }

  private async validateReadAccess(
    timesheet: TimesheetDocumentV2,
    user: UserContext,
  ): Promise<void> {
    if (this.isAdminUser(user)) return;
    if (timesheet.userId.toString() === user.sub) return;
    const reportees = await this.usersService.getDirectReporteeIds(user.sub);
    if (reportees.includes(timesheet.userId.toString())) return;
    throw new ForbiddenException('You do not have access to this timesheet');
  }

  private async validateWriteAccess(
    timesheet: TimesheetDocumentV2,
    user: UserContext,
  ): Promise<void> {
    await Promise.resolve();
    if (this.isAdminUser(user)) return;
    if (timesheet.userId.toString() !== user.sub) {
      throw new ForbiddenException('You can only edit your own timesheet');
    }
  }

  // No validateActionAccess — authorization is handled entirely by
  // workflowService.performAction() which checks currentActorIds
  // (group members + skippable groups), admin mid-flow approval,
  // and requester cancellation. Same pattern as leave and AR modules.

  private isAdminUser(user: UserContext): boolean {
    return user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN;
  }

  /**
   * Validate that a userId belongs to the given organizationId.
   * Skips validation when organizationId is null/undefined (e.g. super-admin without org scope).
   * Throws ForbiddenException if the user does not belong to the organization.
   */
  private async validateUserOrganization(
    userId: string,
    organizationId: string | null | undefined,
  ): Promise<void> {
    if (!organizationId) return; // No org scope — skip validation

    const response = await this.usersService.findUserById(userId);
    if (!response.data) {
      throw new NotFoundException('User not found');
    }
    const userOrgId = response.data.organizationId?.toString();
    if (userOrgId !== organizationId) {
      throw new ForbiddenException('The user does not belong to the specified organization');
    }
  }

  /**
   * Resolve moduleId from TIMESHEET_MANAGEMENT permission for workflow initialization
   */
  private async getTimesheetModuleId(): Promise<Types.ObjectId> {
    const permission = await this.permissionRepository.findByCode('TIMESHEET_MANAGEMENT');
    if (!permission?._id) {
      throw new NotFoundException(
        'TIMESHEET_MANAGEMENT permission not found. Ensure workflow definitions are configured.',
      );
    }
    return permission._id as Types.ObjectId;
  }

  private async buildListFilter(
    query: TimesheetQueryDtoV2,
    user: UserContext,
  ): Promise<Record<string, unknown>> {
    const filter: Record<string, unknown> = {};

    // When department filter is set, restrict to user IDs in that department
    let departmentUserIds: string[] | null = null;
    if (query.department) {
      departmentUserIds = await this.usersService.getUserIdListByDepartment(query.department);
    }

    if (query.reporteesOnly) {
      // Restrict to self + direct reportees (any role)
      const allowed = await this.usersService.getDirectReporteeIds(user.sub);
      const allowedIds = [user.sub, ...allowed].map((id) => new Types.ObjectId(id));
      let effectiveIds = allowedIds;
      if (query.department && departmentUserIds) {
        const deptSet = new Set(departmentUserIds);
        effectiveIds = allowedIds.filter((id) => deptSet.has(id.toString()));
      }
      if (query.userId && effectiveIds.some((id) => id.toString() === query.userId)) {
        filter.userId = new Types.ObjectId(query.userId);
      } else {
        filter.userId = effectiveIds.length ? { $in: effectiveIds } : { $in: [] };
      }
    } else {
      // No reporteesOnly: return all org timesheets (org scoping is handled
      // by the repository's $lookup on users_v2). Apply optional department
      // and userId query filters.
      if (query.department) {
        const deptIds = departmentUserIds!.map((id) => new Types.ObjectId(id));
        if (query.userId) {
          if (deptIds.some((id) => id.toString() === query.userId)) {
            filter.userId = new Types.ObjectId(query.userId);
          } else {
            filter.userId = { $in: [] };
          }
        } else {
          filter.userId = deptIds.length ? { $in: deptIds } : { $in: [] };
        }
      } else if (query.userId) {
        filter.userId = new Types.ObjectId(query.userId);
      }
      // No userId filter when no department/userId specified → all org timesheets
    }

    if (query.startDate) {
      filter.date = {
        ...((filter.date as object) || {}),
        $gte: query.startDate,
      };
    }
    if (query.endDate) {
      filter.date = { ...((filter.date as object) || {}), $lte: query.endDate };
    }
    // actorId is now handled via approval instance lookup in the repository
    // (same pattern as leave/AR modules)

    return filter;
  }

  private mapToResponse(
    doc: TimesheetDocumentV2 & { createdAt?: Date; updatedAt?: Date },
    userDisplay?: { fullName: string; workEmail: string },
    managerInfo?: {
      reportingManagerId?: string;
      reportingManagerName?: string;
      functionalManagerId?: string;
      functionalManagerName?: string;
    },
  ): TimesheetResponseDtoV2 {
    const status = doc.status as TimesheetStatusCode;
    const statusLabel =
      status === TIMESHEET_DRAFT
        ? 'Draft'
        : (doc.statusLabel ?? WORKFLOW_STATUS_LABELS[status] ?? status);
    const createdAt = doc.createdAt!;
    return {
      id: (doc._id as Types.ObjectId).toString(),
      userId: doc.userId.toString(),
      fullName: userDisplay?.fullName,
      workEmail: userDisplay?.workEmail ?? undefined,
      reportingManagerId: managerInfo?.reportingManagerId,
      reportingManagerName: managerInfo?.reportingManagerName,
      functionalManagerId: managerInfo?.functionalManagerId,
      functionalManagerName: managerInfo?.functionalManagerName,
      date: doc.date,
      tasks: (doc.tasks || []).map((t) => ({
        name: t.name,
        startTime: t.startTime,
        endTime: t.endTime,
        hours: t.hours,
        description: t.description,
        project: t.project,
      })),
      totalHours: doc.totalHours,
      status,
      statusLabel,
      approvedById: doc.approvedById?.toString(),
      approvedAt: doc.approvedAt,
      rejectedReason: doc.rejectedReason,
      appliedDate: createdAt,
      createdAt,
      updatedAt: doc.updatedAt!,
    };
  }
}
