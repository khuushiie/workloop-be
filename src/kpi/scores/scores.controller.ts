import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
  Request,
  BadRequestException,
  Param,
} from "@nestjs/common";
import { CapabilitiesGuard } from "../security/capabilities.guard";
import { JwtAuthGuard } from "../../auth/guards/jwt-auth.guard";
import { KpiScoresService } from "./scores.service";
import { Capabilities } from "../security/capabilities.decorator";
import { PermissionGuard } from "../../rbac/guards/permission.guard";
import { RequirePermission } from "../../rbac/decorators/require-permission.decorator";
import { PermissionService } from "../../rbac/services/permission.service";

@Controller("scores")
@UseGuards(JwtAuthGuard, PermissionGuard, CapabilitiesGuard)
@RequirePermission(["KPI_SCORES_VIEW", "MY_PERFORMANCE_VIEW"])
export class KpiScoresController {
  constructor(
    private readonly service: KpiScoresService,
    private readonly permissionService: PermissionService,
  ) {}

  @Post()
  @RequirePermission("KPI_SCORES_MANAGE")
  create(@Body() dto: any) {
    return this.service.create(dto);
  }

  @Post("/bulk")
  @RequirePermission("KPI_SCORES_MANAGE")
  bulk(@Body() body: any[]) {
    return this.service.bulk(body);
  }

  @Get()
  async list(@Query() q: any, @Request() req) {
    const currentUserId = req.user.sub;

    // Check if user has permission to view all scores
    const canViewAll = await this.permissionService.userHasPermissions(
      req.user,
      ["KPI_SCORES_VIEW"],
    );

    // If user is not privileged, they can only view their own scores
    if (!canViewAll) {
      q.userId = currentUserId;
    }

    return this.service.list(q);
  }

  // New endpoint for getting user scores for a specific period
  @Get("user/:userId/period")
  async getUserScoresForPeriod(
    @Param("userId") userId: string,
    @Query("periodType") periodType: string,
    @Query("startDate") startDate: string,
    @Query("endDate") endDate: string,
    @Request() req,
  ) {
    const currentUserId = req.user.sub;

    // Check if user has permission to view all scores
    const canViewAll = await this.permissionService.userHasPermissions(
      req.user,
      ["KPI_SCORES_VIEW"],
    );

    // Allow access for users with KPI_SCORES_VIEW permission or users viewing their own scores
    if (!canViewAll && currentUserId !== userId) {
      throw new BadRequestException(
        "Access denied. You can only view your own scores or have KPI management access to view other scores.",
      );
    }

    if (!periodType || !startDate || !endDate) {
      throw new BadRequestException(
        "periodType, startDate, and endDate are required",
      );
    }

    return this.service.getUserScoresForPeriod(
      userId,
      periodType,
      new Date(startDate),
      new Date(endDate),
    );
  }
}
