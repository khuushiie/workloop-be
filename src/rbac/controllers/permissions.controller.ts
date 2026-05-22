import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Permission, PermissionDocument } from "../schemas/permission.schema";
import { PermissionTreeService } from "../services/permission-tree.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { PermissionGuard } from "../guards/permission.guard";
import { RequirePermission } from "../decorators/require-permission.decorator";
import {
  PermissionHierarchyService,
  EntityType,
} from "../services/permission-hierarchy.service";
import { HierarchyValidationService } from "../services/hierarchy-validation.service";
import { CreateCustomPermissionDto } from "../dto/create-custom-permission.dto";

@Controller("permissions")
@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission("ACCESS_RIGHTS_VIEW")
export class PermissionsController {
  constructor(
    private readonly treeService: PermissionTreeService,
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
    private readonly hierarchyService: PermissionHierarchyService,
    private readonly validationService: HierarchyValidationService,
  ) {}

  @Get()
  async getTree() {
    const flat = await this.treeService.loadAllFlat();
    const tree = this.treeService.buildTree(flat);
    return tree;
  }

  @Post("seed")
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  async seed(
    @Body()
    body: {
      nodes: Array<{
        code: string;
        name: string;
        type: "MODULE" | "SUBMODULE" | "ACTION";
        parentCode?: string;
        order?: number;
      }>;
    },
  ) {
    const { nodes } = body || ({} as any);
    if (!nodes?.length) return { inserted: 0 };
    if (!Array.isArray(nodes))
      throw new BadRequestException("nodes must be an array");
    // Build map for parent resolution by code
    const existing = await this.permissionModel.find().lean();
    const byCode = new Map<string, any>();
    existing.forEach((e) => byCode.set(e.code, e));

    let inserted = 0;
    for (const n of nodes) {
      let parentId: any = null;
      if (n.parentCode) {
        const p = byCode.get(n.parentCode);
        parentId = p ? p._id : null;
      }
      const existingPerm = await this.permissionModel
        .findOne({ code: n.code })
        .lean();
      if (parentId && existingPerm) {
        const isCircular =
          await this.hierarchyService.wouldCreateCircularReference(
            String(existingPerm._id),
            String(parentId),
          );
        if (isCircular) {
          throw new BadRequestException(
            `Setting parentId for permission "${n.code}" would create a circular reference in the permission hierarchy`,
          );
        }
      }

      const update = {
        code: n.code,
        name: n.name,
        type: n.type,
        parentId: parentId,
        order: n.order ?? 0,
      } as any;
      const res = await this.permissionModel.updateOne(
        { code: n.code },
        { $set: update },
        { upsert: true },
      );
      if (res.upsertedCount) inserted += 1;
      // Refresh cache for parent resolution
      const saved = await this.permissionModel.findOne({ code: n.code }).lean();
      byCode.set(n.code, saved);
    }
    return { inserted };
  }

  @Post("custom")
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  async createCustom(@Body() body: CreateCustomPermissionDto) {
    let result;
    try {
      result = await this.hierarchyService.ensureHierarchy({
        moduleId: body.moduleId,
        moduleName: body.moduleName,
        submoduleId: body.submoduleId,
        submoduleName: body.submoduleName,
        actionName: body.actionName,
      });
    } catch (error: any) {
      throw new BadRequestException(error?.message || "Invalid input");
    }

    const flat = await this.treeService.loadAllFlat();
    const tree = this.treeService.buildTree(flat);

    return {
      module: result.module,
      submodule: result.submodule,
      action: result.action,
      tree,
    };
  }

  @Patch(":id")
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  async updatePermission(
    @Param("id") id: string,
    @Body() body: { name?: string; order?: number },
  ) {
    return this.hierarchyService.updatePermission(id, body);
  }

  @Post("entity")
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  async createEntity(
    @Body()
    body: {
      name: string;
      parentId?: string;
      entityType: EntityType;
    },
  ) {
    if (
      !body?.entityType ||
      !Object.values(EntityType).includes(body.entityType)
    ) {
      throw new BadRequestException(
        `Entity type must be one of: ${Object.values(EntityType).join(", ")}`,
      );
    }

    return this.hierarchyService.createEntity(
      body.name,
      body.parentId,
      body.entityType,
    );
  }

  @Delete(":id")
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  async deletePermission(@Param("id") id: string) {
    return this.hierarchyService.deletePermission(id);
  }

  @Get("validate-hierarchy")
  @RequirePermission("ACCESS_RIGHTS_VIEW")
  async validateHierarchy() {
    try {
      const result = await this.validationService.validateHierarchy();
      if (result.isValid) {
        return {
          valid: true,
          message:
            "Permission hierarchy is valid - no circular references detected",
        };
      } else {
        return {
          valid: false,
          message: "Circular references detected in permission hierarchy",
          circularReferences: result.circularReferences,
          count: result.circularReferences.length,
        };
      }
    } catch (error: any) {
      return {
        valid: false,
        message: error.message || "Error validating hierarchy",
        error: error.message,
      };
    }
  }

  @Get("detect-circular-references")
  @RequirePermission("ACCESS_RIGHTS_VIEW")
  async detectCircularReferences() {
    const circularRefs =
      await this.validationService.detectCircularReferences();
    return {
      hasCircularReferences: circularRefs.length > 0,
      count: circularRefs.length,
      circularReferences: circularRefs,
    };
  }
}
