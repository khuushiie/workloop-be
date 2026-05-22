/**
 * @deprecated This controller is deprecated. Use SetScoresController for set-based KPI scoring.
 */

import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Query,
  UseGuards,
  Param,
} from "@nestjs/common";
import { CapabilitiesGuard } from "../security/capabilities.guard";
import { JwtAuthGuard } from "../../auth/guards/jwt-auth.guard";
import { Capabilities } from "../security/capabilities.decorator";
import { KpiAssignmentsService } from "./assignments.service";
import { PermissionGuard } from "../../rbac/guards/permission.guard";
import { RequirePermission } from "../../rbac/decorators/require-permission.decorator";

@Controller("assignments")
@UseGuards(JwtAuthGuard, PermissionGuard, CapabilitiesGuard)
@RequirePermission("KPI_ASSIGNMENTS_VIEW")
export class KpiAssignmentsController {
  constructor(private readonly service: KpiAssignmentsService) {}

  @Post()
  @RequirePermission("KPI_ASSIGNMENTS_MANAGE")
  create(@Body() dto: any) {
    return this.service.create(dto);
  }

  @Post("bulk")
  @RequirePermission("KPI_ASSIGNMENTS_MANAGE")
  createBulk(@Body() dto: any[]) {
    return this.service.createBulk(dto);
  }

  @Post("bulk-multi-user")
  @RequirePermission("KPI_ASSIGNMENTS_MANAGE")
  createBulkMultiUser(
    @Body()
    dto: {
      userIds: string[];
      kpiIds: string[];
      assignmentMode: "add" | "replace";
      assignedBy: string;
    },
  ) {
    return this.service.createBulkMultiUser(dto);
  }

  @Patch("remove/:assignmentId")
  @RequirePermission("KPI_ASSIGNMENTS_MANAGE")
  removeAssignment(
    @Param("assignmentId") assignmentId: string,
    @Body() dto: { removedBy: string },
  ) {
    return this.service.removeAssignment(assignmentId, dto.removedBy);
  }

  @Patch("remove-bulk")
  @RequirePermission("KPI_ASSIGNMENTS_MANAGE")
  removeBulkAssignments(
    @Body() dto: { assignmentIds: string[]; removedBy: string },
  ) {
    return this.service.removeBulkAssignments(dto.assignmentIds, dto.removedBy);
  }

  @Patch("user/:userId")
  @RequirePermission("KPI_ASSIGNMENTS_MANAGE")
  updateUserAssignments(
    @Param("userId") userId: string,
    @Body() dto: { kpiIds: string[] },
  ) {
    return this.service.updateUserAssignments(userId, dto.kpiIds);
  }

  @Patch("user/:userId/deactivate")
  @RequirePermission("KPI_ASSIGNMENTS_MANAGE")
  deactivateUserAssignments(
    @Param("userId") userId: string,
    @Body() dto: { kpiIds: string[] },
  ) {
    return this.service.deactivateUserAssignments(userId, dto.kpiIds);
  }

  @Get()
  list(@Query() q: any) {
    return this.service.list(q);
  }

  @Get("all")
  listAll(@Query() q: any) {
    return this.service.listAll(q);
  }

  @Patch(":id")
  @RequirePermission("KPI_ASSIGNMENTS_MANAGE")
  update(@Body() dto: any) {
    return this.service.update(dto);
  }
}
