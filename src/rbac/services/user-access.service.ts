import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "../../users/schemas/user.schema";
import { Role, RoleDocument } from "../schemas/role.schema";
import {
  UserPermissionSet,
  UserPermissionSetDocument,
} from "../schemas/user-permission-set.schema";
import { Permission, PermissionDocument } from "../schemas/permission.schema";
import { UserPermissionSetService } from "./user-permission-set.service";
import { PermissionService } from "./permission.service";
import { PermissionTreeService } from "./permission-tree.service";
import { PermissionMapService } from "./permission-map.service";
import {
  sanitizeIds,
  parsePagination,
  composeUserName,
  buildRoleNameMap,
  buildManagerNameMap,
  extractRoleIds,
  extractManagerIds,
} from "../utils/user-access.utils";
import {
  USER_SELECT_FIELDS,
  USER_ROLE_SELECT_FIELDS,
  USER_BASIC_SELECT_FIELDS,
  ROLE_NAME_SELECT_FIELDS,
  ROLE_BASIC_SELECT_FIELDS,
  MANAGER_SELECT_FIELDS,
  PERMISSION_SELECT_FIELDS,
  USER_FILTER_NON_SUPER_ADMIN,
  USER_SORT_OPTIONS,
  PERMISSION_TYPE_ACTION,
  PERMISSION_TYPE_SUBMODULE,
  PERMISSION_TYPE_MODULE,
} from "../constants/user-access.constants";

export interface UserListItem {
  id: string;
  name: string;
  username: string | null;
  workEmail: string | null;
  employeeId: string | null;
  department: string | null;
  roleId: string | null;
  role: string | null;
  status: string | null;
  reportingManager: string | null;
  reportingManagerName: string | null;
  functionalManager: string | null;
  functionalManagerName: string | null;
}

export interface UserRoleInfo {
  userId: string;
  role: { id: string; name: string; type?: string } | null;
}

export interface UserOverrides {
  userId: string;
  basePermissionIds: string[];
  extraPermissionIds: string[];
  effectivePermissionIds?: string[];
}

export interface PermissionHierarchy {
  modules: Array<{
    id: string;
    code: string;
    name: string;
    order: number;
    submodules: Array<{
      id: string;
      code: string;
      name: string;
      order: number;
    }>;
  }>;
}

export interface EffectivePermissionsResponse {
  userId: string;
  permissions: Array<{
    id: string;
    code: string;
    name: string;
  }>;
  hierarchy: PermissionHierarchy;
}

@Injectable()
export class UserAccessService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    @InjectModel(UserPermissionSet.name)
    private readonly upsModel: Model<UserPermissionSetDocument>,
    @InjectModel(Permission.name)
    private readonly permModel: Model<PermissionDocument>,
    private readonly upsService: UserPermissionSetService,
    private readonly permissionService: PermissionService,
    private readonly treeService: PermissionTreeService,
    private readonly permissionMapService: PermissionMapService,
  ) {}

  /**
   * List assignable users with pagination
   */
  async listUsers(
    pageRaw?: string,
    limitRaw?: string,
  ): Promise<
    | UserListItem[]
    | { data: UserListItem[]; total: number; page: number; limit: number }
  > {
    const { page, limit, isPaginated } = parsePagination(pageRaw, limitRaw);

    const baseQuery = this.userModel
      .find({
        ...USER_FILTER_NON_SUPER_ADMIN,
        status: { $ne: 'inactive' } 
      })
      .select(USER_SELECT_FIELDS)
      .sort(USER_SORT_OPTIONS);

    const docs = isPaginated
      ? await baseQuery
          .skip((page! - 1) * limit)
          .limit(limit)
          .lean()
      : await baseQuery.lean();

    const roleIds = extractRoleIds(docs);
    const roleDocs = roleIds.length
      ? await this.roleModel
          .find({ _id: { $in: roleIds } })
          .select(ROLE_NAME_SELECT_FIELDS)
          .lean()
      : [];
    const roleNameMap = buildRoleNameMap(roleDocs);

    const managerIds = extractManagerIds(docs);
    const managerDocs = managerIds.length
      ? await this.userModel
          .find({ 
            _id: { $in: managerIds },
            status: { $ne: 'inactive' }
          })
          .select(MANAGER_SELECT_FIELDS)
          .lean()
      : [];
    const managerNameMap = buildManagerNameMap(managerDocs);

    const mapped = docs.map((doc) => {
      const fullName = composeUserName(doc);
      return {
        id: String(doc._id),
        name: fullName || doc.username || "",
        username: doc.username || null,
        workEmail: doc.workEmail || null,
        employeeId: doc.employeeId || null,
        department: doc.department || null,
        roleId: doc.roleId ? String(doc.roleId) : null,
        role: doc.roleId ? roleNameMap.get(String(doc.roleId)) || null : null,
        status: doc.status || null,
        reportingManager: doc.reportingManager
          ? String(doc.reportingManager)
          : null,
        reportingManagerName: doc.reportingManager
          ? managerNameMap.get(String(doc.reportingManager)) || null
          : null,
        functionalManager: doc.functionalManager
          ? String(doc.functionalManager)
          : null,
        functionalManagerName: doc.functionalManager
          ? managerNameMap.get(String(doc.functionalManager)) || null
          : null,
      };
    });

    if (!isPaginated) {
      return mapped;
    }

    const total = await this.userModel.countDocuments({
      ...USER_FILTER_NON_SUPER_ADMIN, 
      status: { $ne: 'inactive'} 
    });

    return {
      data: mapped,
      total,
      page: page!,
      limit,
    };
  }

  /**
   * Get role permission IDs for a user
   */
  async getRolePermissionIds(userId: string): Promise<string[]> {
    const user = await this.userModel
      .findById(userId)
      .select(USER_ROLE_SELECT_FIELDS)
      .lean();
    if (!user?.roleId) return [];

    const role = await this.roleModel
      .findById(user.roleId)
      .select({ permissionCodes: 1 })
      .lean();
    if (!role?.permissionCodes?.length) return [];

    const ids = await this.treeService.resolveActionIdsByCodes(
      role.permissionCodes,
    );
    return ids.map(String);
  }

  /**
   * Get user role information
   */
  async getUserRole(userId: string): Promise<UserRoleInfo> {
    const user = await this.userModel
      .findById(userId)
      .select(USER_ROLE_SELECT_FIELDS)
      .lean();
    if (!user || !user.roleId) {
      return { userId, role: null };
    }

    const role = await this.roleModel
      .findById(user.roleId)
      .select(ROLE_BASIC_SELECT_FIELDS)
      .lean();

    return {
      userId,
      role: role
        ? { id: String(role._id), name: role.name, type: role.type }
        : null,
    };
  }

  /**
   * Assign role to user
   */
  async assignRole(
    userId: string,
    roleId: string,
  ): Promise<{
    userId: string;
    roleId: string;
    previousRoleId: string | null;
    assigned: boolean;
  }> {
    if (!userId) throw new BadRequestException("userId required");
    if (!roleId) throw new BadRequestException("roleId required");

    const role = await this.roleModel.findById(roleId).lean();
    if (!role) throw new NotFoundException("role not found");

    const updatePayload: Record<string, any> = { roleId: role._id };
    if (role.type) {
      updatePayload.role = role.type;
    }

    const prev = await this.userModel
      .findByIdAndUpdate(userId, { $set: updatePayload }, { new: false })
      .lean();

    const actionIds = role.permissionCodes?.length
      ? await this.treeService.resolveActionIdsByCodes(role.permissionCodes)
      : [];
    await this.upsService.upsertBasePermissions(userId, actionIds);
    this.permissionService.invalidate(userId);

    return {
      userId,
      roleId: String(role._id),
      previousRoleId: prev?.roleId ? String(prev.roleId) : null,
      assigned: true,
    };
  }

  /**
   * Remove role from user
   */
  async removeRole(userId: string): Promise<{ removed: boolean }> {
    await this.userModel.updateOne({ _id: userId }, { $unset: { roleId: 1 } });
    await this.upsService.upsertBasePermissions(userId, []);
    this.permissionService.invalidate(userId);
    return { removed: true };
  }

  /**
   * Get user permission overrides
   */
  async getOverrides(
    userId: string,
  ): Promise<Omit<UserOverrides, "effectivePermissionIds">> {
    const basePermissionIds = await this.getRolePermissionIds(userId);
    await this.upsService.upsertBasePermissions(userId, basePermissionIds);

    const doc = await this.upsModel
      .findOne({ userId })
      .select({ extraPermissionIds: 1 })
      .lean();

    return {
      userId,
      basePermissionIds: sanitizeIds(basePermissionIds),
      extraPermissionIds: sanitizeIds(doc?.extraPermissionIds as any),
    };
  }

  /**
   * Set user permission overrides
   */
  async setOverrides(
    userId: string,
    add: string[],
    remove: string[],
  ): Promise<UserOverrides> {
    if (!userId) throw new BadRequestException("userId required");

    const basePermissionIds = await this.getRolePermissionIds(userId);
    await this.upsService.upsertBasePermissions(userId, basePermissionIds);

    const addFiltered = add?.length
      ? await this.treeService.filterActionIds(add)
      : [];
    const removeFiltered = remove?.length
      ? await this.treeService.filterActionIds(remove)
      : [];

    if (addFiltered.length)
      await this.upsService.addExtras(userId, addFiltered);
    if (removeFiltered.length)
      await this.upsService.removeExtras(userId, removeFiltered);

    this.permissionService.invalidate(userId);

    const effectiveIds =
      await this.upsService.getEffectivePermissionIds(userId);
    const doc = await this.upsModel
      .findOne({ userId })
      .select({ extraPermissionIds: 1 })
      .lean();

    return {
      userId,
      basePermissionIds: sanitizeIds(basePermissionIds),
      extraPermissionIds: sanitizeIds(doc?.extraPermissionIds as any),
      effectivePermissionIds: sanitizeIds(effectiveIds),
    };
  }

  /**
   * Clear user permission overrides
   */
  async clearOverrides(userId: string): Promise<{ cleared: boolean }> {
    await this.upsService.clearExtras(userId);
    this.permissionService.invalidate(userId);
    return { cleared: true };
  }

  /**
   * Check if requester can access target user's permissions
   */
  async canAccessUserPermissions(
    requester: any,
    targetUserId: string,
  ): Promise<boolean> {
    const isSelf =
      requester?.sub && String(requester.sub) === String(targetUserId);
    if (isSelf) return true;

    return await this.permissionService.userHasPermissions(requester, [
      "ACCESS_RIGHTS_VIEW",
    ]);
  }

  /**
   * Get effective permission IDs for user (handles super admin)
   */
  async getEffectiveActionIds(userId: string): Promise<string[]> {
    const targetUser = await this.userModel
      .findById(userId)
      .select(USER_BASIC_SELECT_FIELDS)
      .lean();

    if (targetUser?.isSuperAdmin) {
      const actions = await this.permModel
        .find({ type: PERMISSION_TYPE_ACTION })
        .select(PERMISSION_SELECT_FIELDS)
        .lean();
      return actions.map((a: any) => String(a._id));
    }

    return await this.upsService.getEffectivePermissionIds(userId);
  }

  /**
   * Build permission map from all permissions
   * Uses cached PermissionMapService for better performance
   */
  private async buildPermissionMap(): Promise<Map<string, any>> {
    return this.permissionMapService.getMap();
  }

  /**
   * Find permitted modules and submodules from action IDs
   */
  private findPermittedHierarchy(
    actionIds: Set<string>,
    permMap: Map<string, any>,
  ): { modules: Set<string>; submodules: Set<string> } {
    const permittedModules = new Set<string>();
    const permittedSubmodules = new Set<string>();

    for (const actionId of actionIds) {
      const action = permMap.get(actionId);
      if (!action || action.type !== PERMISSION_TYPE_ACTION) continue;

      let currentId: string | null = action.parentId;
      const visited = new Set<string>(); // Track visited nodes to prevent infinite loops
      while (currentId) {
        if (visited.has(currentId)) {
          console.warn(
            `Circular reference detected in permission tree at node: ${currentId}`,
          );
          break;
        }
        visited.add(currentId);

        const node = permMap.get(currentId);
        if (!node) break;

        if (node.type === PERMISSION_TYPE_SUBMODULE) {
          permittedSubmodules.add(currentId);
        } else if (node.type === PERMISSION_TYPE_MODULE) {
          permittedModules.add(currentId);
          break;
        }

        currentId = node.parentId;
      }
    }

    return { modules: permittedModules, submodules: permittedSubmodules };
  }

  /**
   * Build hierarchical structure from permitted modules/submodules
   */
  private buildHierarchy(
    permittedModules: Set<string>,
    permittedSubmodules: Set<string>,
    permMap: Map<string, any>,
  ): PermissionHierarchy["modules"] {
    const modules: PermissionHierarchy["modules"] = [];
    const moduleMap = new Map<string, any>();

    // First, ensure all parent modules of permitted submodules are included
    const requiredModuleIds = new Set<string>(permittedModules);
    for (const submoduleId of permittedSubmodules) {
      const submodule = permMap.get(submoduleId);
      if (submodule?.parentId) {
        requiredModuleIds.add(submodule.parentId);
      }
    }

    // Create module entries (including parent modules of permitted submodules)
    for (const moduleId of requiredModuleIds) {
      const module = permMap.get(moduleId);
      if (!module || module.type !== PERMISSION_TYPE_MODULE) continue;

      // Only add if not already added
      if (!moduleMap.has(moduleId)) {
        const moduleEntry = {
          id: module.id,
          code: module.code,
          name: module.name,
          order: module.order,
          submodules: [] as any[],
        };
        modules.push(moduleEntry);
        moduleMap.set(moduleId, moduleEntry);
      }
    }

    // Add submodules to their parent modules
    for (const submoduleId of permittedSubmodules) {
      const submodule = permMap.get(submoduleId);
      if (!submodule || submodule.type !== PERMISSION_TYPE_SUBMODULE) continue;

      const parentModule = moduleMap.get(submodule.parentId || "");
      if (parentModule) {
        parentModule.submodules.push({
          id: submodule.id,
          code: submodule.code,
          name: submodule.name,
          order: submodule.order,
        });
      }
    }

    // Sort by order
    modules.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    modules.forEach((m) => {
      m.submodules.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    });

    return modules;
  }

  /**
   * Get effective permissions with hierarchy
   */
  async getEffectivePermissions(
    userId: string,
  ): Promise<EffectivePermissionsResponse> {
    const targetUser = await this.userModel
      .findById(userId)
      .select(USER_BASIC_SELECT_FIELDS)
      .lean();

    if (targetUser?.isSuperAdmin) {
      const allActions = await this.permModel
        .find({ type: PERMISSION_TYPE_ACTION })
        .select({ _id: 1, code: 1, name: 1 })
        .lean();

      const flatPermissions = allActions.map((a: any) => ({
        id: String(a._id),
        code: a.code,
        name: a.name,
      }));

      // Build full hierarchy - get all modules (excluding HRMS root) and their submodules
      // Modules can be root-level (parentId: null) or under HRMS root
      const allModules = await this.permModel
        .find({
          type: PERMISSION_TYPE_MODULE,
          code: { $ne: "HRMS" }, // Exclude HRMS root container
        })
        .sort({ order: 1 })
        .lean();

      const hierarchyModules = await Promise.all(
        allModules.map(async (module: any) => {
          const submodules = await this.permModel
            .find({
              type: PERMISSION_TYPE_SUBMODULE,
              parentId: module._id,
            })
            .sort({ order: 1 })
            .lean();

          return {
            id: String(module._id),
            code: module.code,
            name: module.name,
            order: module.order ?? 0,
            submodules: submodules.map((sm: any) => ({
              id: String(sm._id),
              code: sm.code,
              name: sm.name,
              order: sm.order ?? 0,
            })),
          };
        }),
      );

      return {
        userId,
        permissions: flatPermissions,
        hierarchy: {
          modules: hierarchyModules,
        },
      };
    }

    // Regular user handling
    const actionIds = await this.getEffectiveActionIds(userId);
    const validActionIds = actionIds.filter((id) => Types.ObjectId.isValid(id));
    const permittedActionIds = new Set(validActionIds);

    const permMap = await this.buildPermissionMap();
    const { modules: permittedModules, submodules: permittedSubmodules } =
      this.findPermittedHierarchy(permittedActionIds, permMap);
    const hierarchyModules = this.buildHierarchy(
      permittedModules,
      permittedSubmodules,
      permMap,
    );

    const flatPermissions = validActionIds
      .map((id) => {
        const perm = permMap.get(id);
        return perm && perm.type === PERMISSION_TYPE_ACTION
          ? {
              id: perm.id,
              code: perm.code,
              name: perm.name,
            }
          : null;
      })
      .filter(Boolean) as Array<{ id: string; code: string; name: string }>;

    return {
      userId,
      permissions: flatPermissions,
      hierarchy: {
        modules: hierarchyModules,
      },
    };
  }

  /**
   * Check if user has permission
   */
  async checkPermission(
    userId: string,
    permissionCode: string,
  ): Promise<{ userId: string; code: string; hasPermission: boolean }> {
    const targetUser = await this.userModel
      .findById(userId)
      .select(USER_BASIC_SELECT_FIELDS)
      .lean();

    if (targetUser?.isSuperAdmin) {
      return { userId, code: permissionCode, hasPermission: true };
    }

    const hasPermission = await this.permissionService.hasPermission(
      userId,
      permissionCode,
    );
    return { userId, code: permissionCode, hasPermission };
  }
}
