import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { UsersRepositoryV2 } from '../users/users.repository.v2';
import { KpiRepositoryV2 } from './kpi.repository.v2';
import { KpiSetRepositoryV2 } from './kpi-set.repository.v2';
import { KpiSetAssignmentRepositoryV2 } from './kpi-set-assignment.repository.v2';
import {
  CreateKpiDtoV2,
  KpiListQueryDtoV2,
  KpiResponseDtoV2,
  KpiStatsResponseDtoV2,
  UpdateKpiDtoV2,
} from './dto';
import { KpiDocumentV2 } from './schemas';

/**
 * KPI Service V2
 * Handles business logic for KPI operations and dashboard stats
 */
@Injectable()
export class KpiServiceV2 {
  constructor(
    private readonly kpiRepository: KpiRepositoryV2,
    private readonly kpiSetRepository: KpiSetRepositoryV2,
    private readonly assignmentRepository: KpiSetAssignmentRepositoryV2,
    private readonly usersRepository: UsersRepositoryV2,
  ) {}

  /**
   * Create a new KPI
   */
  async createKpi(dto: CreateKpiDtoV2, organizationId: string): Promise<KpiResponseDtoV2> {
    // Validate organizationId
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    const orgObjectId = new Types.ObjectId(organizationId);

    // Check if code already exists within the organization
    const existingKpi = await this.kpiRepository.findByCode(dto.code, organizationId);
    if (existingKpi) {
      throw new ConflictException(`KPI with code '${dto.code}' already exists`);
    }

    // Create KPI
    const kpiData: Record<string, unknown> = {
      code: dto.code,
      name: dto.name,
      description: dto.description,
      category: dto.category,
      isActive: dto.isActive ?? true,
    };

    // Set organizationId
    kpiData.organizationId = orgObjectId;

    const kpi = await this.kpiRepository.create(kpiData);

    return this.mapToResponse(kpi);
  }

  /**
   * Get KPIs with filters. Paginated when page and limit are provided; otherwise returns all matching data.
   */
  async getKpis(
    query: KpiListQueryDtoV2,
    organizationId?: string,
  ): Promise<{
    data: KpiResponseDtoV2[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const sortBy = query.sortBy || 'code';
    const sortOrder = query.sortOrder || 'asc';
    const sort: Record<string, 1 | -1> = {
      [sortBy]: sortOrder === 'asc' ? 1 : -1,
    };

    // Build filter (exclude soft-deleted)
    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (organizationId) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    if (query.isActive !== undefined) {
      filter.isActive = query.isActive;
    }
    if (query.category) {
      filter.category = query.category;
    }
    if (query.search) {
      filter.$or = [
        { code: { $regex: query.search, $options: 'i' } },
        { name: { $regex: query.search, $options: 'i' } },
      ];
    }

    const paginationProvided = query.page != null && query.limit != null;

    if (paginationProvided) {
      const page = query.page!;
      const limit = query.limit!;
      const { data, total } = await this.kpiRepository.findAll(filter, {
        page,
        limit,
        sortBy,
        sortOrder,
      });
      const totalPages = Math.ceil(total / limit);
      return {
        data: data.map((kpi) => this.mapToResponse(kpi)),
        total,
        page,
        limit,
        totalPages,
      };
    }

    // No pagination: return all matching data
    const [data, total] = await Promise.all([
      this.kpiRepository.findMany(filter, { sort }),
      this.kpiRepository.count(filter),
    ]);
    return {
      data: data.map((kpi) => this.mapToResponse(kpi)),
      total,
      page: 1,
      limit: total,
      totalPages: total > 0 ? 1 : 0,
    };
  }

  /**
   * Get KPI by ID
   */
  async getKpiById(id: string): Promise<KpiResponseDtoV2> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid KPI ID format');
    }

    const kpi = await this.kpiRepository.findById(id);
    if (!kpi) {
      throw new NotFoundException(`KPI with ID '${id}' not found`);
    }
    const kpiDoc = kpi as unknown as { isDeleted?: boolean };
    if (kpiDoc.isDeleted) {
      throw new NotFoundException(`KPI with ID '${id}' not found`);
    }

    return this.mapToResponse(kpi);
  }

  /**
   * Update KPI
   */
  async updateKpi(
    id: string,
    dto: UpdateKpiDtoV2,
    organizationId?: string,
  ): Promise<KpiResponseDtoV2> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid KPI ID format');
    }

    // Check if KPI exists and is not soft-deleted
    const filter: Record<string, unknown> = { _id: new Types.ObjectId(id) };
    if (organizationId) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const existingKpi = await this.kpiRepository.findOne(filter);
    if (!existingKpi) {
      throw new NotFoundException(`KPI with ID '${id}' not found`);
    }

    const existingDoc = existingKpi as unknown as { isDeleted?: boolean };
    if (existingDoc.isDeleted) {
      throw new NotFoundException(`KPI with ID '${id}' not found`);
    }

    // Check if new code conflicts with another KPI
    if (dto.code && dto.code !== existingKpi.code) {
      const codeExists = await this.kpiRepository.isCodeExists(dto.code, id, organizationId);
      if (codeExists) {
        throw new ConflictException(`KPI with code '${dto.code}' already exists`);
      }
    }

    // Update KPI
    const updateData: Record<string, unknown> = {};
    if (dto.code !== undefined) updateData.code = dto.code;
    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.category !== undefined) updateData.category = dto.category;
    if (dto.isActive !== undefined) updateData.isActive = dto.isActive;

    // Use scoped filter for atomic update (avoids TOCTOU gap)
    const updatedKpi = await this.kpiRepository.updateOne(filter, updateData);
    if (!updatedKpi) {
      throw new NotFoundException(`KPI with ID '${id}' not found after update`);
    }

    return this.mapToResponse(updatedKpi);
  }

  /**
   * Soft-delete KPI (sets isDeleted to true; document is never removed).
   * Fails if the KPI is assigned to any user in an active set.
   */
  async deleteKpi(id: string, organizationId?: string): Promise<{ message: string }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid KPI ID format');
    }

    const filter: Record<string, unknown> = { _id: new Types.ObjectId(id) };
    if (organizationId) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const existingKpi = await this.kpiRepository.findOne(filter);
    if (!existingKpi) {
      throw new NotFoundException(`KPI with ID '${id}' not found`);
    }

    const doc = existingKpi as unknown as { isDeleted?: boolean; code: string };
    if (doc.isDeleted) {
      throw new NotFoundException(`KPI with ID '${id}' not found`);
    }

    const usageInSets = await this.kpiRepository.checkUsageInSets(id, organizationId);
    if (usageInSets > 0) {
      throw new BadRequestException(
        'Cannot delete this KPI: it is used in one or more KPI sets. Remove it from all sets first, then delete.',
      );
    }

    const assignedInActiveSet = await this.kpiRepository.isAssignedInActiveSet(id, organizationId);
    if (assignedInActiveSet) {
      throw new BadRequestException(
        'Cannot delete this KPI: it is assigned to one or more users in active sets. Remove it from assignments first.',
      );
    }

    // Use scoped filter for atomic update (avoids TOCTOU gap)
    await this.kpiRepository.updateOne(filter, { isDeleted: true });

    return {
      message: `KPI '${doc.code}' deleted successfully`,
    };
  }

  /**
   * Get unique categories
   */
  async getCategories(organizationId?: string): Promise<string[]> {
    return this.kpiRepository.getUniqueCategories(organizationId);
  }

  /**
   * Get KPI dashboard stats (no ID required)
   */
  async getStats(organizationId?: string): Promise<KpiStatsResponseDtoV2> {
    const orgFilter = organizationId ? { organizationId: new Types.ObjectId(organizationId) } : {};
    const [totalActiveSets, totalActiveKpis, totalAssignedUsersActive, totalActiveEmployees] =
      await Promise.all([
        this.kpiSetRepository.count({
          ...orgFilter,
          isActive: true,
          isDeleted: { $ne: true },
        }),
        this.kpiRepository.count({
          ...orgFilter,
          isActive: true,
          isDeleted: { $ne: true },
        }),
        this.assignmentRepository.countDistinctActiveAssignedUsers(organizationId),
        this.usersRepository.countActiveEmployees(organizationId),
      ]);
    return {
      totalActiveSets,
      totalActiveKpis,
      totalActiveEmployees,
      totalAssignedUsersActive,
    };
  }

  /**
   * Map KPI document to response DTO
   */
  private mapToResponse(kpi: KpiDocumentV2): KpiResponseDtoV2 {
    const doc = kpi as unknown as {
      _id: { toString: () => string };
      organizationId?: { toString: () => string };
      code: string;
      name: string;
      description?: string;
      category?: string;
      isActive: boolean;
      createdAt?: Date;
      updatedAt?: Date;
    };
    return {
      id: doc._id.toString(),
      organizationId:
        doc.organizationId?.toString() ??
        (() => {
          throw new BadRequestException('Malformed KPI document: missing organizationId');
        })(),
      code: doc.code,
      name: doc.name,
      description: doc.description,
      category: doc.category,
      isActive: doc.isActive,
      createdAt: doc.createdAt ?? new Date(0),
      updatedAt: doc.updatedAt ?? new Date(0),
    };
  }
}
