import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { RoleRepositoryV2, UserPermissionRepositoryV2 } from '../repositories';
import { PermissionServiceV2 } from './permission.service.v2';
import { CreateRoleDtoV2, RoleQueryDtoV2, RoleResponseDtoV2, UpdateRoleDtoV2 } from '../dto';
import { RoleDocumentV2 } from '../schemas';

/** Paginated role list response */
export interface RoleListResponseV2 {
  items: RoleResponseDtoV2[];
  total: number;
  page?: number;
  limit?: number;
  totalPages?: number;
  summary: { total: number; active: number; inactive: number };
}

/**
 * Role CRUD operations
 */
@Injectable()
export class RoleServiceV2 {
  constructor(
    private readonly roleRepository: RoleRepositoryV2,
    private readonly userPermissionRepository: UserPermissionRepositoryV2,
    private readonly permissionService: PermissionServiceV2,
  ) {}

  private roleToResponseDto(role: RoleDocumentV2): RoleResponseDtoV2 {
    const doc = role as RoleDocumentV2 & {
      _id: Types.ObjectId;
      createdAt: Date;
      updatedAt: Date;
    };
    return {
      id: doc._id.toString(),
      name: doc.name,
      type: doc.type,
      description: doc.description,
      permissions: (doc.permissions || []).map((p) => p.toString()),
      isActive: doc.isActive ?? true,
      createdBy: doc.createdBy ? doc.createdBy.toString() : undefined,
      organizationId: doc.organizationId != null ? doc.organizationId.toString() : null,
    };
  }

  /**
   * List roles with pagination and filtering (scoped by org when organizationId provided)
   */
  async list(
    userId?: string,
    query?: RoleQueryDtoV2,
    organizationId?: string | null,
  ): Promise<RoleListResponseV2> {
    const result = await this.roleRepository.listRoles({
      createdById: userId,
      organizationId,
      activeOnly: query?.active === undefined ? true : query.active === 'true',
      page: query?.page,
      limit: query?.limit,
      search: query?.search,
    });

    return {
      items: result.items.map((r) => this.roleToResponseDto(r)),
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
      summary: result.summary,
    };
  }

  /**
   * Get single role (optionally ensure it belongs to caller's org or is global)
   */
  async getById(roleId: string, callerOrganizationId?: string | null): Promise<RoleResponseDtoV2> {
    const role = await this.roleRepository.findById(roleId);
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    if (
      callerOrganizationId !== undefined &&
      callerOrganizationId !== null &&
      role.organizationId != null &&
      role.organizationId.toString() !== callerOrganizationId
    ) {
      throw new NotFoundException('Role not found');
    }
    return this.roleToResponseDto(role);
  }

  /**
   * Create role with permissions. organizationId from dto or from current user context.
   */
  async create(
    dto: CreateRoleDtoV2,
    createdBy?: string,
    contextOrganizationId?: string | null,
  ): Promise<RoleResponseDtoV2> {
    const organizationId =
      dto.organizationId !== undefined ? dto.organizationId : (contextOrganizationId ?? null);
    const nameExists = await this.roleRepository.nameExists(
      dto.name,
      undefined,
      organizationId ?? undefined,
    );
    if (nameExists) {
      throw new ConflictException(`Role with name '${dto.name}' already exists`);
    }

    let permissionIds: Types.ObjectId[] = [];
    if (dto.permissionIds?.length) {
      permissionIds = await this.permissionService.resolveDescendantActionIds(dto.permissionIds);
    }

    const role = await this.roleRepository.create({
      name: dto.name,
      type: dto.type,
      description: dto.description,
      permissions: permissionIds,
      isActive: dto.isActive ?? true,
      createdBy: createdBy ? new Types.ObjectId(createdBy) : undefined,
      organizationId:
        organizationId != null && organizationId !== '' ? new Types.ObjectId(organizationId) : null,
    });

    return this.roleToResponseDto(role);
  }

  /**
   * Update role (including isActive toggle). Optionally scoped by caller's org.
   */
  async update(
    roleId: string,
    dto: UpdateRoleDtoV2,
    callerOrganizationId?: string | null,
  ): Promise<RoleResponseDtoV2> {
    const role = await this.roleRepository.findById(roleId);
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    if (
      callerOrganizationId !== undefined &&
      callerOrganizationId !== null &&
      role.organizationId != null &&
      role.organizationId.toString() !== callerOrganizationId
    ) {
      throw new NotFoundException('Role not found');
    }

    const orgIdForName = role.organizationId != null ? role.organizationId.toString() : null;
    if (dto.name && dto.name !== role.name) {
      const nameExists = await this.roleRepository.nameExists(
        dto.name,
        roleId,
        orgIdForName ?? undefined,
      );
      if (nameExists) {
        throw new ConflictException(`Role with name '${dto.name}' already exists`);
      }
    }

    const assignedCount = await this.userPermissionRepository.countByRoleId(roleId);
    if (assignedCount > 0 && dto.isActive === false) {
      throw new BadRequestException(
        `Cannot deactivate role as it is assigned to ${assignedCount} user(s)`,
      );
    }

    const updateData: Partial<{
      name: string;
      description: string;
      type: string;
      isActive: boolean;
      permissions: Types.ObjectId[];
      organizationId: Types.ObjectId | null;
    }> = {};

    if (dto.name) updateData.name = dto.name;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.type) updateData.type = dto.type;
    if (dto.isActive !== undefined) updateData.isActive = dto.isActive;
    if (dto.organizationId !== undefined) {
      updateData.organizationId =
        dto.organizationId != null && dto.organizationId !== ''
          ? new Types.ObjectId(dto.organizationId)
          : null;
    }

    if (dto.permissionIds) {
      const permissionIds = await this.permissionService.resolveDescendantActionIds(
        dto.permissionIds,
      );
      updateData.permissions = permissionIds;
    }

    const updated = await this.roleRepository.updateById(roleId, {
      $set: updateData,
    });
    return this.roleToResponseDto(updated!);
  }

  /**
   * Delete role (optionally scoped by caller's org)
   */
  async delete(
    roleId: string,
    callerOrganizationId?: string | null,
  ): Promise<{ roleId: string; deleted: boolean }> {
    const role = await this.roleRepository.findById(roleId);
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    if (
      callerOrganizationId !== undefined &&
      callerOrganizationId !== null &&
      role.organizationId != null &&
      role.organizationId.toString() !== callerOrganizationId
    ) {
      throw new NotFoundException('Role not found');
    }

    const assignedCount = await this.userPermissionRepository.countByRoleId(roleId);
    if (assignedCount > 0) {
      throw new BadRequestException(
        `Cannot delete role as it is assigned to ${assignedCount} user(s)`,
      );
    }

    await this.roleRepository.deleteById(roleId);
    return { roleId: (role._id as Types.ObjectId).toString(), deleted: true };
  }

  /**
   * Get roles for dropdown (optionally scoped by org)
   */
  async findAllRoles(
    activeOnly = true,
    organizationId?: string | null,
  ): Promise<Array<{ id: string; name: string }>> {
    return this.roleRepository.findAllRoles(activeOnly, organizationId);
  }
}
