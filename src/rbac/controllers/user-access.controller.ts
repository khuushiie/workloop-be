import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { UserAccessService } from "../services/user-access.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { PermissionGuard } from "../guards/permission.guard";
import { RequirePermission } from "../decorators/require-permission.decorator";

@Controller("user-access")
export class UserAccessController {
  constructor(private readonly userAccessService: UserAccessService) {}

  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ACCESS_RIGHTS_VIEW")
  @Get("users")
  async listAssignableUsers(
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.userAccessService.listUsers(page, limit);
  }

  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ACCESS_RIGHTS_VIEW")
  @Get(":userId/role")
  async getUserRole(@Param("userId") userId: string) {
    return this.userAccessService.getUserRole(userId);
  }

  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  @Post(":userId/role")
  async setUserRole(
    @Param("userId") userId: string,
    @Body() body: { roleId: string },
  ) {
    if (!body?.roleId) {
      throw new BadRequestException("roleId required");
    }
    return this.userAccessService.assignRole(userId, body.roleId);
  }

  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  @Delete(":userId/role")
  async clearUserRole(@Param("userId") userId: string) {
    return this.userAccessService.removeRole(userId);
  }

  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ACCESS_RIGHTS_VIEW")
  @Get(":userId/overrides")
  async getOverrides(@Param("userId") userId: string) {
    return this.userAccessService.getOverrides(userId);
  }

  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  @Post(":userId/overrides")
  async setOverrides(
    @Param("userId") userId: string,
    @Body() body: { add?: string[]; remove?: string[] },
  ) {
    return this.userAccessService.setOverrides(
      userId,
      body.add || [],
      body.remove || [],
    );
  }

  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ACCESS_RIGHTS_MANAGE")
  @Delete(":userId/overrides")
  async clearOverrides(@Param("userId") userId: string) {
    return this.userAccessService.clearOverrides(userId);
  }

  @UseGuards(JwtAuthGuard, PermissionGuard)
  @Get(":userId/effective-permissions")
  async effectivePermissions(@Param("userId") userId: string, @Req() req: any) {
    const canAccess = await this.userAccessService.canAccessUserPermissions(
      req.user,
      userId,
    );
    if (!canAccess) {
      throw new ForbiddenException("Forbidden");
    }
    return this.userAccessService.getEffectivePermissions(userId);
  }

  @UseGuards(JwtAuthGuard, PermissionGuard)
  @Get(":userId/check/:code")
  async check(
    @Param("userId") userId: string,
    @Param("code") code: string,
    @Req() req: any,
  ) {
    const canAccess = await this.userAccessService.canAccessUserPermissions(
      req.user,
      userId,
    );
    if (!canAccess) {
      throw new ForbiddenException("Forbidden");
    }
    return this.userAccessService.checkPermission(userId, code);
  }
}
