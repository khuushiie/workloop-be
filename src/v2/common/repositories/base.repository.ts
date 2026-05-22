import { Document, FilterQuery, Model, Types, UpdateQuery } from 'mongoose';

/**
 * Base Repository for V2 API
 * Provides common database operations
 *
 * Note: ObjectId and Date transformations are handled automatically
 * by the objectIdTransformPlugin applied to each schema.
 * This repository only provides utility methods and common CRUD operations.
 */
export abstract class BaseRepository<T extends Document> {
  constructor(protected readonly model: Model<T>) {}

  // ============================================
  // OBJECTID UTILITIES (for parameters)
  // ============================================

  /**
   * Convert string to ObjectId, throw error if invalid
   * Use for ID parameters that must be valid
   */
  protected toObjectIdStrict(id: string | Types.ObjectId | { id: string }): Types.ObjectId {
    if (id instanceof Types.ObjectId) {
      return id;
    }
    if (typeof id === 'object' && 'id' in id) {
      return new Types.ObjectId(id.id);
    }
    if (typeof id === 'string' && Types.ObjectId.isValid(id)) {
      return new Types.ObjectId(id);
    }
    throw new Error(`Invalid ObjectId: ${id}`);
  }

  /**
   * Convert a string or ObjectId to ObjectId (optional/nullable)
   */
  protected toObjectId(id: string | Types.ObjectId | undefined | null): Types.ObjectId | undefined {
    if (id === null || id === undefined) {
      return undefined;
    }
    if (id instanceof Types.ObjectId) {
      return id;
    }
    if (typeof id === 'string' && Types.ObjectId.isValid(id)) {
      return new Types.ObjectId(id);
    }
    return undefined;
  }

  // ============================================
  // FIND OPERATIONS
  // ============================================

  /**
   * Find document by ID
   */
  async findById(id: string | Types.ObjectId): Promise<T | null> {
    const objectId = this.toObjectIdStrict(id);
    return this.model.findById(objectId).exec();
  }

  /**
   * Find document by ID with populated fields
   */
  async findByIdWithPopulate(
    id: string | Types.ObjectId,
    populateFields: string | string[],
  ): Promise<T | null> {
    const objectId = this.toObjectIdStrict(id);
    let query = this.model.findById(objectId);

    if (Array.isArray(populateFields)) {
      for (const field of populateFields) {
        query = query.populate(field);
      }
    } else {
      query = query.populate(populateFields);
    }

    return query.exec();
  }

  /**
   * Find single document by filter
   * Note: Plugin handles ObjectId/Date conversion in filter
   */
  async findOne(
    filter: FilterQuery<T>,
    options?: { populate?: string | string[] },
  ): Promise<T | null> {
    let query = this.model.findOne(filter);

    if (options?.populate) {
      const fields = Array.isArray(options.populate) ? options.populate : [options.populate];
      for (const field of fields) {
        query = query.populate(field);
      }
    }

    return query.exec();
  }

  /**
   * Find multiple documents by filter
   * Note: Plugin handles ObjectId/Date conversion in filter
   */
  async findMany(
    filter: FilterQuery<T> = {},
    options?: {
      skip?: number;
      limit?: number;
      sort?: Record<string, 1 | -1>;
      populate?: string | string[];
    },
  ): Promise<T[]> {
    let query = this.model.find(filter);

    if (options?.skip) {
      query = query.skip(options.skip);
    }
    if (options?.limit) {
      query = query.limit(options.limit);
    }
    if (options?.sort) {
      query = query.sort(options.sort);
    }
    if (options?.populate) {
      const fields = Array.isArray(options.populate) ? options.populate : [options.populate];
      for (const field of fields) {
        query = query.populate(field);
      }
    }

    return query.exec();
  }

  /**
   * Find documents with optional filter, pagination, sorting, and populate
   * Returns both data and total count for pagination
   */
  async findAll(
    filter: FilterQuery<T> = {},
    options?: {
      page?: number;
      limit?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
      populate?: string | string[];
    },
  ): Promise<{ data: T[]; total: number }> {
    const page = options?.page ?? 1;
    const limit = options?.limit ?? 10;
    const skip = (page - 1) * limit;
    const sortBy = options?.sortBy ?? 'workEmail';
    const sortOrder = options?.sortOrder === 'desc' ? -1 : 1; // Default: ascending (A-Z)

    let query = this.model
      .find(filter)
      .skip(skip)
      .limit(limit)
      .sort({ [sortBy]: sortOrder });

    if (options?.populate) {
      const fields = Array.isArray(options.populate) ? options.populate : [options.populate];
      for (const field of fields) {
        query = query.populate(field);
      }
    }

    const [data, total] = await Promise.all([
      query.exec(),
      this.model.countDocuments(filter).exec(),
    ]);

    return { data, total };
  }

  // ============================================
  // COUNT & EXISTS OPERATIONS
  // ============================================

  /**
   * Count documents matching filter
   */
  async count(filter: FilterQuery<T> = {}): Promise<number> {
    return this.model.countDocuments(filter).exec();
  }

  /**
   * Check if document exists
   */
  async exists(filter: FilterQuery<T>): Promise<boolean> {
    const doc = await this.model.exists(filter);
    return doc !== null;
  }

  // ============================================
  // CREATE OPERATIONS
  // ============================================

  /**
   * Create a new document
   * Note: Plugin handles ObjectId/Date conversion automatically
   */
  async create(data: Partial<T>): Promise<T> {
    const document = new this.model(data);
    return document.save();
  }

  /**
   * Create multiple documents
   */
  async createMany(dataArray: Partial<T>[]): Promise<T[]> {
    return this.model.insertMany(dataArray) as unknown as Promise<T[]>;
  }

  // ============================================
  // UPDATE OPERATIONS
  // ============================================

  /**
   * Update document by ID
   * Note: Plugin handles ObjectId/Date conversion automatically
   */
  async updateById(id: string | Types.ObjectId, updateData: UpdateQuery<T>): Promise<T | null> {
    const objectId = this.toObjectIdStrict(id);
    return this.model
      .findByIdAndUpdate(objectId, updateData, {
        new: true,
        runValidators: true,
      })
      .exec();
  }

  /**
   * Update single document matching filter
   */
  async updateOne(filter: FilterQuery<T>, updateData: UpdateQuery<T>): Promise<T | null> {
    return this.model
      .findOneAndUpdate(filter, updateData, {
        new: true,
        runValidators: true,
      })
      .exec();
  }

  /**
   * Update multiple documents matching filter
   * Returns count of modified documents
   */
  async updateMany(filter: FilterQuery<T>, updateData: UpdateQuery<T>): Promise<number> {
    const result = await this.model.updateMany(filter, updateData).exec();
    return result.modifiedCount;
  }

  // ============================================
  // DELETE OPERATIONS
  // ============================================

  /**
   * Delete document by ID
   */
  async deleteById(id: string | Types.ObjectId): Promise<boolean> {
    const objectId = this.toObjectIdStrict(id);
    const result = await this.model.findByIdAndDelete(objectId).exec();
    return result !== null;
  }

  /**
   * Delete single document matching filter
   */
  async deleteOne(filter: FilterQuery<T>): Promise<boolean> {
    const result = await this.model.deleteOne(filter).exec();
    return result.deletedCount > 0;
  }

  /**
   * Delete multiple documents matching filter
   */
  async deleteMany(filter: FilterQuery<T>): Promise<number> {
    const result = await this.model.deleteMany(filter).exec();
    return result.deletedCount;
  }

  /**
   * Soft delete by ID (set status to deleted)
   *
   * IMPORTANT: This method assumes the document schema has 'status' and 'deletedAt' fields.
   * Only use this for schemas that support soft delete pattern.
   *
   * @param id - Document ID to soft delete
   * @param statusValue - Optional status value (default: 'deleted')
   * @returns Updated document or null if not found
   *
   * @example
   * // For schemas with status enum
   * await userRepo.softDeleteById(userId, UserStatus.DELETED);
   */
  async softDeleteById(
    id: string | Types.ObjectId,
    statusValue: string = 'deleted',
  ): Promise<T | null> {
    return this.updateById(id, {
      $set: { status: statusValue, deletedAt: new Date() },
    } as UpdateQuery<T>);
  }
}
