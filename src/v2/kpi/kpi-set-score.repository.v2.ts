import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, PipelineStage, Types } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import { ApprovalStatusV2, KpiSetScoreDocumentV2, KpiSetScoreV2 } from './schemas';

/**
 * KPI Set Score Repository V2
 * Handles data access for KPI Set Scores
 */
@Injectable()
export class KpiSetScoreRepositoryV2 extends BaseRepository<KpiSetScoreDocumentV2> {
  constructor(
    @InjectModel(KpiSetScoreV2.name)
    scoreModel: Model<KpiSetScoreDocumentV2>,
  ) {
    super(scoreModel);
  }

  /**
   * Find user's scores with optional filters
   */
  async findUserScores(
    userId: string | Types.ObjectId,
    filters?: {
      setId?: string | Types.ObjectId;
      period?: string;
      approvalStatus?: ApprovalStatusV2;
      periodStartFrom?: Date;
      periodStartTo?: Date;
      organizationId?: string;
    },
  ): Promise<KpiSetScoreDocumentV2[]> {
    const filter: FilterQuery<KpiSetScoreDocumentV2> = {
      userId: this.toObjectIdStrict(userId),
    };

    if (filters?.organizationId) {
      filter.organizationId = this.toObjectIdStrict(filters.organizationId);
    }

    if (filters?.setId) {
      filter.setId = this.toObjectIdStrict(filters.setId);
    }

    if (filters?.period) {
      filter.period = filters.period;
    }

    if (filters?.approvalStatus) {
      filter.approvalStatus = filters.approvalStatus;
    }

    if (filters?.periodStartFrom || filters?.periodStartTo) {
      filter.periodStart = {};
      if (filters.periodStartFrom) {
        filter.periodStart.$gte = filters.periodStartFrom;
      }
      if (filters.periodStartTo) {
        filter.periodStart.$lte = filters.periodStartTo;
      }
    }

    return this.findMany(filter, {
      sort: { periodStart: -1, createdAt: -1 },
      populate: ['setId', 'approvedById'],
    });
  }

  /**
   * Find user's scores with setId populated with kpiIds (for my-performance / user-details).
   */
  async findUserScoresWithSetAndKpis(
    userId: string | Types.ObjectId,
    options?: {
      approvalStatus?: ApprovalStatusV2;
      limit?: number;
      organizationId?: string;
    },
  ): Promise<KpiSetScoreDocumentV2[]> {
    const filter: FilterQuery<KpiSetScoreDocumentV2> = {
      userId: this.toObjectIdStrict(userId),
    };
    if (options?.organizationId) {
      filter.organizationId = this.toObjectIdStrict(options.organizationId);
    }
    if (options?.approvalStatus) {
      filter.approvalStatus = options.approvalStatus;
    }
    let query = this.model
      .find(filter)
      .sort({ periodStart: -1, createdAt: -1 })
      .populate({
        path: 'setId',
        populate: { path: 'kpiIds', match: { isDeleted: { $ne: true } } },
      });
    if (options?.limit) {
      query = query.limit(options.limit);
    }
    return query.exec();
  }

  /**
   * Find all scores for a specific set
   */
  async findSetScores(
    setId: string | Types.ObjectId,
    filters?: {
      period?: string;
      approvalStatus?: ApprovalStatusV2;
      organizationId?: string;
    },
  ): Promise<KpiSetScoreDocumentV2[]> {
    const filter: FilterQuery<KpiSetScoreDocumentV2> = {
      setId: this.toObjectIdStrict(setId),
    };

    if (filters?.organizationId) {
      filter.organizationId = this.toObjectIdStrict(filters.organizationId);
    }

    if (filters?.period) {
      filter.period = filters.period;
    }

    if (filters?.approvalStatus) {
      filter.approvalStatus = filters.approvalStatus;
    }

    return this.findMany(filter, {
      sort: { createdAt: -1 },
      populate: ['userId', 'approvedById'],
    });
  }

  /**
   * Find scores awaiting approval
   */
  async findPendingApprovals(filters?: {
    department?: string;
    limit?: number;
  }): Promise<KpiSetScoreDocumentV2[]> {
    const filter: FilterQuery<KpiSetScoreDocumentV2> = {
      approvalStatus: ApprovalStatusV2.PENDING,
    };

    return this.findMany(filter, {
      sort: { createdAt: 1 },
      limit: filters?.limit || 50,
      populate: ['userId', 'setId'],
    });
  }

  /**
   * Check for duplicate scoring (same user + set + period)
   */
  async findByUserAndPeriod(
    userId: string | Types.ObjectId,
    setId: string | Types.ObjectId,
    period: string,
    organizationId?: string,
  ): Promise<KpiSetScoreDocumentV2 | null> {
    const filter: FilterQuery<KpiSetScoreDocumentV2> = {
      userId: this.toObjectIdStrict(userId),
      setId: this.toObjectIdStrict(setId),
      period,
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    return this.findOne(filter);
  }

  /**
   * Get score statistics
   */
  async getScoreStats(filters?: {
    userId?: string | Types.ObjectId;
    setId?: string | Types.ObjectId;
    period?: string;
    periodStartFrom?: Date;
    periodStartTo?: Date;
  }): Promise<{
    totalScores: number;
    avgPoints: number;
    approvedCount: number;
    pendingCount: number;
    rejectedCount: number;
    completionRate: number;
  }> {
    const matchFilter: Record<string, unknown> = {};

    if (filters?.userId) {
      matchFilter.userId = this.toObjectIdStrict(filters.userId);
    }

    if (filters?.setId) {
      matchFilter.setId = this.toObjectIdStrict(filters.setId);
    }

    if (filters?.period) {
      matchFilter.period = filters.period;
    }

    if (filters?.periodStartFrom || filters?.periodStartTo) {
      const periodStart: { $gte?: Date; $lte?: Date } = {};
      if (filters.periodStartFrom) periodStart.$gte = filters.periodStartFrom;
      if (filters.periodStartTo) periodStart.$lte = filters.periodStartTo;
      matchFilter.periodStart = periodStart;
    }

    const stats = await this.model.aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: null,
          totalScores: { $sum: 1 },
          avgPoints: { $avg: '$pointsEarned' },
          approvedCount: {
            $sum: {
              $cond: [{ $eq: ['$approvalStatus', ApprovalStatusV2.APPROVED] }, 1, 0],
            },
          },
          pendingCount: {
            $sum: {
              $cond: [{ $eq: ['$approvalStatus', ApprovalStatusV2.PENDING] }, 1, 0],
            },
          },
          rejectedCount: {
            $sum: {
              $cond: [{ $eq: ['$approvalStatus', ApprovalStatusV2.REJECTED] }, 1, 0],
            },
          },
          totalCompletedKpis: {
            $sum: {
              $size: {
                $filter: {
                  input: '$kpiCompletionStatus',
                  cond: { $eq: ['$$this.isCompleted', true] },
                },
              },
            },
          },
          totalKpis: { $sum: { $size: '$kpiCompletionStatus' } },
        },
      },
    ]);

    if (!stats || stats.length === 0) {
      return {
        totalScores: 0,
        avgPoints: 0,
        approvedCount: 0,
        pendingCount: 0,
        rejectedCount: 0,
        completionRate: 0,
      };
    }

    const result = stats[0];
    const completionRate =
      result.totalKpis > 0 ? (result.totalCompletedKpis / result.totalKpis) * 100 : 0;

    return {
      totalScores: result.totalScores,
      avgPoints: Math.round(result.avgPoints * 100) / 100,
      approvedCount: result.approvedCount,
      pendingCount: result.pendingCount,
      rejectedCount: result.rejectedCount,
      completionRate: Math.round(completionRate * 100) / 100,
    };
  }

  /**
   * Check if a KPI is used in any scores' completionStatus
   */
  async checkKpiUsageInScores(kpiId: string | Types.ObjectId): Promise<number> {
    const objectId = this.toObjectIdStrict(kpiId);
    return this.model
      .countDocuments({
        'kpiCompletionStatus.kpiId': objectId,
      })
      .exec();
  }

  /**
   * Check if a set has any score records
   */
  async checkSetUsageInScores(setId: string | Types.ObjectId): Promise<number> {
    return this.count({
      setId: this.toObjectIdStrict(setId),
    });
  }

  /**
   * Aggregate total points by userId for leaderboard (my-performance).
   * When onlyApproved is true, only APPROVED scores are counted (e.g. when user views own performance).
   */
  async aggregatePointsByUserId(options?: {
    onlyApproved?: boolean;
    organizationId?: string;
  }): Promise<Array<{ _id: Types.ObjectId; totalPoints: number }>> {
    const pipeline: PipelineStage[] = [];
    const matchFilter: Record<string, unknown> = {};
    if (options?.onlyApproved) {
      matchFilter.approvalStatus = ApprovalStatusV2.APPROVED;
    }
    if (options?.organizationId) {
      matchFilter.organizationId = this.toObjectIdStrict(options.organizationId);
    }
    if (Object.keys(matchFilter).length > 0) {
      pipeline.push({ $match: matchFilter });
    }
    pipeline.push(
      { $group: { _id: '$userId', totalPoints: { $sum: '$pointsEarned' } } },
      { $sort: { totalPoints: -1 } },
    );
    return this.model.aggregate(pipeline).exec();
  }

  /**
   * Get recent scores
   */
  async getRecentScores(limit: number = 10): Promise<KpiSetScoreDocumentV2[]> {
    return this.findMany(
      {},
      {
        sort: { createdAt: -1 },
        limit,
        populate: ['userId', 'setId', 'approvedById'],
      },
    );
  }
}
