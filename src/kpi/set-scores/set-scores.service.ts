import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  SetScore,
  SetScoreDocument,
  KpiCompletionData,
} from "../schemas/set-score.schema";
import { KpiSet, KpiSetDocument } from "../schemas/kpi-set.schema";
import { User, UserDocument } from "../../users/schemas/user.schema";
import {
  SetAssignment,
  SetAssignmentDocument,
} from "../schemas/set-assignment.schema";
import {
  KpiScoringStatus,
  KpiApprovalStatus,
} from "../enums/kpi-scoring-status.enum";
import { UserRole } from "../../common/enum/user-role.enum";

export interface CreateSetScoreDto {
  userId: string;
  setId: string;
  period: string;
  periodStart: Date;
  periodEnd: Date;
  kpiCompletionStatus: Record<string, KpiCompletionData>;
  comment: string;
  scoredBy?: string;
}

@Injectable()
export class SetScoresService {
  constructor(
    @InjectModel(SetScore.name)
    private setScoreModel: Model<SetScoreDocument>,
    @InjectModel(KpiSet.name)
    private kpiSetModel: Model<KpiSetDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    @InjectModel(SetAssignment.name)
    private setAssignmentModel: Model<SetAssignmentDocument>,
  ) {}

  /**
   * Create or update a set score for a user
   * Validates all KPIs are accounted for and calculates points
   */
  async createOrUpdateSetScore(dto: CreateSetScoreDto): Promise<SetScore> {
    const {
      userId,
      setId,
      kpiCompletionStatus,
      comment,
      periodStart,
      periodEnd,
      period,
      scoredBy,
    } = dto;

    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(setId)) {
      throw new BadRequestException("Invalid userId or setId");
    }

    if (!comment || comment.trim().length === 0) {
      throw new BadRequestException("Comment is required for set scoring");
    }

    const targetUser = await this.userModel
      .findById(userId)
      .select("functionalManager reportingManager")
      .lean();

    if (!targetUser) {
      throw new NotFoundException("Target user not found");
    }

    let scorerRole: string | null = null;
    let isReportingManager = false;
    let isFunctionalManager = false;

    if (scoredBy) {
      const scorer = await this.userModel
        .findById(scoredBy)
        .select("role")
        .lean();

      if (!scorer) {
        throw new NotFoundException("Scorer not found");
      }

      scorerRole = scorer.role || null;

      const scorerId = scoredBy.toString();
      isReportingManager = targetUser.reportingManager?.toString() === scorerId;
      isFunctionalManager =
        targetUser.functionalManager?.toString() === scorerId;

      if (scorerRole !== UserRole.ADMIN) {
        if (!isReportingManager && !isFunctionalManager) {
          throw new ForbiddenException(
            "You do not have permission to score this user. You can only score your direct subordinates.",
          );
        }
      }
    }

    const set = await this.kpiSetModel.findById(setId).populate("kpis");
    if (!set || !set.isActive) {
      throw new NotFoundException("Set not found or inactive");
    }

    const completionMap = new Map<string, KpiCompletionData>();
    const providedKpiIds = Object.keys(kpiCompletionStatus);

    const setKpiIds = set.kpis.map((kpi: any) => {
      if (typeof kpi === "object" && kpi._id) {
        return kpi._id.toString();
      }
      return kpi.toString();
    });

    for (const kpiId of setKpiIds) {
      if (!providedKpiIds.includes(kpiId)) {
        throw new BadRequestException(
          `Missing completion status for KPI ID: ${kpiId}`,
        );
      }
      completionMap.set(kpiId, kpiCompletionStatus[kpiId]);
    }

    const allCompleted = setKpiIds.every(
      (kpiId) => kpiCompletionStatus[kpiId]?.isCompleted === true,
    );
    const pointsEarned = allCompleted ? set.points || 1 : 0;

    const existing = await this.setScoreModel.findOne({
      userId: new Types.ObjectId(userId),
      setId: new Types.ObjectId(setId),
      periodStart: new Date(periodStart),
    });

    if (existing) {
      if (existing.approvalStatus === KpiApprovalStatus.PENDING_L2) {
        const existingScoredBy = existing.scoredBy?.toString();

        if (
          isFunctionalManager &&
          existing.pendingAtL2?.toString() === scoredBy
        ) {
          existing.kpiCompletionStatus = completionMap;
          existing.pointsEarned = pointsEarned;
          existing.comment = comment;
          existing.scoredAt = new Date();
          existing.approvalStatus = KpiApprovalStatus.APPROVED;
          existing.approvedBy = scoredBy
            ? new Types.ObjectId(scoredBy)
            : undefined;
          existing.pendingAtL2 = undefined;
          return existing.save();
        }

        if (
          isReportingManager &&
          existingScoredBy === scoredBy &&
          scorerRole !== UserRole.ADMIN
        ) {
          existing.kpiCompletionStatus = completionMap;
          existing.pointsEarned = pointsEarned;
          existing.comment = comment;
          existing.scoredAt = new Date();
          return existing.save();
        }

        if (scorerRole === UserRole.ADMIN) {
          existing.kpiCompletionStatus = completionMap;
          existing.pointsEarned = pointsEarned;
          existing.comment = comment;
          existing.scoredAt = new Date();
          existing.approvalStatus = KpiApprovalStatus.APPROVED;
          existing.approvedBy = scoredBy
            ? new Types.ObjectId(scoredBy)
            : undefined;
          existing.pendingAtL2 = undefined;
          return existing.save();
        }
      }

      if (existing.approvalStatus === KpiApprovalStatus.APPROVED) {
        throw new BadRequestException(
          "Cannot edit approved scores. Scores can only be edited while pending approval.",
        );
      }

      throw new BadRequestException("You have already scored for this period");
    } else {
      const scoreData: any = {
        userId: new Types.ObjectId(userId),
        setId: new Types.ObjectId(setId),
        kpiCompletionStatus: completionMap,
        pointsEarned,
        period,
        comment,
        periodStart: new Date(periodStart),
        periodEnd: new Date(periodEnd),
        scoredAt: new Date(),
        scoredBy: scoredBy ? new Types.ObjectId(scoredBy) : undefined,
      };

      if (scorerRole === UserRole.ADMIN) {
        scoreData.approvalStatus = KpiApprovalStatus.APPROVED;
        scoreData.approvedBy = scoredBy
          ? new Types.ObjectId(scoredBy)
          : undefined;
      } else if (isReportingManager) {
        if (targetUser?.functionalManager) {
          scoreData.approvalStatus = KpiApprovalStatus.PENDING_L2;
          scoreData.pendingAtL2 = new Types.ObjectId(
            targetUser.functionalManager.toString(),
          );
        } else {
          scoreData.approvalStatus = KpiApprovalStatus.APPROVED;
          scoreData.approvedBy = scoredBy
            ? new Types.ObjectId(scoredBy)
            : undefined;
        }
      } else if (isFunctionalManager) {
        scoreData.approvalStatus = KpiApprovalStatus.APPROVED;
        scoreData.approvedBy = scoredBy
          ? new Types.ObjectId(scoredBy)
          : undefined;
      } else {
        if (targetUser?.functionalManager) {
          scoreData.approvalStatus = KpiApprovalStatus.PENDING_L2;
          scoreData.pendingAtL2 = new Types.ObjectId(
            targetUser.functionalManager.toString(),
          );
        } else {
          scoreData.approvalStatus = KpiApprovalStatus.APPROVED;
          scoreData.approvedBy = scoredBy
            ? new Types.ObjectId(scoredBy)
            : undefined;
        }
      }

      const newScore = new this.setScoreModel(scoreData);
      return newScore.save();
    }
  }

  /**
   * Bulk create or update set scores for a user
   * Processes multiple set scores in a single transaction-like operation
   * Returns results with success/failure status for each score
   */
  async bulkCreateOrUpdateSetScores(dtos: CreateSetScoreDto[]): Promise<{
    success: SetScore[];
    failed: Array<{
      dto: CreateSetScoreDto;
      error: string;
    }>;
    total: number;
    successCount: number;
    failedCount: number;
  }> {
    if (!Array.isArray(dtos) || dtos.length === 0) {
      throw new BadRequestException("At least one set score is required");
    }

    // Validate all userIds are the same (bulk operation for one user)
    const userIds = [...new Set(dtos.map((dto) => dto.userId))];
    if (userIds.length > 1) {
      throw new BadRequestException(
        "Bulk operations must be for a single user",
      );
    }

    const userId = userIds[0];
    const scoredBy = dtos[0]?.scoredBy;

    // Fetch user and scorer information once (optimization)
    const targetUser = await this.userModel
      .findById(userId)
      .select("functionalManager reportingManager")
      .lean();

    if (!targetUser) {
      throw new NotFoundException("Target user not found");
    }

    // Determine scorer role and permissions once
    let scorerRole: string | null = null;
    let isReportingManager = false;
    let isFunctionalManager = false;

    if (scoredBy) {
      const scorer = await this.userModel
        .findById(scoredBy)
        .select("role")
        .lean();

      if (!scorer) {
        throw new NotFoundException("Scorer not found");
      }

      scorerRole = scorer.role || null;
      const scorerId = scoredBy.toString();
      isReportingManager = targetUser.reportingManager?.toString() === scorerId;
      isFunctionalManager =
        targetUser.functionalManager?.toString() === scorerId;

      // Authorization check
      if (scorerRole !== UserRole.ADMIN) {
        if (!isReportingManager && !isFunctionalManager) {
          throw new ForbiddenException(
            "You do not have permission to score this user. You can only score your direct subordinates.",
          );
        }
      }
    }

    // Fetch all sets once (optimization)
    const setIds = [...new Set(dtos.map((dto) => dto.setId))];
    const sets = await this.kpiSetModel
      .find({ _id: { $in: setIds } })
      .populate("kpis")
      .lean();

    const setsMap = new Map(sets.map((set: any) => [set._id.toString(), set]));

    // Check for existing scores once (optimization)
    const periodQueries = dtos.map((dto) => ({
      userId: new Types.ObjectId(userId),
      setId: new Types.ObjectId(dto.setId),
      periodStart: new Date(dto.periodStart),
    }));

    const existingScores = await this.setScoreModel
      .find({
        $or: periodQueries,
      })
      .lean();

    const existingScoresMap = new Map();
    existingScores.forEach((score: any) => {
      const key = `${score.userId.toString()}-${score.setId.toString()}-${new Date(
        score.periodStart,
      ).toISOString()}`;
      existingScoresMap.set(key, score);
    });

    // Early check: If all scores are already approved, return clean message
    let allApproved = true;
    for (const dto of dtos) {
      const existingKey = `${userId}-${dto.setId}-${new Date(
        dto.periodStart,
      ).toISOString()}`;
      const existing = existingScoresMap.get(existingKey);

      if (!existing || existing.approvalStatus !== KpiApprovalStatus.APPROVED) {
        allApproved = false;
        break;
      }
    }

    if (allApproved) {
      throw new BadRequestException(
        "Scores are Already Approved for this Period",
      );
    }

    const success: SetScore[] = [];
    const failed: Array<{ dto: CreateSetScoreDto; error: string }> = [];

    for (const dto of dtos) {
      try {
        // Validate IDs
        if (
          !Types.ObjectId.isValid(dto.userId) ||
          !Types.ObjectId.isValid(dto.setId)
        ) {
          throw new BadRequestException("Invalid userId or setId");
        }

        // Validate comment
        if (!dto.comment || dto.comment.trim().length === 0) {
          throw new BadRequestException("Comment is required for set scoring");
        }

        // Get the set
        const set = setsMap.get(dto.setId);
        if (!set || !set.isActive) {
          throw new NotFoundException(`Set ${dto.setId} not found or inactive`);
        }

        // Convert kpiCompletionStatus object to Map
        const completionMap = new Map<string, KpiCompletionData>();
        const providedKpiIds = Object.keys(dto.kpiCompletionStatus);

        // Validate all KPIs in the set are accounted for
        const setKpiIds = (set.kpis || []).map((kpi: any) => {
          if (typeof kpi === "object" && kpi._id) {
            return kpi._id.toString();
          }
          return kpi.toString();
        });

        for (const kpiId of setKpiIds) {
          if (!providedKpiIds.includes(kpiId)) {
            throw new BadRequestException(
              `Missing completion status for KPI ID: ${kpiId}`,
            );
          }
          completionMap.set(kpiId, dto.kpiCompletionStatus[kpiId]);
        }

        // Calculate points
        const allCompleted = setKpiIds.every(
          (kpiId) => dto.kpiCompletionStatus[kpiId]?.isCompleted === true,
        );
        const pointsEarned = allCompleted ? set.points || 1 : 0;

        // Check if score already exists
        const existingKey = `${userId}-${dto.setId}-${new Date(
          dto.periodStart,
        ).toISOString()}`;
        const existing = existingScoresMap.get(existingKey);
        if (existing) {
          if (existing.approvalStatus === KpiApprovalStatus.PENDING_L2) {
            const existingDoc = await this.setScoreModel.findById(existing._id);
            if (existingDoc) {
              const existingScoredBy = existing.scoredBy?.toString();

              // Check if Functional Manager (L2) is updating - they can update and approve
              if (
                isFunctionalManager &&
                existing.pendingAtL2?.toString() === scoredBy
              ) {
                // Functional Manager can update and approve the score
                existingDoc.kpiCompletionStatus = completionMap;
                existingDoc.pointsEarned = pointsEarned;
                existingDoc.comment = dto.comment;
                existingDoc.scoredAt = new Date();
                existingDoc.approvalStatus = KpiApprovalStatus.APPROVED;
                existingDoc.approvedBy = scoredBy
                  ? new Types.ObjectId(scoredBy)
                  : undefined;
                existingDoc.pendingAtL2 = undefined; // Clear pending status
                const saved = await existingDoc.save();
                success.push(saved);
                continue;
              }

              // Check if L1 (Reporting Manager) is editing their own score
              if (
                isReportingManager &&
                existingScoredBy === scoredBy &&
                scorerRole !== UserRole.ADMIN
              ) {
                // L1 can edit pending_l2 scores they created
                existingDoc.kpiCompletionStatus = completionMap;
                existingDoc.pointsEarned = pointsEarned;
                existingDoc.comment = dto.comment;
                existingDoc.scoredAt = new Date();
                const saved = await existingDoc.save();
                success.push(saved);
                continue;
              }

              // Admin can always edit pending scores
              if (scorerRole === UserRole.ADMIN) {
                existingDoc.kpiCompletionStatus = completionMap;
                existingDoc.pointsEarned = pointsEarned;
                existingDoc.comment = dto.comment;
                existingDoc.scoredAt = new Date();
                existingDoc.approvalStatus = KpiApprovalStatus.APPROVED;
                existingDoc.approvedBy = scoredBy
                  ? new Types.ObjectId(scoredBy)
                  : undefined;
                existingDoc.pendingAtL2 = undefined;
                const saved = await existingDoc.save();
                success.push(saved);
                continue;
              }

              // If none of the above conditions match, throw error
              throw new BadRequestException(
                "You do not have permission to update this score",
              );
            }
          }

          // If score is approved, cannot edit
          if (existing.approvalStatus === KpiApprovalStatus.APPROVED) {
            throw new BadRequestException(
              "Scores are Already Approved for this Period",
            );
          }

          // For any other case, don't allow duplicate scoring
          throw new BadRequestException(
            "You have already scored for this period",
          );
        } else {
          // Create new score
          const scoreData: any = {
            userId: new Types.ObjectId(userId),
            setId: new Types.ObjectId(dto.setId),
            kpiCompletionStatus: completionMap,
            pointsEarned,
            period: dto.period,
            comment: dto.comment,
            periodStart: new Date(dto.periodStart),
            periodEnd: new Date(dto.periodEnd),
            scoredAt: new Date(),
            scoredBy: scoredBy ? new Types.ObjectId(scoredBy) : undefined,
          };

          // Apply multi-level approval workflow
          if (scorerRole === UserRole.ADMIN) {
            scoreData.approvalStatus = KpiApprovalStatus.APPROVED;
            scoreData.approvedBy = scoredBy
              ? new Types.ObjectId(scoredBy)
              : undefined;
          } else if (isReportingManager) {
            if (targetUser?.functionalManager) {
              scoreData.approvalStatus = KpiApprovalStatus.PENDING_L2;
              scoreData.pendingAtL2 = new Types.ObjectId(
                targetUser.functionalManager.toString(),
              );
            } else {
              scoreData.approvalStatus = KpiApprovalStatus.APPROVED;
              scoreData.approvedBy = scoredBy
                ? new Types.ObjectId(scoredBy)
                : undefined;
            }
          } else if (isFunctionalManager) {
            scoreData.approvalStatus = KpiApprovalStatus.APPROVED;
            scoreData.approvedBy = scoredBy
              ? new Types.ObjectId(scoredBy)
              : undefined;
          } else {
            if (targetUser?.functionalManager) {
              scoreData.approvalStatus = KpiApprovalStatus.PENDING_L2;
              scoreData.pendingAtL2 = new Types.ObjectId(
                targetUser.functionalManager.toString(),
              );
            } else {
              scoreData.approvalStatus = KpiApprovalStatus.APPROVED;
              scoreData.approvedBy = scoredBy
                ? new Types.ObjectId(scoredBy)
                : undefined;
            }
          }

          const newScore = new this.setScoreModel(scoreData);
          const saved = await newScore.save();
          success.push(saved);
        }
      } catch (error: any) {
        failed.push({
          dto,
          error: error?.message || "Unknown error occurred",
        });
      }
    }

    return {
      success,
      failed,
      total: dtos.length,
      successCount: success.length,
      failedCount: failed.length,
    };
  }

  /**
   * Get all set scores for a user with optional filters
   */
  async getUserSetScores(
    userId: string,
    filters?: {
      setId?: string;
      periodStart?: Date;
      periodEnd?: Date;
      period?: string;
    },
  ): Promise<SetScore[]> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException("Invalid userId");
    }

    const query: any = { userId: new Types.ObjectId(userId) };

    if (filters?.setId && Types.ObjectId.isValid(filters.setId)) {
      query.setId = new Types.ObjectId(filters.setId);
    }

    if (filters?.period) {
      query.period = filters.period;
    }

    if (filters?.periodStart || filters?.periodEnd) {
      query.periodStart = {};
      if (filters.periodStart) {
        query.periodStart.$gte = new Date(filters.periodStart);
      }
      if (filters.periodEnd) {
        query.periodStart.$lte = new Date(filters.periodEnd);
      }
    }

    return this.setScoreModel
      .find(query)
      .populate({
        path: "setId",
        populate: { path: "kpis" },
      })
      .populate("scoredBy", "firstName lastName email")
      .populate("pendingAtL2", "firstName lastName")
      .sort({ periodStart: -1 })
      .exec();
  }

  /**
   * Get set scores for a specific period (for admins)
   */
  async getSetScoresForPeriod(
    setId: string,
    periodStart: Date,
    periodEnd: Date,
  ): Promise<SetScore[]> {
    if (!Types.ObjectId.isValid(setId)) {
      throw new BadRequestException("Invalid setId");
    }

    return this.setScoreModel
      .find({
        setId: new Types.ObjectId(setId),
        periodStart: {
          $gte: new Date(periodStart),
          $lte: new Date(periodEnd),
        },
      })
      .populate("userId", "firstName lastName email")
      .populate({
        path: "setId",
        populate: { path: "kpis" },
      })
      .sort({ periodStart: -1 })
      .exec();
  }

  /**
   * Get complete score history for a user with detailed checkbox status
   * Only returns approved scores for regular users (managers/admins see all)
   */
  async getUserScoreHistory(
    userId: string,
    setId?: string,
    viewerRole?: string,
  ): Promise<any[]> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException("Invalid userId");
    }

    const query: any = { userId: new Types.ObjectId(userId) };
    if (setId && Types.ObjectId.isValid(setId)) {
      query.setId = new Types.ObjectId(setId);
    }

    if (viewerRole && viewerRole !== UserRole.ADMIN) {
      query.approvalStatus = KpiApprovalStatus.APPROVED;
    }

    const scores = await this.setScoreModel
      .find(query)
      .populate({
        path: "setId",
        populate: { path: "kpis" },
      })
      .populate("scoredBy", "firstName lastName email")
      .populate("pendingAtL2", "firstName lastName email")
      .populate("approvedBy", "firstName lastName email")
      .sort({ periodStart: -1 })
      .lean()
      .exec();

    return scores.map((score: any) => {
      const kpiStatuses = [];

      if (score.setId && score.setId.kpis) {
        for (const kpi of score.setId.kpis) {
          const kpiId = kpi._id.toString();
          const status = score.kpiCompletionStatus?.get?.(kpiId) ||
            score.kpiCompletionStatus?.[kpiId] || { isCompleted: false };

          kpiStatuses.push({
            kpiId: kpi._id,
            kpiName: kpi.name,
            kpiCode: kpi.code,
            isCompleted: status.isCompleted || false,
            comment: status.comment || null,
          });
        }
      }

      return {
        _id: score._id,
        setId: score.setId?._id,
        setName: score.setId?.name,
        setCode: score.setId?.code,
        timeline: score.setId?.timeline,
        period: score.period,
        periodStart: score.periodStart,
        periodEnd: score.periodEnd,
        pointsEarned: score.pointsEarned,
        comment: score.comment,
        scoredAt: score.scoredAt,
        scoredBy: score.scoredBy,
        kpiStatuses,
        completionRate:
          kpiStatuses.length > 0
            ? (kpiStatuses.filter((k) => k.isCompleted).length /
                kpiStatuses.length) *
              100
            : 0,
        approvalStatus: score.approvalStatus,
        pendingAtL2: score.pendingAtL2,
        approvedBy: score.approvedBy,
        approverComment: score.approverComment,
        updatedScores: score.updatedScores,
      };
    });
  }

  /**
   * Get all set scores with filters (for admin/reporting)
   */
  async getAllSetScores(filters?: {
    userId?: string;
    setId?: string;
    periodStart?: Date;
    periodEnd?: Date;
    period?: string;
    limit?: number;
    skip?: number;
  }): Promise<SetScore[]> {
    const query: any = {};

    if (filters?.userId && Types.ObjectId.isValid(filters.userId)) {
      query.userId = new Types.ObjectId(filters.userId);
    }

    if (filters?.setId && Types.ObjectId.isValid(filters.setId)) {
      query.setId = new Types.ObjectId(filters.setId);
    }

    if (filters?.period) {
      query.period = filters.period;
    }

    if (filters?.periodStart || filters?.periodEnd) {
      query.periodStart = {};
      if (filters.periodStart) {
        query.periodStart.$gte = new Date(filters.periodStart);
      }
      if (filters.periodEnd) {
        query.periodStart.$lte = new Date(filters.periodEnd);
      }
    }

    const queryBuilder = this.setScoreModel
      .find(query)
      .populate("userId", "firstName lastName email")
      .populate({
        path: "setId",
        populate: { path: "kpis" },
      })
      .populate("scoredBy", "firstName lastName email")
      .sort({ periodStart: -1 });

    if (filters?.limit) {
      queryBuilder.limit(filters.limit);
    }

    if (filters?.skip) {
      queryBuilder.skip(filters.skip);
    }

    return queryBuilder.exec();
  }

  /**
   * Delete a set score
   */
  async deleteSetScore(scoreId: string): Promise<void> {
    if (!Types.ObjectId.isValid(scoreId)) {
      throw new BadRequestException("Invalid score ID");
    }

    const result = await this.setScoreModel.findByIdAndDelete(scoreId);
    if (!result) {
      throw new NotFoundException("Score not found");
    }
  }

  /**
   * Get users that the current user can score
   * Admins see all users, Managers see only subordinates
   */
  async getUsersForScoring(
    currentUserId: string,
    currentUserRole: string,
    isSuperAdmin: boolean,
    filters?: {
      page?: number;
      limit?: number;
      search?: string;
      onlyActive?: boolean;
      department?: string;        
      reportingManager?: string;  
      functionalManager?: string;
    }
  ) {
    const page = filters?.page || 1;
    const limit = filters?.limit || 10;
    const skip = (page - 1) * limit;

    // Base query: exclude admins and super admins
    let query: any = {
      role: { $ne: "Admin" },
      isSuperAdmin: { $ne: true },
      status: "active",
    };

    // Add active status filter if requested
    if (filters?.onlyActive) {
      query.status = "active";
    }

    if (filters?.department) {
      query.department = filters.department;
    }
  
    if (filters?.reportingManager) {
      query.reportingManager = filters.reportingManager;
    }
  
    if (filters?.functionalManager) {
      query.functionalManager = filters.functionalManager;
    }

    // If not Admin or SuperAdmin, filter to only subordinates
    if (!isSuperAdmin && currentUserRole !== UserRole.ADMIN) {
      const currentUserObjectId = new Types.ObjectId(currentUserId);
      query.$or = [
        { reportingManager: currentUserObjectId },
        { reportingManager: currentUserId },
        { functionalManager: currentUserObjectId },
        { functionalManager: currentUserId },
      ];
    }

    // Add search filter if provided
    if (filters?.search && filters.search.trim()) {
      const searchRegex = new RegExp(filters.search.trim(), "i");
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { firstName: searchRegex },
          { lastName: searchRegex },
          { username: searchRegex },
          { email: searchRegex },
          { workEmail: searchRegex },
        ],
      });
    }

    const [users, total] = await Promise.all([
      this.userModel
        .find(query)
        .select(
          "_id username firstName lastName email workEmail department position role reportingManager functionalManager",
        )
        .populate("reportingManager", "firstName lastName username")
        .populate("functionalManager", "firstName lastName username")
        .sort({ firstName: 1, lastName: 1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.userModel.countDocuments(query),
    ]);

    return {
      data: users.map((user) => ({
        _id: user._id.toString(),
        id: user._id.toString(),
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName || null,
        email: user.email,
        workEmail: user.workEmail,
        department: user.department,
        position: user.position,
        role: user.role,
        reportingManager: user.reportingManager
          ? {
              _id: (user.reportingManager as any)._id?.toString(),
              firstName: (user.reportingManager as any).firstName,
              lastName: (user.reportingManager as any).lastName || null,
              username: (user.reportingManager as any).username,
            }
          : null,
        functionalManager: user.functionalManager
          ? {
              _id: (user.functionalManager as any)._id?.toString(),
              firstName: (user.functionalManager as any).firstName,
              lastName: (user.functionalManager as any).lastName || null,
              username: (user.functionalManager as any).username,
            }
          : null,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get scoring status for multiple users
   * Returns status for each user: "Not scored", "Pending at L2", or "Approved"
   */
  async getUsersScoringStatus(
    userIds: string[],
    periodStart?: Date,
    periodEnd?: Date,
  ): Promise<Record<string, { status: string; scoreId?: string }>> {
    if (!userIds || userIds.length === 0) {
      return {};
    }

    const validUserIds = userIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));

    if (validUserIds.length === 0) {
      return {};
    }

    const query: any = {
      userId: { $in: validUserIds },
    };

    // If period is provided, filter by period
    if (periodStart || periodEnd) {
      query.periodStart = {};
      if (periodStart) {
        query.periodStart.$gte = new Date(periodStart);
      }
      if (periodEnd) {
        query.periodStart.$lte = new Date(periodEnd);
      }
    }

    // Check which users have active assignments
    const assignments = await this.setAssignmentModel
      .find({
        userId: { $in: validUserIds },
        status: "ACTIVE",
      })
      .select("userId")
      .lean()
      .exec();

    const usersWithAssignments = new Set<string>();
    for (const assignment of assignments) {
      usersWithAssignments.add(assignment.userId.toString());
    }

    const scores = await this.setScoreModel
      .find(query)
      .populate("pendingAtL2", "firstName lastName")
      .sort({ periodStart: -1 })
      .lean()
      .exec();

    const statusMap: Record<
      string,
      { status: string; scoreId?: string; functionalManagerName?: string }
    > = {};

    const userScoresMap = new Map<string, any>();
    for (const score of scores) {
      const userId = score.userId.toString();
      if (!userScoresMap.has(userId)) {
        userScoresMap.set(userId, score);
      }
    }

    for (const userId of validUserIds) {
      const userIdStr = userId.toString();
      const hasAssignments = usersWithAssignments.has(userIdStr);
      const score = userScoresMap.get(userIdStr);

      if (!hasAssignments) {
        statusMap[userIdStr] = { status: KpiScoringStatus.NOT_SCORED };
        continue;
      }

      if (!score) {
        statusMap[userIdStr] = { status: KpiScoringStatus.NOT_SCORED };
      } else if (score.approvalStatus === KpiApprovalStatus.PENDING_L2) {
        const functionalManager = score.pendingAtL2 as any;
        const functionalManagerName = functionalManager
          ? `${functionalManager.firstName || ""} ${functionalManager.lastName || ""}`.trim()
          : "";

        statusMap[userIdStr] = {
          status: functionalManagerName
            ? `${KpiScoringStatus.PENDING_AT_L2} (${functionalManagerName})`
            : KpiScoringStatus.PENDING_AT_L2,
          scoreId: score._id.toString(),
          functionalManagerName,
        };
      } else if (score.approvalStatus === KpiApprovalStatus.APPROVED) {
        statusMap[userIdStr] = {
          status: KpiScoringStatus.APPROVED,
          scoreId: score._id.toString(),
        };
      } else {
        statusMap[userIdStr] = { status: KpiScoringStatus.NOT_SCORED };
      }
    }

    return statusMap;
  }

  /**
   * Approve a set score (for Functional Manager or Admin)
   */
  async approveSetScore(
    scoreId: string,
    approverId: string,
    approverComment?: string,
    updatedScores?: Record<string, KpiCompletionData>,
  ): Promise<SetScore> {
    if (
      !Types.ObjectId.isValid(scoreId) ||
      !Types.ObjectId.isValid(approverId)
    ) {
      throw new BadRequestException("Invalid scoreId or approverId");
    }

    const score = await this.setScoreModel.findById(scoreId);
    if (!score) {
      throw new NotFoundException("Score not found");
    }

    if (score.approvalStatus !== KpiApprovalStatus.PENDING_L2) {
      throw new BadRequestException("Score is not pending approval");
    }

    const approver = await this.userModel
      .findById(approverId)
      .select("role")
      .lean();
    if (!approver) {
      throw new NotFoundException("Approver not found");
    }

    // Authorization check
    const targetUser = await this.userModel
      .findById(score.userId)
      .select("functionalManager")
      .lean();

    const approverIdStr = approverId.toString();
    const isFunctionalManager =
      targetUser?.functionalManager?.toString() === approverIdStr;
    const isAdmin = approver.role === UserRole.ADMIN;

    if (!isFunctionalManager && !isAdmin) {
      throw new ForbiddenException(
        "You do not have permission to approve this score. Only the Functional Manager or Admin can approve.",
      );
    }

    // Update score with approval
    score.approvalStatus = KpiApprovalStatus.APPROVED;
    score.approvedBy = new Types.ObjectId(approverId);

    if (approverComment) {
      score.approverComment = approverComment;
    }

    if (updatedScores) {
      const updatedScoresMap = new Map<string, KpiCompletionData>();
      for (const [kpiId, data] of Object.entries(updatedScores)) {
        updatedScoresMap.set(kpiId, data);
      }
      score.updatedScores = updatedScoresMap;

      // Recalculate points if scores were updated
      const set = await this.kpiSetModel.findById(score.setId).populate("kpis");
      if (set && set.kpis) {
        const setKpiIds = set.kpis.map((kpi: any) => {
          if (typeof kpi === "object" && kpi._id) {
            return kpi._id.toString();
          }
          return kpi.toString();
        });

        const allCompleted = setKpiIds.every((kpiId: string) => {
          const updated = updatedScores[kpiId];
          const original =
            score.kpiCompletionStatus?.get?.(kpiId) ||
            score.kpiCompletionStatus?.[kpiId];
          const status = updated || original;
          return status?.isCompleted === true;
        });
        score.pointsEarned = allCompleted ? set.points || 1 : 0;
      }
    }

    return score.save();
  }
}
