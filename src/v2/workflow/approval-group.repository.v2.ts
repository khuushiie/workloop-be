import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ApprovalGroupDocumentV2, ApprovalGroupV2 } from './schemas/approval-group.schema.v2';

@Injectable()
export class ApprovalGroupRepositoryV2 {
  constructor(
    @InjectModel(ApprovalGroupV2.name)
    private readonly groupModel: Model<ApprovalGroupDocumentV2>,
  ) {}

  /**
   * Create a new approval group
   */
  async create(data: Partial<ApprovalGroupV2>): Promise<ApprovalGroupDocumentV2> {
    const group = new this.groupModel(data);
    return group.save();
  }

  /**
   * Find all groups for an organization with Pagination and Search
   */
  async findAllWithPagination(
    organizationId: Types.ObjectId | null,
    search?: string,
    skip?: number,
    limit?: number,
    status?: string,
  ): Promise<{ items: ApprovalGroupDocumentV2[]; total: number }> {
    const filter: Record<string, unknown> = {};
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = organizationId;
    }
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }
    if (status) {
      filter.status = status;
    }

    const total = await this.groupModel.countDocuments(filter).exec();
    const query = this.groupModel.find(filter).sort({ name: 1 }).lean();
    if (skip !== undefined) void query.skip(skip);
    if (limit !== undefined) void query.limit(limit);

    const items = (await query.exec()) as unknown as ApprovalGroupDocumentV2[];
    return { items, total };
  }

  /**
   * GetStats aggregates total/active/inactive Approval Groups
   */
  async getStats(
    organizationId: Types.ObjectId | null,
  ): Promise<{ total: number; active: number; inactive: number }> {
    const match: Record<string, unknown> = {};
    if (organizationId) {
      match.organizationId = organizationId;
    }

    const stats = await this.groupModel
      .aggregate([
        { $match: match },
        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'status',
            foreignField: '_id',
            as: 'statusInfo',
          },
        },
        { $unwind: { path: '$statusInfo', preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: {
              displayName: '$statusInfo.displayName',
            },
            count: { $sum: 1 },
          },
        },
      ])
      .exec();

    const result = { total: 0, active: 0, inactive: 0 };
    stats.forEach((s) => {
      const displayName = s._id?.displayName?.toLowerCase() ?? '';

      if (displayName === 'active') {
        result.active += s.count;
      } else if (displayName === 'inactive') {
        result.inactive += s.count;
      }
    });

    result.total = await this.groupModel.countDocuments(match).exec();
    return result;
  }

  /**
   * Find all groups for an organization
   */
  async findAll(organizationId: Types.ObjectId | null): Promise<ApprovalGroupDocumentV2[]> {
    const filter: Record<string, unknown> = {};
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = organizationId;
    }
    return this.groupModel.find(filter).sort({ name: 1 }).lean().exec();
  }

  /**
   * Find a group by ID
   */
  async findById(
    groupId: string | Types.ObjectId,
    organizationId?: Types.ObjectId | null,
  ): Promise<ApprovalGroupDocumentV2 | null> {
    const id = typeof groupId === 'string' ? new Types.ObjectId(groupId) : groupId;
    const filter: Record<string, unknown> = { _id: id };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = organizationId;
    }
    return this.groupModel.findOne(filter).lean().exec();
  }

  /**
   * Find multiple groups by their IDs
   */
  async findByIds(groupIds: (string | Types.ObjectId)[]): Promise<ApprovalGroupDocumentV2[]> {
    const ids = groupIds.map((id) => (typeof id === 'string' ? new Types.ObjectId(id) : id));
    return this.groupModel
      .find({ _id: { $in: ids } })
      .lean()
      .exec();
  }

  /**
   * Update a group by ID
   */
  async update(
    groupId: string | Types.ObjectId,
    data: Partial<ApprovalGroupV2>,
    organizationId?: Types.ObjectId | null,
  ): Promise<ApprovalGroupDocumentV2 | null> {
    const id = typeof groupId === 'string' ? new Types.ObjectId(groupId) : groupId;
    const filter: Record<string, unknown> = { _id: id };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = organizationId;
    }
    return this.groupModel.findOneAndUpdate(filter, { $set: data }, { new: true }).exec();
  }

  /**
   * Delete a group by ID
   */
  async delete(
    groupId: string | Types.ObjectId,
    organizationId?: Types.ObjectId | null,
  ): Promise<boolean> {
    const id = typeof groupId === 'string' ? new Types.ObjectId(groupId) : groupId;
    const filter: Record<string, unknown> = { _id: id };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = organizationId;
    }
    const result = await this.groupModel.findOneAndDelete(filter).exec();
    return !!result;
  }

  /**
   * Check if a user is a member of a group
   */
  async isUserMember(groupId: Types.ObjectId, userId: Types.ObjectId): Promise<boolean> {
    const group = await this.groupModel.findOne({ _id: groupId, memberIds: userId }).lean().exec();
    return !!group;
  }

  /**
   * Find all groups where a user is a member
   */
  async findGroupsForUser(
    userId: Types.ObjectId,
    organizationId: Types.ObjectId | null,
  ): Promise<ApprovalGroupDocumentV2[]> {
    const filter: Record<string, unknown> = { memberIds: userId };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = organizationId;
    }
    return this.groupModel.find(filter).lean().exec();
  }
}
