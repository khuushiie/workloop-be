import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Permission, PermissionDocument } from "../schemas/permission.schema";

export interface PermissionNode {
  _id: string;
  code: string;
  name: string;
  type: "MODULE" | "SUBMODULE" | "ACTION";
  parentId: string | null;
  order: number;
  children?: PermissionNode[];
}

@Injectable()
export class PermissionTreeService {
  constructor(
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
  ) {}

  async loadAllFlat(): Promise<PermissionNode[]> {
    const docs = await this.permissionModel
      .find()
      .sort({ parentId: 1, order: 1 })
      .lean();
    return docs.map((d: any) => ({
      _id: String(d._id),
      code: d.code,
      name: d.name,
      type: d.type,
      parentId: d.parentId ? String(d.parentId) : null,
      order: d.order ?? 0,
    }));
  }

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
    const sortRec = (nodes: PermissionNode[]) => {
      nodes.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      nodes.forEach((ch) => ch.children && sortRec(ch.children));
    };
    sortRec(roots);
    return roots;
  }

  getDescendantActionIds(
    flat: PermissionNode[],
    nodeIdsOrCodes: string[],
  ): string[] {
    const byId = new Map<string, PermissionNode>();
    const byCode = new Map<string, PermissionNode>();
    flat.forEach((n) => {
      byId.set(n._id, n);
      byCode.set(n.code, n);
    });
    const start: PermissionNode[] = [];
    for (const v of nodeIdsOrCodes) {
      const node = byId.get(v) || byCode.get(v);
      if (node) start.push(node);
    }
    const actions = new Set<string>();
    const childrenMap = new Map<string, PermissionNode[]>();
    flat.forEach((n) => {
      if (!childrenMap.has(n.parentId || "root"))
        childrenMap.set(n.parentId || "root", []);
      childrenMap.get(n.parentId || "root")!.push(n);
    });
    const stack = [...start];
    const visited = new Set<string>();
    while (stack.length) {
      const node = stack.pop()!;
      if (visited.has(node._id)) {
        console.warn(
          `Circular reference detected in permission tree at node: ${node.code} (${node._id})`,
        );
        continue; // Skip already visited nodes to prevent infinite loop
      }
      visited.add(node._id);
      if (node.type === "ACTION") actions.add(node._id);
      const kids = childrenMap.get(node._id) || [];
      kids.forEach((k) => stack.push(k));
    }
    return Array.from(actions);
  }

  /**
   * Get all descendant IDs (modules, submodules, and actions) for given node IDs or codes
   */
  getAllDescendantIds(
    flat: PermissionNode[],
    nodeIdsOrCodes: string[],
  ): string[] {
    const byId = new Map<string, PermissionNode>();
    const byCode = new Map<string, PermissionNode>();
    flat.forEach((n) => {
      byId.set(n._id, n);
      byCode.set(n.code, n);
    });
    const start: PermissionNode[] = [];
    for (const v of nodeIdsOrCodes) {
      const node = byId.get(v) || byCode.get(v);
      if (node) start.push(node);
    }
    const allDescendants = new Set<string>();
    const childrenMap = new Map<string, PermissionNode[]>();
    flat.forEach((n) => {
      if (!childrenMap.has(n.parentId || "root"))
        childrenMap.set(n.parentId || "root", []);
      childrenMap.get(n.parentId || "root")!.push(n);
    });
    const stack = [...start];
    const visited = new Set<string>();
    while (stack.length) {
      const node = stack.pop()!;
      if (visited.has(node._id)) {
        console.warn(
          `Circular reference detected in permission tree at node: ${node.code} (${node._id})`,
        );
        continue; // Skip already visited nodes to prevent infinite loop
      }
      visited.add(node._id);
      allDescendants.add(node._id);
      const kids = childrenMap.get(node._id) || [];
      kids.forEach((k) => stack.push(k));
    }
    return Array.from(allDescendants);
  }

  getDescendantActionCodes(
    flat: PermissionNode[],
    nodeIdsOrCodes: string[],
  ): string[] {
    const byId = new Map<string, PermissionNode>();
    const byCode = new Map<string, PermissionNode>();
    flat.forEach((n) => {
      byId.set(n._id, n);
      byCode.set(n.code, n);
    });
    const start: PermissionNode[] = [];
    for (const v of nodeIdsOrCodes) {
      const node = byId.get(v) || byCode.get(v);
      if (node) start.push(node);
    }
    const actionCodes = new Set<string>();
    const childrenMap = new Map<string, PermissionNode[]>();
    flat.forEach((n) => {
      if (!childrenMap.has(n.parentId || "root"))
        childrenMap.set(n.parentId || "root", []);
      childrenMap.get(n.parentId || "root")!.push(n);
    });
    const stack = [...start];
    const visited = new Set<string>();
    while (stack.length) {
      const node = stack.pop()!;
      if (visited.has(node._id)) {
        console.warn(
          `Circular reference detected in permission tree at node: ${node.code} (${node._id})`,
        );
        continue; // Skip already visited nodes to prevent infinite loop
      }
      visited.add(node._id);
      if (node.type === "ACTION") actionCodes.add(node.code);
      const kids = childrenMap.get(node._id) || [];
      kids.forEach((k) => stack.push(k));
    }
    return Array.from(actionCodes);
  }

  async resolveActionIdsByCodes(codes: string[]): Promise<string[]> {
    if (!codes?.length) return [];
    const docs = await this.permissionModel
      .find({ code: { $in: codes }, type: "ACTION" })
      .select({ _id: 1 })
      .lean();
    return docs.map((d: any) => String(d._id));
  }

  async filterActionIds(ids: string[]): Promise<string[]> {
    if (!ids?.length) return [];
    const valid = ids.filter((id) => Types.ObjectId.isValid(id));
    if (!valid.length) return [];
    const docs = await this.permissionModel
      .find({ _id: { $in: valid }, type: "ACTION" })
      .select({ _id: 1 })
      .lean();
    return docs.map((d: any) => String(d._id));
  }
}
