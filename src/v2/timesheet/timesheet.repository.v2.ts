import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, PipelineStage, Types } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import { TimesheetDocumentV2, TimesheetTaskV2, TimesheetV2 } from './schemas';
import {
  TIMESHEET_DRAFT,
  TIMESHEET_PENDING_APPROVAL_STATUS_VALUES,
  TIMESHEET_PENDING_STATUSES,
} from '../common/constants/timesheet.constants';
import { WorkflowStatus } from '../common/constants/workflow.constants';
import { TimesheetResponseDtoV2 } from './dto';

@Injectable()
export class TimesheetRepositoryV2 extends BaseRepository<TimesheetDocumentV2> {
  constructor(
    @InjectModel(TimesheetV2.name)
    private readonly timesheetModel: Model<TimesheetDocumentV2>,
  ) {
    super(timesheetModel);
  }

  /**
   * Create a timesheet (draft)
   * @param data - Timesheet data including organizationId (required for POST)
   */
  async createTimesheet(data: {
    userId: string | Types.ObjectId;
    organizationId: string;
    date: Date;
    tasks: TimesheetTaskV2[];
    totalHours: number;
  }): Promise<TimesheetDocumentV2> {
    const doc = await this.timesheetModel.create({
      userId: data.userId,
      date: data.date,
      tasks: data.tasks,
      totalHours: data.totalHours,
      status: TIMESHEET_DRAFT,
    });
    return doc;
  }

  /**
   * Find timesheet by user and date (one per user per day for draft/own)
   * @param organizationId - Optional org scope. When set, validates user belongs to this org.
   */
  async findByUserIdAndDate(
    userId: string | Types.ObjectId,
    date: Date,
    organizationId?: string | null,
  ): Promise<TimesheetDocumentV2 | null> {
    if (organizationId) {
      const pipeline: PipelineStage[] = [
        { $match: { userId: this.toObjectIdStrict(userId), date } },
        {
          $lookup: {
            from: 'users_v2',
            localField: 'userId',
            foreignField: '_id',
            as: '_user',
          },
        },
        { $unwind: '$_user' },
        {
          $match: {
            '_user.organizationId': this.toObjectIdStrict(organizationId),
          },
        },
        { $limit: 1 },
      ];
      const result = await this.timesheetModel.aggregate(pipeline).exec();
      if (!result[0]) return null;
      return this.timesheetModel.findById(result[0]._id).exec();
    }
    return this.timesheetModel.findOne({ userId, date }).exec();
  }

  /**
   * Find timesheets by user and date range
   * @param organizationId - Optional org scope. When set, validates user belongs to this org.
   */
  async findByUserAndDateRange(
    userId: string | Types.ObjectId,
    startDate: Date,
    endDate: Date,
    organizationId?: string | null,
  ): Promise<TimesheetDocumentV2[]> {
    if (organizationId) {
      const pipeline: PipelineStage[] = [
        {
          $match: {
            userId: this.toObjectIdStrict(userId),
            date: { $gte: startDate, $lte: endDate },
          },
        },
        {
          $lookup: {
            from: 'users_v2',
            localField: 'userId',
            foreignField: '_id',
            as: '_user',
          },
        },
        { $unwind: '$_user' },
        {
          $match: {
            '_user.organizationId': this.toObjectIdStrict(organizationId),
          },
        },
        { $sort: { date: -1 } },
      ];
      const docs = await this.timesheetModel.aggregate(pipeline).exec();
      return docs as TimesheetDocumentV2[];
    }
    return this.timesheetModel
      .find({
        userId,
        date: { $gte: startDate, $lte: endDate },
      })
      .sort({ date: -1 })
      .exec();
  }

  /**
   * Find with filters and pagination (for list API)
   * Follows the same approval-instance lookup pattern as leave and AR repositories.
   */
  async findWithFilters(
    filter: FilterQuery<TimesheetDocumentV2>,
    organizationId: string | null,
    options?: {
      page?: number;
      limit?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
      statuses?: string[];
    },
  ): Promise<{ data: TimesheetResponseDtoV2[]; total: number }> {
    const page = options?.page ?? 1;
    const limit = options?.limit ?? 10;
    const skip = (page - 1) * limit;
    const sortBy = options?.sortBy ?? 'date';
    const sortDirection = options?.sortOrder === 'asc' ? 1 : -1;

    // 1. Construct the pipeline
    const pipeline: PipelineStage[] = [
      { $match: filter },
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: '$user' },
    ];

    // 2. Organization Match
    if (organizationId) {
      pipeline.push({
        $match: {
          'user.organizationId': this.toObjectIdStrict(organizationId),
        },
      });
    }

    // 3. Approval Instance Lookup (same pattern as leave/AR repositories)
    pipeline.push(
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: 'approvalInstance',
        },
      },
      {
        $unwind: {
          path: '$approvalInstance',
          preserveNullAndEmptyArrays: true,
        },
      },
    );

    // 4. Status filter
    // Accepted filter values: 'draft', 'approved', 'rejected', 'pending' (wildcard for all pending_seq_X)
    if (options?.statuses?.length) {
      const hasDraft = options.statuses.includes(TIMESHEET_DRAFT);
      const hasPendingWildcard = options.statuses.includes('pending');
      const terminalStatuses = options.statuses.filter(
        (s) => s !== TIMESHEET_DRAFT && s !== 'pending',
      );

      const orClauses: Record<string, unknown>[] = [];

      if (hasDraft) {
        orClauses.push({ approvalInstance: { $exists: false } }, { approvalInstance: null });
      }
      if (hasPendingWildcard) {
        // Match any pending_seq_X status
        orClauses.push({
          'approvalInstance.status': { $regex: /^pending_seq_/i },
        });
      }
      if (terminalStatuses.length) {
        orClauses.push({
          'approvalInstance.status': { $in: terminalStatuses },
        });
      }

      if (orClauses.length > 0) {
        pipeline.push({ $match: { $or: orClauses } } as PipelineStage);
      }
    }

    // 6. Join Profile and Manager Information
    pipeline.push(
      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'userId',
          foreignField: 'userId',
          as: 'profile',
        },
      },
      { $unwind: { path: '$profile', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'user.reportingManagerId',
          foreignField: 'userId',
          as: 'rmProfile',
        },
      },
      { $unwind: { path: '$rmProfile', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'user.functionalManagerId',
          foreignField: 'userId',
          as: 'fmProfile',
        },
      },
      { $unwind: { path: '$fmProfile', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: 'approvalInstance',
        },
      },
      {
        $unwind: {
          path: '$approvalInstance',
          preserveNullAndEmptyArrays: true,
        },
      },
    );

    // 7. The Facet Stage
    pipeline.push({
      $facet: {
        metadata: [{ $count: 'total' }],
        data: [
          { $sort: { [sortBy]: sortDirection } as Record<string, 1 | -1> },
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              id: '$_id',
              userId: 1,
              fullName: {
                $trim: {
                  input: {
                    $concat: [
                      { $ifNull: ['$profile.firstName', ''] },
                      ' ',
                      { $ifNull: ['$profile.lastName', ''] },
                    ],
                  },
                },
              },
              workEmail: '$user.workEmail',
              reportingManagerId: '$user.reportingManagerId',
              reportingManagerName: {
                $trim: {
                  input: {
                    $concat: [
                      { $ifNull: ['$rmProfile.firstName', ''] },
                      ' ',
                      { $ifNull: ['$rmProfile.lastName', ''] },
                    ],
                  },
                },
              },
              functionalManagerId: '$user.functionalManagerId',
              functionalManagerName: {
                $trim: {
                  input: {
                    $concat: [
                      { $ifNull: ['$fmProfile.firstName', ''] },
                      ' ',
                      { $ifNull: ['$fmProfile.lastName', ''] },
                    ],
                  },
                },
              },
              date: 1,
              tasks: 1,
              totalHours: { $sum: '$tasks.hours' },
              status: { $ifNull: ['$approvalInstance.status', '$status'] },
              statusLabel: {
                $ifNull: ['$approvalInstance.statusLabel', '$statusLabel'],
              },
              currentActorIds: {
                $ifNull: [
                  {
                    $map: {
                      input: {
                        $ifNull: ['$approvalInstance.currentActorIds', []],
                      },
                      as: 'id',
                      in: { $toString: '$$id' },
                    },
                  },
                  [],
                ],
              },
              currentActorName: {
                $let: {
                  vars: {
                    step: {
                      $first: {
                        $filter: {
                          input: { $ifNull: ['$approvalInstance.steps', []] },
                          as: 's',
                          cond: {
                            $eq: ['$$s.sequence', '$approvalInstance.currentSequence'],
                          },
                        },
                      },
                    },
                  },
                  in: '$$step.groupName',
                },
              },
              createdAt: 1,
              updatedAt: 1,
              appliedDate: '$createdAt',
            },
          },
        ],
      },
    });

    // 8. Execute and safely handle the result structure
    const result = await this.timesheetModel.aggregate(pipeline).exec();

    const facetResult = result[0] || { metadata: [], data: [] };

    return {
      data: facetResult.data,
      total: facetResult.metadata[0]?.total ?? 0,
    };
  }

  /**
   * @param organizationId - Optional org scope. When set, restricts to users in this org.
   */
  async getPendingTimesheetsForManager(
    managerId: string,
    startDate?: Date,
    endDate?: Date,
    limit: number = 10,
    organizationId?: string | null,
  ) {
    const pipeline: PipelineStage[] = [
      {
        $match: {
          ...(startDate && endDate
            ? {
                date: { $gte: startDate, $lte: endDate },
              }
            : {}),
        },
      },

      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: 'approvalInstance',
        },
      },

      { $unwind: '$approvalInstance' },

      {
        $match: {
          'approvalInstance.status': { $regex: /^pending_/i },
          'approvalInstance.currentActorIds': new Types.ObjectId(managerId),
          'approvalInstance.isCompleted': false,
        },
      },

      // Lookup user for org scoping
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: '_user',
        },
      },
      { $unwind: '$_user' },

      // Organization scope (only when provided)
      ...(organizationId
        ? [
            {
              $match: {
                '_user.organizationId': this.toObjectIdStrict(organizationId),
              },
            },
          ]
        : []),

      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'userId',
          foreignField: 'userId',
          as: 'userDetails',
        },
      },
      {
        $unwind: {
          path: '$userDetails',
          preserveNullAndEmptyArrays: true,
        },
      },
      { $sort: { date: 1 } },

      { $limit: limit },
      {
        $project: {
          _id: 1,
          userName: {
            $concat: [
              { $ifNull: ['$userDetails.firstName', ''] },
              ' ',
              { $ifNull: ['$userDetails.lastName', ''] },
            ],
          },
          date: 1,
          totalHours: 1,
          tasks: '$tasks',
        },
      },
    ];

    return this.model.aggregate(pipeline).exec();
  }

  /**
   * Get total timesheet hours for the current month (UTC) only.
   * Used by dashboard admin-stats when only this month's hours are needed.
   * @param filter - Base filter for timesheets
   * @param organizationId - When set, scope to users in this organization. null = all orgs.
   */
  async getThisMonthHours(
    filter: FilterQuery<TimesheetDocumentV2> = {},
    organizationId?: string | Types.ObjectId | null,
  ): Promise<number> {
    const now = new Date();
    const startOfThisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const startOfNextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const thisMonthDateFilter = {
      date: { $gte: startOfThisMonth, $lt: startOfNextMonth },
    };

    const pipeline: PipelineStage[] = [
      { $match: { ...filter, ...thisMonthDateFilter } },
      ...(organizationId
        ? [
            {
              $lookup: {
                from: 'users_v2',
                localField: 'userId',
                foreignField: '_id',
                as: '_user',
              },
            },
            { $unwind: '$_user' },
            {
              $match: {
                '_user.organizationId': this.toObjectIdStrict(organizationId),
              },
            },
          ]
        : []),
      { $group: { _id: null, total: { $sum: '$totalHours' } } },
    ];

    const result = await this.model.aggregate<{ total: number }>(pipeline).exec();
    return result[0]?.total ?? 0;
  }

  /**
   * Aggregate stats for timesheets matching the filter.
   * @param organizationId - Optional org scope. When set, restricts to users in this org.
   */
  async getStats(
    filter: FilterQuery<TimesheetDocumentV2>,
    organizationId?: string | null,
  ): Promise<{
    totalHours: number;
    approvedHours: number;
    thisMonthHours: number;
    totalEntries: number;
    pendingTotal: number;
    pendingThisMonth: number;
    pendingLastMonth: number;
  }> {
    const now = new Date();
    const startOfThisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const startOfNextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const startOfLastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));

    const pendingStatusFilter = {
      status: { $in: TIMESHEET_PENDING_STATUSES },
    };
    const approvedFilter = { status: WorkflowStatus.APPROVED };
    const thisMonthDateFilter = {
      date: { $gte: startOfThisMonth, $lt: startOfNextMonth },
    };
    const lastMonthDateFilter = {
      date: { $gte: startOfLastMonth, $lt: startOfThisMonth },
    };

    // Organization scoping stages (conditionally included)
    const orgScopeStages: PipelineStage[] = organizationId
      ? [
          {
            $lookup: {
              from: 'users_v2',
              localField: 'userId',
              foreignField: '_id',
              as: '_user',
            },
          },
          { $unwind: '$_user' } as PipelineStage,
          {
            $match: {
              '_user.organizationId': this.toObjectIdStrict(organizationId),
            },
          },
        ]
      : [];

    const [
      totalHoursResult,
      approvedHoursResult,
      thisMonthHoursResult,
      totalResult,
      pendingResult,
      pendingThisMonthResult,
      pendingLastMonthResult,
    ] = await Promise.all([
      this.model.aggregate<{ total: number }>([
        { $match: filter },
        ...orgScopeStages,
        { $group: { _id: null, total: { $sum: '$totalHours' } } },
      ]),
      this.model.aggregate<{ total: number }>([
        { $match: { ...filter, ...approvedFilter } },
        ...orgScopeStages,
        { $group: { _id: null, total: { $sum: '$totalHours' } } },
      ]),
      this.model.aggregate<{ total: number }>([
        { $match: { ...filter, ...thisMonthDateFilter } },
        ...orgScopeStages,
        { $group: { _id: null, total: { $sum: '$totalHours' } } },
      ]),
      this.model.aggregate<{ count: number }>([
        { $match: filter },
        ...orgScopeStages,
        { $count: 'count' },
      ]),
      this.model.aggregate<{ count: number }>([
        { $match: { ...filter, ...pendingStatusFilter } },
        ...orgScopeStages,
        { $count: 'count' },
      ]),
      this.model.aggregate<{ count: number }>([
        {
          $match: { ...filter, ...pendingStatusFilter, ...thisMonthDateFilter },
        },
        ...orgScopeStages,
        { $count: 'count' },
      ]),
      this.model.aggregate<{ count: number }>([
        {
          $match: { ...filter, ...pendingStatusFilter, ...lastMonthDateFilter },
        },
        ...orgScopeStages,
        { $count: 'count' },
      ]),
    ]);

    return {
      totalHours: totalHoursResult[0]?.total ?? 0,
      approvedHours: approvedHoursResult[0]?.total ?? 0,
      thisMonthHours: thisMonthHoursResult[0]?.total ?? 0,
      totalEntries: totalResult[0]?.count ?? 0,
      pendingTotal: pendingResult[0]?.count ?? 0,
      pendingThisMonth: pendingThisMonthResult[0]?.count ?? 0,
      pendingLastMonth: pendingLastMonthResult[0]?.count ?? 0,
    };
  }

  /**
   * Update timesheet by ID (partial update)
   */
  /**
   * Get total count of timesheets awaiting approval: pending, pending_l1, pending_l2, pending_admin, submitted.
   * Matches Timesheet Management list filter. Used for dashboard stats.
   * @param organizationId - When set, scope to users in this organization. null = all orgs.
   */
  async countAllPendingTimesheets(
    organizationId?: string | Types.ObjectId | null,
  ): Promise<number> {
    if (!organizationId) {
      return this.model
        .countDocuments({
          status: { $in: TIMESHEET_PENDING_APPROVAL_STATUS_VALUES },
        })
        .exec();
    }

    const pipeline: PipelineStage[] = [
      { $match: { status: { $in: TIMESHEET_PENDING_APPROVAL_STATUS_VALUES } } },
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: '_user',
        },
      },
      { $unwind: '$_user' },
      {
        $match: {
          '_user.organizationId': this.toObjectIdStrict(organizationId),
        },
      },
      { $count: 'count' },
    ];

    const result = await this.model.aggregate<{ count: number }>(pipeline).exec();
    return result[0]?.count ?? 0;
  }

  async updateTimesheetById(
    id: string | Types.ObjectId,
    updates: Partial<
      Pick<
        TimesheetV2,
        | 'date'
        | 'tasks'
        | 'totalHours'
        | 'status'
        | 'statusLabel'
        | 'approvalInstanceId'
        | 'actorId'
        | 'approvedById'
        | 'approvedAt'
        | 'rejectedReason'
      >
    >,
  ): Promise<TimesheetDocumentV2 | null> {
    return this.updateById(id, { $set: updates });
  }
}
