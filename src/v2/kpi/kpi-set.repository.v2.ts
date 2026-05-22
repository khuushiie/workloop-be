import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import { KpiSetDocumentV2, KpiSetV2, TimelineType } from './schemas';

/**
 * KPI Set Repository V2
 * Handles data access for KPI sets.
 * All queries are scoped by organizationId.
 */
@Injectable()
export class KpiSetRepositoryV2 extends BaseRepository<KpiSetDocumentV2> {
  constructor(
    @InjectModel(KpiSetV2.name)
    kpiSetModel: Model<KpiSetDocumentV2>,
  ) {
    super(kpiSetModel);
  }

  /** Exclude soft-deleted sets from all reads */
  private readonly notDeletedFilter: FilterQuery<KpiSetDocumentV2> = {
    isDeleted: { $ne: true },
  };

  /**
   * Find all KPI sets with optional filters (excludes soft-deleted), scoped by organization
   */
  async findAllSets(
    filters?: {
      timeline?: TimelineType;
      isActive?: boolean;
      organizationId?: string;
    },
    options?: {
      populateKpis?: boolean;
    },
  ): Promise<KpiSetDocumentV2[]> {
    const filter: FilterQuery<KpiSetDocumentV2> = { ...this.notDeletedFilter };

    if (filters?.organizationId) {
      filter.organizationId = this.toObjectIdStrict(filters.organizationId);
    }

    if (filters?.timeline) {
      filter.timeline = filters.timeline;
    }

    if (filters?.isActive !== undefined) {
      filter.isActive = filters.isActive;
    }

    const sort = { timeline: 1 as const, code: 1 as const };
    if (options?.populateKpis) {
      return this.model
        .find(filter)
        .sort(sort)
        .populate({ path: 'kpiIds', match: { isDeleted: { $ne: true } } })
        .exec();
    }
    return this.findMany(filter, { sort: { timeline: 1, code: 1 } });
  }

  /**
   * Find set by ID (excludes soft-deleted), optionally scoped by organization
   */
  findById(id: string, organizationId?: string): Promise<KpiSetDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(id);
    const filter: FilterQuery<KpiSetDocumentV2> = {
      _id: objectId,
      ...this.notDeletedFilter,
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    return this.model.findOne(filter).exec();
  }

  /**
   * Find set by code (excludes soft-deleted), scoped by organization
   */
  async findByCode(code: string, organizationId?: string): Promise<KpiSetDocumentV2 | null> {
    const filter: FilterQuery<KpiSetDocumentV2> = {
      code,
      ...this.notDeletedFilter,
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    return this.findOne(filter);
  }

  /**
   * Find set by ID with populated KPIs (excludes soft-deleted sets and KPIs), optionally scoped by organization
   */
  async findByIdWithKpis(id: string, organizationId?: string): Promise<KpiSetDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(id);
    const filter: FilterQuery<KpiSetDocumentV2> = {
      _id: objectId,
      ...this.notDeletedFilter,
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    return this.model
      .findOne(filter)
      .populate({ path: 'kpiIds', match: { isDeleted: { $ne: true } } })
      .exec();
  }

  /**
   * Check if set code exists (excluding a specific ID for updates, excludes soft-deleted), scoped by organization
   */
  async isCodeExists(code: string, excludeId?: string, organizationId?: string): Promise<boolean> {
    const filter: FilterQuery<KpiSetDocumentV2> = {
      code,
      ...this.notDeletedFilter,
    };

    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    if (excludeId) {
      filter._id = { $ne: this.toObjectIdStrict(excludeId) };
    }

    return this.exists(filter);
  }
}
