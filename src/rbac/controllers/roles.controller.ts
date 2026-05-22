import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common";
import { Req, Query } from "@nestjs/common";
import { Request } from "express";
import { RoleService } from "../services/role.service";
import { PermissionTreeService } from "../services/permission-tree.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { PermissionGuard } from "../guards/permission.guard";
import { RequirePermission } from "../decorators/require-permission.decorator";

@Controller("roles")
@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission("ACCESS_RIGHTS_VIEW")
export class RolesController {
  constructor(
    private readonly roleService: RoleService,
    private readonly treeService: PermissionTreeService,
  ) {}

  @Get()
  async list(
    @Req() req: Request,
    @Query("active") active?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("search") search?: string,
  ) {
    const raw = (req as any).user;
    const userId = raw?.id || raw?._id || raw?.userId || raw?.sub;
    const activeOnly = active === undefined ? true : active === "true";
    const parsedPage =
      typeof page === "string" && page.trim()
        ? Number.parseInt(page, 10)
        : undefined;
    const parsedLimit =
      typeof limit === "string" && limit.trim()
        ? Number.parseInt(limit, 10)
        : undefined;
    return await this.roleService.list(userId ? String(userId) : undefined, {
      activeOnly,
      page: Number.isNaN(parsedPage as number) ? undefined : parsedPage,
      limit: Number.isNaN(parsedLimit as number) ? undefined : parsedLimit,
      search,
    });
  }

  @Get(":id")
  async get(@Param("id") id: string) {
    return await this.roleService.getById(id);
  }

  @Post("create")
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  async create(
    @Req() req: Request,
    @Body()
    body: {
      name: string;
      type?: "Admin" | "HR" | "Employee" | "Manager";
      description?: string;
      nodeIdsOrCodes?: string[];
      active?: boolean;
    },
  ) {
    if (!body?.name || typeof body.name !== "string") {
      throw new BadRequestException("name is required");
    }
    if (body.nodeIdsOrCodes && !Array.isArray(body.nodeIdsOrCodes)) {
      throw new BadRequestException("nodeIdsOrCodes must be an array");
    }
    const userId = (req as any).user?.id || (req as any).user?._id;
    const payload: any = {
      name: body.name,
      type: body.type,
      description: body.description,
      nodeIdsOrCodes: body.nodeIdsOrCodes || [],
      active: typeof body.active === "boolean" ? body.active : undefined,
    };
    if (userId) payload.createdBy = String(userId);
    return await this.roleService.create(payload);
  }

  @Put(":id")
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  async update(
    @Param("id") id: string,
    @Body()
    body: {
      name?: string;
      description?: string;
      type?: "Admin" | "HR" | "Employee" | "Manager";
      active?: boolean;
      nodeIdsOrCodes?: string[];
    },
  ) {
    if (!id) throw new BadRequestException("id required");
    if (
      body?.nodeIdsOrCodes !== undefined &&
      !Array.isArray(body.nodeIdsOrCodes)
    ) {
      throw new BadRequestException("nodeIdsOrCodes must be an array");
    }

    const updated = await this.roleService.update(id, body);
    return updated;
  }

  @Delete(":id")
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  async deleteRole(@Param("id") id: string) {
    if (!id) throw new BadRequestException("id required");
    return await this.roleService.deleteRole(id);
  }
}
