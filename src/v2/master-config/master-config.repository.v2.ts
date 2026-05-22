import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import { MasterConfigDocumentV2, MasterConfigV2 } from './schemas';

@Injectable()
export class MasterConfigRepositoryV2 extends BaseRepository<MasterConfigDocumentV2> {
  constructor(
    @InjectModel(MasterConfigV2.name)
    masterConfigModel: Model<MasterConfigDocumentV2>,
  ) {
    super(masterConfigModel);
  }

  /**
   * Check if a master config item exists and is active
   * Used for validating department, designation, employmentType, workMode, etc.
   * @param configId - The ObjectId of the master config item
   * @param organizationId - The organization ID to scope the query (omitted for SuperAdmin)
   * @param categoryCode - Optional category code to validate (e.g., 'department', 'designation')
   * @returns true if the config exists and is active, false otherwise
   */
  async isActiveMasterConfig(
    configId: string | Types.ObjectId,
    organizationId?: string | Types.ObjectId | null,
    categoryCode?: string,
  ): Promise<boolean> {
    const filter: FilterQuery<MasterConfigDocumentV2> = {
      _id: configId,
      isActive: true,
    };

    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    if (categoryCode) {
      filter.categoryCode = categoryCode.toLowerCase();
    }

    const config = await this.model.findOne(filter).select('_id').lean().exec();

    return !!config;
  }

  /**
   * Get a master config item by ID (returns lean document)
   * @param configId - The ObjectId of the master config item
   */
  async findByIdLean(configId: string | Types.ObjectId): Promise<MasterConfigDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(configId);
    return this.model.findById(objectId).lean().exec();
  }

  /**
   * Find one config by category and filter code (e.g. employment_status + 'active').
   * @param organizationId - The organization ID to scope the query (omitted for SuperAdmin)
   * @returns The config document or null; use _id for ObjectId reference.
   */
  async findByCategoryAndFilterCode(
    categoryCode: string,
    filterCode: string,
    organizationId?: string | Types.ObjectId | null,
    activeOnly = true,
  ): Promise<MasterConfigDocumentV2 | null> {
    const filter: FilterQuery<MasterConfigDocumentV2> = {
      categoryCode: categoryCode.toLowerCase(),
      filterCode: String(filterCode).trim().toLowerCase(),
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    if (activeOnly) filter.isActive = true;
    return this.model.findOne(filter).lean().exec();
  }

  /**
   * Find ALL configs matching category + filter code across all orgs.
   * When organizationId is provided, scopes to that org; otherwise returns matches from every org.
   */
  async findAllByCategoryAndFilterCode(
    categoryCode: string,
    filterCode: string,
    organizationId?: string | Types.ObjectId | null,
    activeOnly = true,
  ): Promise<MasterConfigDocumentV2[]> {
    const filter: FilterQuery<MasterConfigDocumentV2> = {
      categoryCode: categoryCode.toLowerCase(),
      filterCode: String(filterCode).trim().toLowerCase(),
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    if (activeOnly) filter.isActive = true;
    return this.model.find(filter).lean().exec();
  }

  /**
   * Get all master config items by category code
   * @param categoryCode - The category code (e.g., 'department', 'designation')
   * @param organizationId - The organization ID to scope the query (omitted for SuperAdmin)
   * @param activeOnly - Whether to return only active items (default: true)
   */
  async findByCategoryCode(
    categoryCode: string,
    organizationId?: string | Types.ObjectId | null,
    activeOnly = true,
  ): Promise<MasterConfigDocumentV2[]> {
    const filter: FilterQuery<MasterConfigDocumentV2> = {
      categoryCode: categoryCode.toLowerCase(),
    };

    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    if (activeOnly) {
      filter.isActive = true;
    }

    return this.model.find(filter).lean().exec();
  }

  /**
   * Get distinct category codes with category name (v1-compatible shape)
   * @param organizationId - The organization ID to scope the query (omitted for SuperAdmin)
   */
  async getAllCategoryCodes(
    organizationId?: string | Types.ObjectId | null,
  ): Promise<{ categoryCode: string; categoryName: string }[]> {
    const matchStage: FilterQuery<MasterConfigDocumentV2> = {};
    if (organizationId) {
      matchStage.organizationId = this.toObjectIdStrict(organizationId);
    }

    const categories = await this.model
      .aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: '$categoryCode',
            categoryName: { $first: '$categoryName' },
          },
        },
        { $project: { _id: 0, categoryCode: '$_id', categoryName: 1 } },
        { $sort: { categoryName: 1 } },
      ])
      .exec();
    return categories;
  }

  /**
   * Find by category code with optional pagination (v1-compatible response shape)
   * @param organizationId - The organization ID to scope the query (omitted for SuperAdmin)
   */
  async findByCategoryCodePaginated(
    categoryCode: string,
    organizationId?: string | Types.ObjectId | null,
    skip?: number,
    limit?: number,
  ): Promise<
    | MasterConfigDocumentV2[]
    | {
        data: MasterConfigDocumentV2[];
        pagination: {
          total: number;
          skip: number;
          limit: number;
          page: number;
          totalPages: number;
        };
      }
  > {
    const key = (categoryCode || '').toLowerCase();
    const filter: FilterQuery<MasterConfigDocumentV2> = {
      categoryCode: key,
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    if (skip !== undefined && limit !== undefined) {
      const [data, total] = await Promise.all([
        this.model
          .find(filter)
          .skip(skip)
          .limit(limit)
          .select('_id categoryName displayName filterCode categoryCode isActive organizationId')
          .sort({ categoryName: 1, displayName: 1 })
          .lean()
          .exec(),
        this.model.countDocuments(filter).exec(),
      ]);
      return {
        data,
        pagination: {
          total,
          skip,
          limit,
          page: Math.floor(skip / limit) + 1,
          totalPages: Math.ceil(total / limit),
        },
      };
    }

    return this.model
      .find(filter)
      .select('_id categoryName displayName filterCode categoryCode isActive organizationId')
      .sort({ categoryName: 1, displayName: 1 })
      .lean()
      .exec();
  }

  /**
   * Find all with optional pagination (v1-compatible response shape)
   * @param organizationId - The organization ID to scope the query (omitted for SuperAdmin)
   */
  async findAllPaginated(
    organizationId?: string | Types.ObjectId | null,
    skip?: number,
    limit?: number,
  ): Promise<
    | MasterConfigDocumentV2[]
    | {
        data: MasterConfigDocumentV2[];
        pagination: {
          total: number;
          skip: number;
          limit: number;
          page: number;
          totalPages: number;
        };
      }
  > {
    const filter: FilterQuery<MasterConfigDocumentV2> = {};
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    if (skip !== undefined && limit !== undefined) {
      const [data, total] = await Promise.all([
        this.model
          .find(filter)
          .skip(skip)
          .limit(limit)
          .select('_id categoryName displayName filterCode categoryCode isActive organizationId')
          .sort({ categoryName: 1, displayName: 1 })
          .lean()
          .exec(),
        this.model.countDocuments(filter).exec(),
      ]);
      return {
        data,
        pagination: {
          total,
          skip,
          limit,
          page: Math.floor(skip / limit) + 1,
          totalPages: Math.ceil(total / limit),
        },
      };
    }

    return this.model
      .find(filter)
      .select('_id categoryName displayName filterCode categoryCode isActive organizationId')
      .sort({ categoryName: 1, displayName: 1 })
      .lean()
      .exec();
  }

  /**
   * Get filter ID by filter code and category code
   * @param organizationId - The organization ID to scope the query (omitted for SuperAdmin)
   */
  async getFilterIdByCode(
    filterCode: string,
    categoryCode: string,
    organizationId?: string | Types.ObjectId | null,
  ): Promise<string | null> {
    const filter: FilterQuery<MasterConfigDocumentV2> = {
      filterCode: String(filterCode).trim().toLowerCase(),
      categoryCode: String(categoryCode).trim().toLowerCase(),
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    const config = await this.model.findOne(filter).select('_id').lean().exec();

    return config?._id ? (config._id as Types.ObjectId).toString() : null;
  }

  async getDisplayNameById(filterId: string): Promise<string | null> {
    const config = await this.model.findById(filterId).select('displayName').lean().exec();
    return config?.displayName ? config?.displayName : null;
  }

  /**
   * Find one config by category code and displayName (label).
   * Uses case-insensitive match on displayName for bulk upload label resolution.
   * @param organizationId - The organization ID to scope the query (required for org-scoped configs)
   */
  async findByCategoryAndDisplayName(
    categoryCode: string,
    displayName: string,
    organizationId?: string | Types.ObjectId | null,
    activeOnly = true,
  ): Promise<MasterConfigDocumentV2 | null> {
    const filter: FilterQuery<MasterConfigDocumentV2> = {
      categoryCode: categoryCode.toLowerCase(),
      displayName: {
        $regex: new RegExp(
          `^${String(displayName)
            .trim()
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
          'i',
        ),
      },
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    if (activeOnly) filter.isActive = true;
    return this.model.findOne(filter).select('_id displayName categoryCode').lean().exec();
  }

  /**
   * Bulk insert with ordered: false so individual duplicate-key failures
   * don't prevent the remaining documents from being inserted.
   */
  async bulkInsertUnordered(dataArray: Partial<MasterConfigDocumentV2>[]): Promise<number> {
    try {
      const result = await this.model.insertMany(dataArray, { ordered: false });
      return result.length;
    } catch (err: unknown) {
      const mongoErr = err as { code?: number; insertedDocs?: unknown[] };
      if (mongoErr.code === 11000 && mongoErr.insertedDocs) {
        return mongoErr.insertedDocs.length;
      }
      throw err;
    }
  }
}
