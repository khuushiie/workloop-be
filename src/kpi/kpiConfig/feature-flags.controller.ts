import {
  Controller,
  Get,
  Put,
  Delete,
  Param,
  NotFoundException,
  UseGuards,
  Query,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  FeatureFlag,
  FeatureFlagDocument,
} from "../schemas/feature-flag.schema";
import { JwtAuthGuard } from "../../auth/guards/jwt-auth.guard";
import { PermissionGuard } from "../../rbac/guards/permission.guard";
import { RequirePermission } from "../../rbac/decorators/require-permission.decorator";

@Controller("config/flags")
export class FeatureFlagsController {
  constructor(
    @InjectModel(FeatureFlag.name)
    private readonly flags: Model<FeatureFlagDocument>,
  ) {}

  @Get()
  async getAll(
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    const shouldPaginate =
      page !== undefined || limit !== undefined || search !== undefined;
    const pageNumber = Math.max(1, parseInt(page || "1", 10) || 1);
    const limitNumber = Math.max(
      1,
      Math.min(100, parseInt(limit || "10", 10) || 10),
    );
    const filter: Record<string, any> = {};

    if (search && search.trim()) {
      const regex = new RegExp(search.trim(), "i");
      filter.$or = [{ key: regex }, { name: regex }, { description: regex }];
    }

    let query = this.flags.find(filter).sort({ key: 1 });
    if (shouldPaginate) {
      query = query.skip((pageNumber - 1) * limitNumber).limit(limitNumber);
    }

    const [list, total] = await Promise.all([
      query.lean(),
      this.flags.countDocuments(filter),
    ]);

    const mapped = list.map((f) => ({
      key: f.key,
      name: f.name,
      enabled: f.enabled,
      description: f.description,
    }));

    if (shouldPaginate) {
      return {
        data: mapped,
        pagination: {
          page: pageNumber,
          limit: limitNumber,
          total,
          totalPages: Math.ceil(total / limitNumber) || 1,
        },
      };
    }

    return mapped;
  }

  @Get(":key")
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ADMIN_CONFIG_FEATURE_FLAGS_MANAGE")
  async getByKey(@Param("key") key: string) {
    const flag = await this.flags.findOne({ key }).lean();
    if (!flag) {
      throw new NotFoundException(`Feature flag '${key}' not found`);
    }
    return {
      key: flag.key,
      name: flag.name,
      enabled: flag.enabled,
      description: flag.description,
    };
  }

  @Delete(":key")
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ADMIN_CONFIG_FEATURE_FLAGS_MANAGE")
  async delete(@Param("key") key: string) {
    const result = await this.flags.deleteOne({ key }).exec();
    if (result.deletedCount === 0) {
      throw new NotFoundException(`Feature flag '${key}' not found`);
    }
    return { message: `Feature flag '${key}' deleted successfully` };
  }

  @Put(":key/toggle")
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ADMIN_CONFIG_FEATURE_FLAGS_MANAGE")
  async toggle(@Param("key") key: string) {
    const featureFlag = await this.flags.findOne({ key }).exec();
    if (!featureFlag) {
      throw new NotFoundException(`Feature flag '${key}' not found`);
    }

    featureFlag.enabled = !featureFlag.enabled;
    await featureFlag.save();

    return {
      key: featureFlag.key,
      name: featureFlag.name,
      enabled: featureFlag.enabled,
      description: featureFlag.description,
      message: `Feature flag '${key}' toggled to ${featureFlag.enabled ? "enabled" : "disabled"}`,
    };
  }
}
