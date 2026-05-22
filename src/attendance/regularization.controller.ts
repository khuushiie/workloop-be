import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  Request,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import { Types } from "mongoose";
import { RegularizationService } from "./regularization.service";
import {
  CreateRegularizationDto,
  UpdateRegularizationDto,
  RegularizationFiltersDto,
  ApproveRegularizationDto,
  RejectRegularizationDto,
} from "./dto/regularization.dto";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import { WorkflowDecision, WorkflowRole } from "../common/enum/workflow.enum";
import { RegularizationDecisionDto } from "./dto/regularization.dto";
import { PermissionService } from "../rbac/services/permission.service";
import { UserRole } from "src/common/enum/user-role.enum";

@Controller("attendance/regularization")
@UseGuards(JwtAuthGuard, PermissionGuard)
export class RegularizationController {
  constructor(
    private readonly regularizationService: RegularizationService,
    private readonly permissionService: PermissionService,
  ) {}

  @Post()
  @RequirePermission([
    "MY_ATTENDANCE_REGULARIZATION_VIEW",
    "MY_ATTENDANCE_REGULARIZATION_MANAGE",
  ])
  async createRegularizationRequest(
    @Body() createDto: CreateRegularizationDto,
    @Request() req,
  ) {
    const canManage = await this.permissionService.userHasPermissions(
      req.user,
      ["MY_ATTENDANCE_REGULARIZATION_MANAGE"],
    );

    if (!canManage) {
      throw new ForbiddenException(
        "You need MANAGE permission to create regularization requests",
      );
    }
    // Auto-populate userId from JWT token if not provided
    if (!createDto.userId) {
      createDto.userId = new Types.ObjectId(req.user.sub).toString();
    }

    // Auto-populate employeeId from user data if not provided or empty
    if (!createDto.employeeId) {
      // We need to fetch the user's employeeId from the database
      const user = await this.regularizationService.getUserById(req.user.sub);
      if (!user?.employeeId) {
        throw new BadRequestException(
          "Employee ID is required but not found in user profile. Please contact admin to set up your employee ID.",
        );
      }
      createDto.employeeId = user.employeeId;
    }

    // Final validation that employeeId is now present
    if (!createDto.employeeId) {
      throw new BadRequestException("Employee ID is required");
    }

    return this.regularizationService.createRegularizationRequest(createDto);
  }

  @Get()
  @RequirePermission([
    "ADMIN_REGULARIZATION_MANAGEMENT_VIEW",
    "ADMIN_REGULARIZATION_MANAGEMENT_MANAGE",
  ])
  async findAllRegularizationRequests(
    @Query() filters: RegularizationFiltersDto,
    @Request() req,
  ) {
    const userId = req.user?.sub || req.user?.id || req.user?._id;
    return this.regularizationService.findAllRegularizationRequests(
      filters,
      filters.page,
      filters.limit,
      userId,
      req.user?.role,
    );
  }

  @Get("my-requests")
  @RequirePermission("MY_ATTENDANCE_REGULARIZATION_VIEW")
  async findMyRegularizationRequests(
    @Request() req,
    @Query() filters: RegularizationFiltersDto,
  ) {
    if (filters.page && filters.limit) {
      return this.regularizationService.findRegularizationsByUserIdPaginated(
        req.user.sub,
        filters.page,
        filters.limit,
      );
    } else {
      return this.regularizationService.findRegularizationsByUserId(
        req.user.sub,
      );
    }
  }

  @Get("report")
  @RequirePermission("ADMIN_REGULARIZATION_MANAGEMENT_VIEW")
  async getRegularizationReport(@Query() filters: RegularizationFiltersDto) {
    return this.regularizationService.getRegularizationReport(filters);
  }

  @Get("stats")
  @RequirePermission("ADMIN_REGULARIZATION_MANAGEMENT_VIEW")
  async getRegularizationStats(@Query() filters: RegularizationFiltersDto) {
    return this.regularizationService.getRegularizationStats(filters);
  }

  @Get("by-date/:date")
  @RequirePermission("MY_ATTENDANCE_REGULARIZATION_VIEW")
  async findRegularizationsByDate(@Param("date") date: string, @Request() req) {
    return this.regularizationService.findRegularizationsByDate(
      req.user.sub,
      date,
    );
  }

  @Get(":id")
  @RequirePermission([
    "ADMIN_REGULARIZATION_MANAGEMENT_VIEW",
    "MY_ATTENDANCE_REGULARIZATION_VIEW",
  ])
  async findRegularizationById(@Param("id") id: string, @Request() req) {
    const record = await this.regularizationService.findRegularizationById(id);
    if (!record) {
      return record;
    }

    const canManageAll = await this.permissionService.userHasPermissions(
      req.user,
      ["ADMIN_REGULARIZATION_MANAGEMENT_VIEW"],
    );

    if (!canManageAll && record.userId.toString() !== req.user.sub) {
      throw new BadRequestException("You can only view your own requests");
    }
    return record;
  }

  @Patch("/decision")
  @RequirePermission([
    "ADMIN_REGULARIZATION_MANAGEMENT_VIEW",
    "ADMIN_REGULARIZATION_MANAGEMENT_MANAGE",
    "MY_ATTENDANCE_REGULARIZATION_VIEW",
    "TEAM_AR_APPROVALS_MANAGE",
  ])
  async decideOnRegularization(
    @Body() body: RegularizationDecisionDto,
    @Request() req,
  ) {
    if (
      ![WorkflowDecision.APPROVED, WorkflowDecision.REJECTED].includes(
        body.action,
      )
    ) {
      throw new BadRequestException("Invalid workflow action");
    }

    const actorId = req.user?.sub;
    if (!actorId) {
      throw new BadRequestException("Authenticated user context is required");
    }

    const results = await this.regularizationService.performWorkflowAction(
      body.ids,
      actorId,
      body.action,
      body.remarks,
      actorId,
    );

    return results.map((res, index) => ({
      id: Array.isArray(body.ids) ? body.ids[index] : body.ids,
      success: res.status === "fulfilled",
      data: res.status === "fulfilled" ? res.value : null,
      error: res.status === "rejected" ? res.reason.message : null,
    }));
  }

  @Patch(":id")
  @RequirePermission("ADMIN_REGULARIZATION_MANAGEMENT_MANAGE")
  async updateRegularizationRequest(
    @Param("id") id: string,
    @Body() updateDto: UpdateRegularizationDto,
  ) {
    return this.regularizationService.updateRegularizationRequest(
      id,
      updateDto,
    );
  }

  // @Patch(":id/approve")
  // @RequirePermission([
  //   "ADMIN_REGULARIZATION_MANAGEMENT_MANAGE",
  //   "TEAM_AR_APPROVALS_MANAGE",
  // ])
  // async approveRegularizationRequest(
  //   @Param("id") id: string,
  //   @Body() approveDto: ApproveRegularizationDto,
  //   @Request() req
  // ) {
  //   const fallbackActorId = req.user?.sub;
  //   const approvedBy = approveDto.approvedBy || fallbackActorId;
  //   if (!approvedBy && !fallbackActorId) {
  //     throw new BadRequestException("approvedBy is required");
  //   }
  //   return this.regularizationService.approveRegularizationRequest(
  //     id,
  //     approvedBy,
  //     fallbackActorId
  //   );
  // }

  // @Patch(":id/reject")
  // @RequirePermission([
  //   "ADMIN_REGULARIZATION_MANAGEMENT_MANAGE",
  //   "TEAM_AR_APPROVALS_MANAGE",
  // ])
  // async rejectRegularizationRequest(
  //   @Param("id") id: string,
  //   @Body() rejectDto: RejectRegularizationDto,
  //   @Request() req
  // ) {
  //   const fallbackActorId = req.user?.sub;
  //   const approvedBy = rejectDto.approvedBy || fallbackActorId;
  //   if (!approvedBy && !fallbackActorId) {
  //     throw new BadRequestException("approvedBy is required");
  //   }
  //   return this.regularizationService.rejectRegularizationRequest(
  //     id,
  //     approvedBy,
  //     rejectDto.rejectionReason,
  //     fallbackActorId
  //   );
  // }

  @Patch(":id/pullback")
  @RequirePermission([
    "MY_ATTENDANCE_REGULARIZATION_VIEW",
    "MY_ATTENDANCE_REGULARIZATION_MANAGE",
  ])
  async pullbackRegularizationRequest(
    @Param("id") id: string,
    @Body() body: { cancelledBy?: string },
    @Request() req,
  ) {
    const canManage = await this.permissionService.userHasPermissions(
      req.user,
      ["MY_ATTENDANCE_REGULARIZATION_MANAGE"],
    );

    if (!canManage) {
      throw new ForbiddenException(
        "You need MANAGE permission to cancel regularization requests",
      );
    }
    const cancelledBy = body.cancelledBy || req.user?.sub;
    if (!cancelledBy) {
      throw new BadRequestException("cancelledBy is required");
    }

    const canManageAll = await this.permissionService.userHasPermissions(
      req.user,
      ["ADMIN_REGULARIZATION_MANAGEMENT_VIEW"],
    );

    // Non-admins can only pull back their own pending requests
    const request = await this.regularizationService.findRegularizationById(id);
    if (!canManageAll && request.userId.toString() !== req.user.sub) {
      throw new BadRequestException("You can only pull back your own requests");
    }
    return this.regularizationService.pullbackRegularizationRequest(
      id,
      cancelledBy,
    );
  }

  @Delete(":id")
  @RequirePermission([
    "ADMIN_REGULARIZATION_MANAGEMENT_VIEW",
    "MY_ATTENDANCE_REGULARIZATION_VIEW",
    "MY_ATTENDANCE_REGULARIZATION_MANAGE",
    "TEAM_AR_APPROVALS_MANAGE",
  ])
  async deleteRegularizationRequest(@Param("id") id: string, @Request() req) {
    const canManageAll = await this.permissionService.userHasPermissions(
      req.user,
      ["ADMIN_REGULARIZATION_MANAGEMENT_VIEW"],
    );
    const canManageSelf = await this.permissionService.userHasPermissions(
      req.user,
      ["MY_ATTENDANCE_REGULARIZATION_MANAGE"],
    );

    if (!canManageAll && !canManageSelf) {
      throw new ForbiddenException(
        "You need MANAGE permission to delete regularization requests",
      );
    }
    // Only allow users to delete their own pending requests
    const request = await this.regularizationService.findRegularizationById(id);

    if (!canManageAll && request.userId.toString() !== req.user.sub) {
      throw new Error("You can only delete your own regularization requests");
    }

    return this.regularizationService.deleteRegularizationRequest(id);
  }
}
