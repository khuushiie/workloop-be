import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, PipelineStage, Types } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import {
  AttendanceRegularizationDocumentV2,
  AttendanceRegularizationV2,
} from './schemas/attendance-regularization.schema.v2';
import { isPendingStatus, TERMINAL_WORKFLOW_STATUSES, WorkflowStatus } from '../common/constants';

/**
 * Pending statuses for regularization requests.
 * Dynamic: use isPendingStatus() for runtime checks.
 */
export const REGULARIZATION_PENDING_STATUSES: string[] = [];

/**
 * Helper to check if a status is a regularization pending status
 */
export function isRegularizationPendingStatus(status: string): boolean {
  return isPendingStatus(status);
}

/**
 * Approved statuses for regularization requests
 */
export const REGULARIZATION_APPROVED_STATUSES = [WorkflowStatus.APPROVED];

/**
 * Rejected statuses for regularization requests
 */
export const REGULARIZATION_REJECTED_STATUSES = [WorkflowStatus.REJECTED];

@Injectable()
export class RegularizationRepositoryV2 extends BaseRepository<AttendanceRegularizationDocumentV2> {
  constructor(
    @InjectModel(AttendanceRegularizationV2.name)
    private readonly regularizationModel: Model<AttendanceRegularizationDocumentV2>,
  ) {
    super(regularizationModel);
  }

  /**
   * Find regularization requests with filters and pagination
   */
  async findRegularizations(
    organizationId: Types.ObjectId | null,
    filter: FilterQuery<AttendanceRegularizationDocumentV2>,
    options?: {
      page?: number;
      limit?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
      populate?: string | string[];
      statuses?: string[]; // Add status filter to apply before pagination
      /** When provided with allowedUserIdsForActorOr, adds OR: show reportees' requests OR items pending current user's approval (L3 etc.) */
      actorId?: Types.ObjectId;
      allowedUserIdsForActorOr?: Types.ObjectId[];
    },
  ): Promise<{ data: AttendanceRegularizationDocumentV2[]; total: number }> {
    const isPaginated = options?.limit !== undefined;
    const sortBy = options?.sortBy ?? 'createdAt';
    const sortOrder = options?.sortOrder === 'asc' ? 1 : -1;

    const paginationStages = isPaginated
      ? [{ $skip: ((options.page ?? 1) - 1) * options.limit! }, { $limit: options.limit! }]
      : [];

    const baseFilter = {
      ...filter,
    } as FilterQuery<AttendanceRegularizationDocumentV2>;
    if (options?.statuses?.length) {
      baseFilter.approvalInstanceId = { $exists: true, $ne: null };
    }

    const pipeline: PipelineStage[] = [
      { $match: baseFilter },

      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: 'userContext',
        },
      },
      { $unwind: '$userContext' },

      ...(organizationId ? [{ $match: { 'userContext.organizationId': organizationId } }] : []),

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

      ...(options?.actorId && options?.allowedUserIdsForActorOr !== undefined
        ? [
            {
              $match: (() => {
                const hasOnlyTerminal =
                  options!.statuses?.length &&
                  !options!.statuses!.includes('pending') &&
                  options!.statuses!.some((s) => TERMINAL_WORKFLOW_STATUSES.includes(s));
                const reporteeIds = options!.allowedUserIdsForActorOr!;
                if (hasOnlyTerminal) {
                  const orClauses: Record<string, unknown>[] = [];
                  if (reporteeIds.length > 0) {
                    orClauses.push({ userId: { $in: reporteeIds } });
                  }
                  orClauses.push({
                    'approvalInstance.steps': {
                      $elemMatch: {
                        actorId: options!.actorId,
                        decision: {
                          $in: ['approved', 'rejected', 'cancelled'],
                        },
                      },
                    },
                  });
                  return { $or: orClauses };
                }
                return {
                  $or: [
                    { userId: { $in: reporteeIds } },
                    { 'approvalInstance.currentActorIds': options!.actorId },
                  ],
                };
              })(),
            },
          ]
        : []),

      ...(options?.statuses && options.statuses.length > 0
        ? [
            (() => {
              const orClauses: Record<string, unknown>[] = [];
              if (options!.statuses!.includes('pending')) {
                orClauses.push({
                  $and: [
                    { approvalInstance: { $ne: null } },
                    { 'approvalInstance.status': { $regex: /^pending/i } },
                  ],
                });
              }
              const terminal = options!.statuses!.filter((s) =>
                TERMINAL_WORKFLOW_STATUSES.includes(s),
              );
              if (terminal.length) {
                orClauses.push({
                  $and: [
                    { approvalInstance: { $ne: null } },
                    { 'approvalInstance.status': { $in: terminal } },
                  ],
                });
              }
              return orClauses.length ? [{ $match: { $or: orClauses } }] : [];
            })(),
          ].flat()
        : []),

      { $sort: { [sortBy]: sortOrder } },

      {
        $facet: {
          data: [
            ...paginationStages,
            {
              $lookup: {
                from: 'user_profiles_v2',
                localField: 'userContext._id',
                foreignField: 'userId',
                as: 'userProfile',
              },
            },
            {
              $unwind: {
                path: '$userProfile',
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $lookup: {
                from: 'master_configs_v2',
                localField: 'regularizationType',
                foreignField: '_id',
                as: 'regTypeDoc',
              },
            },
            {
              $unwind: {
                path: '$regTypeDoc',
                preserveNullAndEmptyArrays: true,
              },
            },

            {
              $addFields: {
                userId: {
                  $mergeObjects: ['$userContext', { profileId: '$userProfile' }],
                },
                regularizationType: '$regTypeDoc',
                approvalInstanceId: '$approvalInstance',
              },
            },
          ],
          totalCount: [{ $count: 'count' }],
        },
      },
    ];

    const result = await this.regularizationModel.aggregate(pipeline).exec();
    const data = result[0]?.data || [];
    const total = result[0]?.totalCount?.[0]?.count || 0;

    return { data, total };
  }

  async findPendingRegularizationsForManager(
    managerId: string,
    startDate?: Date,
    endDate?: Date,
    options: { page: number; limit: number } = { page: 1, limit: 20 },
  ) {
    const skip = (options.page - 1) * options.limit;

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
          'approvalInstance.currentActorIds': this.toObjectIdStrict(managerId),
          'approvalInstance.status': { $regex: /^pending_/i },
          'approvalInstance.isCompleted': false,
        },
      },

      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'userId',
          foreignField: 'userId',
          as: 'userDetails',
        },
      },
      { $unwind: { path: '$userDetails', preserveNullAndEmptyArrays: true } },

      {
        $lookup: {
          from: 'master_configs_v2',
          localField: 'regularizationType',
          foreignField: '_id',
          as: 'regTypeConfig',
        },
      },
      { $unwind: { path: '$regTypeConfig', preserveNullAndEmptyArrays: true } },

      { $sort: { date: 1 } },

      { $skip: skip },
      { $limit: options.limit },

      {
        $project: {
          _id: 1,
          date: 1,
          requestedCheckInTime: 1,
          requestedCheckOutTime: 1,
          reason: 1,
          userName: {
            $trim: {
              input: {
                $concat: [
                  { $ifNull: ['$userDetails.firstName', 'N/A'] },
                  ' ',
                  { $ifNull: ['$userDetails.lastName', ''] },
                ],
              },
            },
          },
          regularizationType: {
            $ifNull: ['$regTypeConfig.displayName', 'N/A'],
          },
          statusLabel: '$approvalInstance.statusLabel',
        },
      },
    ];

    const data = await this.model.aggregate(pipeline).exec();
    return { data };
  }

  /**
   * Find pending regularization for the same date (to prevent duplicates)
   */
  async findPendingForDate(
    userId: string | Types.ObjectId,
    date: Date,
    excludeRequestId?: string | Types.ObjectId,
  ): Promise<AttendanceRegularizationDocumentV2[]> {
    const userObjectId = this.toObjectIdStrict(userId);

    // Normalize date to start of day for comparison
    const startOfDay = new Date(date);
    startOfDay.setUTCHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setUTCHours(23, 59, 59, 999);

    // Note: Status filtering now requires joining with ApprovalInstance
    // For now, we'll check all and filter by ApprovalInstance status after population
    const filter: FilterQuery<AttendanceRegularizationDocumentV2> = {
      userId: userObjectId,
      date: { $gte: startOfDay, $lte: endOfDay },
    };

    if (excludeRequestId) {
      filter._id = { $ne: this.toObjectIdStrict(excludeRequestId) };
    }

    return this.findMany(filter);
  }

  /**
   * Find pending regularization requests for an actor (approver)
   * Filters by ApprovalInstance currentActorId and status
   */
  async findPendingForActor(
    actorId: string | Types.ObjectId,
    options?: { page?: number; limit?: number },
  ): Promise<{ data: AttendanceRegularizationDocumentV2[]; total: number }> {
    const actorObjectId = this.toObjectIdStrict(actorId);

    // Use aggregation to join with ApprovalInstance
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pipeline: any[] = [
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
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $match: {
          'approvalInstance.currentActorIds': actorObjectId,
          'approvalInstance.isCompleted': false,
        },
      },
      {
        $sort: { createdAt: -1 },
      },
    ];

    const page = options?.page ?? 1;
    const limit = options?.limit ?? 10;
    const skip = (page - 1) * limit;

    const [data, totalResult] = await Promise.all([
      this.regularizationModel.aggregate([...pipeline, { $skip: skip }, { $limit: limit }]),
      this.regularizationModel.aggregate([...pipeline, { $count: 'total' }]),
    ]);

    // Populate ApprovalInstance for each result
    const populatedData = await Promise.all(
      data.map(async (doc) => {
        const populated = await this.regularizationModel
          .findById(doc._id)
          .populate('approvalInstanceId')
          .exec();
        return populated!;
      }),
    );

    return {
      data: populatedData,
      total: totalResult[0]?.total ?? 0,
    };
  }

  /**
   * Find regularization requests by user IDs
   */
  async findByUserIds(
    userIds: (string | Types.ObjectId)[],
    filter?: FilterQuery<AttendanceRegularizationDocumentV2>,
    options?: {
      page?: number;
      limit?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    },
  ): Promise<{ data: AttendanceRegularizationDocumentV2[]; total: number }> {
    const userObjectIds = userIds.map((id) => this.toObjectIdStrict(id));

    const combinedFilter: FilterQuery<AttendanceRegularizationDocumentV2> = {
      ...filter,
      userId: { $in: userObjectIds },
    };

    return this.findAll(combinedFilter, options);
  }

  /**
   * Update regularization request approval instance reference
   * Status and actor info are stored in ApprovalInstance, not here
   */
  async updateApprovalInstance(
    requestId: string | Types.ObjectId,
    approvalInstanceId: Types.ObjectId,
  ): Promise<AttendanceRegularizationDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(requestId);

    return this.regularizationModel
      .findByIdAndUpdate(
        objectId,
        {
          $set: {
            approvalInstanceId,
          },
        },
        { new: true },
      )
      .populate('approvalInstanceId')
      .exec();
  }

  /**
   * Update approval instance reference and/or rejection reason after workflow action.
   * Use this to persist rejection reason from workflow and optionally set approval instance in one update.
   */
  async updateAfterWorkflowAction(
    requestId: string | Types.ObjectId,
    update: {
      approvalInstanceId?: Types.ObjectId;
      rejectionReason?: string | null;
    },
  ): Promise<AttendanceRegularizationDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(requestId);
    const $set: Record<string, unknown> = {};
    if (update.approvalInstanceId !== undefined) {
      $set.approvalInstanceId = update.approvalInstanceId;
    }
    if (update.rejectionReason !== undefined) {
      $set.rejectionReason = update.rejectionReason ?? null;
    }
    if (Object.keys($set).length === 0) {
      return this.regularizationModel.findById(objectId).populate('approvalInstanceId').exec();
    }
    return this.regularizationModel
      .findByIdAndUpdate(objectId, { $set }, { new: true })
      .populate('approvalInstanceId')
      .exec();
  }

  /**
   * Mark attendance as updated for a regularization request
   */
  async markAttendanceUpdated(
    requestId: string | Types.ObjectId,
  ): Promise<AttendanceRegularizationDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(requestId);

    return this.regularizationModel
      .findByIdAndUpdate(objectId, { $set: { attendanceUpdated: true } }, { new: true })
      .exec();
  }

  /**
   * Count regularizations by type
   */
  async countByType(
    userId?: string | Types.ObjectId,
  ): Promise<Array<{ typeId: string; count: number }>> {
    // Note: Status filtering now requires joining with ApprovalInstance
    // This method returns counts grouped by regularizationType ObjectId
    const filter: FilterQuery<AttendanceRegularizationDocumentV2> = {};

    if (userId) {
      filter.userId = this.toObjectIdStrict(userId);
    }

    const result = await this.regularizationModel
      .aggregate([
        { $match: filter },
        { $group: { _id: '$regularizationType', count: { $sum: 1 } } },
      ])
      .exec();

    return result.map((item) => ({
      typeId: item._id?.toString() || '',
      count: item.count || 0,
    }));
  }

  /**
   * Get counts by status for report (total, pending, approved, rejected).
   * Status is read from ApprovalInstance via lookup.
   */
  async getReportStats(organizationId: Types.ObjectId | null): Promise<{
    total: number;
    pending: number;
    approved: number;
    rejected: number;
  }> {
    const pipeline: PipelineStage[] = [];

    // 1. Join with users_v2 to get the user's organization context
    pipeline.push({
      $lookup: {
        from: 'users_v2',
        localField: 'userId',
        foreignField: '_id',
        as: 'userData',
      },
    });

    // 2. Flatten the user data
    pipeline.push({
      $unwind: '$userData',
    });

    // 3. Conditional Match: If organizationId is provided, filter by it
    if (organizationId) {
      pipeline.push({
        $match: { 'userData.organizationId': organizationId },
      });
    }

    // 4. Join with approval_instances_v2
    pipeline.push(
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: 'approvalInstance', // Renamed for clarity to avoid overwriting the ID field
        },
      },
      {
        $unwind: {
          path: '$approvalInstance',
          preserveNullAndEmptyArrays: true,
        },
      },
    );

    // 5. Facet for stats
    pipeline.push({
      $facet: {
        total: [{ $count: 'count' }],
        pending: [
          {
            $match: {
              'approvalInstance.status': {
                $regex: /^pending_/i,
              },
            },
          },
          { $count: 'count' },
        ],
        approved: [
          {
            $match: {
              'approvalInstance.status': {
                $in: REGULARIZATION_APPROVED_STATUSES,
              },
            },
          },
          { $count: 'count' },
        ],
        rejected: [
          {
            $match: {
              'approvalInstance.status': {
                $in: REGULARIZATION_REJECTED_STATUSES,
              },
            },
          },
          { $count: 'count' },
        ],
      },
    });

    const result = await this.regularizationModel.aggregate(pipeline).exec();
    const facet = result[0] ?? {};

    return {
      total: facet.total?.[0]?.count ?? 0,
      pending: facet.pending?.[0]?.count ?? 0,
      approved: facet.approved?.[0]?.count ?? 0,
      rejected: facet.rejected?.[0]?.count ?? 0,
    };
  }
}
