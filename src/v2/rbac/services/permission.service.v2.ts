import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { PermissionRepositoryV2 } from '../repositories';
import { PermissionType } from '../enums';
import { ModuleHierarchyDtoV2, PermissionDtoV2 } from '../dto';
import { PermissionDocumentV2 } from '../schemas';
import { OrganizationRepositoryV2 } from '../../organization/organization.repository.v2';

export interface PermissionNode {
  _id: string;
  code: string;
  name: string;
  type: PermissionType;
  parentId: string | null;
  order: number;
  children?: PermissionNode[];
}

export interface CreateEntityResult {
  entity: { id: string; code: string; name: string; type: PermissionType };
  actions: Array<{ id: string; code: string; name: string }>;
}

/**
 * Handles all permission operations - tree, hierarchy, CRUD
 */
@Injectable()
export class PermissionServiceV2 {
  private readonly logger = new Logger(PermissionServiceV2.name);

  constructor(
    private readonly permissionRepository: PermissionRepositoryV2,
    @Inject(forwardRef(() => OrganizationRepositoryV2))
    private readonly organizationRepository: OrganizationRepositoryV2,
  ) {}

  private toNode(doc: PermissionDocumentV2): PermissionNode {
    return {
      _id: (doc._id as Types.ObjectId).toString(),
      code: doc.code,
      name: doc.name,
      type: doc.type,
      parentId: doc.parentId ? (doc.parentId as Types.ObjectId).toString() : null,
      order: doc.order ?? 0,
    };
  }

  private toNodeDto(node: PermissionNode): PermissionDtoV2 {
    const dto: PermissionDtoV2 = {
      id: node._id,
      code: node.code,
      name: node.name,
      type: node.type,
      parentId: node.parentId,
      order: node.order,
    };
    if (node.children?.length) {
      dto.children = node.children.map((c) => this.toNodeDto(c));
    }
    return dto;
  }

  /**
   * Build tree from flat array
   */
  buildTree(flat: PermissionNode[]): PermissionNode[] {
    const byId = new Map<string, PermissionNode>();
    const roots: PermissionNode[] = [];

    flat.forEach((n) => byId.set(n._id, { ...n, children: [] }));

    byId.forEach((n) => {
      if (n.parentId && byId.has(n.parentId)) {
        byId.get(n.parentId)!.children!.push(n);
      } else {
        roots.push(n);
      }
    });

    const sortRec = (nodes: PermissionNode[]): void => {
      nodes.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      nodes.forEach((ch) => ch.children && sortRec(ch.children));
    };
    sortRec(roots);

    return roots;
  }

  /**
   * Get all ancestor IDs for given node IDs (walk parentId up to root).
   */
  private getAncestorIds(flat: PermissionNode[], nodeIds: string[]): Set<string> {
    const byId = new Map<string, PermissionNode>();
    flat.forEach((n) => byId.set(n._id, n));
    const result = new Set<string>();
    for (const id of nodeIds) {
      let current: PermissionNode | undefined = byId.get(id);
      while (current?.parentId) {
        result.add(current.parentId);
        current = byId.get(current.parentId);
      }
    }
    return result;
  }

  /**
   * Get all ACTION type descendants from given node IDs
   */
  getDescendantActionIds(flat: PermissionNode[], nodeIds: string[]): string[] {
    const byId = new Map<string, PermissionNode>();
    flat.forEach((n) => byId.set(n._id, n));

    const start: PermissionNode[] = [];
    for (const id of nodeIds) {
      const node = byId.get(id);
      if (node) start.push(node);
    }

    // Build children map
    const childrenMap = new Map<string, PermissionNode[]>();
    flat.forEach((n) => {
      const key = n.parentId || 'root';
      if (!childrenMap.has(key)) childrenMap.set(key, []);
      childrenMap.get(key)!.push(n);
    });

    // DFS to collect action IDs
    const actionIds: string[] = [];
    const stack = [...start];
    const visited = new Set<string>();

    while (stack.length) {
      const node = stack.pop()!;
      if (visited.has(node._id)) continue;
      visited.add(node._id);

      if (node.type === PermissionType.ACTION) {
        actionIds.push(node._id);
      }

      const kids = childrenMap.get(node._id) || [];
      kids.forEach((k) => stack.push(k));
    }

    return actionIds;
  }

  /**
   * Get ALL descendant IDs (MODULE, SUBMODULE, ACTION) from given node IDs.
   * Unlike getDescendantActionIds, this includes intermediate nodes (e.g. SUBMODULEs).
   */
  private getAllDescendantIds(flat: PermissionNode[], nodeIds: string[]): string[] {
    const byId = new Map<string, PermissionNode>();
    flat.forEach((n) => byId.set(n._id, n));

    const start: PermissionNode[] = [];
    for (const id of nodeIds) {
      const node = byId.get(id);
      if (node) start.push(node);
    }

    const childrenMap = new Map<string, PermissionNode[]>();
    flat.forEach((n) => {
      const key = n.parentId || 'root';
      if (!childrenMap.has(key)) childrenMap.set(key, []);
      childrenMap.get(key)!.push(n);
    });

    const descendantIds: string[] = [];
    const stack = [...start];
    const visited = new Set<string>();

    while (stack.length) {
      const node = stack.pop()!;
      if (visited.has(node._id)) continue;
      visited.add(node._id);

      descendantIds.push(node._id);

      const kids = childrenMap.get(node._id) || [];
      kids.forEach((k) => stack.push(k));
    }

    return descendantIds;
  }

  /**
   * Get full permission tree
   * @param modulesOnly - if true, excludes ACTION nodes (returns only ROOT, MODULE, SUBMODULE)
   */
  async getTree(modulesOnly = false): Promise<{ tree: PermissionDtoV2[]; totalCount: number }> {
    const docs = await this.permissionRepository.findAllFlat();
    const flat = docs.map((d) => this.toNode(d));

    const filtered = modulesOnly ? flat.filter((n) => n.type !== PermissionType.ACTION) : flat;

    // Debug: log WORKFLOW-related nodes
    const workflowModule = flat.find((n) => n.code === 'WORKFLOW');
    if (workflowModule) {
      const workflowChildren = flat.filter((n) => n.parentId === workflowModule._id);
      this.logger.debug(
        `[getTree] WORKFLOW module: id=${workflowModule._id}, children count=${workflowChildren.length}`,
      );
      for (const child of workflowChildren) {
        this.logger.debug(
          `[getTree] WORKFLOW child: id=${child._id}, code=${child.code}, type=${child.type}, parentId=${child.parentId}`,
        );
      }
    } else {
      this.logger.warn('[getTree] WORKFLOW module not found in permissions');
    }

    const tree = this.buildTree(filtered);

    return {
      tree: tree.map((n) => this.toNodeDto(n)),
      totalCount: flat.length,
    };
  }

  /**
   * Get permission tree scoped to an organization's assigned permissions.
   */
  async getTreeForOrganization(
    organizationId: string,
    modulesOnly: boolean,
  ): Promise<{ tree: PermissionDtoV2[]; totalCount: number }> {
    const orgPermissionIds =
      await this.organizationRepository.getOrganizationPermissionIds(organizationId);

    this.logger.debug(
      `[getTreeForOrganization] orgId=${organizationId}, orgPermissionIds count=${orgPermissionIds.length}`,
    );

    if (!orgPermissionIds.length) {
      this.logger.warn(
        `[getTreeForOrganization] No org permissions found for org=${organizationId}`,
      );
      return { tree: [], totalCount: 0 };
    }

    const docs = await this.permissionRepository.findAllFlat();
    const flat = docs.map((d) => this.toNode(d));

    const ancestorIds = this.getAncestorIds(flat, orgPermissionIds);
    const allDescendantIds = this.getAllDescendantIds(flat, orgPermissionIds);
    const allowedIds = new Set<string>([...orgPermissionIds, ...ancestorIds, ...allDescendantIds]);

    // Debug: log WORKFLOW-related nodes
    const workflowNodes = flat.filter(
      (n) => n.code === 'WORKFLOW' || n.parentId === flat.find((m) => m.code === 'WORKFLOW')?._id,
    );
    for (const wn of workflowNodes) {
      const inOrg = orgPermissionIds.includes(wn._id);
      const inAncestors = ancestorIds.has(wn._id);
      const inDescendants = allDescendantIds.includes(wn._id);
      const inAllowed = allowedIds.has(wn._id);
      this.logger.debug(
        `[getTreeForOrganization] WORKFLOW node: id=${wn._id}, code=${wn.code}, type=${wn.type}, ` +
          `parentId=${wn.parentId}, inOrgPerms=${inOrg}, inAncestors=${inAncestors}, ` +
          `inDescendants=${inDescendants}, inAllowed=${inAllowed}`,
      );
    }

    let filtered = flat.filter((n) => allowedIds.has(n._id));
    if (modulesOnly) {
      filtered = filtered.filter((n) => n.type !== PermissionType.ACTION);
    }

    this.logger.debug(
      `[getTreeForOrganization] Total flat=${flat.length}, allowed=${allowedIds.size}, filtered=${filtered.length}`,
    );

    const tree = this.buildTree(filtered);
    return {
      tree: tree.map((n) => this.toNodeDto(n)),
      totalCount: filtered.length,
    };
  }

  /**
   * Get flat list, optionally filtered by type and/or parentId
   */
  async getFlatList(type?: PermissionType, parentId?: string): Promise<PermissionDtoV2[]> {
    let docs: PermissionDocumentV2[];

    if (type || parentId) {
      docs = await this.permissionRepository.findWithFilters({
        type,
        parentId,
      });
    } else {
      docs = await this.permissionRepository.findAllFlat();
    }

    return docs.map((d) => ({
      id: (d._id as Types.ObjectId).toString(),
      code: d.code,
      name: d.name,
      type: d.type,
      parentId: d.parentId ? (d.parentId as Types.ObjectId).toString() : null,
      order: d.order ?? 0,
    }));
  }

  /**
   * Get module hierarchy for sidebar
   */
  async getModuleHierarchy(): Promise<ModuleHierarchyDtoV2[]> {
    const modules = await this.permissionRepository.findModules();

    return Promise.all(
      modules.map(async (module) => {
        const submodules = await this.permissionRepository.findSubmodulesForModule(
          (module._id as Types.ObjectId).toString(),
        );
        return {
          id: (module._id as Types.ObjectId).toString(),
          code: module.code,
          name: module.name,
          order: module.order ?? 0,
          submodules: submodules.map((sm) => ({
            id: (sm._id as Types.ObjectId).toString(),
            code: sm.code,
            name: sm.name,
            order: sm.order ?? 0,
          })),
        };
      }),
    );
  }

  /**
   * Get children of a permission
   */
  async getChildren(parentId: string): Promise<PermissionDtoV2[]> {
    const children = await this.permissionRepository.findChildren(parentId);
    return children.map((c) => ({
      id: (c._id as Types.ObjectId).toString(),
      code: c.code,
      name: c.name,
      type: c.type,
      parentId: c.parentId ? (c.parentId as Types.ObjectId).toString() : null,
      order: c.order ?? 0,
    }));
  }

  /**
   * Resolve permission IDs to action IDs (expanding modules/submodules)
   */
  async resolveDescendantActionIds(permissionIds: string[]): Promise<Types.ObjectId[]> {
    if (!permissionIds.length) return [];
    const docs = await this.permissionRepository.findAllFlat();
    const flat = docs.map((d) => this.toNode(d));
    const actionIdStrings = this.getDescendantActionIds(flat, permissionIds);
    return this.permissionRepository.filterActionIds(actionIdStrings);
  }

  /**
   * Get all action permissions
   */
  async getAllActions(): Promise<PermissionDtoV2[]> {
    const actions = await this.permissionRepository.findAllActions();
    return actions.map((a) => ({
      id: (a._id as Types.ObjectId).toString(),
      code: a.code,
      name: a.name,
      type: a.type,
      parentId: a.parentId ? (a.parentId as Types.ObjectId).toString() : null,
      order: a.order ?? 0,
    }));
  }

  // ==================== WRITE OPERATIONS ====================

  /**
   * Normalize a name to a code (uppercase, underscores)
   */
  private normalizeCode(name: string): string {
    return name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
  }

  /**
   * Create a new entity (module/submodule/action) with optional default actions
   */
  async createEntity(
    name: string,
    parentId: string | null | undefined,
    entityType: PermissionType,
    createDefaultActions = true,
  ): Promise<CreateEntityResult> {
    const normalizedName = name.trim();
    if (!normalizedName) {
      throw new BadRequestException('Name is required');
    }

    // Validate parent exists if provided
    if (parentId) {
      const parent = await this.permissionRepository.findById(parentId);
      if (!parent) {
        throw new NotFoundException('Parent permission not found');
      }

      // Validate hierarchy rules
      if (entityType === PermissionType.ROOT) {
        throw new BadRequestException('Root cannot have a parent (must be top level)');
      }
      if (entityType === PermissionType.MODULE && parent.type !== PermissionType.ROOT) {
        throw new BadRequestException('Modules must be children of root');
      }
      if (entityType === PermissionType.SUBMODULE && parent.type !== PermissionType.MODULE) {
        throw new BadRequestException('Submodules must be children of modules');
      }
      if (
        entityType === PermissionType.ACTION &&
        parent.type !== PermissionType.MODULE &&
        parent.type !== PermissionType.SUBMODULE
      ) {
        throw new BadRequestException('Actions must be children of modules or submodules');
      }
    } else if (entityType !== PermissionType.ROOT) {
      throw new BadRequestException('Only root can be top level (no parent)');
    }

    // Generate code
    const code = this.normalizeCode(normalizedName);

    // Check if code already exists with same parent and type (compound uniqueness)
    const existing = await this.permissionRepository.findByCodeParentAndType(
      code,
      parentId || null,
      entityType,
    );
    if (existing) {
      throw new BadRequestException(`${entityType} with name "${normalizedName}" already exists`);
    }

    // Get next order
    const order = await this.permissionRepository.getNextOrder(parentId || null, entityType);

    // Create the entity
    const created = await this.permissionRepository.createPermission({
      code,
      name: normalizedName,
      type: entityType,
      parentId: parentId || null,
      order,
    });

    const entityId = (created._id as Types.ObjectId).toString();
    const actions: Array<{ id: string; code: string; name: string }> = [];

    // Create default View/Edit actions for MODULE and SUBMODULE
    if (createDefaultActions && entityType !== PermissionType.ACTION) {
      // Create View action
      const viewCode = `${code}_VIEW`;
      const viewOrder = await this.permissionRepository.getNextOrder(
        entityId,
        PermissionType.ACTION,
      );
      const viewAction = await this.permissionRepository.createPermission({
        code: viewCode,
        name: 'View',
        type: PermissionType.ACTION,
        parentId: entityId,
        order: viewOrder,
      });
      actions.push({
        id: (viewAction._id as Types.ObjectId).toString(),
        code: viewCode,
        name: 'View',
      });

      // Create Manage (View & Edit) action
      const manageCode = `${code}_MANAGE`;
      const manageOrder = await this.permissionRepository.getNextOrder(
        entityId,
        PermissionType.ACTION,
      );
      const manageAction = await this.permissionRepository.createPermission({
        code: manageCode,
        name: 'View & Edit',
        type: PermissionType.ACTION,
        parentId: entityId,
        order: manageOrder,
      });
      actions.push({
        id: (manageAction._id as Types.ObjectId).toString(),
        code: manageCode,
        name: 'View & Edit',
      });
    }

    return {
      entity: {
        id: entityId,
        code,
        name: normalizedName,
        type: entityType,
      },
      actions,
    };
  }

  /**
   * Update a permission's name
   */
  async updatePermission(id: string, name: string): Promise<PermissionDtoV2> {
    const existing = await this.permissionRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('Permission not found');
    }

    const normalizedName = name.trim();
    if (!normalizedName) {
      throw new BadRequestException('Name is required');
    }

    const updated = await this.permissionRepository.updatePermission(id, {
      name: normalizedName,
    });
    if (!updated) {
      throw new NotFoundException('Permission not found after update');
    }

    return {
      id: (updated._id as Types.ObjectId).toString(),
      code: updated.code,
      name: updated.name,
      type: updated.type,
      parentId: updated.parentId ? (updated.parentId as Types.ObjectId).toString() : null,
      order: updated.order ?? 0,
    };
  }

  /**
   * Delete a permission and all its descendants
   */
  async deletePermission(id: string): Promise<{ deleted: boolean; count: number }> {
    const existing = await this.permissionRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('Permission not found');
    }

    // Get all descendants
    const descendantIds = await this.permissionRepository.getDescendantIds(id);
    const allIds = [id, ...descendantIds];

    // Delete all
    const deletedCount = await this.permissionRepository.deleteManyByIds(allIds);

    return {
      deleted: deletedCount > 0,
      count: deletedCount,
    };
  }
}
