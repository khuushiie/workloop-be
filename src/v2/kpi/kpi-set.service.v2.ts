import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  CreateKpiSetDtoV2,
  KpiSetQueryDtoV2,
  KpiSetResponseDtoV2,
  NestedKpiResponseDtoV2,
  UpdateKpiSetDtoV2,
} from './dto';
import { KpiSetAssignmentRepositoryV2 } from './kpi-set-assignment.repository.v2';
import { KpiSetRepositoryV2 } from './kpi-set.repository.v2';
import { KpiRepositoryV2 } from './kpi.repository.v2';
import { KpiSetDocumentV2 } from './schemas';

/**
 * KPI Set Service V2
 * Handles business logic for KPI sets
 */
@Injectable()
export class KpiSetServiceV2 {
  constructor(
    private readonly kpiSetRepository: KpiSetRepositoryV2,
    private readonly kpiRepository: KpiRepositoryV2,
    private readonly assignmentRepository: KpiSetAssignmentRepositoryV2,
  ) {}

  /**
   * Create a new KPI Set
   */
  async createKpiSet(dto: CreateKpiSetDtoV2, organizationId: string): Promise<KpiSetResponseDtoV2> {
    // Validate organizationId
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID format');
    }
    const orgObjectId = new Types.ObjectId(organizationId);

    // Check if code already exists within the organization
    const existingSet = await this.kpiSetRepository.findByCode(dto.code, organizationId);
    if (existingSet) {
      throw new ConflictException(`KPI Set with code '${dto.code}' already exists`);
    }

    // Validate KPI IDs length
    if (dto.kpiIds.length < 1 || dto.kpiIds.length > 20) {
      throw new BadRequestException('KPI Set must contain between 1 and 20 KPIs');
    }

    // Validate minKpisToComplete if provided
    if (dto.minKpisToComplete && dto.minKpisToComplete > dto.kpiIds.length) {
      throw new BadRequestException('minKpisToComplete cannot exceed the total number of KPIs');
    }

    // Validate all KPI IDs exist and are active
    const kpiObjectIds = dto.kpiIds.map((id) => {
      if (!Types.ObjectId.isValid(id)) {
        throw new BadRequestException(`Invalid KPI ID format: ${id}`);
      }
      return new Types.ObjectId(id);
    });

    const kpis = await Promise.all(dto.kpiIds.map((id) => this.kpiRepository.findById(id)));

    kpis.forEach((kpi, index) => {
      if (!kpi) {
        throw new NotFoundException(`KPI with ID '${dto.kpiIds[index]}' not found`);
      }
      const kpiDoc = kpi as unknown as {
        isDeleted?: boolean;
        isActive: boolean;
        code: string;
      };
      if (kpiDoc.isDeleted) {
        throw new NotFoundException(`KPI with ID '${dto.kpiIds[index]}' not found`);
      }
      if (!kpiDoc.isActive) {
        throw new BadRequestException(
          `KPI '${kpiDoc.code}' is inactive and cannot be added to the set`,
        );
      }
    });

    // Create KPI Set
    const kpiSetData: Record<string, unknown> = {
      code: dto.code,
      name: dto.name,
      description: dto.description,
      timeline: dto.timeline,
      kpiIds: kpiObjectIds,
      points: dto.points ?? 1,
      minKpisToComplete: dto.minKpisToComplete,
      isActive: dto.isActive ?? true,
    };

    // Set organizationId
    kpiSetData.organizationId = orgObjectId;

    const kpiSet = await this.kpiSetRepository.create(kpiSetData);

    const populated = await this.kpiSetRepository.findByIdWithKpis(
      (kpiSet._id as Types.ObjectId).toString(),
    );
    return this.mapToResponse(populated || kpiSet, true);
  }

  /**
   * Get KPI Set by ID
   */
  async getKpiSetById(id: string, organizationId?: string | null): Promise<KpiSetResponseDtoV2> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid KPI Set ID format');
    }

    const kpiSet = await this.kpiSetRepository.findByIdWithKpis(id, organizationId ?? undefined);
    if (!kpiSet) {
      throw new NotFoundException(`KPI Set with ID '${id}' not found`);
    }

    return this.mapToResponse(kpiSet, true);
  }

  /**
   * Update KPI Set
   */
  async updateKpiSet(
    id: string,
    dto: UpdateKpiSetDtoV2,
    organizationId?: string,
  ): Promise<KpiSetResponseDtoV2> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid KPI Set ID format');
    }

    // Check if KPI Set exists
    const existingSet = await this.kpiSetRepository.findById(id, organizationId);
    if (!existingSet) {
      throw new NotFoundException(`KPI Set with ID '${id}' not found`);
    }

    // Check if new code conflicts with another set
    if (dto.code && dto.code !== existingSet.code) {
      const codeExists = await this.kpiSetRepository.isCodeExists(dto.code, id, organizationId);
      if (codeExists) {
        throw new ConflictException(`KPI Set with code '${dto.code}' already exists`);
      }
    }

    // Validate and convert kpiIds if provided
    let kpiObjectIds: Types.ObjectId[] | undefined;
    if (dto.kpiIds) {
      // Validate KPI IDs length
      if (dto.kpiIds.length < 1 || dto.kpiIds.length > 20) {
        throw new BadRequestException('KPI Set must contain between 1 and 20 KPIs');
      }

      // Validate minKpisToComplete with new kpiIds
      const newMinKpis = dto.minKpisToComplete ?? existingSet.minKpisToComplete;
      if (newMinKpis && newMinKpis > dto.kpiIds.length) {
        throw new BadRequestException('minKpisToComplete cannot exceed the total number of KPIs');
      }

      // Validate all KPI IDs exist and are active
      kpiObjectIds = dto.kpiIds.map((id) => {
        if (!Types.ObjectId.isValid(id)) {
          throw new BadRequestException(`Invalid KPI ID format: ${id}`);
        }
        return new Types.ObjectId(id);
      });

      const kpis = await Promise.all(dto.kpiIds.map((kpiId) => this.kpiRepository.findById(kpiId)));

      kpis.forEach((kpi, index) => {
        if (!kpi) {
          throw new NotFoundException(`KPI with ID '${dto.kpiIds![index]}' not found`);
        }
        const kpiDoc = kpi as unknown as {
          isDeleted?: boolean;
          isActive: boolean;
          code: string;
        };
        if (kpiDoc.isDeleted) {
          throw new NotFoundException(`KPI with ID '${dto.kpiIds![index]}' not found`);
        }
        if (!kpiDoc.isActive) {
          throw new BadRequestException(
            `KPI '${kpiDoc.code}' is inactive and cannot be added to the set`,
          );
        }
      });
    }

    // Build update data
    const updateData: Record<string, unknown> = {};
    if (dto.code !== undefined) updateData.code = dto.code;
    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.timeline !== undefined) updateData.timeline = dto.timeline;
    if (kpiObjectIds !== undefined) updateData.kpiIds = kpiObjectIds;
    if (dto.points !== undefined) updateData.points = dto.points;
    if (dto.minKpisToComplete !== undefined) updateData.minKpisToComplete = dto.minKpisToComplete;
    if (dto.isActive !== undefined) updateData.isActive = dto.isActive;

    // Use scoped filter for atomic update (avoids TOCTOU gap)
    const updateFilter: Record<string, unknown> = {
      _id: new Types.ObjectId(id),
      isDeleted: { $ne: true },
    };
    if (organizationId) {
      updateFilter.organizationId = new Types.ObjectId(organizationId);
    }
    const updatedSet = await this.kpiSetRepository.updateOne(updateFilter, updateData);
    if (!updatedSet) {
      throw new NotFoundException(`KPI Set with ID '${id}' not found after update`);
    }

    const populated = await this.kpiSetRepository.findByIdWithKpis(id);
    return this.mapToResponse(populated || updatedSet, true);
  }

  /**
   * Soft-delete KPI Set (sets isDeleted to true; document is never removed).
   * Soft-deleted sets are excluded from all list/get queries.
   */
  async deleteKpiSet(id: string, organizationId?: string | null): Promise<{ message: string }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid KPI Set ID format');
    }

    const existingSet = await this.kpiSetRepository.findById(id, organizationId ?? undefined);
    if (!existingSet) {
      throw new NotFoundException(`KPI Set with ID '${id}' not found`);
    }

    const doc = existingSet as unknown as { isDeleted?: boolean; code: string };
    if (doc.isDeleted) {
      throw new NotFoundException(`KPI Set with ID '${id}' not found`);
    }

    const assignmentCount = await this.assignmentRepository.countBySetId(id);
    if (assignmentCount > 0) {
      throw new BadRequestException(
        'Cannot delete this KPI set: it is assigned to one or more users. Remove all assignments first, then delete.',
      );
    }

    // Use scoped filter for atomic update (avoids TOCTOU gap)
    const deleteFilter: Record<string, unknown> = {
      _id: new Types.ObjectId(id),
    };
    if (organizationId) {
      deleteFilter.organizationId = new Types.ObjectId(organizationId);
    }
    await this.kpiSetRepository.updateOne(deleteFilter, { isDeleted: true });

    return {
      message: `KPI Set '${existingSet.code}' deleted successfully`,
    };
  }

  /**
   * API 2: Get all KPI sets with optional filters
   * GET /v2/kpi/kpi-sets
   */
  async getKpiSets(
    query: KpiSetQueryDtoV2,
    organizationId?: string,
  ): Promise<{
    data: KpiSetResponseDtoV2[];
    total: number;
    filteredBy: string;
  }> {
    const filters: Record<string, unknown> = {};

    if (organizationId) {
      filters.organizationId = organizationId;
    }

    // Apply period filter (maps to timeline)
    if (query.period) {
      filters.timeline = query.period;
    }

    // Apply isActive filter (default to true if not provided)
    if (query.isActive !== undefined) {
      filters.isActive = query.isActive;
    } else {
      // Default to active only
      filters.isActive = true;
    }

    // Fetch sets with optional KPI population
    const sets = await this.kpiSetRepository.findAllSets(filters, {
      populateKpis: query.includeKpis || false,
    });

    // Transform to response format
    return {
      data: sets.map((set) => this.mapToResponse(set, query.includeKpis)),
      total: sets.length,
      filteredBy: query.period || 'ALL',
    };
  }

  /**
   * Map KPI set document to response format
   */
  private mapToResponse(doc: KpiSetDocumentV2, includeKpis?: boolean): KpiSetResponseDtoV2 {
    const orgId = (doc as unknown as { organizationId?: { toString: () => string } })
      .organizationId;
    if (!orgId) {
      throw new BadRequestException('Malformed KPI Set document: missing organizationId');
    }
    const response: KpiSetResponseDtoV2 = {
      id: (doc._id as Types.ObjectId).toString(),
      organizationId: orgId.toString(),
      code: doc.code,
      name: doc.name,
      description: doc.description,
      timeline: doc.timeline,
      isActive: doc.isActive,
      kpiCount: doc.kpiIds.length,
      points: doc.points,
      minKpisToComplete: doc.minKpisToComplete,
      createdAt: (doc as unknown as { createdAt?: Date }).createdAt ?? new Date(0),
      updatedAt: (doc as unknown as { updatedAt?: Date }).updatedAt ?? new Date(0),
    };

    // If KPIs are populated, include them in response
    if (includeKpis && doc.kpiIds && doc.kpiIds.length > 0) {
      const firstKpi = doc.kpiIds[0];
      if (typeof firstKpi === 'object' && firstKpi !== null && '_id' in firstKpi) {
        const kpis = doc.kpiIds as Array<{
          _id: Types.ObjectId;
          code?: string;
          name?: string;
          description?: string;
          category?: string;
          isActive?: boolean;
        }>;
        type PopulatedKpi = (typeof kpis)[number] & {
          createdAt?: Date;
          updatedAt?: Date;
        };
        response.kpis = kpis.map((kpi: PopulatedKpi) => ({
          id: kpi._id.toString(),
          code: kpi.code ?? '',
          name: kpi.name ?? '',
          description: kpi.description ?? '',
          category: kpi.category ?? '',
          isActive: kpi.isActive ?? true,
          ...(kpi.createdAt != null && { createdAt: kpi.createdAt }),
          ...(kpi.updatedAt != null && { updatedAt: kpi.updatedAt }),
        })) as NestedKpiResponseDtoV2[]; // Cast as any or import NestedKpiResponseDtoV2 to avoid TS complaints since organizationId is omitted
      }
    }

    return response;
  }
}
