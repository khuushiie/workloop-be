import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import {
  UserDocumentDocumentV2,
  UserDocumentStatus,
  UserDocumentV2,
} from './schemas/user-document.schema.v2';

/**
 * Repository for user_documents_v2 collection.
 * All queries are org-scoped by default.
 */
@Injectable()
export class UserDocumentsRepositoryV2 {
  constructor(
    @InjectModel(UserDocumentV2.name)
    private readonly model: Model<UserDocumentDocumentV2>,
  ) {}

  /**
   * Create a new user document record.
   */
  async create(data: Partial<UserDocumentV2>): Promise<UserDocumentDocumentV2> {
    const doc = new this.model(data);
    return doc.save();
  }

  /**
   * Find a document by ID (non-deleted).
   */
  async findById(id: string | Types.ObjectId): Promise<UserDocumentDocumentV2 | null> {
    return this.model.findOne({ _id: id, isDeleted: { $ne: true } }).exec();
  }

  /**
   * Find a document by ID scoped to an organization.
   */
  async findByIdAndOrg(
    id: string | Types.ObjectId,
    organizationId: string | Types.ObjectId,
  ): Promise<UserDocumentDocumentV2 | null> {
    return this.model
      .findOne({
        _id: id,
        organizationId: new Types.ObjectId(organizationId.toString()),
        isDeleted: { $ne: true },
      })
      .exec();
  }

  /**
   * Find all documents for a specific user.
   */
  async findByUserId(
    userId: string | Types.ObjectId,
    organizationId: string | Types.ObjectId,
    options?: {
      page?: number;
      limit?: number;
      status?: string;
      documentTypeId?: string;
    },
  ): Promise<{ data: UserDocumentDocumentV2[]; total: number }> {
    const filter: FilterQuery<UserDocumentV2> = {
      userId: new Types.ObjectId(userId.toString()),
      organizationId: new Types.ObjectId(organizationId.toString()),
      isDeleted: { $ne: true },
    };

    if (options?.status) {
      filter.status = options.status;
    }
    if (options?.documentTypeId) {
      filter.documentTypeId = new Types.ObjectId(options.documentTypeId);
    }

    const page = options?.page && options.page > 0 ? options.page : 1;
    const limit = options?.limit && options.limit > 0 ? options.limit : 10;
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.model.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      this.model.countDocuments(filter).exec(),
    ]);

    return { data, total };
  }

  /**
   * Find documents by status for an organization (for admin approval views).
   */
  async findByOrgAndStatuses(
    organizationId: string | Types.ObjectId,
    statuses: UserDocumentStatus[],
    options?: { page?: number; limit?: number },
  ): Promise<{ data: UserDocumentDocumentV2[]; total: number }> {
    const filter: FilterQuery<UserDocumentV2> = {
      organizationId: new Types.ObjectId(organizationId.toString()),
      status: { $in: statuses },
      isDeleted: { $ne: true },
    };

    const page = options?.page && options.page > 0 ? options.page : 1;
    const limit = options?.limit && options.limit > 0 ? options.limit : 10;
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.model.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).exec(),
      this.model.countDocuments(filter).exec(),
    ]);

    return { data, total };
  }

  /**
   * Find documents that have a completed (approved/rejected) approval workflow
   * for an organization. Used for admin history view.
   */
  async findCompletedByOrg(
    organizationId: string | Types.ObjectId,
    options?: { page?: number; limit?: number },
  ): Promise<{ data: UserDocumentDocumentV2[]; total: number }> {
    const filter: FilterQuery<UserDocumentV2> = {
      organizationId: new Types.ObjectId(organizationId.toString()),
      approvalInstanceId: { $ne: null },
      status: { $in: ['active', 'archived'] },
      isDeleted: { $ne: true },
    };

    const page = options?.page && options.page > 0 ? options.page : 1;
    const limit = options?.limit && options.limit > 0 ? options.limit : 10;
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.model.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).exec(),
      this.model.countDocuments(filter).exec(),
    ]);

    return { data, total };
  }

  /**
   * Update fields on a document.
   */
  async updateById(
    id: string | Types.ObjectId,
    update: Partial<UserDocumentV2>,
  ): Promise<UserDocumentDocumentV2 | null> {
    return this.model.findByIdAndUpdate(id, { $set: update }, { new: true }).exec();
  }

  /**
   * Soft-delete a document. Sets isDeleted to true and status to 'archived'.
   */
  async softDelete(id: string | Types.ObjectId): Promise<UserDocumentDocumentV2 | null> {
    return this.model
      .findByIdAndUpdate(id, { $set: { isDeleted: true, status: 'archived' } }, { new: true })
      .exec();
  }

  /**
   * Archives all existing active or pending documents of a specific type for a user.
   * Used when a new direct upload or approval supersedes existing documents.
   */
  async archiveOtherDocumentsOfSameType(
    userId: string | Types.ObjectId,
    documentTypeId: string | Types.ObjectId,
    organizationId: string | Types.ObjectId,
    excludeDocumentId?: string | Types.ObjectId,
  ): Promise<void> {
    const filter: FilterQuery<UserDocumentV2> = {
      userId: new Types.ObjectId(userId.toString()),
      documentTypeId: new Types.ObjectId(documentTypeId.toString()),
      organizationId: new Types.ObjectId(organizationId.toString()),
      status: { $in: ['active', 'pending_new', 'pending_update'] },
    };

    if (excludeDocumentId) {
      filter._id = { $ne: new Types.ObjectId(excludeDocumentId.toString()) };
    }

    await this.model.updateMany(filter, { $set: { status: 'archived' } }).exec();
  }
}
