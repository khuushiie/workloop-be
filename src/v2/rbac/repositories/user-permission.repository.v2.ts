import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { BaseRepository } from '../../common/repositories';
import { UserPermissionDocumentV2, UserPermissionV2 } from '../schemas';

@Injectable()
export class UserPermissionRepositoryV2 extends BaseRepository<UserPermissionDocumentV2> {
  constructor(
    @InjectModel(UserPermissionV2.name)
    private readonly userPermissionModel: Model<UserPermissionDocumentV2>,
  ) {
    super(userPermissionModel);
  }

  async findByUserId(userId: string | Types.ObjectId): Promise<UserPermissionDocumentV2 | null> {
    return this.findOne({ userId });
  }

  async assignRole(
    userId: string | Types.ObjectId,
    roleId: string | Types.ObjectId,
  ): Promise<UserPermissionDocumentV2> {
    const result = await this.userPermissionModel.findOneAndUpdate(
      { userId },
      {
        $set: { roleId },
        $setOnInsert: { additionalPermissions: [] },
      },
      { upsert: true, new: true, runValidators: true },
    );
    return result!;
  }

  async addAdditionalPermissions(
    userId: string | Types.ObjectId,
    permissionIds: Types.ObjectId[],
  ): Promise<UserPermissionDocumentV2 | null> {
    if (!permissionIds?.length) return this.findByUserId(userId);
    return this.userPermissionModel.findOneAndUpdate(
      { userId },
      { $addToSet: { additionalPermissions: { $each: permissionIds } } },
      { new: true },
    );
  }

  async removeAdditionalPermissions(
    userId: string | Types.ObjectId,
    permissionIds: Types.ObjectId[],
  ): Promise<UserPermissionDocumentV2 | null> {
    if (!permissionIds?.length) return this.findByUserId(userId);
    return this.userPermissionModel.findOneAndUpdate(
      { userId },
      { $pull: { additionalPermissions: { $in: permissionIds } } },
      { new: true },
    );
  }

  async clearAdditionalPermissions(
    userId: string | Types.ObjectId,
  ): Promise<UserPermissionDocumentV2 | null> {
    return this.userPermissionModel.findOneAndUpdate(
      { userId },
      { $set: { additionalPermissions: [] } },
      { new: true },
    );
  }

  async countByRoleId(roleId: string | Types.ObjectId): Promise<number> {
    return this.count({ roleId });
  }

  async getUserIdsWithRole(roleId: string | Types.ObjectId): Promise<Types.ObjectId[]> {
    const docs = await this.userPermissionModel.find({ roleId }).select({ userId: 1 }).lean();
    return docs.map((d) => d.userId);
  }

  async findManyByUserIds(userIds: string[]): Promise<UserPermissionDocumentV2[]> {
    const objectIds = userIds.map((id) => new Types.ObjectId(id));
    return this.userPermissionModel.find({ userId: { $in: objectIds } }).exec();
  }

  async updateManyRoles(userIds: string[], roleId: string, session?: ClientSession): Promise<void> {
    const objectIds = userIds.map((id) => new Types.ObjectId(id));
    const roleObjectId = new Types.ObjectId(roleId);

    const bulkOps = objectIds.map((userId) => ({
      updateOne: {
        filter: { userId },
        update: {
          $set: { roleId: roleObjectId },
          $setOnInsert: { additionalPermissions: [] },
        },
        upsert: true,
      },
    }));

    if (bulkOps.length > 0) {
      await this.userPermissionModel.bulkWrite(bulkOps, { session });
    }
  }
}
