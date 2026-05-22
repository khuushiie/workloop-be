import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import { KpiDocumentV2, KpiV2 } from './schemas';

/**
 * KPI Repository V2
 * Handles data access for KPIs.
 * All queries are scoped by organizationId.
 */
@Injectable()
export class KpiRepositoryV2 extends BaseRepository<KpiDocumentV2> {
  constructor(
    @InjectModel(KpiV2.name)
    kpiModel: Model<KpiDocumentV2>,
  ) {
    super(kpiModel);
  }

  /**
   * Find all KPIs with optional filters, scoped by organization
   */
  async findAllKpis(filters?: {
    isActive?: boolean;
    category?: string;
    organizationId?: string;
  }): Promise<KpiDocumentV2[]> {
    const filter: FilterQuery<KpiDocumentV2> = { isDeleted: { $ne: true } };

    if (filters?.organizationId) {
      filter.organizationId = this.toObjectIdStrict(filters.organizationId);
    }

    if (filters?.isActive !== undefined) {
      filter.isActive = filters.isActive;
    }

    if (filters?.category) {
      filter.category = filters.category;
    }

    return this.findMany(filter, {
      sort: { code: 1 },
    });
  }

  /**
   * Find KPI by code, scoped by organization
   */
  async findByCode(code: string, organizationId?: string): Promise<KpiDocumentV2 | null> {
    const filter: FilterQuery<KpiDocumentV2> = {
      code,
      isDeleted: { $ne: true },
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    return this.findOne(filter);
  }

  /**
   * Check if KPI code exists (excluding a specific ID for updates), scoped by organization
   */
  async isCodeExists(code: string, excludeId?: string, organizationId?: string): Promise<boolean> {
    const filter: FilterQuery<KpiDocumentV2> = {
      code,
      isDeleted: { $ne: true },
    };

    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    if (excludeId) {
      filter._id = { $ne: this.toObjectIdStrict(excludeId) };
    }

    return this.exists(filter);
  }

  /**
   * Get all unique categories, scoped by organization
   */
  async getUniqueCategories(organizationId?: string): Promise<string[]> {
    const filter: FilterQuery<KpiDocumentV2> = { isDeleted: { $ne: true } };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    const categories = await this.model.distinct('category', filter).exec();
    return categories.filter((cat) => cat != null);
  }

  /**
   * Check if KPI is used in any KPI Set, scoped by organization
   * Returns the count of sets using this KPI
   */
  async checkUsageInSets(kpiId: string, organizationId?: string): Promise<number> {
    const objectId = this.toObjectIdStrict(kpiId);
    const KpiSetModel = this.model.db.model('KpiSetV2');
    const filter: Record<string, unknown> = {
      kpiIds: objectId,
      isDeleted: { $ne: true },
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    return KpiSetModel.countDocuments(filter).exec();
  }

  /**
   * Check if KPI exists in any score's completionStatus
   * Returns the count of scores that include this KPI
   */
  async checkUsageInScores(kpiId: string, organizationId?: string): Promise<number> {
    const objectId = this.toObjectIdStrict(kpiId);
    const KpiSetScoreModel = this.model.db.model('KpiSetScoreV2');
    const filter: Record<string, unknown> = {
      'kpiCompletionStatus.kpiId': objectId,
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    return KpiSetScoreModel.countDocuments(filter).exec();
  }

  /**
   * Check if KPI is assigned to any user in an active set, scoped by organization.
   * Returns true if the KPI is in at least one active set that has active assignments.
   */
  async isAssignedInActiveSet(kpiId: string, organizationId?: string): Promise<boolean> {
    const objectId = this.toObjectIdStrict(kpiId);
    const KpiSetModel = this.model.db.model('KpiSetV2');
    const setFilter: Record<string, unknown> = {
      isActive: true,
      kpiIds: objectId,
      isDeleted: { $ne: true },
    };
    if (organizationId) {
      setFilter.organizationId = this.toObjectIdStrict(organizationId);
    }
    const activeSetsWithKpi = await KpiSetModel.find(setFilter).select('_id').lean().exec();
    if (activeSetsWithKpi.length === 0) {
      return false;
    }
    const setIds = activeSetsWithKpi.map((s: { _id: unknown }) => s._id);
    const AssignmentModel = this.model.db.model('KpiSetAssignmentV2');
    const count = await AssignmentModel.countDocuments({
      setId: { $in: setIds },
      status: 'ACTIVE',
    }).exec();
    return count > 0;
  }

  /**
   * Check if KPI can be hard deleted, scoped by organization
   * Returns usage information
   */
  async canHardDelete(
    kpiId: string,
    organizationId?: string,
  ): Promise<{
    canDelete: boolean;
    usageInSets: number;
    usageInScores: number;
    message?: string;
  }> {
    const [usageInSets, usageInScores] = await Promise.all([
      this.checkUsageInSets(kpiId, organizationId),
      this.checkUsageInScores(kpiId, organizationId),
    ]);

    const canDelete = usageInSets === 0 && usageInScores === 0;

    let message: string | undefined;
    if (!canDelete) {
      const messages: string[] = [];
      if (usageInSets > 0) {
        messages.push(`used in ${usageInSets} KPI set(s)`);
      }
      if (usageInScores > 0) {
        messages.push(`referenced in ${usageInScores} score record(s)`);
      }
      message = `Cannot delete: ${messages.join(' and ')}`;
    }

    return {
      canDelete,
      usageInSets,
      usageInScores,
      message,
    };
  }
}
