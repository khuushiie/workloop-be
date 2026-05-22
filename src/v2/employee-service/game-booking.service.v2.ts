import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { GameBookingRepositoryV2 } from './game-booking.repository.v2';
import { GameBookingDocumentV2 } from './schemas/game-booking.schema.v2';
import {
  CreateGameBookingDtoV2,
  FilterGameBookingDtoV2,
  GameBookingListItemDtoV2,
  GameBookingListResponseDtoV2,
  MyBookingsResponseDtoV2,
} from './dto';
import { WorkflowServiceV2 } from '../workflow/workflow.service.v2';
import { FeatureFlagsServiceV2 } from '../feature-flags/feature-flags.service.v2';
import {
  ApprovalInstanceDocumentV2,
  ApprovalStepV2,
} from '../workflow/schemas/approval-instance.schema.v2';
import {
  TERMINAL_WORKFLOW_STATUSES,
  WORKFLOW_STATUS_LABELS,
  WorkflowDecision,
  WorkflowFeatureFlags,
  WorkflowQueryStatus,
} from '../common/constants/workflow.constants';
import { PermissionRepositoryV2 } from '../rbac/repositories/permission.repository.v2';
import { UserRole } from '../users/schemas';
import {
  MasterConfigResponse,
  MasterConfigServiceV2,
} from '../master-config/master-config.service.v2';
import { UsersRepositoryV2 } from '../users/users.repository.v2';

const DEFAULT_DURATION_MINUTES = 30;

export interface GameBookingUserContext {
  sub: string;
  email?: string;
  role?: string;
  organizationId?: string | null;
}

@Injectable()
export class GameBookingServiceV2 {
  private readonly logger = new Logger(GameBookingServiceV2.name);

  constructor(
    private readonly gameBookingRepository: GameBookingRepositoryV2,
    private readonly workflowService: WorkflowServiceV2,
    private readonly featureFlagsService: FeatureFlagsServiceV2,
    private readonly masterConfigService: MasterConfigServiceV2,
    private readonly usersRepository: UsersRepositoryV2,
    private readonly permissionRepository: PermissionRepositoryV2,
  ) {}

  // ============================================================
  // BOOKING CREATION
  // ============================================================

  async createBooking(
    dto: CreateGameBookingDtoV2,
    user: GameBookingUserContext,
  ): Promise<GameBookingListItemDtoV2> {
    const organizationId = user.organizationId ?? null;
    const userId = new Types.ObjectId(user.sub);

    this.logger.log(
      `[createBooking] START — user: { sub: ${user.sub}, role: "${user.role}", email: "${user.email}", orgId: ${organizationId} }`,
    );

    const game: MasterConfigResponse | null = await this.masterConfigService.findOne(
      dto.gameId,
      organizationId,
    );
    if (!game) {
      throw new NotFoundException(`Game with ID ${dto.gameId} not found`);
    }
    if (!game.isActive) {
      throw new BadRequestException('This game is currently disabled');
    }

    this.logger.log(
      `[createBooking] Game found: "${game.displayName}" (${dto.gameId}), active: ${game.isActive}`,
    );

    const duration = dto.duration ?? DEFAULT_DURATION_MINUTES;
    const startTime = new Date(dto.startTime);
    const endTime = new Date(startTime.getTime() + duration * 60 * 1000);

    const hasConflict = await this.gameBookingRepository.hasConflict(
      dto.gameId,
      startTime,
      endTime,
    );
    if (hasConflict) {
      throw new BadRequestException(
        'This time slot conflicts with an existing booking for the same game',
      );
    }

    this.logger.log(
      `[createBooking] No conflict. startTime: ${startTime.toISOString()}, endTime: ${endTime.toISOString()}, duration: ${duration}min`,
    );

    const participantIds = [
      userId,
      ...(dto.participants ?? [])
        .filter((pId) => pId !== user.sub)
        .map((pId) => new Types.ObjectId(pId)),
    ];

    const bookingData: Partial<GameBookingDocumentV2> = {
      gameId: new Types.ObjectId(dto.gameId),
      createdBy: userId,
      startTime,
      endTime,
      duration,
      status: 'pending_seq_1',
      notes: dto.notes,
      participants: participantIds,
      organizationId: organizationId ? new Types.ObjectId(organizationId) : undefined,
    };

    const booking = await this.gameBookingRepository.create(bookingData);
    this.logger.log(
      `[createBooking] Booking created: ${(booking._id as Types.ObjectId).toString()}`,
    );

    const workflowEnabled = await this.isWorkflowEnabled();
    const isAdmin = this.isAdminUser(user);

    this.logger.log(
      `[createBooking] WORKFLOW DECISION — isAdminUser: ${isAdmin} (role="${user.role}", checks against Admin="${UserRole.ADMIN}" / SuperAdmin="${UserRole.SUPER_ADMIN}"), workflowEnabled (game_booking_workflow flag): ${workflowEnabled}`,
    );

    const gameName = game.displayName ?? '';
    const metadata = {
      gameName,
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
      duration,
    };

    try {
      const moduleId = await this.getGameBookingModuleId();
      let instance: ApprovalInstanceDocumentV2;
      this.logger.log(
        `[createBooking] → BRANCH: Normal workflow (initializeWorkflow) — useSimplifiedFlow: ${!workflowEnabled}`,
      );

      if (isAdmin || !workflowEnabled) {
        this.logger.log(
          `[createBooking] → BRANCH: Admin auto-approval (initializeAutoApprovedWorkflow)`,
        );
        this.logger.log(
          `[createBooking] → BRANCH: Normal workflow (initializeWorkflow) — useSimplifiedFlow: ${!workflowEnabled}`,
        );
        instance = await this.workflowService.initializeAutoApprovedWorkflow({
          organizationId,
          moduleId,
          requestId: booking._id as Types.ObjectId,
          requesterId: userId,
          approvedByUserId: userId,
          metadata,
        });
      } else {
        instance = await this.workflowService.initializeWorkflow({
          organizationId,
          moduleId,
          requestId: booking._id as Types.ObjectId,
          requesterId: userId,
          useSimplifiedFlow: !workflowEnabled,
          metadata,
        });
      }

      this.logger.log(
        `[createBooking] Approval instance created: ${(instance._id as Types.ObjectId).toString()}, status: "${instance.status}", isCompleted: ${instance.isCompleted}, currentSequence: ${instance.currentSequence}, steps: ${JSON.stringify(
          (instance.steps ?? []).map((s) => ({
            seq: s.sequence,
            groupName: s.groupName,
            actorId: s.actorId?.toString(),
            decision: s.decision,
          })),
        )}`,
      );

      await this.gameBookingRepository.updateApprovalInstance(
        booking._id as Types.ObjectId,
        instance._id as Types.ObjectId,
      );

      if (isAdmin) {
        await this.syncWithWorkflowResult(booking, instance);
      }

      const populated = await this.gameBookingRepository.findBookingByIdPopulated(
        booking._id as Types.ObjectId,
      );

      this.logger.log(`[createBooking] DONE — final booking status from approval instance`);
      const nameMap = await this.buildProfileNameMap(this.collectUserIds([populated!]));
      return this.mapToListItem(populated!, nameMap);
    } catch (error) {
      this.logger.error(
        `[createBooking] ERROR — rolling back booking: ${(error as Error).message}`,
        (error as Error).stack,
      );
      await this.gameBookingRepository.deleteById(booking._id as Types.ObjectId);
      throw error;
    }
  }

  // ============================================================
  // BOOKING ACTIONS (APPROVE / REJECT / CANCEL)
  // ============================================================

  async performAction(
    bookingId: string,
    decision: WorkflowDecision,
    user: GameBookingUserContext,
    remarks?: string,
  ): Promise<GameBookingListItemDtoV2> {
    const booking = await this.gameBookingRepository.findById(bookingId);
    if (!booking) {
      throw new NotFoundException(`Booking with ID ${bookingId} not found`);
    }

    if (!booking.approvalInstanceId) {
      throw new BadRequestException('Approval instance not found for this booking');
    }

    const instance = await this.workflowService.performAction({
      instanceId: booking.approvalInstanceId,
      actorId: new Types.ObjectId(user.sub),
      decision,
      remarks,
    });

    await this.syncWithWorkflowResult(booking, instance);

    const updated = await this.gameBookingRepository.findBookingByIdPopulated(bookingId);
    if (!updated) {
      throw new NotFoundException('Booking not found after action');
    }
    const nameMap = await this.buildProfileNameMap(this.collectUserIds([updated]));
    return this.mapToListItem(updated, nameMap);
  }

  async cancelBooking(
    bookingId: string,
    user: GameBookingUserContext,
  ): Promise<GameBookingListItemDtoV2> {
    const booking = await this.gameBookingRepository.findById(bookingId);
    if (!booking) {
      throw new NotFoundException(`Booking with ID ${bookingId} not found`);
    }

    const isCreator = booking.createdBy.toString() === user.sub;
    const isAdmin = this.isAdminUser(user);

    if (!isCreator && !isAdmin) {
      throw new BadRequestException('Only the booking creator or an admin can cancel');
    }

    if (!booking.approvalInstanceId) {
      throw new BadRequestException('Approval instance not found');
    }

    const instance = await this.workflowService.performAction({
      instanceId: booking.approvalInstanceId,
      actorId: new Types.ObjectId(user.sub),
      decision: WorkflowDecision.CANCELLED,
      remarks: 'Booking cancelled',
    });

    await this.syncWithWorkflowResult(booking, instance);

    const updated = await this.gameBookingRepository.findBookingByIdPopulated(bookingId);
    const nameMap = await this.buildProfileNameMap(this.collectUserIds([updated!]));
    return this.mapToListItem(updated!, nameMap);
  }

  // ============================================================
  // BOOKING QUERIES
  // ============================================================

  async findAllBookings(
    filterDto: FilterGameBookingDtoV2,
    organizationId?: string | null,
  ): Promise<GameBookingListResponseDtoV2> {
    const page = filterDto.page && filterDto.page > 0 ? filterDto.page : 1;
    const limit = filterDto.limit && filterDto.limit > 0 ? filterDto.limit : 10;

    const statuses =
      filterDto.status === WorkflowQueryStatus.PENDING
        ? [WorkflowQueryStatus.PENDING]
        : filterDto.status === WorkflowQueryStatus.HISTORY
          ? [...TERMINAL_WORKFLOW_STATUSES]
          : undefined;

    const { data, total } = await this.gameBookingRepository.findAllBookings({
      organizationId,
      statuses,
      userId: filterDto.userId,
      gameId: filterDto.gameId,
      startDate: filterDto.startDate,
      endDate: filterDto.endDate,
      page,
      limit,
      search: filterDto.search,
    });

    const nameMap = await this.buildProfileNameMap(this.collectUserIds(data));
    const listData = data.map((b) => this.mapToListItem(b, nameMap));

    return {
      data: listData,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async findMyBookings(
    userId: string,
    organizationId?: string | null,
  ): Promise<MyBookingsResponseDtoV2> {
    const { createdByMe, participatingIn } = await this.gameBookingRepository.findMyBookings(
      userId,
      organizationId,
    );

    const allBookings = [...createdByMe, ...participatingIn];
    const nameMap = await this.buildProfileNameMap(this.collectUserIds(allBookings));

    return {
      createdByMe: createdByMe.map((b) => this.mapToListItem(b, nameMap)),
      participatingIn: participatingIn.map((b) => this.mapToListItem(b, nameMap)),
    };
  }

  async findBookingById(
    id: string,
    organizationId?: string | null,
  ): Promise<GameBookingListItemDtoV2> {
    const booking = await this.gameBookingRepository.findBookingByIdPopulated(id);
    if (!booking) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }
    if (organizationId && booking.organizationId?.toString() !== organizationId) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }
    const nameMap = await this.buildProfileNameMap(this.collectUserIds([booking]));
    return this.mapToListItem(booking, nameMap);
  }

  async canUserAct(
    bookingId: string,
    userId: string,
  ): Promise<{ canAct: boolean; groupName: string | null }> {
    const booking = await this.gameBookingRepository.findById(bookingId);
    if (!booking?.approvalInstanceId) {
      return { canAct: false, groupName: null };
    }

    const result = await this.workflowService.canUserAct(
      (booking._id as Types.ObjectId).toString(),
      userId,
    );

    return { canAct: result.canAct, groupName: result.groupName };
  }

  // ============================================================
  // PRIVATE HELPERS
  // ============================================================

  private async getGameBookingModuleId(): Promise<Types.ObjectId> {
    const permission = await this.permissionRepository.findByCode('EMPLOYEE_SELF_SERVICE');
    if (!permission?._id) {
      throw new NotFoundException('GAME_BOOKING permission not found');
    }
    return permission._id as Types.ObjectId;
  }

  private async isWorkflowEnabled(): Promise<boolean> {
    return this.featureFlagsService.isEnabled(WorkflowFeatureFlags.GAME_BOOKING_WORKFLOW);
  }

  private isAdminUser(user: GameBookingUserContext): boolean {
    return user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN;
  }

  private async syncWithWorkflowResult(
    booking: GameBookingDocumentV2,
    instance: ApprovalInstanceDocumentV2,
  ): Promise<void> {
    if (!booking.approvalInstanceId) {
      const instanceId =
        instance._id instanceof Types.ObjectId
          ? instance._id
          : new Types.ObjectId(instance._id as string);
      await this.gameBookingRepository.updateApprovalInstance(
        booking._id as Types.ObjectId,
        instanceId,
      );
    }
  }

  /**
   * Build a userId -> fullName map by looking up user_profiles_v2.
   */
  private async buildProfileNameMap(userIds: string[]): Promise<Map<string, string>> {
    const nameMap = new Map<string, string>();
    if (userIds.length === 0) return nameMap;
    const uniqueIds = [...new Set(userIds)];
    const profiles = await this.usersRepository.findProfilesByUserIds(uniqueIds);
    for (const profile of profiles) {
      const uid = profile.userId?.toString();
      if (!uid) continue;
      const first = profile.firstName || '';
      const last = profile.lastName || '';
      const fullName = first + (last ? ' ' + last : '');
      nameMap.set(uid, fullName.trim());
    }
    return nameMap;
  }

  private collectUserIds(bookings: GameBookingDocumentV2[]): string[] {
    const ids: string[] = [];
    for (const b of bookings) {
      const creatorId = this.extractUserId(b.createdBy);
      if (creatorId) ids.push(creatorId);
      for (const p of b.participants ?? []) {
        const pid = this.extractUserId(p);
        if (pid) ids.push(pid);
      }
    }
    return ids;
  }

  private extractUserId(ref: unknown): string {
    if (!ref) return '';
    if (typeof ref === 'string') return ref;
    if (ref instanceof Types.ObjectId) return ref.toString();
    const obj = ref as { _id?: Types.ObjectId; id?: string };
    return obj._id?.toString() ?? obj.id ?? '';
  }

  private mapToListItem(
    booking: GameBookingDocumentV2,
    nameMap: Map<string, string>,
  ): GameBookingListItemDtoV2 {
    const game = booking.gameId as unknown as {
      displayName?: string;
      _id?: Types.ObjectId;
      id?: string;
    };
    const creatorId = this.extractUserId(booking.createdBy);
    const participantRefs = (booking.participants ?? []) as unknown as Array<
      Types.ObjectId | { _id?: Types.ObjectId; id?: string }
    >;
    const participantIds = participantRefs.map((p) => this.extractUserId(p));

    const rawInstanceRef = booking.approvalInstanceId;
    const approvalInstance =
      rawInstanceRef &&
      typeof rawInstanceRef === 'object' &&
      !(rawInstanceRef instanceof Types.ObjectId)
        ? (rawInstanceRef as unknown as ApprovalInstanceDocumentV2)
        : null;

    const resolvedStatus = approvalInstance
      ? (approvalInstance.status ?? booking.status)
      : booking.status;

    const statusLabel = approvalInstance
      ? (approvalInstance.statusLabel ?? WORKFLOW_STATUS_LABELS[resolvedStatus] ?? resolvedStatus)
      : (WORKFLOW_STATUS_LABELS[resolvedStatus] ?? resolvedStatus);

    let currentActorName: string | undefined;
    if (approvalInstance && !approvalInstance.isCompleted) {
      const currentStep = approvalInstance.steps?.find(
        (step: ApprovalStepV2) => step.sequence === approvalInstance.currentSequence,
      );
      if (currentStep?.groupName) {
        currentActorName = currentStep.groupName;
      }
    }

    const instanceId = approvalInstance
      ? (approvalInstance._id?.toString() ??
        (approvalInstance as unknown as { id?: string }).id ??
        '')
      : this.extractUserId(booking.approvalInstanceId);

    return {
      id: (booking._id as Types.ObjectId).toString(),
      gameId: game?._id?.toString() ?? game?.id ?? '',
      gameName: game?.displayName ?? '',
      createdBy: creatorId,
      creatorName: nameMap.get(creatorId) || '',
      startTime: booking.startTime,
      endTime: booking.endTime,
      duration: booking.duration,
      status: resolvedStatus,
      statusLabel,
      currentActorName,
      notes: booking.notes,
      participants: participantIds,
      participantNames: participantIds.map((pid) => nameMap.get(pid) || ''),
      rejectionReason: booking.rejectionReason,
      approvalInstanceId: instanceId,
      createdAt: (booking as unknown as { createdAt?: Date }).createdAt ?? new Date(),
    };
  }
}
