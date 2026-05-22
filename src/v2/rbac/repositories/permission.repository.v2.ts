import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BaseRepository } from '../../common/repositories';
import { PermissionDocumentV2, PermissionV2 } from '../schemas';
import { PermissionType } from '../enums';

export interface CreatePermissionData {
  code: string;
  name: string;
  type: PermissionType;
  parentId?: Types.ObjectId | string | null;
  order?: number;
}

export interface UpdatePermissionData {
  name?: string;
  order?: number;
  parentId?: Types.ObjectId | string | null;
  type?: PermissionType;
}

@Injectable()
export class PermissionRepositoryV2 extends BaseRepository<PermissionDocumentV2> {
  constructor(
    @InjectModel(PermissionV2.name)
    private readonly permissionModel: Model<PermissionDocumentV2>,
  ) {
    super(permissionModel);
  }

  async findByCode(code: string): Promise<PermissionDocumentV2 | null> {
    return this.findOne({ code });
  }

  /** Create a new permission */
  async createPermission(data: CreatePermissionData): Promise<PermissionDocumentV2> {
    const doc = new this.permissionModel({
      code: data.code,
      name: data.name,
      type: data.type,
      parentId: data.parentId ? new Types.ObjectId(data.parentId) : null,
      order: data.order ?? 0,
    });
    return doc.save();
  }

  /** Update a permission by ID */
  async updatePermission(
    id: string | Types.ObjectId,
    data: UpdatePermissionData,
  ): Promise<PermissionDocumentV2 | null> {
    const updateData: Record<string, unknown> = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.order !== undefined) updateData.order = data.order;
    if (data.parentId !== undefined) {
      updateData.parentId = data.parentId ? new Types.ObjectId(data.parentId) : null;
    }
    if (data.type !== undefined) updateData.type = data.type;

    return this.permissionModel
      .findByIdAndUpdate(id, { $set: updateData }, { new: true })
      .lean()
      .exec();
  }

  /** Delete a permission by ID */
  async deletePermission(id: string | Types.ObjectId): Promise<boolean> {
    const result = await this.permissionModel.deleteOne({ _id: id });
    return result.deletedCount > 0;
  }

  /** Delete multiple permissions by IDs */
  async deleteManyByIds(ids: (string | Types.ObjectId)[]): Promise<number> {
    if (!ids.length) return 0;
    const result = await this.permissionModel.deleteMany({ _id: { $in: ids } });
    return result.deletedCount;
  }

  /** Upsert permission by code */
  async upsertByCode(data: CreatePermissionData): Promise<{ id: string; isNew: boolean }> {
    const result = await this.permissionModel.updateOne(
      { code: data.code },
      {
        $set: {
          name: data.name,
          type: data.type,
          parentId: data.parentId ? new Types.ObjectId(data.parentId) : null,
          order: data.order ?? 0,
        },
      },
      { upsert: true },
    );
    const doc = await this.findByCode(data.code);
    return {
      id: (doc!._id as Types.ObjectId).toString(),
      isNew: result.upsertedCount > 0,
    };
  }

  /** Get next order value for a parent */
  async getNextOrder(parentId: string | null, type: PermissionType): Promise<number> {
    const lastItem = await this.permissionModel
      .findOne({ parentId: parentId || null, type })
      .sort({ order: -1 })
      .select({ order: 1 })
      .lean();
    return lastItem ? (lastItem.order ?? 0) + 10 : 10;
  }

  /** Check if a code already exists */
  async codeExists(code: string): Promise<boolean> {
    const doc = await this.findByCode(code);
    return !!doc;
  }

  /** Find by code, parentId, and type (compound uniqueness check) */
  async findByCodeParentAndType(
    code: string,
    parentId: string | null,
    type: PermissionType,
  ): Promise<PermissionDocumentV2 | null> {
    return this.findOne({ code, parentId, type });
  }

  /** Get all descendants of a permission (recursive) */
  async getDescendantIds(id: string | Types.ObjectId): Promise<string[]> {
    const descendants: string[] = [];
    const queue = [typeof id === 'string' ? id : id.toString()];

    while (queue.length) {
      const currentId = queue.shift()!;
      const children = await this.findChildren(currentId);
      for (const child of children) {
        const childId = (child._id as Types.ObjectId).toString();
        descendants.push(childId);
        queue.push(childId);
      }
    }

    return descendants;
  }

  async findByIds(ids: (string | Types.ObjectId)[]): Promise<PermissionDocumentV2[]> {
    if (!ids.length) return [];
    return this.findMany({ _id: { $in: ids } });
  }

  async findByType(type: PermissionType): Promise<PermissionDocumentV2[]> {
    return this.findMany({ type }, { sort: { order: 1 } });
  }

  /** Find permissions with optional type and parentId filters */
  async findWithFilters(filters: {
    type?: PermissionType;
    parentId?: string;
  }): Promise<PermissionDocumentV2[]> {
    const query: Record<string, unknown> = {};
    if (filters.type) query.type = filters.type;
    if (filters.parentId) query.parentId = filters.parentId;
    return this.findMany(query, { sort: { order: 1 } });
  }

  async findChildren(parentId: string | Types.ObjectId): Promise<PermissionDocumentV2[]> {
    return this.findMany({ parentId }, { sort: { order: 1 } });
  }

  async findAllFlat(): Promise<PermissionDocumentV2[]> {
    return this.permissionModel.find().sort({ parentId: 1, order: 1 }).lean().exec();
  }

  async findAllActions(): Promise<PermissionDocumentV2[]> {
    return this.findByType(PermissionType.ACTION);
  }

  async findModules(): Promise<PermissionDocumentV2[]> {
    return this.findMany({ type: PermissionType.MODULE }, { sort: { order: 1 } });
  }

  async findRoot(): Promise<PermissionDocumentV2 | null> {
    return this.findOne({ type: PermissionType.ROOT });
  }

  async findSubmodulesForModule(
    moduleId: string | Types.ObjectId,
  ): Promise<PermissionDocumentV2[]> {
    return this.findMany(
      { type: PermissionType.SUBMODULE, parentId: moduleId },
      { sort: { order: 1 } },
    );
  }

  async filterActionIds(ids: (string | Types.ObjectId)[]): Promise<Types.ObjectId[]> {
    if (!ids?.length) return [];
    const docs = await this.permissionModel
      .find({ _id: { $in: ids }, type: PermissionType.ACTION })
      .select({ _id: 1 })
      .lean();
    return docs.map((d) => d._id as Types.ObjectId);
  }

  /** Get permission code by permission ID (moduleId). */
  async getCodeById(permissionId: string | Types.ObjectId): Promise<string | null> {
    const doc = await this.findById(permissionId);
    return doc?.code ?? null;
  }
}
