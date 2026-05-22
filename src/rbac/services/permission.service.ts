import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Permission, PermissionDocument } from "../schemas/permission.schema";
import { UserPermissionSetService } from "./user-permission-set.service";

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

interface CacheEntry {
  expiresAt: number;
  set: Set<string>;
}

@Injectable()
export class PermissionService {
  private cache = new Map<string, CacheEntry>();

  constructor(
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
    private readonly upsService: UserPermissionSetService,
  ) {}

  async getEffectiveSet(userId: string): Promise<Set<string>> {
    const now = Date.now();
    const key = `eff:${userId}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > now) return cached.set;

    const ids = await this.upsService.getEffectivePermissionIds(userId);
    const s = new Set(ids.map(String));
    this.cache.set(key, { set: s, expiresAt: now + CACHE_TTL_MS });
    return s;
  }

  invalidate(userId: string): void {
    this.cache.delete(`eff:${userId}`);
  }

  private async resolvePermissionIds(
    permissionCodes: string[],
  ): Promise<string[]> {
    if (!permissionCodes.length) {
      return [];
    }
    const permissions = await this.permissionModel
      .find({ code: { $in: permissionCodes }, type: "ACTION" })
      .select({ _id: 1 })
      .lean();
    return permissions.map((perm) => String(perm._id));
  }

  async hasAnyPermission(
    userId: string,
    permissionCodes: string[],
  ): Promise<boolean> {
    if (!userId) return false;
    const permissionIds = await this.resolvePermissionIds(permissionCodes);
    if (!permissionIds.length) return false;
    const set = await this.getEffectiveSet(userId);
    return permissionIds.some((id) => set.has(id));
  }

  async hasPermission(
    userId: string,
    permissionCode: string,
  ): Promise<boolean> {
    return this.hasAnyPermission(userId, [permissionCode]);
  }

  async userHasPermissions(
    user: any,
    permissionCodes: string[],
  ): Promise<boolean> {
    if (user?.isSuperAdmin) return true;
    const userId = user?.id || user?._id || user?.sub;
    return this.hasAnyPermission(userId, permissionCodes);
  }
}
