import { Injectable, OnModuleInit } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Permission, PermissionDocument } from "../schemas/permission.schema";

/**
 * Cached service for permission hierarchy data
 * Reduces database queries by maintaining an in-memory map
 */
@Injectable()
export class PermissionMapService implements OnModuleInit {
  private permissionMap: Map<
    string,
    {
      id: string;
      code: string;
      name: string;
      type: string;
      parentId: string | null;
      order: number;
    }
  > = new Map();

  private lastRefresh: number = 0;
  private readonly CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

  constructor(
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
  ) {}

  async onModuleInit() {
    await this.refresh();
  }

  /**
   * Refresh the permission map from database
   */
  async refresh(): Promise<void> {
    try {
      const allPerms = await this.permissionModel.find().lean();
      this.permissionMap.clear();

      allPerms.forEach((p: any) => {
        this.permissionMap.set(String(p._id), {
          id: String(p._id),
          code: p.code,
          name: p.name,
          type: p.type,
          parentId: p.parentId ? String(p.parentId) : null,
          order: p.order ?? 0,
        });
      });

      this.lastRefresh = Date.now();
    } catch (error) {
      console.error("Error refreshing permission map:", error);
      throw error;
    }
  }

  /**
   * Get permission map, refreshing if cache is stale
   */
  async getMap(): Promise<
    Map<
      string,
      {
        id: string;
        code: string;
        name: string;
        type: string;
        parentId: string | null;
        order: number;
      }
    >
  > {
    const now = Date.now();
    if (
      now - this.lastRefresh > this.CACHE_TTL_MS ||
      this.permissionMap.size === 0
    ) {
      await this.refresh();
    }
    return this.permissionMap;
  }

  /**
   * Get a single permission by ID
   */
  async getById(id: string): Promise<{
    id: string;
    code: string;
    name: string;
    type: string;
    parentId: string | null;
    order: number;
  } | null> {
    const map = await this.getMap();
    return map.get(id) || null;
  }

  /**
   * Get a single permission by code
   */
  async getByCode(code: string): Promise<{
    id: string;
    code: string;
    name: string;
    type: string;
    parentId: string | null;
    order: number;
  } | null> {
    const map = await this.getMap();
    for (const perm of map.values()) {
      if (perm.code === code) {
        return perm;
      }
    }
    return null;
  }

  /**
   * Invalidate cache (call after permission updates)
   */
  invalidate(): void {
    this.lastRefresh = 0;
  }
}
