import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { FeatureFlagQueryOptions, FeatureFlagsRepositoryV2 } from './feature-flags.repository.v2';
import {
  BulkFeatureFlagStatusDtoV2,
  CreateFeatureFlagDtoV2,
  FeatureFlagListResponseDtoV2,
  FeatureFlagResponseDtoV2,
  UpdateFeatureFlagDtoV2,
} from './dto';
import {
  FEATURE_FLAG_CACHE_TTL,
  FeatureFlagCategory,
  MAX_FLAGS_PER_CATEGORY,
} from '../common/constants';
import { FeatureFlagDocumentV2 } from './schemas';

interface CacheEntry {
  flags: Map<string, boolean>;
  timestamp: number;
}

@Injectable()
export class FeatureFlagsServiceV2 {
  private readonly logger = new Logger(FeatureFlagsServiceV2.name);

  // In-memory cache for feature flags
  private cache: CacheEntry | null = null;
  private cachePromise: Promise<Map<string, boolean>> | null = null;

  constructor(private readonly repository: FeatureFlagsRepositoryV2) {}

  /**
   * Check if a feature is enabled (uses cache)
   */
  async isEnabled(key: string): Promise<boolean> {
    const flags = await this.getCachedFlags();
    return flags.get(key) ?? false;
  }

  /**
   * Get status of multiple feature flags (uses cache)
   */
  async getBulkStatus(keys: string[]): Promise<BulkFeatureFlagStatusDtoV2> {
    const flags = await this.getCachedFlags();
    const result: Record<string, boolean> = {};

    for (const key of keys) {
      result[key] = flags.get(key) ?? false;
    }

    return { flags: result };
  }

  /**
   * Get all feature flags with full details (public version for frontend)
   */
  async getAllFlags(): Promise<FeatureFlagResponseDtoV2[]> {
    // Use a reasonable max limit for fetching all flags
    const MAX_FLAGS_LIMIT = MAX_FLAGS_PER_CATEGORY * Object.keys(FeatureFlagCategory).length;
    const { data } = await this.repository.findAllWithQuery({
      limit: MAX_FLAGS_LIMIT,
    });
    return data.map((f) => this.mapToResponse(f));
  }

  /**
   * Get all feature flags with filtering and pagination
   */
  async findAll(options: FeatureFlagQueryOptions): Promise<FeatureFlagListResponseDtoV2> {
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.max(1, Math.min(100, options.limit ?? 20));

    const { data, total } = await this.repository.findAllWithQuery({
      ...options,
      page,
      limit,
    });

    return {
      data: data.map((f) => this.mapToResponse(f)),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  /**
   * Create a new feature flag
   */
  async create(dto: CreateFeatureFlagDtoV2): Promise<FeatureFlagResponseDtoV2> {
    // Check if key already exists
    const exists = await this.repository.existsByKey(dto.key);
    if (exists) {
      throw new ConflictException(`Feature flag with key '${dto.key}' already exists`);
    }

    const flag = await this.repository.createFlag({
      key: dto.key,
      name: dto.name,
      enabled: dto.enabled ?? false,
      description: dto.description,
      category: dto.category ?? FeatureFlagCategory.UI_VISIBILITY,
    });

    this.invalidateCache();

    this.logger.log(`Feature flag '${dto.key}' created`);

    return this.mapToResponse(flag);
  }

  /**
   * Update a feature flag
   */
  async update(key: string, dto: UpdateFeatureFlagDtoV2): Promise<FeatureFlagResponseDtoV2> {
    const existing = await this.repository.findByKey(key);
    if (!existing) {
      throw new NotFoundException(`Feature flag '${key}' not found`);
    }

    const updateData: Record<string, unknown> = {};
    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.category !== undefined) updateData.category = dto.category;
    if (dto.enabled !== undefined) updateData.enabled = dto.enabled;

    const updated = await this.repository.updateByKey(key, updateData);

    this.invalidateCache();

    return this.mapToResponse(updated!);
  }

  /**
   * Delete a feature flag
   */
  async delete(key: string): Promise<{ message: string }> {
    const deleted = await this.repository.deleteByKey(key);

    if (!deleted) {
      throw new NotFoundException(`Feature flag '${key}' not found`);
    }

    this.invalidateCache();

    this.logger.log(`Feature flag '${key}' deleted`);

    return { message: `Feature flag '${key}' deleted successfully` };
  }

  /**
   * Invalidate the cache (call when flags are modified)
   */
  invalidateCache(): void {
    this.cache = null;
    this.cachePromise = null;
  }

  /**
   * Get cached flags or fetch from database
   */
  private async getCachedFlags(): Promise<Map<string, boolean>> {
    const now = Date.now();
    const cache = this.cache;

    // Return cached data if still valid
    if (cache !== null && now - cache.timestamp < FEATURE_FLAG_CACHE_TTL) {
      return cache.flags;
    }

    // Prevent thundering herd - only one fetch at a time
    if (this.cachePromise !== null) {
      return this.cachePromise;
    }

    this.cachePromise = this.fetchAndCacheFlags();

    try {
      return await this.cachePromise;
    } finally {
      this.cachePromise = null;
    }
  }

  /**
   * Fetch flags from database and update cache
   */
  private async fetchAndCacheFlags(): Promise<Map<string, boolean>> {
    const flagMap = new Map<string, boolean>();

    // Use a reasonable max limit for fetching all flags
    const MAX_FLAGS_LIMIT = MAX_FLAGS_PER_CATEGORY * Object.keys(FeatureFlagCategory).length;
    const allFlags = await this.repository.findAllWithQuery({
      limit: MAX_FLAGS_LIMIT,
    });

    for (const flag of allFlags.data) {
      flagMap.set(flag.key, flag.enabled);
    }

    this.cache = {
      flags: flagMap,
      timestamp: Date.now(),
    };

    return flagMap;
  }

  /**
   * Map database document to response DTO
   */
  private mapToResponse(flag: FeatureFlagDocumentV2): FeatureFlagResponseDtoV2 {
    return {
      id: flag._id?.toString() ?? '',
      key: flag.key,
      name: flag.name,
      enabled: flag.enabled,
      description: flag.description,
      category: flag.category,
      updatedAt: flag.updatedAt!,
    };
  }
}
