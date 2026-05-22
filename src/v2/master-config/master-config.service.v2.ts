import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types, UpdateQuery } from 'mongoose';
import { MasterConfigDocumentV2 } from './schemas';
import { MasterConfigRepositoryV2 } from './master-config.repository.v2';
import { CreateMasterConfigDtoV2, UpdateMasterConfigDtoV2 } from './dto';
import { EmploymentInfoV2, UserV2 } from '../users/schemas';
import { LeaveRequestV2, LeaveTransactionV2 } from '../leave/schemas';
import { AttendanceRegularizationV2 } from '../attendance/schemas';
import * as filterSeedData from '../../scripts/data/filter-data.json';

interface FilterDataEntry {
  categoryName: string;
  displayName: string;
  filterCode: string;
  categoryCode: string;
  isActive?: boolean;
}

/** API response shape: use id instead of _id */
export type MasterConfigResponse = {
  id: string;
  organizationId: string;
  categoryName: string;
  categoryCode: string;
  displayName: string;
  filterCode: string;
  isActive: boolean;
};

function toResponse(doc: MasterConfigDocumentV2 | null): MasterConfigResponse | null {
  if (!doc) return null;
  const d = doc as unknown as Record<string, unknown>;
  return {
    id: d._id != null ? String(d._id) : '',
    organizationId: d.organizationId != null ? String(d.organizationId) : '',
    categoryName: String(d.categoryName ?? ''),
    categoryCode: String(d.categoryCode ?? ''),
    displayName: String(d.displayName ?? ''),
    filterCode: String(d.filterCode ?? ''),
    isActive: Boolean(d.isActive ?? true),
  };
}

function toResponseList(docs: MasterConfigDocumentV2[]): MasterConfigResponse[] {
  return docs.map((d) => toResponse(d)!).filter(Boolean);
}

@Injectable()
export class MasterConfigServiceV2 {
  constructor(
    private readonly masterConfigRepository: MasterConfigRepositoryV2,
    @InjectModel(UserV2.name) private readonly userModel: Model<UserV2>,
    @InjectModel(EmploymentInfoV2.name)
    private readonly employmentInfoModel: Model<EmploymentInfoV2>,
    @InjectModel(LeaveRequestV2.name)
    private readonly leaveRequestModel: Model<LeaveRequestV2>,
    @InjectModel(LeaveTransactionV2.name)
    private readonly leaveTransactionModel: Model<LeaveTransactionV2>,
    @InjectModel(AttendanceRegularizationV2.name)
    private readonly attendanceRegularizationModel: Model<AttendanceRegularizationV2>,
  ) {}

  /**
   * Check if a master config item exists and is active
   * Used for validating department, designation, employmentType, workMode, etc.
   * @param configId - The ObjectId of the master config item
   * @param organizationId - The organization ID to scope the query
   * @param categoryCode - Optional category code to validate (e.g., 'department', 'designation')
   * @returns true if the config exists and is active, false otherwise
   */
  async isActiveMasterConfig(
    configId: string | Types.ObjectId,
    organizationId?: string | Types.ObjectId | null,
    categoryCode?: string,
  ): Promise<boolean> {
    return this.masterConfigRepository.isActiveMasterConfig(configId, organizationId, categoryCode);
  }

  /**
   * Get a master config item by ID
   * @param configId - The ObjectId of the master config item
   */
  async findById(configId: string | Types.ObjectId): Promise<MasterConfigDocumentV2 | null> {
    return this.masterConfigRepository.findByIdLean(configId);
  }

  /**
   * Get employment_status config ID by filter code (active | inactive | terminated).
   * Used when storing user.status as ObjectId ref to master_configs_v2.
   * @param organizationId - The organization ID to scope the query
   */
  async getEmploymentStatusId(
    filterCode: string,
    organizationId?: string | Types.ObjectId | null,
  ): Promise<Types.ObjectId | null> {
    return this.getConfigIdByCategoryAndFilterCode('employment_status', filterCode, organizationId);
  }

  /**
   * Get master config document ID by category code and filter code.
   * Used e.g. to resolve department code to department ObjectId for filtering.
   * @param organizationId - The organization ID to scope the query
   */
  async getConfigIdByCategoryAndFilterCode(
    categoryCode: string,
    filterCode: string,
    organizationId?: string | Types.ObjectId | null,
  ): Promise<Types.ObjectId | null> {
    const config = await this.masterConfigRepository.findByCategoryAndFilterCode(
      categoryCode,
      filterCode,
      organizationId,
      true,
    );
    return config && config._id != null ? new Types.ObjectId(String(config._id)) : null;
  }

  /**
   * Get all master config items by category code (internal; use activeOnly)
   * @param organizationId - The organization ID to scope the query
   */
  async findByCategoryCode(
    categoryCode: string,
    organizationId?: string | Types.ObjectId | null,
    activeOnly = true,
  ): Promise<MasterConfigDocumentV2[]> {
    return this.masterConfigRepository.findByCategoryCode(categoryCode, organizationId, activeOnly);
  }

  /**
   * Get distinct category codes with category name (v1-compatible)
   * @param organizationId - The organization ID to scope the query
   */
  async getAllCategoryCodes(
    organizationId?: string | Types.ObjectId | null,
  ): Promise<{ categoryCode: string; categoryName: string }[]> {
    return this.masterConfigRepository.getAllCategoryCodes(organizationId);
  }

  /**
   * Get all configs grouped by category (v1-compatible). Returns filters with id (not _id).
   * @param organizationId - The organization ID to scope the query
   */
  async getGroupedByCategory(organizationId?: string | Types.ObjectId | null): Promise<
    {
      categoryCode: string;
      categoryName: string;
      filters: MasterConfigResponse[];
    }[]
  > {
    const findFilter: FilterQuery<MasterConfigDocumentV2> = {};
    if (organizationId) {
      findFilter.organizationId = new Types.ObjectId(String(organizationId));
    }
    const filters = await this.masterConfigRepository.findMany(findFilter, {
      sort: { categoryCode: 1, displayName: 1 },
    });
    const grouped: Record<
      string,
      {
        categoryCode: string;
        categoryName: string;
        filters: MasterConfigResponse[];
      }
    > = {};
    for (const f of filters) {
      const doc = f.toObject ? f.toObject() : (f as unknown as MasterConfigDocumentV2);
      const categoryCode = (doc as MasterConfigDocumentV2).categoryCode;
      const response = toResponse(doc as MasterConfigDocumentV2);
      if (!response) continue;
      if (!grouped[categoryCode]) {
        grouped[categoryCode] = {
          categoryCode: (doc as MasterConfigDocumentV2).categoryCode,
          categoryName: (doc as MasterConfigDocumentV2).categoryName,
          filters: [],
        };
      }
      grouped[categoryCode].filters.push(response);
    }
    const categories = Object.values(grouped);
    categories.sort((a, b) => a.categoryName.localeCompare(b.categoryName));
    return categories;
  }

  /**
   * Get all with optional pagination (v1-compatible). Returns items with id (not _id).
   * @param organizationId - The organization ID to scope the query
   */
  async getAllWithPagination(
    organizationId?: string | Types.ObjectId | null,
    skip?: number,
    limit?: number,
  ): Promise<
    | MasterConfigResponse[]
    | {
        data: MasterConfigResponse[];
        pagination: {
          total: number;
          skip: number;
          limit: number;
          page: number;
          totalPages: number;
        };
      }
  > {
    const result = await this.masterConfigRepository.findAllPaginated(organizationId, skip, limit);
    if (Array.isArray(result)) return toResponseList(result);
    return { ...result, data: toResponseList(result.data) };
  }

  /**
   * Find by category code with optional pagination (v1 by-category API). Returns items with id (not _id).
   * @param organizationId - The organization ID to scope the query
   */
  async findByCategoryCodePaginated(
    categoryCode: string,
    organizationId?: string | Types.ObjectId | null,
    skip?: number,
    limit?: number,
  ): Promise<
    | MasterConfigResponse[]
    | {
        data: MasterConfigResponse[];
        pagination: {
          total: number;
          skip: number;
          limit: number;
          page: number;
          totalPages: number;
        };
      }
  > {
    const result = await this.masterConfigRepository.findByCategoryCodePaginated(
      categoryCode,
      organizationId,
      skip,
      limit,
    );
    if (Array.isArray(result)) return toResponseList(result);
    return { ...result, data: toResponseList(result.data) };
  }

  /**
   * Get active filter codes for a category (v1 active/:categoryCode)
   * @param organizationId - The organization ID to scope the query
   */
  async getActiveCodes(
    categoryCode: string,
    organizationId?: string | Types.ObjectId | null,
  ): Promise<string[]> {
    const items = await this.masterConfigRepository.findByCategoryCode(
      categoryCode,
      organizationId,
      true,
    );
    return items.map((f) => (f.filterCode || '').toLowerCase());
  }

  /**
   * Get active options { code, label } for a category (v1 options/:categoryCode)
   * @param organizationId - The organization ID to scope the query
   */
  async getActiveOptions(
    categoryCode: string,
    organizationId?: string | Types.ObjectId | null,
  ): Promise<Array<{ code: string; label: string }>> {
    const items = await this.masterConfigRepository.findByCategoryCode(
      categoryCode,
      organizationId,
      true,
    );
    return items
      .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''))
      .map((f) => ({
        code: (f.filterCode || '').toLowerCase(),
        label: f.displayName || '',
      }));
  }

  /**
   * Get all configs (no pagination). Returns items with id (not _id).
   * @param organizationId - The organization ID to scope the query
   */
  async findAll(organizationId?: string | Types.ObjectId | null): Promise<MasterConfigResponse[]> {
    const findFilter: FilterQuery<MasterConfigDocumentV2> = {};
    if (organizationId) {
      findFilter.organizationId = new Types.ObjectId(String(organizationId));
    }
    const docs = (await this.masterConfigRepository.findMany(findFilter, {
      sort: { categoryName: 1, displayName: 1 },
    })) as unknown as MasterConfigDocumentV2[];
    return toResponseList(docs);
  }

  /**
   * Get one by ID (alias for findById for controller). Returns item with id (not _id).
   */
  async findOne(
    id: string | Types.ObjectId,
    organizationId?: string | null,
  ): Promise<MasterConfigResponse | null> {
    const filter: FilterQuery<MasterConfigDocumentV2> = {
      _id: typeof id === 'string' ? new Types.ObjectId(id) : id,
    };
    if (organizationId) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const doc = await this.masterConfigRepository.findOne(filter);
    return toResponse(doc);
  }

  /**
   * Create a master config item (normalize codes, duplicate check)
   * @param organizationId - The organization ID to assign to the new config
   */
  async create(
    dto: CreateMasterConfigDtoV2,
    organizationId?: string | Types.ObjectId | null,
  ): Promise<MasterConfigResponse> {
    if (!organizationId) {
      throw new BadRequestException('organizationId is required to create a master config item.');
    }
    const categoryCode = (dto.categoryCode || '').trim().toLowerCase();
    const filterCode = (dto.filterCode || '').trim().toLowerCase();
    const displayName = (dto.displayName || '').trim();
    const orgObjectId = new Types.ObjectId(String(organizationId));

    const filter: FilterQuery<MasterConfigDocumentV2> = {
      displayName,
      categoryCode,
      organizationId: orgObjectId,
    };
    const existing = await this.masterConfigRepository.findOne(filter);
    if (existing) {
      throw new BadRequestException(
        `A config with the name "${dto.displayName}" already exists in the "${dto.categoryName}" category.`,
      );
    }

    const created = await this.masterConfigRepository.create({
      organizationId: orgObjectId,
      categoryName: (dto.categoryName || '').trim(),
      categoryCode,
      displayName,
      filterCode,
      isActive: dto.isActive ?? true,
    } as Partial<MasterConfigDocumentV2>);
    return toResponse(created as MasterConfigDocumentV2)!;
  }

  /**
   * Update a master config item (duplicate check excluding current id)
   */
  async update(
    id: string | Types.ObjectId,
    dto: UpdateMasterConfigDtoV2,
    organizationId?: string | null,
  ): Promise<MasterConfigResponse | null> {
    const filter: FilterQuery<MasterConfigDocumentV2> = {
      _id: typeof id === 'string' ? new Types.ObjectId(id) : id,
    };
    if (organizationId) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const existing = await this.masterConfigRepository.findOne(filter);
    if (!existing) return null;

    const existingDoc = existing as MasterConfigDocumentV2;
    const categoryCode = (dto.categoryCode ?? existingDoc.categoryCode ?? '')
      .toString()
      .trim()
      .toLowerCase();
    const filterCode = (dto.filterCode ?? existingDoc.filterCode ?? '')
      .toString()
      .trim()
      .toLowerCase();
    const displayName = (dto.displayName ?? existingDoc.displayName ?? '').toString().trim();

    if (displayName && categoryCode) {
      const duplicateFilter: FilterQuery<MasterConfigDocumentV2> = {
        displayName,
        categoryCode,
        organizationId: existingDoc.organizationId,
        _id: { $ne: id },
      };
      const duplicate = await this.masterConfigRepository.findOne(duplicateFilter);
      if (duplicate) {
        throw new BadRequestException(
          `A config with the name "${displayName}" already exists in this category.`,
        );
      }
    }

    const updateData: Record<string, unknown> = {};
    if (dto.categoryName !== undefined) updateData.categoryName = dto.categoryName.trim();
    if (dto.categoryCode !== undefined) updateData.categoryCode = categoryCode;
    if (dto.displayName !== undefined) updateData.displayName = displayName;
    if (dto.filterCode !== undefined) updateData.filterCode = filterCode;
    if (dto.isActive !== undefined) updateData.isActive = dto.isActive;

    const updatePayload: UpdateQuery<MasterConfigDocumentV2> = {
      $set: updateData,
    };
    // Use scoped filter for atomic update (avoids TOCTOU gap)
    const updated = await this.masterConfigRepository.updateOne(filter, updatePayload);
    return updated ? toResponse(updated as MasterConfigDocumentV2) : null;
  }

  /**
   * Remove a master config item by ID.
   * Blocks delete if this config is referenced anywhere in the DB (users, leave, attendance, etc.).
   */
  async remove(
    id: string | Types.ObjectId,
    organizationId?: string | null,
  ): Promise<MasterConfigResponse | null> {
    const filter: FilterQuery<MasterConfigDocumentV2> = {
      _id: typeof id === 'string' ? new Types.ObjectId(id) : id,
    };
    if (organizationId) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const doc = await this.masterConfigRepository.findOne(filter);
    if (!doc) return null;

    const objectId =
      doc._id instanceof Types.ObjectId ? doc._id : new Types.ObjectId(String(doc._id));

    const [
      usersCount,
      employmentCount,
      leaveRequestsCount,
      leaveTransactionsCount,
      regularizationCount,
    ] = await Promise.all([
      this.userModel.countDocuments({
        $or: [{ department: objectId }, { designation: objectId }],
      }),
      this.employmentInfoModel.countDocuments({
        $or: [{ employmentType: objectId }, { workMode: objectId }],
      }),
      this.leaveRequestModel.countDocuments({
        $or: [{ leaveType: objectId }, { department: objectId }],
      }),
      this.leaveTransactionModel.countDocuments({ leaveType: objectId }),
      this.attendanceRegularizationModel.countDocuments({
        regularizationType: objectId,
      }),
    ]);

    const total =
      usersCount +
      employmentCount +
      leaveRequestsCount +
      leaveTransactionsCount +
      regularizationCount;
    if (total > 0) {
      const parts: string[] = [];
      if (usersCount > 0) parts.push(`${usersCount} user(s)`);
      if (employmentCount > 0) parts.push(`${employmentCount} employment record(s)`);
      if (leaveRequestsCount > 0) parts.push(`${leaveRequestsCount} leave request(s)`);
      if (leaveTransactionsCount > 0) parts.push(`${leaveTransactionsCount} leave transaction(s)`);
      if (regularizationCount > 0)
        parts.push(`${regularizationCount} attendance regularization(s)`);
      throw new BadRequestException(
        `This config cannot be deleted because it is in use: ${parts.join(', ')}. ` +
          'Mark it as inactive instead, or update/remove the referencing records first.',
      );
    }

    // Use scoped filter for atomic delete (avoids TOCTOU gap)
    await this.masterConfigRepository.deleteOne(filter);
    return toResponse(doc as MasterConfigDocumentV2)!;
  }

  /**
   * Get filter ID by filter code and category code
   * @param organizationId - The organization ID to scope the query
   */
  async getFilterIdByCode(
    filterCode: string,
    categoryCode: string,
    organizationId?: string | Types.ObjectId | null,
  ): Promise<Types.ObjectId | null> {
    const normalizedFilterCode = filterCode.trim().toLowerCase();
    const normalizedCategoryCode = categoryCode.trim().toLowerCase();

    const id = await this.masterConfigRepository.getFilterIdByCode(
      normalizedFilterCode,
      normalizedCategoryCode,
      organizationId,
    );

    return id ? new Types.ObjectId(id) : null;
  }

  async getDisplayNameById(filterId: string): Promise<string | null> {
    const displayName = await this.masterConfigRepository.getDisplayNameById(filterId);

    return displayName ? displayName : null;
  }

  /**
   * Resolve master config ID by category code and displayName (label).
   * Used for bulk upload when user provides labels instead of IDs.
   * @param organizationId - The organization ID to scope the query (required for org-scoped configs)
   */
  async resolveConfigIdByDisplayName(
    categoryCode: string,
    displayName: string,
    organizationId?: string | Types.ObjectId | null,
  ): Promise<string | null> {
    const trimmed = displayName?.trim();
    if (!trimmed) return null;

    const config = await this.masterConfigRepository.findByCategoryAndDisplayName(
      categoryCode,
      trimmed,
      organizationId,
      true,
    );

    return config?._id ? (config._id as Types.ObjectId).toString() : null;
  }

  /**
   * Seed default master config entries for a newly created organization.
   * Uses the compiled filter-data.json seed and bulk-inserts all entries with the given organizationId.
   */
  async seedDefaultConfigsForOrganization(
    organizationId: string | Types.ObjectId,
  ): Promise<number> {
    const orgObjectId = new Types.ObjectId(String(organizationId));
    const raw = (filterSeedData as unknown as Record<string, unknown>).default ?? filterSeedData;
    const configData: FilterDataEntry[] = Array.isArray(raw) ? raw : [];

    if (!configData?.length) {
      return 0;
    }

    const EXCLUDED_CATEGORY_CODES = ['organization_status'];

    const documents = configData
      .filter(
        (entry) =>
          !EXCLUDED_CATEGORY_CODES.includes((entry.categoryCode || '').trim().toLowerCase()),
      )
      .map((entry) => ({
        organizationId: orgObjectId,
        categoryName: (entry.categoryName || '').trim(),
        categoryCode: (entry.categoryCode || '').trim().toLowerCase(),
        displayName: (entry.displayName || '').trim(),
        filterCode: (entry.filterCode || '').trim().toLowerCase(),
        isActive: entry.isActive ?? true,
      }));

    return this.masterConfigRepository.bulkInsertUnordered(
      documents as Partial<MasterConfigDocumentV2>[],
    );
  }
}
