import { Injectable, BadRequestException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  Permission,
  PermissionDocument,
  PermissionType,
} from "../schemas/permission.schema";
import { Role, RoleDocument } from "../schemas/role.schema";
import { PermissionTreeService } from "./permission-tree.service";
import { HierarchyValidationService } from "./hierarchy-validation.service";
import { PermissionMapService } from "./permission-map.service";

export enum EntityType {
  MODULE = "MODULE",
  SUBMODULE = "SUBMODULE",
}

export type UpsertPermissionPayload = {
  code: string;
  name: string;
  type: PermissionType;
  order?: number;
  parentId: string | null;
  legacyCodes?: string[];
};

@Injectable()
export class PermissionHierarchyService {
  constructor(
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
    @InjectModel(Role.name)
    private readonly roleModel: Model<RoleDocument>,
    private readonly treeService: PermissionTreeService,
    private readonly validationService: HierarchyValidationService,
    private readonly permissionMapService: PermissionMapService,
  ) {}

  /**
   * Check if setting parentId would create a circular reference
   * Delegates to optimized validation service
   */
  async wouldCreateCircularReference(
    permissionId: string,
    newParentId: string | null,
  ): Promise<boolean> {
    return this.validationService.wouldCreateCircularReference(
      permissionId,
      newParentId,
    );
  }

  async upsertPermission(payload: UpsertPermissionPayload): Promise<string> {
    const matchCodes = [payload.code, ...(payload.legacyCodes ?? [])].filter(
      Boolean,
    );

    let existing = await this.permissionModel
      .findOne({
        code: { $in: matchCodes },
        parentId: payload.parentId,
        type: payload.type,
      })
      .lean();

    if (!existing) {
      existing = await this.permissionModel
        .findOne({
          code: { $in: matchCodes },
          type: payload.type,
        })
        .lean();
    }

    if (!existing) {
      const conflicting = await this.permissionModel
        .findOne({
          code: { $in: matchCodes },
        })
        .lean();

      if (conflicting && conflicting.type !== payload.type) {
        throw new BadRequestException(
          `Permission with code "${payload.code}" already exists "${conflicting.type}". Cannot create "${payload.type}".`,
        );
      }
    }

    if (existing) {
      if (payload.parentId) {
        const wouldCreateCycle = await this.wouldCreateCircularReference(
          String(existing._id),
          payload.parentId,
        );
        if (wouldCreateCycle) {
          throw new BadRequestException(
            `Setting parentId would create a circular reference in the permission hierarchy`,
          );
        }
      }

      await this.permissionModel.updateOne(
        { _id: existing._id },
        {
          $set: {
            code: payload.code,
            name: payload.name,
            type: payload.type,
            parentId: payload.parentId,
            order: payload.order ?? 0,
          },
        },
      );

      this.permissionMapService.invalidate();
      return String(existing._id);
    }

    if (payload.parentId) {
      const parent = await this.permissionModel
        .findById(payload.parentId)
        .select({ _id: 1 })
        .lean();
      if (!parent) {
        throw new BadRequestException(
          `Parent permission with ID ${payload.parentId} not found`,
        );
      }
    }

    const created = await this.permissionModel.create({
      code: payload.code,
      name: payload.name,
      type: payload.type,
      parentId: payload.parentId,
      order: payload.order ?? 0,
    });

    this.permissionMapService.invalidate();
    await this.permissionMapService.refresh();

    if (payload.parentId) {
      const wouldCreateCycle = await this.wouldCreateCircularReference(
        String(created._id),
        payload.parentId,
      );
      if (wouldCreateCycle) {
        await this.permissionModel.deleteOne({ _id: created._id });
        this.permissionMapService.invalidate();
        throw new BadRequestException(
          `Setting parentId would create a circular reference in the permission hierarchy`,
        );
      }
    }

    return String(created._id);
  }

  private normalizeCode(value: string): string {
    return value
      .trim()
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "")
      .toUpperCase();
  }

  private normalizeName(value: string): string {
    return value.trim().replace(/\s+/g, " ");
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  private async findExistingByName(opts: {
    name: string;
    type: PermissionType;
    parentId: string | null;
  }): Promise<(Permission & { _id: any }) | null> {
    const regex = new RegExp(`^${this.escapeRegExp(opts.name)}$`, "i");
    return this.permissionModel
      .findOne({
        type: opts.type,
        parentId: opts.parentId,
        name: regex,
      })
      .lean();
  }

  async getRoot(): Promise<{
    id: string;
    code: string;
    name: string;
  }> {
    const hrmsRoot = await this.permissionModel
      .findOne({ code: "HRMS", type: "MODULE", parentId: null })
      .lean();

    if (!hrmsRoot) {
      throw new BadRequestException(
        "HRMS root directory not found. Please run 'npm run setup:hrms-root' to initialize it.",
      );
    }

    return {
      id: String(hrmsRoot._id),
      code: hrmsRoot.code,
      name: hrmsRoot.name,
    };
  }

  private async getNextOrder(
    parentId: string | null,
    type: PermissionType,
  ): Promise<number> {
    const lastItem = await this.permissionModel
      .findOne({ parentId, type })
      .sort({ order: -1 })
      .select({ order: 1 })
      .lean();

    return lastItem ? (lastItem.order ?? 0) + 1 : 0;
  }

  async createEntityWithDefaultActions(
    name: string,
    parentId: string,
    entityType: EntityType,
  ): Promise<{
    entity: { id: string; code: string; name: string };
    actions: Array<{ id: string; code: string; name: string }>;
  }> {
    const normalizedName = this.normalizeName(name);
    if (!normalizedName) {
      throw new Error(`${entityType} name is required`);
    }

    if (entityType === EntityType.SUBMODULE) {
      const parent = await this.permissionModel.findById(parentId).lean();
      if (!parent || parent.type !== "MODULE") {
        throw new Error("Parent module not found");
      }

      const flatList = await this.treeService.loadAllFlat();
      const parentActions = flatList.filter(
        (node) => node.parentId === parentId && node.type === "ACTION",
      );

      if (parentActions.length > 0) {
        const actionCodes = parentActions.map((a) => a.code);
        const { isAssigned, roles } = await this.isAssignedToRoles(actionCodes);

        if (isAssigned) {
          const roleNames = roles.map((r) => r.name);
          const displayedRoles = roleNames.slice(0, 2);
          const remainingCount = roleNames.length - displayedRoles.length;
          const rolesText =
            displayedRoles.join(", ") +
            (remainingCount > 0 ? ` and ${remainingCount} more` : "");

          throw new BadRequestException(
            `Cannot add submodule to module "${parent.name}". The module's actions are assigned to ${roles.length === 1 ? "role" : "roles"}: ${rolesText}.`,
          );
        }

        const actionIdsToDelete = parentActions.map((a) => a._id);
        await this.permissionModel.deleteMany({
          _id: { $in: actionIdsToDelete },
        });
      }
    } else if (entityType === EntityType.MODULE) {
      const parent = await this.permissionModel.findById(parentId).lean();
      if (!parent) {
        throw new Error("Parent not found");
      }
    }

    const code = this.normalizeCode(normalizedName);

    const existing = await this.permissionModel
      .findOne({ code, parentId, type: entityType })
      .lean();

    if (existing) {
      throw new Error(`${entityType} with name "${name}" already exists`);
    }

    const order = await this.getNextOrder(parentId, entityType);

    const entityId = await this.upsertPermission({
      code,
      name: normalizedName,
      type: entityType,
      parentId,
      order,
    });

    const actions = [];

    const viewCode = this.normalizeCode(`${code}_VIEW`);
    const viewOrder = await this.getNextOrder(entityId, "ACTION");
    const viewId = await this.upsertPermission({
      code: viewCode,
      name: "View",
      type: "ACTION",
      parentId: entityId,
      order: viewOrder,
    });
    actions.push({ id: viewId, code: viewCode, name: "View" });

    // View & Edit mapped to Manage for code generation
    const manageCode = this.normalizeCode(`${code}_MANAGE`);
    const manageOrder = await this.getNextOrder(entityId, "ACTION");
    const manageId = await this.upsertPermission({
      code: manageCode,
      name: "View & Edit",
      type: "ACTION",
      parentId: entityId,
      order: manageOrder,
    });
    actions.push({ id: manageId, code: manageCode, name: "View & Edit" });

    return {
      entity: { id: entityId, code, name: normalizedName },
      actions,
    };
  }

  async createEntity(
    name: string,
    parentId: string | undefined,
    entityType: EntityType,
  ): Promise<{
    entity: { id: string; code: string; name: string };
    actions: Array<{ id: string; code: string; name: string }>;
    tree: any[];
  }> {
    if (!name?.trim()) {
      throw new BadRequestException("Entity name is required");
    }

    let finalParentId: string;

    if (entityType === EntityType.MODULE) {
      const root = await this.getRoot();
      finalParentId = root.id;
    } else {
      if (!parentId) {
        throw new BadRequestException("Parent ID is required for submodules");
      }
      finalParentId = parentId;
    }

    const result = await this.createEntityWithDefaultActions(
      name.trim(),
      finalParentId,
      entityType,
    );

    const flatList = await this.treeService.loadAllFlat();
    const tree = this.treeService.buildTree(flatList);

    return {
      entity: result.entity,
      actions: result.actions,
      tree,
    };
  }

  async updatePermission(
    id: string,
    data: { name?: string; order?: number },
  ): Promise<{ permission: any; tree: any[] }> {
    if (!id) {
      throw new BadRequestException("Permission ID is required");
    }

    const permission = await this.permissionModel.findById(id).lean();
    if (!permission) {
      throw new BadRequestException("Permission not found");
    }

    const payload: any = {};
    if (data.name !== undefined) {
      const trimmedName = data.name.trim();
      if (!trimmedName) {
        throw new BadRequestException("Permission name cannot be empty");
      }
      payload.name = trimmedName;
    }
    if (data.order !== undefined) {
      payload.order = data.order;
    }

    if (Object.keys(payload).length === 0) {
      throw new BadRequestException("No fields to update");
    }

    await this.permissionModel.updateOne({ _id: id }, { $set: payload });

    this.permissionMapService.invalidate();

    const updated = await this.permissionModel.findById(id).lean();
    const flatList = await this.treeService.loadAllFlat();
    const tree = this.treeService.buildTree(flatList);

    return { permission: updated, tree };
  }

  private async isAssignedToRoles(actionCodes: string[]): Promise<{
    isAssigned: boolean;
    roles: Array<{ id: string; name: string }>;
  }> {
    if (!actionCodes.length) {
      return { isAssigned: false, roles: [] };
    }

    const roles = await this.roleModel
      .find({
        permissionCodes: { $in: actionCodes },
        active: true,
      })
      .select({ _id: 1, name: 1 })
      .lean();

    return {
      isAssigned: roles.length > 0,
      roles: roles.map((r: any) => ({ id: String(r._id), name: r.name })),
    };
  }

  async deletePermission(id: string): Promise<{
    deleted: boolean;
    deletedCount: number;
    tree: any[];
  }> {
    if (!id) {
      throw new BadRequestException("Permission ID is required");
    }

    const permission = await this.permissionModel.findById(id).lean();
    if (!permission) {
      throw new BadRequestException("Permission not found");
    }

    const flatList = await this.treeService.loadAllFlat();
    const allDescendantIds = this.treeService.getAllDescendantIds(flatList, [
      id,
    ]);

    if (allDescendantIds.length > 0) {
      const actionCodes = flatList
        .filter(
          (node) =>
            allDescendantIds.includes(node._id) && node.type === "ACTION",
        )
        .map((node) => node.code);

      if (actionCodes.length > 0) {
        const { isAssigned, roles } = await this.isAssignedToRoles(actionCodes);

        if (isAssigned) {
          const roleNames = roles.map((r) => r.name);
          const displayedRoles = roleNames.slice(0, 2);
          const remainingCount = roleNames.length - displayedRoles.length;
          const rolesText =
            displayedRoles.join(", ") +
            (remainingCount > 0 ? ` and ${remainingCount} more` : "");

          throw new BadRequestException(
            `Cannot delete ${permission.type === "MODULE" ? "module" : "submodule"} "${permission.name}". It is assigned to ${roles.length === 1 ? "role" : "roles"}: ${rolesText}.`,
          );
        }
      }
    }

    const idsToDelete = [id, ...allDescendantIds];
    await this.permissionModel.deleteMany({
      _id: { $in: idsToDelete },
    });

    this.permissionMapService.invalidate();

    const updatedFlatList = await this.treeService.loadAllFlat();
    const tree = this.treeService.buildTree(updatedFlatList);

    return {
      deleted: true,
      deletedCount: idsToDelete.length,
      tree,
    };
  }

  /**
   * Detect all circular references in the permission hierarchy
   * Delegates to optimized validation service
   */
  async detectCircularReferences(): Promise<
    Array<{
      permissionId: string;
      code: string;
      name: string;
      cyclePath: string[];
    }>
  > {
    return this.validationService.detectCircularReferences();
  }

  /**
   * Validate the entire permission hierarchy for circular references
   * Throws an error if any circular references are found
   */
  async validateHierarchy(): Promise<void> {
    const result = await this.validationService.validateHierarchy();
    if (!result.isValid) {
      const permMap = await this.permissionMapService.getMap();
      const details = result.circularReferences
        .map(
          (r) =>
            `  - ${r.code} (${r.name}): Cycle path: ${r.cyclePath
              .map((id) => {
                const perm = permMap.get(id);
                return perm?.code || id;
              })
              .join(" -> ")}`,
        )
        .join("\n");
      throw new BadRequestException(
        `Circular references detected in permission hierarchy:\n${details}`,
      );
    }
  }

  async ensureHierarchy(opts: {
    moduleId?: string;
    moduleName: string;
    submoduleId?: string;
    submoduleName?: string;
    actionName: string;
    actionOrder?: number;
    submoduleOrder?: number;
    moduleOrder?: number;
  }): Promise<{
    module: { id: string; code: string; name: string };
    submodule: { id: string; code: string; name: string } | null;
    action: { id: string; code: string; name: string };
  }> {
    const actionName = this.normalizeName(opts.actionName);
    if (!actionName) {
      throw new Error("Action name is required");
    }

    let moduleId: string;
    let moduleCode: string;
    let moduleName: string;

    if (opts.moduleId) {
      const moduleDoc = await this.permissionModel
        .findById(opts.moduleId)
        .lean();
      if (!moduleDoc) {
        throw new Error("Module not found.");
      }
      if (moduleDoc.type !== "MODULE") {
        throw new Error("Provided moduleId is not a module.");
      }
      moduleId = String(moduleDoc._id);
      moduleCode = moduleDoc.code;
      moduleName = moduleDoc.name;
    } else {
      const normalizedModuleName = this.normalizeName(opts.moduleName);
      if (!normalizedModuleName) {
        throw new Error("Module name is required");
      }
      const existingModule = await this.findExistingByName({
        name: normalizedModuleName,
        type: "MODULE",
        parentId: null,
      });
      moduleCode =
        existingModule?.code ?? this.normalizeCode(normalizedModuleName);
      moduleId = await this.upsertPermission({
        code: moduleCode,
        name: normalizedModuleName,
        type: "MODULE",
        parentId: null,
        order: opts.moduleOrder ?? existingModule?.order,
      });
      moduleName = normalizedModuleName;
    }

    let submoduleId: string | null = null;
    let submoduleCode: string | null = null;
    let submoduleName: string | undefined;
    if (opts.submoduleId) {
      const submoduleDoc = await this.permissionModel
        .findById(opts.submoduleId)
        .lean();
      if (!submoduleDoc) {
        throw new Error("Submodule not found.");
      }
      if (submoduleDoc.type !== "SUBMODULE") {
        throw new Error("Provided submoduleId is not a submodule.");
      }
      if (String(submoduleDoc.parentId) !== moduleId) {
        throw new Error("Submodule does not belong to the selected module.");
      }
      submoduleId = String(submoduleDoc._id);
      submoduleCode = submoduleDoc.code;
      submoduleName = submoduleDoc.name;
    } else if (opts.submoduleName) {
      const normalizedSubmoduleName = this.normalizeName(opts.submoduleName);
      if (normalizedSubmoduleName) {
        const existingSubmodule = await this.findExistingByName({
          name: normalizedSubmoduleName,
          type: "SUBMODULE",
          parentId: moduleId,
        });
        submoduleCode =
          existingSubmodule?.code ??
          this.normalizeCode(normalizedSubmoduleName);
        submoduleId = await this.upsertPermission({
          code: submoduleCode,
          name: normalizedSubmoduleName,
          type: "SUBMODULE",
          parentId: moduleId,
          order: opts.submoduleOrder ?? existingSubmodule?.order,
        });
        submoduleName = normalizedSubmoduleName;
      }
    }

    const actionScopeCode = submoduleCode ?? moduleCode;
    // Map "View & Edit" to "Manage" for code generation, but keep original name for display
    const actionNameForCode =
      actionName === "View & Edit" ? "Manage" : actionName;
    const actionCode = this.normalizeCode(
      `${actionScopeCode}_${actionNameForCode}`,
    );
    const actionId = await this.upsertPermission({
      code: actionCode,
      name: actionName,
      type: "ACTION",
      parentId: submoduleId ?? moduleId,
      order: opts.actionOrder,
    });

    return {
      module: { id: moduleId, code: moduleCode, name: moduleName },
      submodule: submoduleId
        ? {
            id: submoduleId,
            code: submoduleCode!,
            name: submoduleName!,
          }
        : null,
      action: { id: actionId, code: actionCode, name: actionName },
    };
  }
}
