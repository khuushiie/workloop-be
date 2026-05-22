import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, PipelineStage, Types, UpdateQuery } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import { CompOffDocumentV2, CompOffV2 } from './schemas/comp-off-request.schema.v2';
import { CompOffStatusCodeV2 } from '../common/constants';
import { UsersRepositoryV2 } from '../users/users.repository.v2';

export interface CompOffFindAllOptions {
  organizationId?: string | Types.ObjectId | null;
  status?: string[];
  userId?: string | Types.ObjectId;
  page?: number;
  limit?: number;
}

/** Plain document returned by find().lean() (no __v; schema has versionKey: false). */
export interface CompOffLeanV2 {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  leaveDate: Date;
  isFirstHalf?: boolean;
  isSecondHalf?: boolean;
  comment: string;
  status: string;
  actorId?: Types.ObjectId;
  approvedDate?: Date;
  rejectionReason?: string;
  cancelledDate?: Date;
  createdAt: Date;
  updatedAt?: Date;
}

export interface CompOffFindAllResult {
  data: CompOffLeanV2[];
  total: number;
}

/**
 * CompOffRepositoryV2
 *
 */
@Injectable()
export class EmployeeServiceRepositoryV2 extends BaseRepository<CompOffDocumentV2> {
  constructor(
    @InjectModel(CompOffV2.name)
    compOffModel: Model<CompOffDocumentV2>,
    private readonly usersRepository: UsersRepositoryV2,
  ) {
    super(compOffModel);
  }

  /**
   * Find comp-off requests with filters and pagination using aggregation.
   * Organization scope resolved via $lookup on users_v2 (no organizationId in comp-off table).
   */
  async findAllCompOff(options: CompOffFindAllOptions): Promise<CompOffFindAllResult> {
    const page = options.page ?? 1;
    const limit = options.limit ?? 10;
    const skip = (page - 1) * limit;

    const matchFilter: FilterQuery<CompOffDocumentV2> = {};
    if (options.status && options.status.length > 0) {
      matchFilter.status = { $in: options.status };
    }
    if (options.userId !== undefined) {
      matchFilter.userId = this.toObjectIdStrict(options.userId);
    }

    const orgId = options.organizationId
      ? (this.toObjectId(options.organizationId) ?? undefined)
      : undefined;

    const pipeline: PipelineStage[] = [
      { $match: matchFilter },
      ...(orgId
        ? [
            {
              $lookup: {
                from: 'users_v2',
                localField: 'userId',
                foreignField: '_id',
                as: 'userContext',
              },
            },
            {
              $unwind: {
                path: '$userContext',
                preserveNullAndEmptyArrays: false,
              },
            },
            { $match: { 'userContext.organizationId': orgId } },
          ]
        : []),
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          data: [{ $skip: skip }, { $limit: limit }, { $project: { userContext: 0 } }],
          totalCount: [{ $count: 'count' }],
        },
      },
    ];

    const [result] = await this.model.aggregate(pipeline).exec();
    const data = (result?.data ?? []) as unknown as CompOffLeanV2[];
    const total = result?.totalCount?.[0]?.count ?? 0;

    return { data, total };
  }

  /**
   * Find one comp-off by id. When organizationId is provided, verifies the comp-off's user belongs to that org.
   */
  async findByIdWithUserAndActor(
    id: string | Types.ObjectId,
    organizationId?: string | Types.ObjectId | null,
  ): Promise<CompOffDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(id);
    const doc = await this.model.findOne({ _id: objectId }).exec();
    if (!doc || !organizationId) return doc;

    const userIds = await this.usersRepository.getUserIdsByOrganization(String(organizationId));
    const userInOrg = userIds.includes(doc.userId.toString());
    return userInOrg ? doc : null;
  }

  /**
   * Find existing non-cancelled comp-off for user on the given date.
   * Organization scope is validated at create time via users table.
   */
  async findExistingRequest(
    userId: string | Types.ObjectId,
    leaveDate: Date,
  ): Promise<CompOffDocumentV2 | null> {
    const filter: FilterQuery<CompOffDocumentV2> = {
      userId: this.toObjectIdStrict(userId),
      leaveDate,
      status: { $ne: CompOffStatusCodeV2.CANCELLED },
    };
    return this.findOne(filter);
  }

  /**
   * Create a new comp-off request document
   */
  async createRequest(data: Partial<CompOffDocumentV2>): Promise<CompOffDocumentV2> {
    return this.create(data as Partial<CompOffDocumentV2>);
  }

  /**
   * Update comp-off status and approval fields
   */
  async updateApproval(
    id: string | Types.ObjectId,
    update: {
      status: string;
      actorId?: Types.ObjectId;
      approvedDate?: Date;
    },
  ): Promise<CompOffDocumentV2 | null> {
    return this.updateById(id, {
      $set: update,
    } as UpdateQuery<CompOffDocumentV2>);
  }

  /**
   * Update comp-off to rejected
   */
  async updateRejection(
    id: string | Types.ObjectId,
    update: {
      status: string;
      actorId: Types.ObjectId;
      rejectionReason: string;
    },
  ): Promise<CompOffDocumentV2 | null> {
    return this.updateById(id, {
      $set: update,
    } as UpdateQuery<CompOffDocumentV2>);
  }

  /**
   * Update comp-off to cancelled (pull-back)
   */
  async updateCancelled(
    id: string | Types.ObjectId,
    cancelledDate: Date,
  ): Promise<CompOffDocumentV2 | null> {
    return this.updateById(id, {
      $set: {
        status: CompOffStatusCodeV2.CANCELLED,
        cancelledDate,
      },
      //eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
  }
}
