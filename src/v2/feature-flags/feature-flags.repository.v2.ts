import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { FeatureFlagDocumentV2, FeatureFlagV2 } from './schemas';
import { FeatureFlagCategory } from '../common/constants';
import { BaseRepository } from '../common/repositories/base.repository';

export interface FeatureFlagQueryOptions {
  search?: string;
  category?: FeatureFlagCategory;
  enabled?: boolean;
  page?: number;
  limit?: number;
}

@Injectable()
export class FeatureFlagsRepositoryV2 extends BaseRepository<FeatureFlagDocumentV2> {
  constructor(
    @InjectModel(FeatureFlagV2.name)
    private readonly featureFlagModel: Model<FeatureFlagDocumentV2>,
  ) {
    super(featureFlagModel);
  }

  /**
   * Find a feature flag by its unique key
   */
  async findByKey(key: string): Promise<FeatureFlagDocumentV2 | null> {
    return this.featureFlagModel.findOne({ key }).lean().exec();
  }

  /**
   * Check if a feature flag exists
   */
  async existsByKey(key: string): Promise<boolean> {
    const exists = await this.featureFlagModel.exists({ key });
    return !!exists;
  }

  /**
   * Find all feature flags with optional filtering and pagination
   */
  async findAllWithQuery(
    options: FeatureFlagQueryOptions = {},
  ): Promise<{ data: FeatureFlagDocumentV2[]; total: number }> {
    const { search, category, enabled, page = 1, limit = 20 } = options;

    const filter: FilterQuery<FeatureFlagDocumentV2> = {};

    // Search filter
    if (search?.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      filter.$or = [{ key: regex }, { name: regex }, { description: regex }];
    }

    // Category filter
    if (category) {
      filter.category = category;
    }

    // Enabled filter
    if (enabled !== undefined) {
      filter.enabled = enabled;
    }

    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.featureFlagModel
        .find(filter)
        .sort({ category: 1, key: 1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.featureFlagModel.countDocuments(filter).exec(),
    ]);

    return { data, total };
  }

  /**
   * Get all enabled feature flags (optimized for caching)
   */
  async findAllEnabled(): Promise<FeatureFlagDocumentV2[]> {
    return this.featureFlagModel.find({ enabled: true }).select('key name enabled').lean().exec();
  }

  /**
   * Get feature flags by keys (for bulk status check)
   */
  async findByKeys(keys: string[]): Promise<FeatureFlagDocumentV2[]> {
    return this.featureFlagModel
      .find({ key: { $in: keys } })
      .select('key enabled')
      .lean()
      .exec();
  }

  /**
   * Create a new feature flag
   */
  async createFlag(data: Partial<FeatureFlagV2>): Promise<FeatureFlagDocumentV2> {
    const flag = new this.featureFlagModel(data);
    return flag.save();
  }

  /**
   * Update a feature flag by key
   */
  async updateByKey(
    key: string,
    update: Partial<FeatureFlagV2>,
  ): Promise<FeatureFlagDocumentV2 | null> {
    return this.featureFlagModel.findOneAndUpdate({ key }, { $set: update }, { new: true }).exec();
  }

  /**
   * Delete a feature flag by key
   */
  async deleteByKey(key: string): Promise<boolean> {
    const result = await this.featureFlagModel.deleteOne({ key }).exec();
    return result.deletedCount > 0;
  }
}
