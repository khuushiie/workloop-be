import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Role, RoleDocument } from "../schemas/role.schema";
import { PermissionTreeService } from "./permission-tree.service";
import { RoleSyncService } from "./role-sync.service";
import { User, UserDocument } from "../../users/schemas/user.schema";

@Injectable()
export class RoleService {
  constructor(
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly treeService: PermissionTreeService,
    private readonly roleSync: RoleSyncService,
  ) {}

  private sanitizeRole(role: any) {
    if (!role) return role;
    const { permissionIds, ...rest } = role;
    return {
      ...rest,
      permissionCodes: Array.isArray(role.permissionCodes)
        ? role.permissionCodes
        : [],
    };
  }

  async list(
    createdBy?: string,
    options?: {
      activeOnly?: boolean;
      page?: number;
      limit?: number;
      search?: string;
    },
  ): Promise<{
    items: any[];
    total: number;
    page?: number;
    limit?: number;
    totalPages?: number;
    summary: { total: number; active: number; inactive: number };
  }> {
    const activeOnly = options?.activeOnly ?? true;
    const searchTerm =
      typeof options?.search === "string" && options.search.trim()
        ? options.search.trim()
        : undefined;

    const createdByFilter = createdBy
      ? { $or: [{ createdBy }, { createdBy: { $exists: false } }] }
      : {};

    const baseFilter: any = {
      ...createdByFilter,
      ...(activeOnly ? { active: true } : {}),
    };

    const listFilter: any = searchTerm
      ? {
          ...baseFilter,
          name: { $regex: searchTerm, $options: "i" },
        }
      : baseFilter;

    const summaryFilter: any = searchTerm
      ? {
          ...createdByFilter,
          name: { $regex: searchTerm, $options: "i" },
        }
      : createdByFilter;

    const usePagination =
      options?.page !== undefined || options?.limit !== undefined;

    let page: number | undefined;
    let limit: number | undefined;
    let query = this.roleModel.find(listFilter).sort({ createdAt: -1 });

    if (usePagination) {
      page = Math.max(1, options?.page ?? 1);
      limit = Math.max(1, Math.min(options?.limit ?? 10, 200));
      query = query.skip((page - 1) * limit).limit(limit);
    }

    const [rawItems, total, summaryTotal, activeCount] = await Promise.all([
      query.lean(),
      this.roleModel.countDocuments(listFilter),
      this.roleModel.countDocuments(summaryFilter),
      this.roleModel.countDocuments({ ...summaryFilter, active: true }),
    ]);

    const items = rawItems.map((r: any) => this.sanitizeRole(r));

    const result: any = {
      items,
      total,
      summary: {
        total: summaryTotal,
        active: activeCount,
        inactive: Math.max(0, summaryTotal - activeCount),
      },
    };

    // Only include pagination fields if pagination was used
    if (usePagination && page !== undefined && limit !== undefined) {
      result.page = page;
      result.limit = limit;
      result.totalPages = Math.max(1, Math.ceil(total / limit));
    }

    return result;
  }

  async getById(roleId: string): Promise<any> {
    const r: any = await this.roleModel.findById(roleId).lean();
    if (!r) return r;
    return this.sanitizeRole(r);
  }

  async create(payload: {
    name: string;
    type?: "Admin" | "HR" | "Employee" | "Manager";
    description?: string;
    nodeIdsOrCodes?: string[];
    createdBy?: string;
    active?: boolean;
  }): Promise<any> {
    const flat = await this.treeService.loadAllFlat();
    const actionCodes = payload.nodeIdsOrCodes?.length
      ? this.treeService.getDescendantActionCodes(flat, payload.nodeIdsOrCodes)
      : [];
    const createDoc: any = {
      name: payload.name,
      type: payload.type,
      description: payload.description,
      permissionCodes: actionCodes,
    };
    if (typeof payload.active === "boolean") createDoc.active = payload.active;
    if (payload.createdBy) createDoc.createdBy = payload.createdBy;
    const role = await this.roleModel.create(createDoc);
    return this.sanitizeRole(role.toObject());
  }

  async update(
    roleId: string,
    payload: {
      name?: string;
      description?: string;
      type?: "Admin" | "HR" | "Employee" | "Manager";
      active?: boolean;
      nodeIdsOrCodes?: string[];
    },
  ): Promise<any> {
    const role = await this.roleModel.findById(roleId).lean();
    if (!role) {
      throw new NotFoundException("Role not found");
    }

    const updatePayload: any = {};

    if (typeof payload.name === "string") {
      updatePayload.name = payload.name.trim();
    }
    if (typeof payload.description === "string") {
      updatePayload.description = payload.description;
    }
    if (payload.type) {
      updatePayload.type = payload.type;
    }
    if (typeof payload.active === "boolean") {
      updatePayload.active = payload.active;
    }

    let shouldSync = false;
    if (payload.nodeIdsOrCodes) {
      const flat = await this.treeService.loadAllFlat();
      const actionCodes = this.treeService.getDescendantActionCodes(
        flat,
        payload.nodeIdsOrCodes,
      );
      updatePayload.permissionIds = [];
      updatePayload.permissionCodes = actionCodes;
      shouldSync = true;
    }

    const updated = await this.roleModel
      .findByIdAndUpdate(
        roleId,
        { $set: updatePayload },
        { new: true, lean: true },
      )
      .lean();

    if (shouldSync) {
      await this.roleSync.syncUsersForRole(roleId);
    }

    return this.sanitizeRole(updated);
  }

  async deleteRole(roleId: string): Promise<{
    roleId: string;
    deleted: boolean;
  }> {
    const role = await this.roleModel.findById(roleId).lean();
    if (!role) {
      throw new NotFoundException("Role not found");
    }

    const assignedUsers = await this.userModel
      .find({ roleId: role._id })
      .select({
        _id: 1,
        name: 1,
        email: 1,
        workEmail: 1,
        username: 1,
        firstName: 1,
        lastName: 1,
      })
      .limit(5)
      .lean();

    const assignedUserCount = await this.userModel
      .countDocuments({ roleId: role._id })
      .exec();

    if (assignedUserCount > 0) {
      const userNames = assignedUsers.map((u: any) => {
        return (
          u.name ||
          [u.firstName, u.lastName].filter(Boolean).join(" ") ||
          u.username ||
          u.workEmail
        );
      });

      let errorMessage: string;
      if (assignedUserCount <= 2) {
        errorMessage = `Can't delete the role as it is assigned to ${userNames.join(", ")}`;
      } else {
        const remainingCount = assignedUserCount - 1;
        errorMessage = `Can't delete the role as it is assigned to ${userNames.slice(0, 1).join(", ")} and ${remainingCount} other${remainingCount > 1 ? "s" : ""}`;
      }
      throw new BadRequestException(errorMessage);
    }

    await this.roleModel.deleteOne({ _id: role._id });

    return {
      roleId: String(role._id),
      deleted: true,
    };
  }
}
