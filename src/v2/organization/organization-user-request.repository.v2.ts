import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  OrganizationUserRequestDocumentV2,
  OrganizationUserRequestV2,
} from './schemas/organization-user-request.schema.v2';

export interface CreateUserRequestData {
  organizationId: string;
  requestedCount: number;
  requestedBy: string;
}

export interface UserRequestListItem {
  id: string;
  organizationId: string;
  requestedCount: number;
  requestedBy: string;
  status: string;
  requestedAt: string;
  processedAt?: string | null;
}

@Injectable()
export class OrganizationUserRequestRepositoryV2 {
  constructor(
    @InjectModel(OrganizationUserRequestV2.name)
    private readonly requestModel: Model<OrganizationUserRequestDocumentV2>,
  ) {}

  private toObjectId(id: string | Types.ObjectId): Types.ObjectId {
    if (id instanceof Types.ObjectId) return id;
    if (typeof id === 'string' && Types.ObjectId.isValid(id)) {
      return new Types.ObjectId(id);
    }
    throw new BadRequestException('Invalid ID format');
  }

  async create(data: CreateUserRequestData): Promise<UserRequestListItem> {
    const doc = await this.requestModel.create({
      organizationId: this.toObjectId(data.organizationId),
      requestedCount: data.requestedCount,
      requestedBy: this.toObjectId(data.requestedBy),
    });
    return this.toListItem(doc);
  }

  async findPaginatedByOrganization(
    organizationId: string,
    page: number = 1,
    limit: number = 10,
  ): Promise<{ data: UserRequestListItem[]; total: number }> {
    const oid = this.toObjectId(organizationId);
    const skip = Math.max(0, (page - 1) * limit);
    const safeLimit = Math.max(1, Math.min(100, limit));

    const [docs, total] = await Promise.all([
      this.requestModel
        .find({ organizationId: oid })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit)
        .lean()
        .exec(),
      this.requestModel.countDocuments({ organizationId: oid }).exec(),
    ]);

    const data = docs.map((d) => this.toListItem(d as unknown as Record<string, unknown>));
    return { data, total };
  }

  private toListItem(
    doc: OrganizationUserRequestDocumentV2 | Record<string, unknown>,
  ): UserRequestListItem {
    const d = doc as Record<string, unknown>;
    const id = (d._id as { toString(): string })?.toString?.() ?? (d.id as string);
    return {
      id,
      organizationId: (d.organizationId as Types.ObjectId)?.toString?.() ?? '',
      requestedCount: d.requestedCount as number,
      requestedBy: (d.requestedBy as Types.ObjectId)?.toString?.() ?? '',
      status: (d.status as string) ?? 'pending',
      requestedAt: (d.createdAt as Date)?.toISOString?.() ?? new Date().toISOString(),
      processedAt: (d.processedAt as Date | null)?.toISOString?.() ?? null,
    };
  }
}
