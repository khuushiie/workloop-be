import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { BaseRepository } from '../../common/repositories';
import { RoleDocumentV2, RoleV2 } from '../schemas';
import { RoleType } from '../enums';

export interface RoleListOptions {
  createdById?: string;
  organizationId?: string | null;
  activeOnly?: boolean;
  page?: number;
  limit?: number;
  search?: string;
}

export interface RoleListResult {
  items: RoleDocumentV2[];
  total: number;
  page?: number;
  limit?: number;
  totalPages?: number;
  summary: { total: number; active: number; inactive: number };
}

@Injectable()
export class RoleRepositoryV2 extends BaseRepository<RoleDocumentV2> {
  constructor(
    @InjectModel(RoleV2.name)
    private readonly roleModel: Model<RoleDocumentV2>,
  ) {
    super(roleModel);
  }

  async listRoles(options: RoleListOptions): Promise<RoleListResult> {
    const { organizationId, activeOnly = true, page, limit, search } = options;

    const andConditions: FilterQuery<RoleDocumentV2>[] = [{ type: { $ne: RoleType.SUPER_ADMIN } }];

    // if (createdById) {
    //   andConditions.push({
    //     $or: [{ createdBy: new Types.ObjectId(createdById) }, { createdBy: { $exists: false } }],
    //   });
    // }

    if (organizationId !== undefined && organizationId !== null) {
      andConditions.push({
        $or: [{ organizationId: new Types.ObjectId(organizationId) }, { organizationId: null }],
      });
    }

    if (activeOnly) {
      andConditions.push({ isActive: true });
    }

    const baseFilter: FilterQuery<RoleDocumentV2> = { $and: andConditions };

    const listFilter: FilterQuery<RoleDocumentV2> = search?.trim()
      ? {
          $and: [...andConditions, { name: { $regex: search.trim(), $options: 'i' } }],
        }
      : baseFilter;

    const summaryConditions = andConditions.filter((c) => !('isActive' in c));
    const summaryFilter: FilterQuery<RoleDocumentV2> = search?.trim()
      ? {
          $and: [...summaryConditions, { name: { $regex: search.trim(), $options: 'i' } }],
        }
      : { $and: summaryConditions };

    const usePagination = page !== undefined || limit !== undefined;

    let query = this.roleModel.find(listFilter).sort({ createdAt: -1 });

    let finalPage: number | undefined;
    let finalLimit: number | undefined;

    if (usePagination) {
      finalPage = Math.max(1, page ?? 1);
      finalLimit = Math.max(1, Math.min(limit ?? 10, 200));
      query = query.skip((finalPage - 1) * finalLimit).limit(finalLimit);
    }

    const [items, total, summaryTotal, activeCount] = await Promise.all([
      query.lean().exec() as Promise<RoleDocumentV2[]>,
      this.roleModel.countDocuments(listFilter),
      this.roleModel.countDocuments(summaryFilter),
      this.roleModel.countDocuments({ ...summaryFilter, isActive: true }),
    ]);

    const result: RoleListResult = {
      items,
      total,
      summary: {
        total: summaryTotal,
        active: activeCount,
        inactive: Math.max(0, summaryTotal - activeCount),
      },
    };

    if (usePagination && finalPage && finalLimit) {
      result.page = finalPage;
      result.limit = finalLimit;
      result.totalPages = Math.max(1, Math.ceil(total / finalLimit));
    }

    return result;
  }

  async nameExists(
    name: string,
    excludeId?: string,
    organizationId?: string | null,
  ): Promise<boolean> {
    const filter: FilterQuery<RoleDocumentV2> = { name };
    if (excludeId) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }
    if (organizationId !== undefined) {
      filter.organizationId = organizationId === null ? null : new Types.ObjectId(organizationId);
    }
    return this.exists(filter);
  }

  async getPermissionIds(roleId: string | Types.ObjectId): Promise<Types.ObjectId[]> {
    const role = await this.roleModel.findById(roleId).select({ permissions: 1 }).lean();
    return (role?.permissions as Types.ObjectId[]) ?? [];
  }

  /**
   * Find role by name within organization scope (org-specific or global roles).
   * Used for bulk upload when user provides role name (label) instead of ID.
   */
  async findByNameAndOrg(
    name: string,
    organizationId?: string | null,
    activeOnly = true,
  ): Promise<{ id: string; name: string } | null> {
    const trimmed = name?.trim();
    if (!trimmed) return null;

    const orgFilter: FilterQuery<RoleDocumentV2> =
      organizationId !== undefined && organizationId !== null
        ? {
            $or: [{ organizationId: new Types.ObjectId(organizationId) }, { organizationId: null }],
          }
        : {};

    const filter: FilterQuery<RoleDocumentV2> = {
      name: {
        $regex: new RegExp(`^${trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
      },
      type: { $ne: RoleType.SUPER_ADMIN },
      ...orgFilter,
      ...(activeOnly ? { isActive: true } : {}),
    };

    const doc = await this.roleModel.findOne(filter).select({ _id: 1, name: 1 }).lean();
    if (!doc) return null;

    return {
      id: (doc._id as Types.ObjectId).toString(),
      name: doc.name,
    };
  }

  async findAllRoles(
    activeOnly = true,
    organizationId?: string | null,
  ): Promise<Array<{ id: string; name: string }>> {
    const orgFilter: FilterQuery<RoleDocumentV2> =
      organizationId !== undefined && organizationId !== null
        ? {
            $or: [{ organizationId: new Types.ObjectId(organizationId) }, { organizationId: null }],
          }
        : {};
    const filter: FilterQuery<RoleDocumentV2> = {
      type: { $ne: RoleType.SUPER_ADMIN },
      ...orgFilter,
      ...(activeOnly ? { isActive: true } : {}),
    };
    const docs = await this.roleModel
      .find(filter)
      .select({ _id: 1, name: 1 })
      .sort({ name: 1 })
      .lean();

    return docs.map((d) => ({
      id: (d._id as Types.ObjectId).toString(),
      name: d.name,
    }));
  }
}
