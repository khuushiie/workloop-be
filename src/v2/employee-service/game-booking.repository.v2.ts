import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, PipelineStage, Types, UpdateQuery } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import { GameBookingDocumentV2, GameBookingV2 } from './schemas/game-booking.schema.v2';
import { TERMINAL_WORKFLOW_STATUSES, WorkflowStatus } from '../common/constants/workflow.constants';

export interface GameBookingFindAllOptions {
  organizationId?: string | Types.ObjectId | null;
  statuses?: string[];
  userId?: string;
  gameId?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class GameBookingRepositoryV2 extends BaseRepository<GameBookingDocumentV2> {
  constructor(
    @InjectModel(GameBookingV2.name)
    private readonly gameBookingModel: Model<GameBookingDocumentV2>,
  ) {
    super(gameBookingModel);
  }

  // ============================================================
  // BOOKING CONFLICT DETECTION
  // ============================================================

  /** Terminal statuses that indicate the booking is no longer active (for conflict detection) */
  private static readonly INACTIVE_STATUSES = [
    WorkflowStatus.CANCELLED,
    WorkflowStatus.REJECTED,
    WorkflowStatus.PULLED_BACK,
  ];

  /**
   * Check if there is an overlapping booking for the same game.
   * Uses the approval instance status (source of truth) to exclude dead bookings.
   */
  async hasConflict(
    gameId: string | Types.ObjectId,
    startTime: Date,
    endTime: Date,
    excludeBookingId?: string | Types.ObjectId,
  ): Promise<boolean> {
    const matchStage: Record<string, unknown> = {
      gameId: this.toObjectIdStrict(gameId),
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    };

    if (excludeBookingId) {
      matchStage._id = { $ne: this.toObjectIdStrict(excludeBookingId) };
    }

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: '_approvalInstance',
        },
      },
      {
        $unwind: {
          path: '$_approvalInstance',
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $match: {
          '_approvalInstance.status': {
            $nin: GameBookingRepositoryV2.INACTIVE_STATUSES,
          },
        },
      },
      { $limit: 1 },
      { $count: 'count' },
    ];

    const [result] = await this.gameBookingModel.aggregate(pipeline).exec();
    return (result?.count ?? 0) > 0;
  }

  // ============================================================
  // BOOKING QUERIES
  // ============================================================

  async findAllBookings(
    options: GameBookingFindAllOptions,
  ): Promise<{ data: GameBookingDocumentV2[]; total: number }> {
    const page = options.page ?? 1;
    const limit = options.limit ?? 10;

    const matchStage: FilterQuery<GameBookingDocumentV2> = {};

    if (options.organizationId) {
      matchStage.organizationId = this.toObjectIdStrict(options.organizationId);
    }
    if (options.userId) {
      matchStage.createdBy = this.toObjectIdStrict(options.userId);
    }
    if (options.gameId) {
      matchStage.gameId = this.toObjectIdStrict(options.gameId);
    }
    if (options.startDate || options.endDate) {
      matchStage.startTime = {};
      if (options.startDate) {
        matchStage.startTime.$gte = new Date(options.startDate);
      }
      if (options.endDate) {
        matchStage.startTime.$lte = new Date(options.endDate);
      }
    }

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      {
        $lookup: {
          from: 'approval_instances_v2',
          localField: 'approvalInstanceId',
          foreignField: '_id',
          as: '_approvalInstance',
        },
      },
      {
        $unwind: {
          path: '$_approvalInstance',
          preserveNullAndEmptyArrays: true,
        },
      },
      ...(options.statuses?.length
        ? [
            (() => {
              const orClauses: Record<string, unknown>[] = [];
              if (options.statuses!.includes('pending')) {
                orClauses.push({
                  '_approvalInstance.status': { $regex: /^pending/i },
                });
              }
              const terminal = options.statuses!.filter((s) =>
                TERMINAL_WORKFLOW_STATUSES.includes(s),
              );
              if (terminal.length) {
                orClauses.push({
                  '_approvalInstance.status': { $in: terminal },
                });
              }
              return orClauses.length === 1
                ? ({ $match: orClauses[0] } as PipelineStage)
                : ({ $match: { $or: orClauses } } as PipelineStage);
            })(),
          ]
        : []),
    ];

    if (options.search?.trim()) {
      const escaped = options.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      pipeline.push(
        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'gameId',
            foreignField: '_id',
            as: '_game',
          },
        },
        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: 'createdBy',
            foreignField: 'userId',
            as: '_creatorProfile',
          },
        },
        {
          $addFields: {
            _gameName: { $arrayElemAt: ['$_game.displayName', 0] },
            _creatorFullName: {
              $trim: {
                input: {
                  $let: {
                    vars: { p: { $arrayElemAt: ['$_creatorProfile', 0] } },
                    in: {
                      $concat: [
                        { $ifNull: ['$$p.firstName', ''] },
                        ' ',
                        { $ifNull: ['$$p.lastName', ''] },
                      ],
                    },
                  },
                },
              },
            },
          },
        },
        {
          $match: {
            $or: [
              { _gameName: { $regex: escaped, $options: 'i' } },
              { _creatorFullName: { $regex: escaped, $options: 'i' } },
            ],
          },
        },
      );
    }

    pipeline.push(
      { $sort: { createdAt: -1 as const } },
      {
        $facet: {
          data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          total: [{ $count: 'count' }],
        },
      },
    );

    const [result] = await this.gameBookingModel.aggregate(pipeline).exec();
    const rawData = result?.data ?? [];
    const total = result?.total?.[0]?.count ?? 0;

    const ids = rawData.map((d: { _id: Types.ObjectId }) => d._id);
    const data =
      ids.length > 0
        ? await this.gameBookingModel
            .find({ _id: { $in: ids } })
            .populate('gameId')
            .populate('createdBy')
            .populate('participants')
            .populate('approvalInstanceId')
            .sort({ createdAt: -1 })
            .exec()
        : [];

    return { data, total };
  }

  async findMyBookings(
    userId: string,
    organizationId?: string | null,
  ): Promise<{
    createdByMe: GameBookingDocumentV2[];
    participatingIn: GameBookingDocumentV2[];
  }> {
    const userOid = this.toObjectIdStrict(userId);
    const baseFilter: FilterQuery<GameBookingDocumentV2> = {};
    if (organizationId) {
      baseFilter.organizationId = this.toObjectIdStrict(organizationId);
    }

    const populateCreatedBy = {
      path: 'createdBy',
      select: 'firstName lastName',
    };
    const populateParticipants = {
      path: 'participants',
      select: 'firstName lastName',
    };

    const [createdByMe, participatingIn] = await Promise.all([
      this.gameBookingModel
        .find({ ...baseFilter, createdBy: userOid })
        .populate('gameId')
        .populate('approvalInstanceId')
        .populate(populateCreatedBy)
        .populate(populateParticipants)
        .sort({ startTime: -1 })
        .exec(),
      this.gameBookingModel
        .find({
          ...baseFilter,
          participants: userOid,
          createdBy: { $ne: userOid },
        })
        .populate('gameId')
        .populate('approvalInstanceId')
        .populate(populateCreatedBy)
        .populate(populateParticipants)
        .sort({ startTime: -1 })
        .exec(),
    ]);

    return { createdByMe, participatingIn };
  }

  async findBookingByIdPopulated(
    id: string | Types.ObjectId,
  ): Promise<GameBookingDocumentV2 | null> {
    return this.gameBookingModel
      .findById(this.toObjectIdStrict(id))
      .populate('gameId')
      .populate('createdBy', 'firstName lastName')
      .populate('participants', 'firstName lastName')
      .populate('approvalInstanceId')
      .exec();
  }

  async updateApprovalInstance(
    bookingId: Types.ObjectId,
    approvalInstanceId: Types.ObjectId,
  ): Promise<void> {
    await this.gameBookingModel.updateOne({ _id: bookingId }, { $set: { approvalInstanceId } });
  }

  async updateBookingStatus(
    id: string | Types.ObjectId,
    update: {
      status: string;
      rejectionReason?: string;
    },
  ): Promise<GameBookingDocumentV2 | null> {
    return this.updateById(id, {
      $set: update,
    } as UpdateQuery<GameBookingDocumentV2>);
  }
}
