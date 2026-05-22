import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../auth/guards/jwt-auth.guard";
import { CapabilitiesGuard } from "../security/capabilities.guard";
import { Capabilities } from "../security/capabilities.decorator";
import { SetAssignmentService } from "./set-assignment.service";
import { AssignmentStatus } from "../schemas/set-assignment.schema";
import { PermissionGuard } from "../../rbac/guards/permission.guard";
import { RequirePermission } from "../../rbac/decorators/require-permission.decorator";

@Controller("set-assignments")
@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission([
  "KPI_ASSIGNMENTS_VIEW",
  "KPI_ASSIGNMENTS_MANAGE",
  "KPI_SCORES_MANAGE",
])
export class SetAssignmentsController {
  constructor(private readonly service: SetAssignmentService) {}

  @Post()
  assignSetToUser(@Body() dto: { userId: string; setId: string }) {
    return this.service.assignSetToUser(dto);
  }

  @Post("bulk")
  bulkAssignSets(
    @Body()
    dto: {
      userIds: string[];
      setIds: string[];
      assignmentMode: "add" | "replace";
    },
  ) {
    return this.service.bulkAssignSets(dto);
  }

  @Get("user/:userId")
  getUserAssignments(
    @Param("userId") userId: string,
    @Query("status") status?: AssignmentStatus,
  ) {
    return this.service.getUserAssignments(userId, status);
  }

  @Patch("remove/:assignmentId")
  removeAssignment(@Param("assignmentId") assignmentId: string) {
    return this.service.removeAssignment(assignmentId);
  }

  @Patch("remove-bulk")
  removeBulkAssignments(@Body() dto: { assignmentIds: string[] }) {
    return this.service.removeBulkAssignments(dto.assignmentIds);
  }
}
