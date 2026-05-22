import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, PipelineStage, Types } from 'mongoose';
import { OrganizationDocumentV2, OrganizationV2 } from './schemas/organization.schema.v2';
import {
  WeekOffConfigHistoryDocumentV2,
  WeekOffConfigHistoryV2,
} from './schemas/week-off-config-history.schema.v2';
import { SubscriptionPlanType } from '../common/constants/subscription-plan.constants';
import {
  CreateOrganizationDtoV2,
  OrganizationFilterQueryDtoV2,
  UpdateOrganizationDtoV2,
  UpdateWeekOffConfigDtoV2,
} from './dto';
import { OrganizationExcelQueryDtoV2 } from './dto/organization-excel-query.dto.v2';
import {
  OrganizationPermissionDocumentV2,
  OrganizationPermissionV2,
} from './schemas/organization-permission.schema.v2';
import { UserDocumentV2, UserRole, UserV2 } from '../users/schemas/user.schema.v2';
import {
  MasterConfigDocumentV2,
  MasterConfigV2,
} from '../master-config/schemas/master-config.schema.v2';

const ORG_PERMISSIONS_COLLECTION = 'organization_permissions_v2';
const MASTER_CONFIGS_COLLECTION = 'master_configs_v2';

/** Filter for non–soft-deleted organizations */
const NOT_DELETED: FilterQuery<OrganizationV2> = {
  $or: [{ deletedAt: null }, { deletedAt: { $exists: false } }],
};

/** Lean result from find().lean() or aggregate - plain object, not Document */
export type OrganizationLeanV2 = Omit<OrganizationV2, 'createdBy' | 'status'> & {
  _id: Types.ObjectId;
  status: Types.ObjectId;
  statusDisplayName?: string;
  createdBy: Types.ObjectId;
  permissions?: string[];
  createdAt?: Date;
  updatedAt?: Date;
};

@Injectable()
export class OrganizationRepositoryV2 {
  constructor(
    @InjectModel(OrganizationV2.name)
    private readonly organizationModel: Model<OrganizationDocumentV2>,
    @InjectModel(OrganizationPermissionV2.name)
    private readonly organizationPermissionModel: Model<OrganizationPermissionDocumentV2>,
    @InjectModel(UserV2.name)
    private readonly userModel: Model<UserDocumentV2>,
    @InjectModel(MasterConfigV2.name)
    private readonly masterConfigModel: Model<MasterConfigDocumentV2>,
    @InjectModel(WeekOffConfigHistoryV2.name)
    private readonly weekOffHistoryModel: Model<WeekOffConfigHistoryDocumentV2>,
  ) {}

  private toObjectId(id: string | Types.ObjectId): Types.ObjectId {
    if (id instanceof Types.ObjectId) return id;
    if (typeof id === 'string' && Types.ObjectId.isValid(id)) {
      return new Types.ObjectId(id);
    }
    throw new BadRequestException('Invalid organization ID format');
  }

  /**
   * Pipeline stages to attach permissions (string[]) from organization_permissions_v2 in one round-trip.
   */
  private permissionLookupStages(): PipelineStage[] {
    return [
      {
        $lookup: {
          from: ORG_PERMISSIONS_COLLECTION,
          localField: '_id',
          foreignField: 'organizationId',
          as: '_perm',
        },
      },
      {
        $addFields: {
          permissions: {
            $map: {
              input: '$_perm',
              as: 'p',
              in: { $toString: '$$p.permissionId' },
            },
          },
        },
      },
      { $project: { _perm: 0 } },
    ];
  }

  /**
   * Pipeline stages to resolve status ObjectId → displayName from master_configs_v2.
   */
  private statusLookupStages(): PipelineStage[] {
    return [
      {
        $lookup: {
          from: MASTER_CONFIGS_COLLECTION,
          localField: 'status',
          foreignField: '_id',
          as: '_statusInfo',
        },
      },
      {
        $addFields: {
          statusDisplayName: {
            $ifNull: [{ $arrayElemAt: ['$_statusInfo.displayName', 0] }, 'N/A'],
          },
        },
      },
      { $project: { _statusInfo: 0 } },
    ];
  }

  private async syncPermissions(
    organizationId: Types.ObjectId,
    permissionIds: string[],
    createdBy: Types.ObjectId,
  ): Promise<void> {
    await this.organizationPermissionModel.deleteMany({ organizationId }).exec();

    if (permissionIds.length > 0) {
      const uniquePermissionIds = [...new Set(permissionIds)].map(this.toObjectId);
      const docs = uniquePermissionIds.map((pid) => ({
        organizationId,
        permissionId: pid,
        createdBy,
      }));
      await this.organizationPermissionModel.insertMany(docs);
    }
  }

  async create(dto: CreateOrganizationDtoV2, createdBy: string): Promise<OrganizationLeanV2> {
    const emailExists = await this.organizationModel.findOne({
      email: dto.email.trim().toLowerCase(),
      ...NOT_DELETED,
    });
    if (emailExists) {
      throw new BadRequestException(`Organization with email "${dto.email}" already exists`);
    }

    const createdById = this.toObjectId(createdBy);

    const codeTrimmed = dto.code.trim().toUpperCase();
    const codeExists = await this.organizationModel.findOne({
      code: codeTrimmed,
      ...NOT_DELETED,
    });
    if (codeExists) {
      throw new BadRequestException(`Organization with code "${codeTrimmed}" already exists`);
    }

    const subscriptionPlan = dto.subscriptionPlan ?? SubscriptionPlanType.STARTER;
    const doc = new this.organizationModel({
      name: dto.name.trim(),
      code: codeTrimmed,
      tagline: dto.tagline?.trim() || null,
      email: dto.email.trim().toLowerCase(),
      website: dto.website?.trim(),
      status: this.toObjectId(dto.status),
      poc: dto.poc,
      address: dto.address,
      createdBy: createdById,
      userLimit: dto.userLimit ?? null,
      subscriptionPlan,
      employeeIdFormat: dto.employeeIdFormat?.trim() || null,
      ...(dto.logo?.trim() && { logo: dto.logo.trim() }),
      ...(dto.locationConfig && { locationConfig: dto.locationConfig }),
    });
    const saved = await doc.save();

    if (dto.permissions) {
      await this.syncPermissions(
        saved._id as unknown as Types.ObjectId,
        dto.permissions,
        createdById,
      );
    }

    // Return org + permissions in one read (same path as findById)
    const withPermissions = await this.findById(saved._id as Types.ObjectId);
    return withPermissions!;
  }

  /**
   * Get org by id with permissions and resolved status in one round-trip (aggregation + $lookup).
   */
  async findById(id: string | Types.ObjectId): Promise<OrganizationLeanV2 | null> {
    const oid = this.toObjectId(id);
    const pipeline: PipelineStage[] = [
      { $match: { _id: oid, ...NOT_DELETED } },
      ...this.permissionLookupStages(),
      ...this.statusLookupStages(),
    ];
    const [doc] = await this.organizationModel.aggregate(pipeline).exec();
    if (!doc) return null;
    return doc as unknown as OrganizationLeanV2;
  }

  /**
   * Get org by id without permissions (for public detail APIs).
   */
  async findByIdForDetail(id: string | Types.ObjectId): Promise<OrganizationLeanV2 | null> {
    const oid = this.toObjectId(id);
    const pipeline: PipelineStage[] = [
      { $match: { _id: oid, ...NOT_DELETED } },
      ...this.statusLookupStages(),
    ];
    const [doc] = await this.organizationModel.aggregate(pipeline).exec();
    if (!doc) return null;
    return doc as unknown as OrganizationLeanV2;
  }

  /**
   * Get org by name (case-insensitive) without permissions.
   */
  async findByName(name: string): Promise<OrganizationLeanV2 | null> {
    const trimmed = name?.trim();
    if (!trimmed) return null;
    const pipeline: PipelineStage[] = [
      {
        $match: {
          name: {
            $regex: `^${trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
            $options: 'i',
          },
          ...NOT_DELETED,
        },
      },
      ...this.statusLookupStages(),
    ];
    const [doc] = await this.organizationModel.aggregate(pipeline).exec();
    if (!doc) return null;
    return doc as unknown as OrganizationLeanV2;
  }

  /**
   * Get org by code (case-insensitive) without permissions.
   */
  async findByCode(code: string): Promise<OrganizationLeanV2 | null> {
    const trimmed = code?.trim()?.toUpperCase();
    if (!trimmed) return null;
    const pipeline: PipelineStage[] = [
      {
        $match: {
          code: trimmed,
          ...NOT_DELETED,
        },
      },
      ...this.statusLookupStages(),
    ];
    const [doc] = await this.organizationModel.aggregate(pipeline).exec();
    if (!doc) return null;
    return doc as unknown as OrganizationLeanV2;
  }

  async findAll(
    query: OrganizationFilterQueryDtoV2,
  ): Promise<{ results: OrganizationLeanV2[]; total: number }> {
    const filter: FilterQuery<OrganizationV2> = {};
    const andConditions: FilterQuery<OrganizationV2>[] = [NOT_DELETED];

    if (query.search?.trim()) {
      const search = query.search.trim();
      andConditions.push({
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { email: { $regex: search, $options: 'i' } },
          { code: { $regex: search, $options: 'i' } },
        ],
      });
    }

    filter.$and = andConditions;

    if (query.status) {
      filter.status = this.toObjectId(query.status);
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const pipeline: PipelineStage[] = [
      { $match: filter },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [
            { $sort: { name: 1 } },
            { $skip: skip },
            { $limit: limit },
            ...(this.permissionLookupStages() as PipelineStage.FacetPipelineStage[]),
            ...(this.statusLookupStages() as PipelineStage.FacetPipelineStage[]),
          ],
        },
      },
    ];

    const [result] = await this.organizationModel.aggregate(pipeline).exec();
    const total = (result?.metadata?.[0] as { total: number } | undefined)?.total ?? 0;
    const results = (result?.data ?? []) as unknown as OrganizationLeanV2[];

    return { results, total };
  }

  async update(
    id: string | Types.ObjectId,
    dto: UpdateOrganizationDtoV2,
    updatedBy: string,
  ): Promise<OrganizationLeanV2 | null> {
    const oid = this.toObjectId(id);
    const existing = await this.organizationModel.findOne({
      _id: oid,
      ...NOT_DELETED,
    });
    if (!existing) return null;

    if (dto.email !== undefined) {
      const emailExists = await this.organizationModel.findOne({
        email: dto.email.trim().toLowerCase(),
        _id: { $ne: oid },
        ...NOT_DELETED,
      });
      if (emailExists) {
        throw new BadRequestException(`Organization with email "${dto.email}" already exists`);
      }
    }

    if (dto.code !== undefined) {
      const codeTrimmed = dto.code.trim().toUpperCase();
      const codeExists = await this.organizationModel.findOne({
        code: codeTrimmed,
        _id: { $ne: oid },
        ...NOT_DELETED,
      });
      if (codeExists) {
        throw new BadRequestException(`Organization with code "${codeTrimmed}" already exists`);
      }
    }

    const update: Record<string, unknown> = {};
    if (dto.name !== undefined) update.name = dto.name.trim();
    if (dto.code !== undefined) update.code = dto.code.trim().toUpperCase();
    if (dto.tagline !== undefined) update.tagline = dto.tagline?.trim() ?? null;
    if (dto.email !== undefined) update.email = dto.email.trim().toLowerCase();
    if (dto.website !== undefined) update.website = dto.website?.trim() ?? null;
    if (dto.status !== undefined) update.status = this.toObjectId(dto.status);
    if (dto.poc !== undefined) update.poc = dto.poc;
    if (dto.address !== undefined) update.address = dto.address;
    if (dto.userLimit !== undefined) update.userLimit = dto.userLimit ?? null;
    if (dto.subscriptionPlan !== undefined) update.subscriptionPlan = dto.subscriptionPlan;
    if (dto.employeeIdFormat !== undefined)
      update.employeeIdFormat = dto.employeeIdFormat?.trim() || null;
    if (dto.logo !== undefined) update.logo = dto.logo?.trim() ?? null;
    if (dto.locationConfig !== undefined) update.locationConfig = dto.locationConfig;

    const updated = await this.organizationModel
      .findOneAndUpdate({ _id: oid, ...NOT_DELETED }, { $set: update }, { new: true })
      .exec();

    if (!updated) return null;

    if (dto.permissions) {
      await this.syncPermissions(
        updated._id as unknown as Types.ObjectId,
        dto.permissions,
        this.toObjectId(updatedBy),
      );
    }

    // Return org + permissions in one read (same path as findById)
    return this.findById(oid);
  }

  /**
   * Soft delete: set deletedAt to current date. Document is not removed.
   */
  async softDelete(id: string | Types.ObjectId): Promise<OrganizationDocumentV2 | null> {
    const oid = this.toObjectId(id);
    const updated = await this.organizationModel
      .findOneAndUpdate(
        { _id: oid, ...NOT_DELETED },
        { $set: { deletedAt: new Date() } },
        { new: true },
      )
      .exec();
    return updated ?? null;
  }

  /**
   * Get permission IDs (module/submodule) assigned to an organization.
   * Used by RBAC to resolve org allowed action IDs for effective permissions.
   */
  async getOrganizationPermissionIds(orgId: string | Types.ObjectId): Promise<string[]> {
    const oid = this.toObjectId(orgId);
    const docs = await this.organizationPermissionModel
      .find({ organizationId: oid }, { permissionId: 1 })
      .lean()
      .exec();
    return docs.map((d) => (d.permissionId as Types.ObjectId).toString());
  }

  async getStats(
    activeStatusId?: Types.ObjectId,
    inactiveStatusId?: Types.ObjectId,
  ): Promise<{ total: number; active: number; inactive: number }> {
    const activeFilter: FilterQuery<OrganizationV2> = activeStatusId
      ? { ...NOT_DELETED, status: activeStatusId }
      : { ...NOT_DELETED };
    const inactiveFilter: FilterQuery<OrganizationV2> = inactiveStatusId
      ? { ...NOT_DELETED, status: inactiveStatusId }
      : { ...NOT_DELETED };
    const [total, active, inactive] = await Promise.all([
      this.organizationModel.countDocuments(NOT_DELETED).exec(),
      this.organizationModel.countDocuments(activeFilter).exec(),
      this.organizationModel.countDocuments(inactiveFilter).exec(),
    ]);
    return { total, active, inactive };
  }

  /**
   * POC list for dropdown: array of { id, name } only.
   */
  async getPocList(): Promise<{ id: string; name: string }[]> {
    const docs = await this.organizationModel
      .find({ ...NOT_DELETED, 'poc.name': { $exists: true, $ne: '' } }, { _id: 1, poc: 1, name: 1 })
      .lean()
      .exec();

    return docs.map((d) => {
      const row = d as unknown as {
        _id: Types.ObjectId;
        poc?: { _id?: Types.ObjectId; name: string };
        name?: string;
      };
      const pocName = row.poc?.name ?? row.name ?? '—';
      const pocId = row.poc?._id?.toString() ?? row._id.toString();
      return {
        id: pocId,
        name: pocName,
      };
    });
  }

  /**
   * All organizations for filter/dropdown: id and name only, no pagination.
   */
  async getFilterList(): Promise<{ id: Types.ObjectId; name: string }[]> {
    const docs = await this.organizationModel
      .find(NOT_DELETED, { _id: 1, name: 1 })
      .sort({ name: 1 })
      .lean()
      .exec();
    return docs.map((d) => ({
      id: d._id as Types.ObjectId,
      name: (d as { name: string }).name,
    }));
  }

  /**
   * Data for Excel export (same filter as list, no pagination, capped by limit).
   * Uses aggregation to resolve status displayName via $lookup.
   */
  async getDataForExcel(query: OrganizationExcelQueryDtoV2): Promise<OrganizationLeanV2[]> {
    const filter: FilterQuery<OrganizationV2> = {};
    const andConditions: FilterQuery<OrganizationV2>[] = [NOT_DELETED];

    if (query.search?.trim()) {
      const search = query.search.trim();
      andConditions.push({
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { email: { $regex: search, $options: 'i' } },
          { code: { $regex: search, $options: 'i' } },
        ],
      });
    }

    filter.$and = andConditions;

    if (query.status) {
      filter.status = this.toObjectId(query.status);
    }

    const limit = Math.max(1, Math.min(50000, Number(query.limit) ?? 10000));
    const pipeline: PipelineStage[] = [
      { $match: filter },
      { $sort: { createdAt: -1 as const } },
      { $limit: limit },
      ...this.statusLookupStages(),
    ];
    const results = await this.organizationModel.aggregate(pipeline).exec();
    return results as unknown as OrganizationLeanV2[];
  }

  /**
   * Count total users in an organization (excluding SuperAdmin).
   * Used for user limit / subscription quota checks.
   */
  async countTotalUsersInOrg(organizationId: string): Promise<number> {
    const orgOid = this.toObjectId(organizationId);
    return this.userModel
      .countDocuments({
        organizationId: orgOid,
        role: { $ne: UserRole.SUPER_ADMIN },
      })
      .exec();
  }

  /**
   * Count active employees in an organization.
   * Resolves the "active" employment_status for the given org and counts matching users.
   */
  async countActiveEmployeesInOrg(organizationId: string): Promise<number> {
    const orgOid = this.toObjectId(organizationId);
    const activeConfig = await this.masterConfigModel
      .findOne({
        categoryCode: 'employment_status',
        filterCode: 'active',
        organizationId: orgOid,
        isActive: true,
      })
      .select('_id')
      .lean()
      .exec();
    if (!activeConfig?._id) return 0;
    return this.userModel
      .countDocuments({
        organizationId: orgOid,
        role: { $ne: UserRole.SUPER_ADMIN },
        status: activeConfig._id,
      })
      .exec();
  }

  /**
   * Set all users of an organization to the "inactive" employment status.
   * Returns the number of users updated.
   */
  async deactivateAllUsersInOrg(organizationId: string): Promise<number> {
    const orgOid = this.toObjectId(organizationId);
    const inactiveConfig = await this.masterConfigModel
      .findOne({
        categoryCode: 'employment_status',
        filterCode: 'inactive',
        organizationId: orgOid,
        isActive: true,
      })
      .select('_id')
      .lean()
      .exec();
    if (!inactiveConfig?._id) return 0;
    const result = await this.userModel
      .updateMany(
        { organizationId: orgOid, role: { $ne: UserRole.SUPER_ADMIN } },
        { $set: { status: inactiveConfig._id } },
      )
      .exec();
    return result.modifiedCount;
  }

  /**
   * Check if an organization exists and is not soft-deleted.
   */
  async isOrgActive(organizationId: string | Types.ObjectId): Promise<boolean> {
    const oid = this.toObjectId(organizationId);
    const doc = await this.organizationModel
      .findOne({ _id: oid, ...NOT_DELETED })
      .select('_id')
      .lean()
      .exec();
    return doc !== null;
  }

  async updateWeekOffConfig(
    organizationId: string,
    weekOffConfig: { rules: UpdateWeekOffConfigDtoV2['rules']; label?: string },
  ): Promise<void> {
    const oid = this.toObjectId(organizationId);
    await this.organizationModel
      .updateOne(
        { _id: oid, ...NOT_DELETED },
        {
          $set: {
            weekOffConfig: {
              rules: weekOffConfig.rules,
              label: weekOffConfig.label,
            },
          },
        },
      )
      .exec();
  }

  // ---------------------------------------------------------------------------
  // Week-off config history
  // ---------------------------------------------------------------------------

  async createWeekOffHistoryRecord(data: {
    organizationId: string;
    rules: UpdateWeekOffConfigDtoV2['rules'];
    label?: string;
    effectiveFrom: Date;
    changedBy: string;
    changeReason?: string;
  }): Promise<WeekOffConfigHistoryDocumentV2> {
    const doc = new this.weekOffHistoryModel({
      organizationId: this.toObjectId(data.organizationId),
      rules: data.rules,
      label: data.label ?? 'Week off',
      effectiveFrom: data.effectiveFrom,
      effectiveTo: null,
      changedBy: this.toObjectId(data.changedBy),
      changeReason: data.changeReason ?? null,
    });
    return doc.save();
  }

  async closeActiveWeekOffRecord(organizationId: string, effectiveTo: Date): Promise<void> {
    const oid = this.toObjectId(organizationId);
    await this.weekOffHistoryModel
      .updateMany(
        {
          organizationId: oid,
          effectiveTo: null,
          effectiveFrom: { $lt: effectiveTo },
        },
        { $set: { effectiveTo } },
      )
      .exec();
  }

  async findWeekOffHistoryByOrg(organizationId: string): Promise<WeekOffConfigHistoryDocumentV2[]> {
    const oid = this.toObjectId(organizationId);
    return this.weekOffHistoryModel
      .find({ organizationId: oid })
      .sort({ effectiveFrom: -1 })
      .lean()
      .exec() as Promise<WeekOffConfigHistoryDocumentV2[]>;
  }

  async resolveWeekOffConfigAtDate(
    organizationId: string,
    date: Date,
  ): Promise<WeekOffConfigHistoryDocumentV2 | null> {
    const oid = this.toObjectId(organizationId);
    return this.weekOffHistoryModel
      .findOne({
        organizationId: oid,
        effectiveFrom: { $lte: date },
        $or: [{ effectiveTo: null }, { effectiveTo: { $gt: date } }],
      })
      .sort({ effectiveFrom: -1 })
      .lean()
      .exec() as Promise<WeekOffConfigHistoryDocumentV2 | null>;
  }

  async findWeekOffHistoryForRange(
    organizationId: string,
    rangeStart: Date,
    rangeEnd: Date,
  ): Promise<WeekOffConfigHistoryDocumentV2[]> {
    const oid = this.toObjectId(organizationId);
    return this.weekOffHistoryModel
      .find({
        organizationId: oid,
        $or: [
          { effectiveTo: null, effectiveFrom: { $lte: rangeEnd } },
          {
            effectiveTo: { $gt: rangeStart },
            effectiveFrom: { $lte: rangeEnd },
          },
        ],
      })
      .sort({ effectiveFrom: 1 })
      .lean()
      .exec() as Promise<WeekOffConfigHistoryDocumentV2[]>;
  }

  async hasWeekOffHistoryRecords(organizationId: string): Promise<boolean> {
    const oid = this.toObjectId(organizationId);
    const count = await this.weekOffHistoryModel.countDocuments({ organizationId: oid }).exec();
    return count > 0;
  }

  async deleteWeekOffHistoryRecord(
    historyId: string,
    organizationId: string,
  ): Promise<WeekOffConfigHistoryDocumentV2 | null> {
    const hid = this.toObjectId(historyId);
    const oid = this.toObjectId(organizationId);
    return this.weekOffHistoryModel
      .findOneAndDelete({ _id: hid, organizationId: oid })
      .lean()
      .exec() as Promise<WeekOffConfigHistoryDocumentV2 | null>;
  }
}
