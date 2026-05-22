import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { UserRole } from '../users/schemas';
import { UsersRepositoryV2 } from '../users/users.repository.v2';
import { KpiSetScoreRepositoryV2 } from './kpi-set-score.repository.v2';
import { KpiSetRepositoryV2 } from './kpi-set.repository.v2';
import { KpiSetAssignmentRepositoryV2 } from './kpi-set-assignment.repository.v2';
import { ApprovalStatusV2, KpiSetScoreDocumentV2 } from './schemas';
import { AssignmentStatusV2 } from './schemas/kpi-set-assignment.schema.v2';
import {
  ApproveScoreDtoV2,
  BulkUpsertScoresDtoV2,
  CreateScoreDtoV2,
  KpiSetResponseDtoV2,
  ScoreQueryDtoV2,
  ScoreResponseDtoV2,
  UpdateScoreDtoV2,
} from './dto';

/** Actor from request for role-based behaviour (e.g. admin auto-approve) */
export interface ScoreActor {
  role: string;
  sub?: string;
}

/**
 * KPI Set Score Service V2
 * Handles business logic for KPI set scores
 */
@Injectable()
export class KpiSetScoreServiceV2 {
  constructor(
    private readonly scoreRepository: KpiSetScoreRepositoryV2,
    private readonly kpiSetRepository: KpiSetRepositoryV2,
    private readonly assignmentRepository: KpiSetAssignmentRepositoryV2,
    private readonly usersRepository: UsersRepositoryV2,
  ) {}

  /**
   * Create a new score.
   * - When actor is Admin/SuperAdmin: score is created as APPROVED (completed).
   * - When actor is reporting manager (or any non-admin): score is saved as PENDING (draft);
   *   the functional manager of the scored user must approve later to mark it APPROVED.
   * Cannot create if a score for same user+set+period already exists and is APPROVED.
   */
  async createScore(
    dto: CreateScoreDtoV2,
    actor?: ScoreActor,
    organizationId?: string,
  ): Promise<ScoreResponseDtoV2> {
    // Validate IDs
    if (!Types.ObjectId.isValid(dto.userId)) {
      throw new BadRequestException('Invalid user ID format');
    }
    if (!Types.ObjectId.isValid(dto.setId)) {
      throw new BadRequestException('Invalid set ID format');
    }

    // Validate period dates
    if (dto.periodStart >= dto.periodEnd) {
      throw new BadRequestException('periodStart must be before periodEnd');
    }

    // Check if set exists and get its KPIs
    const set = await this.kpiSetRepository.findByIdWithKpis(dto.setId);
    if (!set) {
      throw new NotFoundException(`KPI Set with ID '${dto.setId}' not found`);
    }

    // Validate kpiCompletionStatus matches set's KPIs
    const setKpiIds = set.kpiIds.map((kpi: unknown) =>
      typeof kpi === 'string'
        ? kpi
        : typeof kpi === 'object' && kpi !== null && '_id' in kpi
          ? (kpi as { _id: { toString: () => string } })._id.toString()
          : (kpi as { toString: () => string }).toString(),
    );
    const completionKpiIds = dto.kpiCompletionStatus.map((item) => item.kpiId);

    // Check all completion status KPIs belong to the set
    for (const kpiId of completionKpiIds) {
      if (!setKpiIds.includes(kpiId)) {
        throw new BadRequestException(`KPI '${kpiId}' is not part of the specified KPI set`);
      }
    }

    // Check all set KPIs are covered in completion status
    for (const kpiId of setKpiIds) {
      if (!completionKpiIds.includes(kpiId)) {
        throw new BadRequestException(
          `Missing KPI '${kpiId}' in completion status. All set KPIs must be tracked`,
        );
      }
    }

    // Check for duplicate (same user + set + period)
    const existing = await this.scoreRepository.findByUserAndPeriod(
      dto.userId,
      dto.setId,
      dto.period,
      organizationId,
    );

    if (existing) {
      if (existing.approvalStatus === ApprovalStatusV2.APPROVED) {
        throw new ConflictException(
          'Score for this period is already completed. You cannot score the same KPI set for this duration again.',
        );
      }
      throw new ConflictException(`Score already exists for this user, set, and period`);
    }

    // All-or-nothing: 1 point only when all KPIs are completed, else 0
    const pointsEarned = this.computePointsEarnedFromCompletion(dto.kpiCompletionStatus);

    const isAdmin = actor?.role === UserRole.ADMIN || actor?.role === UserRole.SUPER_ADMIN;
    const approvalStatus = isAdmin ? ApprovalStatusV2.APPROVED : ApprovalStatusV2.PENDING;

    // Create score
    const scoreData: Record<string, unknown> = {
      userId: new Types.ObjectId(dto.userId),
      setId: new Types.ObjectId(dto.setId),
      kpiCompletionStatus: dto.kpiCompletionStatus.map((item) => ({
        kpiId: new Types.ObjectId(item.kpiId),
        isCompleted: item.isCompleted,
      })),
      pointsEarned,
      period: dto.period,
      periodStart: dto.periodStart,
      periodEnd: dto.periodEnd,
      comment: dto.comment,
      approvalStatus,
    };
    if (organizationId) {
      scoreData.organizationId = new Types.ObjectId(organizationId);
    }
    const score = await this.scoreRepository.create(scoreData);

    return this.mapToResponse(score);
  }

  /**
   * Bulk upsert scores: for each item, create if no score exists for user+set+period,
   * update if exists and status is PENDING. Skips items that already exist with APPROVED status.
   * When actor is Admin/SuperAdmin, created/updated scores are set to APPROVED (completed).
   */
  async bulkUpsertScores(
    dto: BulkUpsertScoresDtoV2,
    actor?: ScoreActor,
    organizationId?: string,
  ): Promise<{
    data: ScoreResponseDtoV2[];
    created: number;
    updated: number;
    skipped: number;
  }> {
    const data: ScoreResponseDtoV2[] = [];
    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (const item of dto.scores) {
      const existing = await this.scoreRepository.findByUserAndPeriod(
        item.userId,
        item.setId,
        item.period,
        organizationId,
      );

      if (existing) {
        if (existing.approvalStatus !== ApprovalStatusV2.PENDING) {
          skipped++;
          continue;
        }
        const updateDto: UpdateScoreDtoV2 = {
          kpiCompletionStatus: item.kpiCompletionStatus,
          pointsEarned: item.pointsEarned,
          periodStart: item.periodStart,
          periodEnd: item.periodEnd,
          comment: item.comment,
        };
        const result = await this.updateScore(
          (existing._id as Types.ObjectId).toString(),
          updateDto,
          actor,
        );
        data.push(result);
        updated++;
      } else {
        const result = await this.createScore(item, actor, organizationId);
        data.push(result);
        created++;
      }
    }

    return { data, created, updated, skipped };
  }

  /**
   * Get scoring context for the modal: all assigned sets (with KPIs) for user + timeline
   * and existing scores for the period, in one call.
   */
  async getScoringContext(params: {
    userId: string;
    periodStart: Date;
    periodEnd: Date;
    timeline: string;
    organizationId?: string;
  }): Promise<{ sets: KpiSetResponseDtoV2[]; scores: ScoreResponseDtoV2[] }> {
    const assignments = await this.assignmentRepository.findUserAssignmentsWithDetails(
      params.userId,
      AssignmentStatusV2.ACTIVE,
      params.organizationId,
    );

    type PopulatedSet = {
      _id: Types.ObjectId;
      organizationId?: { toString: () => string };
      code?: string;
      name?: string;
      description?: string;
      timeline?: string;
      points?: number;
      minKpisToComplete?: number;
      isActive?: boolean;
      isDeleted?: boolean;
      kpiIds: Array<{
        _id: Types.ObjectId;
        code?: string;
        name?: string;
        description?: string;
        category?: string;
        isActive?: boolean;
        createdAt?: Date;
        updatedAt?: Date;
      }>;
      createdAt?: Date;
      updatedAt?: Date;
    };

    const seenSetIds = new Set<string>();
    const sets: KpiSetResponseDtoV2[] = [];

    for (const assignment of assignments) {
      const setDoc = assignment.setId as unknown as PopulatedSet | null;
      if (!setDoc || typeof setDoc !== 'object' || !setDoc._id) continue;
      if (setDoc.isDeleted) continue;
      if (setDoc.timeline !== params.timeline) continue;

      const setIdStr = setDoc._id.toString();
      if (seenSetIds.has(setIdStr)) continue;
      seenSetIds.add(setIdStr);

      const kpiList = Array.isArray(setDoc.kpiIds)
        ? setDoc.kpiIds.filter((k) => !(k as { isDeleted?: boolean }).isDeleted)
        : [];
      const kpiCount = kpiList.length;
      const kpis = kpiList.map((kpi) => ({
        id: kpi._id.toString(),
        code: kpi.code ?? '',
        name: kpi.name ?? '',
        description: kpi.description ?? '',
        category: kpi.category ?? '',
        isActive: kpi.isActive ?? true,
        createdAt: kpi.createdAt ?? new Date(0),
        updatedAt: kpi.updatedAt ?? new Date(0),
      }));

      sets.push({
        id: setIdStr,
        organizationId: setDoc.organizationId?.toString() ?? '',
        code: setDoc.code ?? '',
        name: setDoc.name ?? '',
        description: setDoc.description,
        timeline: setDoc.timeline as KpiSetResponseDtoV2['timeline'],
        kpiCount,
        points: setDoc.points ?? 1,
        minKpisToComplete: setDoc.minKpisToComplete,
        isActive: setDoc.isActive ?? true,
        kpis: kpis as KpiSetResponseDtoV2['kpis'],
        createdAt: setDoc.createdAt ?? new Date(0),
        updatedAt: setDoc.updatedAt ?? new Date(0),
      });
    }

    const scoresResult = await this.getScores(
      {
        userId: params.userId,
        periodStartFrom: params.periodStart,
        periodStartTo: params.periodEnd,
        limit: 100,
      },
      params.organizationId,
    );

    return {
      sets,
      scores: scoresResult.data,
    };
  }

  /**
   * Get scores with filters
   */
  async getScores(
    query: ScoreQueryDtoV2,
    organizationId?: string | null,
  ): Promise<{
    data: ScoreResponseDtoV2[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const sortBy = query.sortBy || 'createdAt';
    const sortOrder = query.sortOrder || 'desc';

    // Build filter
    const filter: Record<string, unknown> = {};
    if (organizationId) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    if (query.userId) {
      if (!Types.ObjectId.isValid(query.userId)) {
        throw new BadRequestException('Invalid user ID format');
      }
      filter.userId = new Types.ObjectId(query.userId);
    }
    if (query.setId) {
      if (!Types.ObjectId.isValid(query.setId)) {
        throw new BadRequestException('Invalid set ID format');
      }
      filter.setId = new Types.ObjectId(query.setId);
    }
    if (query.period) {
      filter.period = query.period;
    }
    if (query.approvalStatus) {
      filter.approvalStatus = query.approvalStatus;
    }

    // Date range filters
    if (query.periodStartFrom || query.periodStartTo) {
      const periodStart: { $gte?: Date; $lte?: Date } = {};
      if (query.periodStartFrom) periodStart.$gte = query.periodStartFrom;
      if (query.periodStartTo) periodStart.$lte = query.periodStartTo;
      filter.periodStart = periodStart;
    }
    if (query.periodEndFrom || query.periodEndTo) {
      const periodEnd: { $gte?: Date; $lte?: Date } = {};
      if (query.periodEndFrom) periodEnd.$gte = query.periodEndFrom;
      if (query.periodEndTo) periodEnd.$lte = query.periodEndTo;
      filter.periodEnd = periodEnd;
    }

    const { data, total } = await this.scoreRepository.findAll(filter, {
      page,
      limit,
      sortBy,
      sortOrder,
      populate: ['userId', 'setId', 'approvedById'],
    });

    const totalPages = Math.ceil(total / limit);

    return {
      data: data.map((score) => this.mapToResponse(score)),
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Get score by ID
   */
  async getScoreById(id: string, organizationId?: string | null): Promise<ScoreResponseDtoV2> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid score ID format');
    }

    const filter: Record<string, unknown> = { _id: new Types.ObjectId(id) };
    if (organizationId) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const score = await this.scoreRepository.findOne(filter, {
      populate: ['userId', 'setId', 'approvedById'],
    });

    if (!score) {
      throw new NotFoundException(`Score with ID '${id}' not found`);
    }

    return this.mapToResponse(score);
  }

  /**
   * Update score (only if status is PENDING).
   * When actor is Admin/SuperAdmin, score is also set to APPROVED (completed).
   */
  async updateScore(
    id: string,
    dto: UpdateScoreDtoV2,
    actor?: ScoreActor,
    organizationId?: string | null,
  ): Promise<ScoreResponseDtoV2> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid score ID format');
    }

    const scoreFilter: Record<string, unknown> = {
      _id: new Types.ObjectId(id),
    };
    if (organizationId) {
      scoreFilter.organizationId = new Types.ObjectId(organizationId);
    }
    const score = await this.scoreRepository.findOne(scoreFilter);
    if (!score) {
      throw new NotFoundException(`Score with ID '${id}' not found`);
    }

    // Check if score can be updated
    if (score.approvalStatus !== ApprovalStatusV2.PENDING) {
      throw new ForbiddenException(
        `Cannot update score with status '${score.approvalStatus}'. Only PENDING scores can be updated`,
      );
    }

    // If updating kpiCompletionStatus, validate against set
    if (dto.kpiCompletionStatus) {
      const set = await this.kpiSetRepository.findByIdWithKpis(score.setId.toString());
      if (!set) {
        throw new NotFoundException('Associated KPI Set not found');
      }

      const setKpiIds = set.kpiIds.map((kpi: unknown) =>
        typeof kpi === 'string'
          ? kpi
          : typeof kpi === 'object' && kpi !== null && '_id' in kpi
            ? (kpi as { _id: { toString: () => string } })._id.toString()
            : (kpi as { toString: () => string }).toString(),
      );
      const completionKpiIds = dto.kpiCompletionStatus.map((item: { kpiId: string }) => item.kpiId);

      for (const kpiId of completionKpiIds) {
        if (!setKpiIds.includes(kpiId)) {
          throw new BadRequestException(`KPI '${kpiId}' is not part of the specified KPI set`);
        }
      }

      for (const kpiId of setKpiIds) {
        if (!completionKpiIds.includes(kpiId)) {
          throw new BadRequestException(`Missing KPI '${kpiId}' in completion status`);
        }
      }
    }

    // Validate dates if updating
    if (dto.periodStart && dto.periodEnd) {
      if (dto.periodStart >= dto.periodEnd) {
        throw new BadRequestException('periodStart must be before periodEnd');
      }
    }

    // Build update data
    const updateData: Record<string, unknown> = {};
    if (dto.kpiCompletionStatus !== undefined) {
      updateData.kpiCompletionStatus = dto.kpiCompletionStatus.map(
        (item: { kpiId: string; isCompleted: boolean }) => ({
          kpiId: new Types.ObjectId(item.kpiId),
          isCompleted: item.isCompleted,
        }),
      );
      // All-or-nothing: 1 point only when all KPIs completed, else 0
      updateData.pointsEarned = this.computePointsEarnedFromCompletion(dto.kpiCompletionStatus);
    } else if (dto.pointsEarned !== undefined) {
      updateData.pointsEarned = dto.pointsEarned;
    }
    if (dto.periodStart !== undefined) updateData.periodStart = dto.periodStart;
    if (dto.periodEnd !== undefined) updateData.periodEnd = dto.periodEnd;
    if (dto.comment !== undefined) updateData.comment = dto.comment;

    const isAdmin = actor?.role === UserRole.ADMIN || actor?.role === UserRole.SUPER_ADMIN;
    if (isAdmin) {
      updateData.approvalStatus = ApprovalStatusV2.APPROVED;
      if (actor?.sub) {
        updateData.approvedById = new Types.ObjectId(actor.sub);
        updateData.approvedAt = new Date();
      }
    }

    const updated = await this.scoreRepository.updateById(id, updateData);
    if (!updated) {
      throw new NotFoundException(`Score with ID '${id}' not found after update`);
    }

    return this.mapToResponse(updated);
  }

  /**
   * Delete score (only if status is PENDING)
   */
  async deleteScore(id: string, organizationId?: string | null): Promise<{ message: string }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid score ID format');
    }

    const scoreFilter: Record<string, unknown> = {
      _id: new Types.ObjectId(id),
    };
    if (organizationId) {
      scoreFilter.organizationId = new Types.ObjectId(organizationId);
    }
    const score = await this.scoreRepository.findOne(scoreFilter);
    if (!score) {
      throw new NotFoundException(`Score with ID '${id}' not found`);
    }

    if (score.approvalStatus !== ApprovalStatusV2.PENDING) {
      throw new ForbiddenException(
        `Cannot delete score with status '${score.approvalStatus}'. Only PENDING scores can be deleted`,
      );
    }

    await this.scoreRepository.deleteById(id);

    return {
      message: 'Score deleted successfully',
    };
  }

  /**
   * Approve or reject score.
   * Only the functional manager of the scored user (employee) or Admin/SuperAdmin can approve.
   * Reporting manager saves as draft (PENDING); functional manager approves to complete (APPROVED).
   */
  async approveScore(
    id: string,
    dto: ApproveScoreDtoV2,
    approverId: string,
    approverRole?: string,
    organizationId?: string | null,
  ): Promise<ScoreResponseDtoV2> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid score ID format');
    }
    if (!Types.ObjectId.isValid(approverId)) {
      throw new BadRequestException('Invalid approver ID format');
    }

    const scoreFilter: Record<string, unknown> = {
      _id: new Types.ObjectId(id),
    };
    if (organizationId) {
      scoreFilter.organizationId = new Types.ObjectId(organizationId);
    }
    const score = await this.scoreRepository.findOne(scoreFilter);
    if (!score) {
      throw new NotFoundException(`Score with ID '${id}' not found`);
    }

    if (score.approvalStatus !== ApprovalStatusV2.PENDING) {
      throw new BadRequestException(
        `Score is already ${score.approvalStatus.toLowerCase()}. Only PENDING scores can be approved/rejected`,
      );
    }

    const isAdmin = approverRole === UserRole.ADMIN || approverRole === UserRole.SUPER_ADMIN;
    if (!isAdmin) {
      const employeeUserId = this.refToIdString(score.userId);
      const employee = await this.usersRepository.findById(employeeUserId);
      const functionalManagerId = employee
        ? (employee as { functionalManagerId?: Types.ObjectId }).functionalManagerId?.toString()
        : undefined;
      if (functionalManagerId !== approverId) {
        throw new ForbiddenException(
          'Only the functional manager of the employee or an admin can approve this score.',
        );
      }
    }

    // Validate approval status
    if (
      dto.approvalStatus !== ApprovalStatusV2.APPROVED &&
      dto.approvalStatus !== ApprovalStatusV2.REJECTED
    ) {
      throw new BadRequestException('approvalStatus must be APPROVED or REJECTED');
    }

    // Update score with approval details
    const updateData: Record<string, unknown> = {
      approvalStatus: dto.approvalStatus,
      approvedById: new Types.ObjectId(approverId),
      approvedAt: new Date(),
    };

    // Add comment if provided
    if (dto.comment) {
      updateData.comment = dto.comment;
    }

    const updated = await this.scoreRepository.updateById(id, updateData);
    if (!updated) {
      throw new NotFoundException(`Score with ID '${id}' not found after update`);
    }

    return this.mapToResponse(updated);
  }

  /**
   * Get user's score history (includes KPI names in kpiCompletionStatus)
   */
  async getUserScoreHistory(
    userId: string,
    filters?: {
      setId?: string;
      approvalStatus?: ApprovalStatusV2;
      limit?: number;
    },
    organizationId?: string | null,
  ): Promise<ScoreResponseDtoV2[]> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID format');
    }

    const scores = await this.scoreRepository.findUserScores(userId, {
      ...filters,
      organizationId: organizationId ?? undefined,
    });
    const setIds = [...new Set(scores.map((s) => this.refToIdString(s.setId)))];
    const setIdToKpiNames: Record<string, Record<string, string>> = {};
    for (const setId of setIds) {
      const set = await this.kpiSetRepository.findByIdWithKpis(setId);
      if (!set?.kpiIds?.length) continue;
      const kpiIdToName: Record<string, string> = {};
      for (const kpi of set.kpiIds) {
        const kpiId =
          typeof kpi === 'object' && kpi !== null && '_id' in kpi
            ? ((
                (kpi as { _id: unknown })._id as { toString: () => string } | undefined
              )?.toString?.() ?? (kpi as { toString: () => string }).toString())
            : (kpi as { toString: () => string }).toString();
        const name =
          typeof kpi === 'object' && kpi !== null && 'name' in kpi
            ? (kpi as { name?: string }).name
            : undefined;
        if (kpiId && name) kpiIdToName[kpiId] = name;
      }
      setIdToKpiNames[setId] = kpiIdToName;
    }
    return scores.map((score) => {
      const setId = this.refToIdString(score.setId);
      const kpiNames = setIdToKpiNames[setId] ?? {};
      return this.mapToResponse(score, kpiNames);
    });
  }

  /**
   * Get score statistics
   */
  async getScoreStats(filters?: {
    userId?: string;
    setId?: string;
    period?: string;
    periodStartFrom?: Date;
    periodStartTo?: Date;
  }): Promise<Record<string, unknown>> {
    return this.scoreRepository.getScoreStats(filters);
  }

  /**
   * Map score document to response DTO.
   * Handles populated userId/setId (full docs) by extracting _id.
   * When kpiNames is provided (e.g. for user score history), each item includes kpiName.
   */
  private mapToResponse(
    score: KpiSetScoreDocumentV2,
    kpiNames?: Record<string, string>,
  ): ScoreResponseDtoV2 {
    const userId = this.refToIdString(score.userId);
    const setId = this.refToIdString(score.setId);
    const organizationId = this.refToIdString(
      (score as unknown as { organizationId?: unknown }).organizationId,
    );
    return {
      id: (score._id as { toString: () => string }).toString(),
      organizationId,
      userId,
      setId,
      kpiCompletionStatus: (score.kpiCompletionStatus ?? []).map((item) => {
        const kpiId = typeof item.kpiId === 'string' ? item.kpiId : item.kpiId.toString();
        return {
          kpiId,
          isCompleted: item.isCompleted,
          ...(kpiNames && kpiNames[kpiId] !== undefined && { kpiName: kpiNames[kpiId] }),
        };
      }),
      pointsEarned: score.pointsEarned,
      period: score.period,
      periodStart: score.periodStart,
      periodEnd: score.periodEnd,
      comment: score.comment,
      approvalStatus: score.approvalStatus,
      approvedById: score.approvedById ? this.refToIdString(score.approvedById) : undefined,
      approvedAt: score.approvedAt,
      createdAt: (score as unknown as { createdAt?: Date }).createdAt ?? new Date(0),
      updatedAt: (score as unknown as { updatedAt?: Date }).updatedAt ?? new Date(0),
    };
  }

  /** Extract ID string from a ref (ObjectId, populated doc, or string). */
  private refToIdString(ref: unknown): string {
    if (ref == null) return '';
    if (typeof ref === 'string') return ref;
    const obj = ref as { _id?: unknown; toString?: () => string };
    if (obj._id != null)
      return typeof obj._id === 'string'
        ? obj._id
        : (obj._id as { toString: () => string }).toString();
    return typeof (ref as { toString: () => string }).toString === 'function'
      ? (ref as { toString: () => string }).toString()
      : String(ref);
  }

  /**
   * All-or-nothing: 1 point only when all KPIs are completed, else 0.
   */
  private computePointsEarnedFromCompletion(
    kpiCompletionStatus: Array<{ isCompleted: boolean }>,
  ): number {
    if (!kpiCompletionStatus?.length) return 0;
    const allCompleted = kpiCompletionStatus.every((item) => item.isCompleted === true);
    return allCompleted ? 1 : 0;
  }
}
