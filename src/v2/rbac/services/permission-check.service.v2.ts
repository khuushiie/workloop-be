import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import {
  PermissionRepositoryV2,
  RoleRepositoryV2,
  UserPermissionRepositoryV2,
} from '../repositories';
import { PermissionServiceV2 } from './permission.service.v2';
import { PermissionType, RoleType } from '../enums';
import { UsersRepositoryV2 } from '../../users';
import { OrganizationRepositoryV2 } from '../../organization/organization.repository.v2';

interface PermissionCacheEntry {
  expiresAt: number;
  ids: Set<string>;
}

@Injectable()
export class PermissionCheckServiceV2 {
  private readonly cache = new Map<string, PermissionCacheEntry>();
  private readonly CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

  constructor(
    private readonly permissionRepository: PermissionRepositoryV2,
    private readonly roleRepository: RoleRepositoryV2,
    private readonly userPermissionRepository: UserPermissionRepositoryV2,
    private readonly permissionService: PermissionServiceV2,
    @Inject(forwardRef(() => UsersRepositoryV2))
    private readonly usersRepository: UsersRepositoryV2,
    @Inject(forwardRef(() => OrganizationRepositoryV2))
    private readonly organizationRepository: OrganizationRepositoryV2,
  ) {}

  /**
   * Check if user has SuperAdmin role
   */
  async isSuperAdminRole(userId: string): Promise<boolean> {
    const userPermission = await this.userPermissionRepository.findByUserId(userId);
    if (!userPermission?.roleId) return false;
    const role = await this.roleRepository.findById(userPermission.roleId);
    return role?.type === RoleType.SUPER_ADMIN;
  }

  /**
   * Check if user has Admin or SuperAdmin role (from RBAC).
   */
  async isAdminRole(userId: string): Promise<boolean> {
    const userPermission = await this.userPermissionRepository.findByUserId(userId);
    if (!userPermission?.roleId) return false;
    const role = await this.roleRepository.findById(userPermission.roleId);
    return role?.type === RoleType.ADMIN;
  }

  /**
   * Get effective permission IDs for a user.
   * Combines role permissions + additional permissions.
   * For org users (user.organizationId set), intersects with org's allowed action set.
   */
  async getEffectivePermissionIds(userId: string): Promise<Set<string>> {
    const now = Date.now();
    const cacheKey = `perm:${userId}`;
    const cached = this.cache.get(cacheKey);

    if (cached && cached.expiresAt > now) {
      return cached.ids;
    }

    const [user, userPermission] = await Promise.all([
      this.usersRepository.findById(userId),
      this.userPermissionRepository.findByUserId(userId),
    ]);
    const organizationId = user?.organizationId != null ? user.organizationId.toString() : null;

    if (!userPermission?.roleId) {
      return new Set<string>();
    }

    const role = await this.roleRepository.findById(userPermission.roleId);
    if (role?.type === RoleType.SUPER_ADMIN) {
      const allActions = await this.permissionRepository.findAllActions();
      const ids = new Set(allActions.map((a) => (a._id as Types.ObjectId).toString()));
      this.cache.set(cacheKey, { ids, expiresAt: now + this.CACHE_TTL_MS });
      return ids;
    }

    const rolePermissionIds = await this.roleRepository.getPermissionIds(userPermission.roleId);
    const docs = await this.permissionRepository.findAllFlat();
    const flat = docs.map((d) => ({
      _id: (d._id as Types.ObjectId).toString(),
      code: d.code,
      name: d.name,
      type: d.type as PermissionType,
      parentId: d.parentId ? (d.parentId as Types.ObjectId).toString() : null,
      order: d.order ?? 0,
    }));

    const expandedIds = this.permissionService.getDescendantActionIds(
      flat,
      rolePermissionIds.map((id) => id.toString()),
    );
    const effectiveSet = new Set(expandedIds);
    const additional = userPermission.additionalPermissions || [];
    additional.forEach((id) => effectiveSet.add(id.toString()));

    if (organizationId) {
      const orgPermissionIds =
        await this.organizationRepository.getOrganizationPermissionIds(organizationId);
      const orgActionIds =
        await this.permissionService.resolveDescendantActionIds(orgPermissionIds);
      const orgAllowedSet = new Set(orgActionIds.map((id) => id.toString()));
      const filtered = new Set<string>();
      effectiveSet.forEach((id) => {
        if (orgAllowedSet.has(id)) filtered.add(id);
      });
      this.cache.set(cacheKey, {
        ids: filtered,
        expiresAt: now + this.CACHE_TTL_MS,
      });
      return filtered;
    }

    this.cache.set(cacheKey, {
      ids: effectiveSet,
      expiresAt: now + this.CACHE_TTL_MS,
    });
    return effectiveSet;
  }

  /**
   * Check permission by ID
   */
  async hasPermissionById(userId: string, permissionId: string): Promise<boolean> {
    if (await this.isSuperAdminRole(userId)) return true;
    const ids = await this.getEffectivePermissionIds(userId);
    return ids.has(permissionId);
  }

  /**
   * Check permission by code (used by guard)
   */
  async hasPermissionByCode(userId: string, permissionCode: string): Promise<boolean> {
    if (await this.isSuperAdminRole(userId)) return true;
    const permission = await this.permissionRepository.findByCode(permissionCode);
    if (!permission) return false;
    return this.hasPermissionById(userId, (permission._id as Types.ObjectId).toString());
  }

  /**
   * Invalidate cache for a user
   */
  invalidateUser(userId: string): void {
    this.cache.delete(`perm:${userId}`);
  }

  async invalidateManyUsers(userIds: string[]): Promise<void> {
    if (!userIds || userIds.length === 0) return;

    const invalidationPromises = userIds.map((userId) => this.invalidateUser(userId));

    await Promise.all(invalidationPromises);
  }

  /**
   * Invalidate cache for all users with a role
   */
  async invalidateRole(roleId: string): Promise<void> {
    const userIds = await this.userPermissionRepository.getUserIdsWithRole(roleId);
    userIds.forEach((userId) => this.invalidateUser(userId.toString()));
  }

  /**
   * Invalidate cache for all users belonging to an organization.
   * Must be called when the organization's permission set changes.
   */
  async invalidateOrganization(organizationId: string): Promise<void> {
    const userIds = await this.usersRepository.getUserIdsByOrganization(organizationId);
    userIds.forEach((userId) => this.invalidateUser(userId));
  }

  /**
   * Clear entire cache
   */
  clearCache(): void {
    this.cache.clear();
  }
}
