import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, PipelineStage, Types } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import {
  LeaveRequestDocumentV2,
  LeaveRequestV2,
  LeaveTransactionDocumentV2,
  LeaveTransactionType,
  LeaveTransactionV2,
} from './schemas';
import { isPendingStatus, TERMINAL_WORKFLOW_STATUSES, WorkflowStatus } from '../common/constants';

/**
 * Check if a status is pending (matches pending_seq_* pattern)
 */
export const LEAVE_PENDING_STATUSES: string[] = [];

/**
 * Helper to check if a status is a leave pending status
 */
export function isLeavePendingStatus(status: string): boolean {
  return isPendingStatus(status);
}

/**
 * Approved statuses for leave requests
 */
export const LEAVE_APPROVED_STATUSES = [WorkflowStatus.APPROVED];

/**
 * Rejected / inactive statuses for leave requests (includes pulled-back)
 */
export const LEAVE_REJECTED_STATUSES = [WorkflowStatus.REJECTED, WorkflowStatus.PULLED_BACK];

@Injectable()
export class LeaveRepositoryV2 extends BaseRepository<LeaveRequestDocumentV2> {
  constructor(
    @InjectModel(LeaveRequestV2.name)
    private readonly leaveRequestModel: Model<LeaveRequestDocumentV2>,
    @InjectModel(LeaveTransactionV2.name)
    private readonly leaveTransactionModel: Model<LeaveTransactionDocumentV2>,
  ) {
    super(leaveRequestModel);
  }

  // ============================================
  // LEAVE REQUEST OPERATIONS
  // ============================================

  /**
   * Find leave requests with filters and pagination
   */
  async findLeaveRequests(
    filter: FilterQuery<LeaveRequestDocumentV2>,
    organizationId: Types.ObjectId | null,
    options?: {
      page?: number;
      limit?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
      populate?: string | string[];
      statuses?: string[];
      actorId?: Types.ObjectId;
      allowedUserIdsForActorOr?: Types.ObjectId[];
    },
  ): Promise<{ data: LeaveRequestDocumentV2[]; total: number }> {
    const sortBy = options?.sortBy ?? 'createdAt';
    const sortOrder = options?.sortOrder === 'asc' ? 1 : -1;
    const isPaginated = options?.limit !== undefined;

    // Define pagination inside a single pipeline logic
    const paginationStages = isPaginated
      ? [{ $skip: ((options?.page ?? 1) - 1) * options!.limit! }, { $limit: options!.limit! }]
      : [];

    // When filtering by status, only process leaves that have an approval instance
    const baseFilter = { ...filter } as FilterQuery<LeaveRequestDocumentV2>;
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
          as: 'user',
        },
      },
      { $unwind: '$user' },
      ...(organizationId ? [{ $match: { 'user.organizationId': organizationId } }] : []),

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
                // For history: show reportees' leaves OR leaves I approved/rejected (steps.actorId).
                // For pending: show reportees' leaves OR items pending my approval (currentActorIds).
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

      ...(options?.statuses?.length
        ? [
            (() => {
              const orClauses: Record<string, unknown>[] = [];
              if (options!.statuses!.includes('pending')) {
                // Match dynamic (pending_seq_*) and legacy (pending_l1, pending_l2, pending_admin)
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
              $addFields: {
                userId: '$user',
                approvalInstanceId: '$approvalInstance',
              },
            },
            {
              $lookup: {
                from: 'master_configs_v2',
                localField: 'leaveType',
                foreignField: '_id',
                as: 'leaveType',
              },
            },
            {
              $unwind: { path: '$leaveType', preserveNullAndEmptyArrays: true },
            },
          ],
          totalCount: [{ $count: 'count' }],
        },
      },
    ];

    const result = await this.model.aggregate(pipeline).exec();

    const data = result[0]?.data || [];
    const total = result[0]?.totalCount?.[0]?.count || 0;

    return { data, total };
  }

  /**
   * Find overlapping leave requests for a user.
   * Only counts leaves that are PENDING or APPROVED (status from ApprovalInstance).
   * Rejected and pulled-back leaves are excluded so they do not block new requests.
   */
  async findOverlappingLeaves(
    userId: string | Types.ObjectId,
    startDate: Date,
    endDate: Date,
    excludeRequestId?: string | Types.ObjectId,
  ): Promise<LeaveRequestDocumentV2[]> {
    const userObjectId = this.toObjectIdStrict(userId);

    const matchFilter: FilterQuery<LeaveRequestDocumentV2> = {
      userId: userObjectId,
      $or: [{ startDate: { $lte: endDate }, endDate: { $gte: startDate } }],
    };
    if (excludeRequestId) {
      matchFilter._id = { $ne: this.toObjectIdStrict(excludeRequestId) };
    }

    const pipeline: PipelineStage[] = [
      { $match: matchFilter },
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: '_instance',
        },
      },
      { $unwind: { path: '$_instance', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          '_instance.status': {
            $in: [...LEAVE_PENDING_STATUSES, ...LEAVE_APPROVED_STATUSES],
          },
        },
      },
      { $project: { _instance: 0 } },
    ];

    const docs = await this.leaveRequestModel.aggregate(pipeline).exec();
    return docs as LeaveRequestDocumentV2[];
  }

  /**
   * Find pending leave requests for an actor (approver)
   * Filters by ApprovalInstance currentActorId and status
   */
  async findPendingForActor(
    actorId: string | Types.ObjectId,
    options?: { page?: number; limit?: number },
  ): Promise<{ data: LeaveRequestDocumentV2[]; total: number }> {
    const actorObjectId = this.toObjectIdStrict(actorId);

    // Use aggregation to join with ApprovalInstance
    const pipeline: PipelineStage[] = [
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
      this.leaveRequestModel.aggregate([...pipeline, { $skip: skip }, { $limit: limit }]),
      this.leaveRequestModel.aggregate([...pipeline, { $count: 'total' }]),
    ]);

    // Populate ApprovalInstance for each result
    const populatedData = await Promise.all(
      data.map(async (doc) => {
        const populated = await this.leaveRequestModel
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
   * Find leave requests by user IDs
   */
  async findByUserIds(
    userIds: (string | Types.ObjectId)[],
    filter?: FilterQuery<LeaveRequestDocumentV2>,
    options?: {
      page?: number;
      limit?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    },
  ): Promise<{ data: LeaveRequestDocumentV2[]; total: number }> {
    const userObjectIds = userIds.map((id) => this.toObjectIdStrict(id));

    const combinedFilter: FilterQuery<LeaveRequestDocumentV2> = {
      ...filter,
      userId: { $in: userObjectIds },
    };

    return this.findAll(combinedFilter, options);
  }

  /**
   * Update leave request approval instance reference
   * Status and actor info are stored in ApprovalInstance, not here
   */
  async updateApprovalInstance(
    requestId: string | Types.ObjectId,
    approvalInstanceId: Types.ObjectId,
  ): Promise<LeaveRequestDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(requestId);

    return this.leaveRequestModel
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

  // ============================================
  // LEAVE TRANSACTION OPERATIONS (GENERIC)
  // ============================================

  /**
   * Create a leave transaction (credit or debit)
   * Generic method that can create either credits or debits based on type
   */
  async createTransaction(
    data: Partial<LeaveTransactionDocumentV2>,
    transactionType: LeaveTransactionType,
  ): Promise<LeaveTransactionDocumentV2> {
    const transaction = new this.leaveTransactionModel({
      ...data,
      type: transactionType,
    });
    return transaction.save();
  }

  /**
   * Find transactions (credits or debits) for a user
   * Generic method that can fetch either credits or debits based on type
   */
  async findTransactions(
    userId: string | Types.ObjectId,
    transactionType: LeaveTransactionType,
    options?: {
      leaveType?: string | Types.ObjectId;
      year?: number;
      month?: number;
      populate?: boolean;
    },
  ): Promise<LeaveTransactionDocumentV2[]> {
    const userObjectId = this.toObjectIdStrict(userId);

    const filter: FilterQuery<LeaveTransactionDocumentV2> = {
      userId: userObjectId,
      type: transactionType,
    };

    if (options?.leaveType) {
      filter.leaveType = this.toObjectIdStrict(options.leaveType);
    }

    if (options?.year) {
      filter.year = options.year;
    }

    if (options?.month) {
      filter.month = options.month;
    }

    let query = this.leaveTransactionModel.find(filter).sort({ createdAt: -1 });

    if (options?.populate) {
      // User table has email only; fullName comes from UserProfile via service layer
      query = query
        .populate('userId', 'workEmail')
        .populate('leaveType', 'displayName filterCode categoryCode')
        .populate('createdBy', 'workEmail');
    }

    return query.exec();
  }

  /**
   * Find all transactions (both credits and debits) with optional filters
   * Used for getting combined transaction history
   */
  async findAllTransactions(
    organizationId: string | null,
    options?: {
      userId?: string | Types.ObjectId;
      userIds?: (string | Types.ObjectId)[];
      leaveType?: string | Types.ObjectId;
      year?: number;
      month?: number;
      populate?: boolean;
    },
  ) {
    const pipeline: PipelineStage[] = [];

    // 1. Initial Match (Direct Transaction filters)
    const initialMatch: FilterQuery<LeaveTransactionDocumentV2> = {};
    if (options?.userIds && options.userIds.length > 0) {
      initialMatch.userId = {
        $in: options.userIds.map((id) => this.toObjectIdStrict(id)),
      };
    } else if (options?.userId) {
      initialMatch.userId = this.toObjectIdStrict(options.userId);
    }
    if (options?.leaveType) initialMatch.leaveType = this.toObjectIdStrict(options.leaveType);
    if (options?.year) initialMatch.year = options.year;
    if (options?.month) initialMatch.month = options.month;

    pipeline.push({ $match: initialMatch });

    // 2. Lookup User and Match Organization
    pipeline.push(
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: 'userDoc',
        },
      },
      { $unwind: '$userDoc' },
    );

    // Filter by Org if provided
    if (organizationId) {
      pipeline.push({
        $match: {
          'userDoc.organizationId': this.toObjectIdStrict(organizationId),
        },
      });
    }

    // 3. Lookup LeaveType (Always needed for the structure you want)
    pipeline.push(
      {
        $lookup: {
          from: 'master_configs_v2',
          localField: 'leaveType',
          foreignField: '_id',
          as: 'ltDoc',
        },
      },
      { $unwind: { path: '$ltDoc', preserveNullAndEmptyArrays: true } },
    );

    // 4. Final Projection to match your exact JSON structure
    pipeline.push({
      $project: {
        _id: 0,
        id: { $toString: '$_id' },
        type: 1,
        days: 1,
        reason: 1,
        month: 1,
        year: 1,
        creditedOn: 1,
        createdAt: 1,
        updatedAt: 1,
        userId: {
          id: { $toString: '$userDoc._id' },
          workEmail: '$userDoc.workEmail',
        },
        leaveType: {
          id: { $toString: '$ltDoc._id' },
          categoryCode: '$ltDoc.categoryCode',
          displayName: '$ltDoc.displayName',
          filterCode: '$ltDoc.filterCode',
        },
      },
    });

    pipeline.push({ $sort: { createdAt: -1 } });

    return this.leaveTransactionModel.aggregate(pipeline).exec();
  }

  /**
   * Get total transaction days (credits or debits) for a user by leave type
   * Generic method that can sum either credits or debits based on type
   */
  async getTotalTransactions(
    userId: string | Types.ObjectId,
    leaveType: string | Types.ObjectId,
    transactionType: LeaveTransactionType,
    year?: number,
  ): Promise<number> {
    const userObjectId = this.toObjectIdStrict(userId);
    const leaveTypeObjectId = this.toObjectIdStrict(leaveType);

    const baseMatch: FilterQuery<LeaveTransactionDocumentV2> = {
      userId: userObjectId,
      leaveType: leaveTypeObjectId,
      type: transactionType,
    };

    // When year is provided: include transactions for that year OR with no year set (legacy/unset)
    // so that balance report shows actual data instead of 0 when credits exist without year.
    let filter: FilterQuery<LeaveTransactionDocumentV2> = baseMatch;
    if (year !== undefined && year !== null) {
      filter = {
        $and: [
          baseMatch,
          {
            $or: [{ year }, { year: null }, { year: { $exists: false } }],
          },
        ],
      };
    }

    const result = await this.leaveTransactionModel
      .aggregate([{ $match: filter }, { $group: { _id: null, total: { $sum: '$days' } } }])
      .exec();

    return result[0]?.total ?? 0;
  }

  // ============================================
  // BALANCE CALCULATIONS
  // ============================================

  /**
   * Get total approved (availed) leave days for a user by leave type.
   * Source of truth: leave requests whose approval instance is APPROVED and completed.
   * Used for balance = credited - approved days.
   */
  async getApprovedLeaveDays(
    userId: string | Types.ObjectId,
    leaveType: string | Types.ObjectId,
    year?: number,
  ): Promise<number> {
    const userObjectId = this.toObjectIdStrict(userId);
    const leaveTypeObjectId = this.toObjectIdStrict(leaveType);

    const matchFilter: FilterQuery<LeaveRequestDocumentV2> = {
      userId: userObjectId,
      leaveType: leaveTypeObjectId,
    };
    if (year !== undefined && year !== null) {
      const startOfYear = new Date(Date.UTC(year, 0, 1));
      const endOfYear = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
      matchFilter.startDate = { $gte: startOfYear, $lte: endOfYear };
    }

    const pipeline: PipelineStage[] = [
      { $match: matchFilter },
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: '_instance',
        },
      },
      { $unwind: { path: '$_instance', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          '_instance.status': { $in: LEAVE_APPROVED_STATUSES },
          '_instance.isCompleted': true,
        },
      },
      { $group: { _id: null, total: { $sum: '$days' } } },
    ];

    const result = await this.leaveRequestModel.aggregate(pipeline).exec();
    return result[0]?.total ?? 0;
  }

  /**
   * Get leave balance for a user by leave type.
   * Balance = credited - used - pending (pending leaves are immediately reserved from available).
   */
  async getLeaveBalance(
    userId: string | Types.ObjectId,
    leaveType: string | Types.ObjectId,
    year?: number,
  ): Promise<{
    credited: number;
    used: number;
    pending: number;
    available: number;
  }> {
    const [credited, used, pending] = await Promise.all([
      this.getTotalTransactions(userId, leaveType, LeaveTransactionType.CREDIT, year),
      this.getApprovedLeaveDays(userId, leaveType, year),
      this.getPendingDays(userId, leaveType, year),
    ]);

    return {
      credited,
      used,
      pending,
      available: credited - used - pending,
    };
  }

  /**
   * Get pending leave days for a user by leave type.
   * Uses approval instance status (pending + not completed), not leave request document.
   */
  async getPendingDays(
    userId: string | Types.ObjectId,
    leaveType: string | Types.ObjectId,
    year?: number,
  ): Promise<number> {
    const userObjectId = this.toObjectIdStrict(userId);
    const leaveTypeObjectId = this.toObjectIdStrict(leaveType);

    const matchFilter: FilterQuery<LeaveRequestDocumentV2> = {
      userId: userObjectId,
      leaveType: leaveTypeObjectId,
    };
    if (year) {
      const startOfYear = new Date(Date.UTC(year, 0, 1));
      const endOfYear = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
      matchFilter.startDate = { $gte: startOfYear, $lte: endOfYear };
    }

    const pipeline: PipelineStage[] = [
      { $match: matchFilter },
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: '_instance',
        },
      },
      { $unwind: { path: '$_instance', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          '_instance.isCompleted': false,
        },
      },
      { $group: { _id: null, total: { $sum: '$days' } } },
    ];

    const result = await this.leaveRequestModel.aggregate(pipeline).exec();
    return result[0]?.total ?? 0;
  }

  /**
   * Get count of leave requests in pending status for a user (optionally for a year).
   * Uses approval instance status and isCompleted, not leave request document.
   */
  async getPendingRequestCount(userId: string | Types.ObjectId, year?: number): Promise<number> {
    const userObjectId = this.toObjectIdStrict(userId);

    const matchFilter: FilterQuery<LeaveRequestDocumentV2> = {
      userId: userObjectId,
    };
    if (year) {
      const startOfYear = new Date(Date.UTC(year, 0, 1));
      const endOfYear = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
      matchFilter.startDate = { $gte: startOfYear, $lte: endOfYear };
    }

    const pipeline: PipelineStage[] = [
      { $match: matchFilter },
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: '_instance',
        },
      },
      { $unwind: { path: '$_instance', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          '_instance.isCompleted': false,
        },
      },
      { $count: 'count' },
    ];

    const result = await this.leaveRequestModel.aggregate(pipeline).exec();
    return result[0]?.count ?? 0;
  }

  /**
   * Get count of leave requests in approved status for a user (approval instance status = APPROVED).
   * Used for user dashboard stats.
   */
  async countApprovedLeaveRequestsByUser(
    userId: string | Types.ObjectId,
    year?: number,
  ): Promise<number> {
    const userObjectId = this.toObjectIdStrict(userId);
    const matchFilter: FilterQuery<LeaveRequestDocumentV2> = {
      userId: userObjectId,
    };
    if (year) {
      const startOfYear = new Date(Date.UTC(year, 0, 1));
      const endOfYear = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
      matchFilter.startDate = { $gte: startOfYear, $lte: endOfYear };
    }
    const pipeline: PipelineStage[] = [
      { $match: matchFilter },
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: '_instance',
        },
      },
      { $unwind: { path: '$_instance', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          '_instance.status': { $in: LEAVE_APPROVED_STATUSES },
          '_instance.isCompleted': true,
        },
      },
      { $count: 'count' },
    ];
    const result = await this.leaveRequestModel.aggregate(pipeline).exec();
    return result[0]?.count ?? 0;
  }

  /**
   * Get total count of leave requests in approved status across all users (approval instance status = APPROVED).
   * Used for admin dashboard stats.
   */
  async countAllApprovedLeaveRequests(): Promise<number> {
    const pipeline: PipelineStage[] = [
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: '_instance',
        },
      },
      { $unwind: { path: '$_instance', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          '_instance.status': { $in: LEAVE_APPROVED_STATUSES },
          '_instance.isCompleted': true,
        },
      },
      { $count: 'count' },
    ];
    const result = await this.leaveRequestModel.aggregate(pipeline).exec();
    return result[0]?.count ?? 0;
  }

  /**
   * Get count of approved leave requests in the current quarter (past 3 months, calendar quarter UTC).
   * Used for admin dashboard stats so "Approved Leaves" is scoped to this quarter only.
   * @param organizationId - When set, scope to users in this organization. null = all orgs.
   */
  async countAllApprovedLeaveRequestsInCurrentQuarter(
    organizationId?: Types.ObjectId | null,
  ): Promise<number> {
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const quarterStartMonth = Math.floor(month / 3) * 3;
    const startOfQuarter = new Date(Date.UTC(year, quarterStartMonth, 1));
    const endOfQuarter = new Date(Date.UTC(year, quarterStartMonth + 3, 0, 23, 59, 59, 999));

    const pipeline: PipelineStage[] = [
      {
        $match: {
          startDate: { $gte: startOfQuarter, $lte: endOfQuarter },
        },
      },
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: '$user' },
      ...(organizationId ? [{ $match: { 'user.organizationId': organizationId } }] : []),
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: '_instance',
        },
      },
      { $unwind: { path: '$_instance', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          '_instance.status': { $in: LEAVE_APPROVED_STATUSES },
          '_instance.isCompleted': true,
        },
      },
      { $count: 'count' },
    ];
    const result = await this.leaveRequestModel.aggregate(pipeline).exec();
    return result[0]?.count ?? 0;
  }

  /**
   * Get total count of leave requests in any pending status (pending_l1, pending, pending_l2, submitted, pending_admin).
   * Uses approval instance status, not leave request document. Used for dashboard stats.
   * @param organizationId - When set, scope to users in this organization. null = all orgs.
   */
  async countAllPendingLeaveRequests(organizationId?: Types.ObjectId | null): Promise<number> {
    const pipeline: PipelineStage[] = [
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: '$user' },
      ...(organizationId ? [{ $match: { 'user.organizationId': organizationId } }] : []),
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: '_instance',
        },
      },
      { $unwind: { path: '$_instance', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          '_instance.isCompleted': false,
        },
      },
      { $count: 'count' },
    ];

    const result = await this.leaveRequestModel.aggregate(pipeline).exec();
    return result[0]?.count ?? 0;
  }
}
