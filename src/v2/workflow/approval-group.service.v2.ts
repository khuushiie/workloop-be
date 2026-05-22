import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ApprovalGroupRepositoryV2 } from './approval-group.repository.v2';
import {
  ApprovalGroupResponseDtoV2,
  CreateApprovalGroupDtoV2,
  UpdateApprovalGroupDtoV2,
} from './dto/approval-group.dto.v2';
import { ApprovalGroupDocumentV2 } from './schemas/approval-group.schema.v2';
import { ApprovalGroupType } from '../common/constants/workflow.constants';

@Injectable()
export class ApprovalGroupServiceV2 {
  constructor(private readonly groupRepository: ApprovalGroupRepositoryV2) {}

  /**
   * Create a new approval group
   */
  async create(
    dto: CreateApprovalGroupDtoV2,
    organizationId?: string,
  ): Promise<ApprovalGroupResponseDtoV2> {
    const organizationIdObj =
      organizationId && Types.ObjectId.isValid(organizationId)
        ? new Types.ObjectId(organizationId)
        : null;

    const group = await this.groupRepository.create({
      name: dto.name,
      description: dto.description,
      status: new Types.ObjectId(dto.status),
      memberIds: dto.memberIds.map((id) => new Types.ObjectId(id)),
      organizationId: organizationIdObj,
      groupType: ApprovalGroupType.STANDARD,
      isSystemGroup: false,
    });

    return this.mapToResponse(group);
  }

  /**
   * Get all approval groups for an organization with Pagination and Search
   */
  async findAll(
    organizationId: string | undefined,
    query: { search?: string; page?: number; limit?: number; status?: string },
  ): Promise<{ items: ApprovalGroupResponseDtoV2[]; total: number }> {
    const organizationIdObj =
      organizationId && Types.ObjectId.isValid(organizationId)
        ? new Types.ObjectId(organizationId)
        : null;

    const limit = query.limit ?? 10;
    const page = query.page ?? 1;
    const skip = (page - 1) * limit;

    const { items, total } = await this.groupRepository.findAllWithPagination(
      organizationIdObj,
      query.search,
      skip,
      limit,
      query.status,
    );

    return {
      items: items.map((group) => this.mapToResponse(group)),
      total,
    };
  }

  /**
   * GetStats for Approval Groups
   */
  async getStats(
    organizationId: string | undefined,
  ): Promise<{ total: number; active: number; inactive: number }> {
    const organizationIdObj =
      organizationId && Types.ObjectId.isValid(organizationId)
        ? new Types.ObjectId(organizationId)
        : null;

    return this.groupRepository.getStats(organizationIdObj);
  }

  /**
   * Get a single approval group by ID
   */
  async findById(groupId: string, organizationId?: string): Promise<ApprovalGroupResponseDtoV2> {
    const organizationIdObj =
      organizationId && Types.ObjectId.isValid(organizationId)
        ? new Types.ObjectId(organizationId)
        : null;
    const group = await this.groupRepository.findById(groupId, organizationIdObj);
    if (!group) {
      throw new NotFoundException(`Approval group ${groupId} not found`);
    }
    return this.mapToResponse(group);
  }

  /**
   * Update an approval group.
   * System groups (Reporting Authority / Functional Authority) cannot be modified.
   */
  async update(
    groupId: string,
    dto: UpdateApprovalGroupDtoV2,
    organizationId?: string,
  ): Promise<ApprovalGroupResponseDtoV2> {
    const organizationIdObj =
      organizationId && Types.ObjectId.isValid(organizationId)
        ? new Types.ObjectId(organizationId)
        : null;

    const existing = await this.groupRepository.findById(groupId, organizationIdObj);
    if (!existing) {
      throw new NotFoundException(`Approval group ${groupId} not found`);
    }
    if (existing.isSystemGroup) {
      throw new ForbiddenException(
        'System groups (Reporting Authority / Functional Authority) cannot be modified',
      );
    }

    const updateData: Record<string, unknown> = {};

    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.status !== undefined) updateData.status = new Types.ObjectId(dto.status);
    if (dto.memberIds !== undefined)
      updateData.memberIds = dto.memberIds.map((id) => new Types.ObjectId(id));

    const group = await this.groupRepository.update(groupId, updateData, organizationIdObj);
    if (!group) {
      throw new NotFoundException(`Approval group ${groupId} not found`);
    }
    return this.mapToResponse(group);
  }

  /**
   * Delete an approval group.
   * System groups (Reporting Authority / Functional Authority) cannot be deleted.
   */
  async delete(groupId: string, organizationId?: string): Promise<void> {
    const organizationIdObj =
      organizationId && Types.ObjectId.isValid(organizationId)
        ? new Types.ObjectId(organizationId)
        : null;

    const existing = await this.groupRepository.findById(groupId, organizationIdObj);
    if (!existing) {
      throw new NotFoundException(`Approval group ${groupId} not found`);
    }
    if (existing.isSystemGroup) {
      throw new ForbiddenException(
        'System groups (Reporting Authority / Functional Authority) cannot be deleted',
      );
    }

    const deleted = await this.groupRepository.delete(groupId, organizationIdObj);
    if (!deleted) {
      throw new NotFoundException(`Approval group ${groupId} not found`);
    }
  }

  /**
   * Map document to response DTO
   */
  private mapToResponse(group: ApprovalGroupDocumentV2): ApprovalGroupResponseDtoV2 {
    return {
      id: (group._id as Types.ObjectId)?.toString() ?? '',
      name: group.name,
      description: group.description,
      status: group.status?.toString() ?? '',
      memberIds: (group.memberIds ?? []).map((id) => id.toString()),
      organizationId: group.organizationId?.toString() ?? '',
      groupType: group.groupType ?? ApprovalGroupType.STANDARD,
      isSystemGroup: group.isSystemGroup ?? false,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt,
    };
  }
}
