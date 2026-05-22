import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  Req,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../auth/guards/jwt-auth.guard";
import { CapabilitiesGuard } from "../security/capabilities.guard";
import { UserDetailsService } from "./user-details.service";
import { PermissionGuard } from "../../rbac/guards/permission.guard";
import { RequirePermission } from "../../rbac/decorators/require-permission.decorator";
import { PermissionService } from "../../rbac/services/permission.service";

@Controller("kpi/user-details")
@UseGuards(JwtAuthGuard, PermissionGuard, CapabilitiesGuard)
@RequirePermission(["KPI_SCORES_VIEW", "MY_PERFORMANCE_VIEW"])
export class UserDetailsController {
  constructor(
    private readonly userDetailsService: UserDetailsService,
    private readonly permissionService: PermissionService,
  ) {}

  @Get(":userId")
  async getUserDetails(@Param("userId") userId: string, @Req() req: any) {
    const currentUserId = req.user.sub;
    const currentUserRole = req.user.role || "";

    // Check if user has permission to view all KPI scores
    const canViewAll = await this.permissionService.userHasPermissions(
      req.user,
      ["KPI_SCORES_VIEW"],
    );

    // Allow access for users with KPI_SCORES_VIEW permission or users viewing their own profile
    if (!canViewAll && currentUserId !== userId) {
      throw new ForbiddenException(
        "You can only view your own profile or have KPI management access to view other profiles",
      );
    }

    const userDetails = await this.userDetailsService.getUserDetails(userId, {
      viewerId: currentUserId,
      viewerRole:
        typeof currentUserRole === "string"
          ? currentUserRole.toLowerCase()
          : undefined,
    });

    if (!userDetails) {
      throw new NotFoundException("User not found");
    }

    return userDetails;
  }

  @Get(":userId/period-achievements")
  async getPeriodAchievements(
    @Param("userId") userId: string,
    @Query("periodType") periodType: "week" | "month" | "year" = "week",
    @Query("periodOffset") periodOffset: string = "0",
    @Req() req: any,
  ) {
    const currentUserId = req.user.sub;

    // Check if user has permission to view all KPI scores
    const canViewAll = await this.permissionService.userHasPermissions(
      req.user,
      ["KPI_SCORES_VIEW"],
    );

    // Allow access for users with KPI_SCORES_VIEW permission or users viewing their own profile
    if (!canViewAll && currentUserId !== userId) {
      throw new ForbiddenException(
        "You can only view your own profile or have KPI management access to view other profiles",
      );
    }

    const offset = parseInt(periodOffset, 10) || 0;
    const achievements = await this.userDetailsService.getPeriodAchievements(
      userId,
      periodType,
      offset,
    );

    return achievements;
  }
}
