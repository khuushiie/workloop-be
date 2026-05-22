import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Connection, Types } from 'mongoose';
import {
  PermissionRepositoryV2,
  RoleRepositoryV2,
  UserPermissionRepositoryV2,
} from '../repositories';
import { PermissionCheckServiceV2 } from './permission-check.service.v2';
import { PermissionType, RoleType } from '../enums';
import {
  AdditionalPermissionsDtoV2,
  AssignRoleResponseDtoV2,
  EffectivePermissionsResponseDtoV2,
  UserAccessListDtoV2,
  UserAccessPaginatedResponseDtoV2,
  UserRoleInfoDtoV2,
} from '../dto';
import { UsersRepositoryV2, UsersServiceV2 } from 'src/v2/users';
import { InjectConnection } from '@nestjs/mongoose';
/**
 * User role assignment and permission management
 */
@Injectable()
export class UserAccessServiceV2 {
  private readonly logger = new Logger(UserAccessServiceV2.name);

  constructor(
    private readonly roleRepository: RoleRepositoryV2,
    private readonly permissionRepository: PermissionRepositoryV2,
    private readonly userPermissionRepository: UserPermissionRepositoryV2,
    private readonly permissionCheckService: PermissionCheckServiceV2,
    @Inject(forwardRef(() => UsersRepositoryV2))
    private readonly usersRepository: UsersRepositoryV2,
    @Inject(forwardRef(() => UsersServiceV2))
    private readonly usersService: UsersServiceV2,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  /**
   * Get user's assigned role
   */
  async getUserRole(userId: string): Promise<UserRoleInfoDtoV2> {
    const userPermission = await this.userPermissionRepository.findByUserId(userId);

    if (!userPermission?.roleId) {
      return { userId, role: null };
    }

    const role = await this.roleRepository.findById(userPermission.roleId);

    return {
      userId,
      role: role
        ? {
            id: (role._id as Types.ObjectId).toString(),
            name: role.name,
            type: role.type,
          }
        : null,
    };
  }

  /**
   * Assign role to user. When user has organizationId, role must belong to same org or be global.
   */
  async assignRole(userId: string, roleId: string): Promise<AssignRoleResponseDtoV2> {
    const role = await this.roleRepository.findById(roleId);
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    if (!role.isActive) {
      throw new BadRequestException('Cannot assign inactive role');
    }

    const targetUser = await this.usersRepository.findById(userId);
    if (targetUser?.organizationId) {
      const userOrgId = targetUser.organizationId.toString();
      const roleOrgId = role.organizationId != null ? role.organizationId.toString() : null;
      if (roleOrgId !== null && roleOrgId !== userOrgId) {
        throw new BadRequestException(
          'Cannot assign a role that belongs to a different organization',
        );
      }
    }

    const existingPermission = await this.userPermissionRepository.findByUserId(userId);
    const previousRoleId = existingPermission?.roleId ? existingPermission.roleId.toString() : null;

    await this.userPermissionRepository.assignRole(userId, roleId);

    await this.usersService.updateUserRole(userId, roleId, role.type as RoleType);

    this.permissionCheckService.invalidateUser(userId);

    return {
      userId,
      roleId: (role._id as Types.ObjectId).toString(),
      previousRoleId,
      assigned: true,
    };
  }

  async assignRoleToMultipleUsers(
    roleId: string,
    userIds: string[],
  ): Promise<AssignRoleResponseDtoV2[]> {
    // Clean the input: Remove any duplicate IDs sent by the frontend
    const uniqueUserIds = [...new Set(userIds)];

    // 1. Fetch and validate the role
    const role = await this.roleRepository.findById(roleId);
    if (!role) throw new NotFoundException('Role not found');
    if (!role.isActive) throw new BadRequestException('Cannot assign inactive role');

    const roleOrgId = role.organizationId ? role.organizationId.toString() : null;

    // 2. Fetch all users and existing permissions UPFRONT (Bulk Reads)
    const targetUsers = await this.usersRepository.findManyByIds(uniqueUserIds);
    const existingPermissions =
      await this.userPermissionRepository.findManyByUserIds(uniqueUserIds);

    if (targetUsers.length !== uniqueUserIds.length) {
      throw new BadRequestException('One or more user IDs provided are invalid.');
    }

    // 3. Validate ALL users upfront before making any database changes
    for (const user of targetUsers) {
      if (user.organizationId) {
        const userOrgId = user.organizationId.toString();
        if (roleOrgId !== null && roleOrgId !== userOrgId) {
          throw new BadRequestException(
            `Validation failed: Cannot assign role to user, organization mismatch.`,
          );
        }
      }
    }

    // 4. Perform Bulk Updates (Ideally inside a database transaction)
    const session = await this.connection.startSession();
    session.startTransaction();

    try {
      await this.userPermissionRepository.updateManyRoles(uniqueUserIds, roleId, session);
      await this.usersService.updateManyUserRoles(
        uniqueUserIds,
        roleId,
        role.type as RoleType,
        session,
      );
      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      await session.endSession();
    }

    // 5. Invalidate cache for ALL users once, before building results
    await this.permissionCheckService.invalidateManyUsers(uniqueUserIds);

    // 6. Build the results
    const results: AssignRoleResponseDtoV2[] = uniqueUserIds.map((userId) => {
      const permission = existingPermissions.find((p) => p.userId.toString() === userId.toString());

      return {
        userId,
        roleId: (role._id as Types.ObjectId).toString(),
        previousRoleId: permission?.roleId ? permission.roleId.toString() : null,
        assigned: true,
      };
    });

    return results;
  }

  /**
   * Get user's role and additional permissions
   */
  async getRoleAndUserPermissions(userId: string): Promise<AdditionalPermissionsDtoV2> {
    const userPermission = await this.userPermissionRepository.findByUserId(userId);

    let rolePermissions: string[] = [];
    if (userPermission?.roleId) {
      const rolePermIds = await this.roleRepository.getPermissionIds(userPermission.roleId);
      rolePermissions = rolePermIds.map((id) => id.toString());
    }

    return {
      userId,
      roleId: userPermission?.roleId ? userPermission.roleId.toString() : undefined,
      rolePermissions,
      additionalPermissions: (userPermission?.additionalPermissions || []).map((id) =>
        id.toString(),
      ),
    };
  }

  /**
   * Add/remove additional permissions
   */
  async setRoleAndUserPermissions(
    userId: string,
    add?: string[],
    remove?: string[],
  ): Promise<AdditionalPermissionsDtoV2> {
    if (add?.length) {
      const validIds = await this.permissionRepository.filterActionIds(add);
      await this.userPermissionRepository.addAdditionalPermissions(userId, validIds);
    }

    if (remove?.length) {
      const validIds = await this.permissionRepository.filterActionIds(remove);
      await this.userPermissionRepository.removeAdditionalPermissions(userId, validIds);
    }

    this.permissionCheckService.invalidateUser(userId);
    return this.getRoleAndUserPermissions(userId);
  }

  /**
   * Clear all additional permissions
   */
  async clearUserAdditionalPermissions(
    userId: string,
  ): Promise<{ userId: string; cleared: boolean }> {
    await this.userPermissionRepository.clearAdditionalPermissions(userId);
    this.permissionCheckService.invalidateUser(userId);

    return { userId, cleared: true };
  }

  /**
   * Paginated list of users with role info for Users tab (scoped by org when organizationId provided)
   */
  async getUsersWithRoles(
    page: number,
    limit: number,
    search?: string,
    organizationId?: string | null,
  ): Promise<UserAccessPaginatedResponseDtoV2> {
    const { data, total } = await this.usersService.findUsersWithRoles({
      page,
      limit,
      search,
      organizationId: organizationId ?? undefined,
    });

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return {
      data: data as unknown as UserAccessListDtoV2[],
      pagination: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  /**
   * Get effective permissions with hierarchy for sidebar
   */
  async getEffectivePermissions(userId: string): Promise<EffectivePermissionsResponseDtoV2> {
    const ids = await this.permissionCheckService.getEffectivePermissionIds(userId);

    this.logger.debug(
      `[getEffectivePermissions] userId=${userId}, effective action IDs count=${ids.size}`,
    );

    // Get permission details
    const permissionDocs = await this.permissionRepository.findByIds(Array.from(ids));
    const actionPermissions = permissionDocs
      .filter((p) => p.type === PermissionType.ACTION)
      .map((p) => ({
        id: (p._id as Types.ObjectId).toString(),
        code: p.code,
        name: p.name,
      }));

    // Build hierarchy for sidebar
    const docs = await this.permissionRepository.findAllFlat();
    const permMap = new Map(docs.map((p) => [(p._id as Types.ObjectId).toString(), p]));

    const permittedModules = new Set<string>();
    const permittedSubmodules = new Set<string>();

    // Walk up tree from actions to find permitted modules
    for (const id of ids) {
      const action = permMap.get(id);
      if (!action || action.type !== PermissionType.ACTION) continue;

      let currentId = action.parentId ? (action.parentId as Types.ObjectId).toString() : null;
      while (currentId) {
        const node = permMap.get(currentId);
        if (!node) break;

        if (node.type === PermissionType.SUBMODULE) {
          permittedSubmodules.add(currentId);
        } else if (node.type === PermissionType.MODULE) {
          permittedModules.add(currentId);
          break;
        }
        currentId = node.parentId ? (node.parentId as Types.ObjectId).toString() : null;
      }
    }

    // Debug: log WORKFLOW-related findings
    const workflowActions = actionPermissions.filter(
      (a) => a.code.includes('WORKFLOW') || a.code.includes('MANAGE_GROUPS'),
    );
    if (workflowActions.length) {
      this.logger.debug(
        `[getEffectivePermissions] WORKFLOW-related actions: ${JSON.stringify(workflowActions.map((a) => a.code))}`,
      );
    }

    const modules = docs
      .filter((p) => permittedModules.has((p._id as Types.ObjectId).toString()))
      .map((module) => ({
        id: (module._id as Types.ObjectId).toString(),
        code: module.code,
        name: module.name,
        order: module.order ?? 0,
        submodules: docs
          .filter(
            (p) =>
              permittedSubmodules.has((p._id as Types.ObjectId).toString()) &&
              p.parentId &&
              (p.parentId as Types.ObjectId).toString() ===
                (module._id as Types.ObjectId).toString() &&
              p.type === PermissionType.SUBMODULE,
          )
          .map((sm) => ({
            id: (sm._id as Types.ObjectId).toString(),
            code: sm.code,
            name: sm.name,
            order: sm.order ?? 0,
          }))
          .sort((a, b) => a.order - b.order),
      }))
      .sort((a, b) => a.order - b.order);

    // Debug: log WORKFLOW module and its submodules
    const workflowModule = modules.find((m) => m.code === 'WORKFLOW');
    if (workflowModule) {
      this.logger.debug(
        `[getEffectivePermissions] WORKFLOW hierarchy: module=${workflowModule.code}, ` +
          `submodules=${JSON.stringify(workflowModule.submodules.map((s) => ({ code: s.code, name: s.name })))}`,
      );
    } else {
      this.logger.debug('[getEffectivePermissions] WORKFLOW module not found in hierarchy');
    }

    return {
      userId,
      permissions: actionPermissions,
      hierarchy: modules,
    };
  }
}
