import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Types } from "mongoose";
import {
  UserPermissionSet,
  UserPermissionSetDocument,
} from "../schemas/user-permission-set.schema";

@Injectable()
export class UserPermissionSetService {
  constructor(
    @InjectModel(UserPermissionSet.name)
    private readonly upsModel: Model<UserPermissionSetDocument>,
  ) {}

  async upsertBasePermissions(
    userId: string,
    basePermissionIds: string[],
  ): Promise<void> {
    await this.upsModel.updateOne(
      { userId },
      {
        $set: {
          basePermissionIds: Array.from(new Set(basePermissionIds.map(String))),
          computedAt: new Date(),
        },
        $setOnInsert: { extraPermissionIds: [] },
      },
      { upsert: true },
    );
  }

  async addExtras(userId: string, actionIds: string[]): Promise<void> {
    if (!actionIds?.length) return;
    await this.upsModel.updateOne(
      { userId },
      { $addToSet: { extraPermissionIds: { $each: actionIds.map(String) } } },
      { upsert: true },
    );
  }

  async removeExtras(userId: string, actionIds: string[]): Promise<void> {
    if (!actionIds?.length) return;
    await this.upsModel.updateOne(
      { userId },
      { $pull: { extraPermissionIds: { $in: actionIds.map(String) } } },
    );
  }

  async clearExtras(userId: string): Promise<void> {
    await this.upsModel.updateOne(
      { userId },
      { $set: { extraPermissionIds: [] } },
    );
  }

  async getEffectivePermissionIds(userId: string): Promise<string[]> {
    const doc = await this.upsModel.findOne({ userId }).lean();
    if (!doc) return [];
    const entries = [
      ...(doc.basePermissionIds || []).map(String),
      ...(doc.extraPermissionIds || []).map(String),
    ];
    const set = new Set<string>();
    for (const id of entries) {
      if (typeof id === "string" && Types.ObjectId.isValid(id)) {
        set.add(String(id));
      }
    }
    return Array.from(set);
  }
}
