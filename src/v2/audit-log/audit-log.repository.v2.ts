import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogDocumentV2, AuditLogV2 } from './schemas/audit-log.schema.v2';
import { AuditEntity } from './enums/audit-entity.enum';
import { AuditAction } from './enums/audit-action.enum';

export interface CreateAuditLogInput {
  organizationId: string;
  userId: string;
  fullName: string;
  userEmployeeId?: string | null;
  entity: AuditEntity;
  action: AuditAction;
  actionLabel: string;
  details: string;
  metadata?: Record<string, unknown> | null;
}

export interface AuditLogPaginatedResult {
  data: AuditLogDocumentV2[];
  total: number;
}

@Injectable()
export class AuditLogRepositoryV2 {
  constructor(
    @InjectModel(AuditLogV2.name)
    private readonly auditLogModel: Model<AuditLogDocumentV2>,
  ) {}

  private toObjectId(id: string): Types.ObjectId {
    if (Types.ObjectId.isValid(id)) return new Types.ObjectId(id);
    throw new Error(`Invalid ObjectId: ${id}`);
  }

  async create(input: CreateAuditLogInput): Promise<AuditLogDocumentV2> {
    const doc = new this.auditLogModel({
      organizationId: this.toObjectId(input.organizationId),
      userId: this.toObjectId(input.userId),
      fullName: input.fullName,
      userEmployeeId: input.userEmployeeId ?? null,
      entity: input.entity,
      action: input.action,
      actionLabel: input.actionLabel,
      details: input.details,
      metadata: input.metadata ?? null,
    });
    return doc.save();
  }

  async findPaginated(params: {
    organizationId: string;
    page: number;
    limit: number;
    sortBy: string;
    sortOrder: 'asc' | 'desc';
    search?: string;
    entity?: AuditEntity;
  }): Promise<AuditLogPaginatedResult> {
    const { organizationId, page, limit, sortBy, sortOrder, search, entity } = params;

    const filter: FilterQuery<AuditLogDocumentV2> = {
      organizationId: this.toObjectId(organizationId),
    };

    if (entity) {
      filter.entity = entity;
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { actionLabel: { $regex: escaped, $options: 'i' } },
        { details: { $regex: escaped, $options: 'i' } },
        { fullName: { $regex: escaped, $options: 'i' } },
        { userEmployeeId: { $regex: escaped, $options: 'i' } },
      ];
    }

    const skip = (page - 1) * limit;
    const sort: Record<string, 1 | -1> = {
      [sortBy]: sortOrder === 'asc' ? 1 : -1,
    };

    const [data, total] = await Promise.all([
      this.auditLogModel.find(filter).sort(sort).skip(skip).limit(limit).lean().exec(),
      this.auditLogModel.countDocuments(filter).exec(),
    ]);

    return { data: data as AuditLogDocumentV2[], total };
  }
}
