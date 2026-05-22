import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuditLogRepositoryV2 } from './audit-log.repository.v2';
import { AuditEntity } from './enums/audit-entity.enum';
import { AuditAction } from './enums/audit-action.enum';
import { resolveActionLabel, resolveDetails } from './constants/audit-templates.constants';
import { AuditLogItemDtoV2, AuditLogListResponseDtoV2 } from './dto/audit-log-response.dto.v2';
import { AuditLogQueryDtoV2 } from './dto/audit-log-query.dto.v2';
import { UserProfileDocumentV2, UserProfileV2 } from '../users/schemas/user-profile.schema.v2';

interface LeanAuditLogDoc {
  _id: { toString(): string };
  userId: { toString(): string };
  fullName: string;
  userEmployeeId?: string | null;
  entity: string;
  actionLabel: string;
  details: string;
  createdAt?: Date;
}

@Injectable()
export class AuditLogServiceV2 {
  constructor(
    private readonly auditLogRepository: AuditLogRepositoryV2,
    @InjectModel(UserProfileV2.name)
    private readonly userProfileModel: Model<UserProfileDocumentV2>,
  ) {}

  /**
   * Resolve user display name and employeeId from the profile collection.
   * Returns fallback values when the profile cannot be found.
   */
  private async resolveUserInfo(userId: string): Promise<{
    fullName: string;
    userEmployeeId: string | null;
  }> {
    try {
      const profile = await this.userProfileModel
        .findOne({ userId })
        .select('firstName lastName employeeId')
        .lean()
        .exec();

      if (profile) {
        const first = (profile as Record<string, unknown>).firstName as string | undefined;
        const last = (profile as Record<string, unknown>).lastName as string | undefined;
        const empId = (profile as Record<string, unknown>).employeeId as string | undefined;
        const name = [first, last].filter(Boolean).join(' ') || 'Unknown User';
        return { fullName: name, userEmployeeId: empId ?? null };
      }
    } catch {
      /* fall through */
    }
    return { fullName: 'System', userEmployeeId: null };
  }

  /**
   * Create an audit log entry. The action label is resolved from templates.
   * Details can be auto-generated from templates + metadata, or supplied explicitly.
   * When fullName is omitted the service resolves it from the user profile collection.
   */
  async createLog(params: {
    organizationId: string;
    userId: string;
    fullName?: string;
    userEmployeeId?: string | null;
    entity: AuditEntity;
    action: AuditAction;
    details?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    let { fullName, userEmployeeId } = params;

    if (!fullName) {
      const resolved = await this.resolveUserInfo(params.userId);
      fullName = resolved.fullName;
      userEmployeeId = userEmployeeId ?? resolved.userEmployeeId;
    }

    const actionLabel = resolveActionLabel(params.entity, params.action);
    const details =
      params.details ?? resolveDetails(params.entity, params.action, params.metadata ?? {});

    await this.auditLogRepository.create({
      organizationId: params.organizationId,
      userId: params.userId,
      fullName,
      userEmployeeId: userEmployeeId,
      entity: params.entity,
      action: params.action,
      actionLabel,
      details,
      metadata: params.metadata ?? null,
    });
  }

  async getAuditLogs(
    organizationId: string,
    query: AuditLogQueryDtoV2,
  ): Promise<AuditLogListResponseDtoV2> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const sortBy = query.sortBy ?? 'createdAt';
    const sortOrder = query.sortOrder ?? 'desc';

    const { data, total } = await this.auditLogRepository.findPaginated({
      organizationId,
      page,
      limit,
      sortBy,
      sortOrder,
      search: query.search,
      entity: query.entity,
    });

    const mapped: AuditLogItemDtoV2[] = data.map((doc) => {
      const lean = doc as unknown as LeanAuditLogDoc;
      return {
        id: lean._id.toString(),
        user: {
          id: lean.userId?.toString() ?? '',
          fullName: lean.fullName,
          employeeId: lean.userEmployeeId ?? null,
        },
        action: lean.actionLabel,
        category: lean.entity,
        details: lean.details,
        timestamp: lean.createdAt
          ? new Date(lean.createdAt).toISOString()
          : new Date().toISOString(),
      };
    });

    return {
      data: mapped,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }
}
