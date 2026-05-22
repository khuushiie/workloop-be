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
import { TimesheetService } from "./timesheet.service";
import { CreateTimesheetDto } from "./dto/create-timesheet.dto";
import { UpdateTimesheetDto } from "./dto/update-timesheet.dto";
import { TimesheetFiltersDto } from "./dto/timesheet-filters.dto";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { ResponseService } from "../common/services/response.service";
import { WorkflowDecision, WorkflowRole } from "../common/enum/workflow.enum";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";
import { PermissionService } from "../rbac/services/permission.service";
import { UserRole } from "src/common/enum/user-role.enum";

@Controller("timesheet")
@UseGuards(JwtAuthGuard, PermissionGuard)
export class TimesheetController {
  constructor(
    private readonly timesheetService: TimesheetService,
    private readonly responseService: ResponseService,
    private readonly permissionService: PermissionService,
  ) {}

  private getUserId(user: any): string | undefined {
    return user?.sub || user?.id || user?._id;
  }

  private async hasManagementAccess(user: any): Promise<boolean> {
    return this.permissionService.userHasPermissions(user, [
      "TIMESHEET_MANAGEMENT_VIEW",
    ]);
  }

  private async hasManagementEditAccess(user: any): Promise<boolean> {
    return this.permissionService.userHasPermissions(user, [
      "TIMESHEET_MANAGEMENT_MANAGE",
    ]);
  }

  private async hasApprovalAccess(user: any): Promise<boolean> {
    return this.permissionService.userHasPermissions(user, [
      "TIMESHEET_APPROVALS_VIEW",
      "TIMESHEET_APPROVALS_MANAGE",
    ]);
  }

  private async hasApprovalEditAccess(user: any): Promise<boolean> {
    return this.permissionService.userHasPermissions(user, [
      "TIMESHEET_APPROVALS_MANAGE",
    ]);
  }

  @Post()
  @RequirePermission([
    "TIMESHEET_MANAGEMENT_VIEW",
    "TIMESHEET_MANAGEMENT_MANAGE",
    "TIMESHEET_MY_VIEW",
    "TIMESHEET_MY_MANAGE",
  ])
  async create(
    @Body() createTimesheetDto: CreateTimesheetDto,
    @Request() req: any,
  ) {
    const requesterId = this.getUserId(req.user);
    if (!requesterId) {
      throw new ForbiddenException("User context missing");
    }

    const canManageAll = await this.hasManagementEditAccess(req.user);
    const canManageSelf = await this.permissionService.userHasPermissions(
      req.user,
      ["TIMESHEET_MY_MANAGE"],
    );

    if (!canManageAll && !canManageSelf) {
      throw new ForbiddenException(
        "You need MANAGE permission to create timesheets",
      );
    }

    const targetUserId = canManageAll
      ? createTimesheetDto["userId"] || requesterId
      : requesterId;

    const timesheet = await this.timesheetService.create(
      createTimesheetDto,
      targetUserId,
    );
    return this.responseService.created(
      timesheet,
      "Timesheet created successfully",
    );
  }

  @Get()
  @RequirePermission([
    "TIMESHEET_MANAGEMENT_VIEW",
    "TIMESHEET_MANAGEMENT_MANAGE",
  ])
  async findAll(@Query() filters: TimesheetFiltersDto, @Request() req) {
    return await this.timesheetService.findAll(
      filters,
      this.getUserId(req.user),
      req.user?.role,
    );
  }

  @Get("my")
  @RequirePermission("TIMESHEET_MY_VIEW")
  async findMyTimesheets(
    @Query() filters: TimesheetFiltersDto,
    @Request() req,
  ) {
    // Include drafts for user's own timesheets
    return await this.timesheetService.findAll(
      { ...filters, includeDraft: true },
      this.getUserId(req.user),
      req.user?.role,
    );
  }

  @Get("pending")
  @RequirePermission([
    "TIMESHEET_APPROVALS_VIEW",
    "TEAM_TIMESHEET_APPROVALS_MANAGE",
  ])
  async getPendingTimesheets(@Request() req) {
    if (!(await this.hasApprovalAccess(req.user))) {
      throw new ForbiddenException(
        "You are not allowed to approve timesheets.",
      );
    }
    return await this.timesheetService.getPendingTimesheets();
  }

  @Get("stats")
  @RequirePermission([
    "TIMESHEET_MANAGEMENT_VIEW",
    "TIMESHEET_MANAGEMENT_MANAGE",
    "TIMESHEET_APPROVALS_VIEW",
    "TIMESHEET_APPROVALS_MANAGE",
    "TIMESHEET_MY_VIEW",
  ])
  async getStats(@Request() req) {
    const canViewAllStats =
      req.user.role === UserRole.ADMIN || req.user.isSuperAdmin;
    return await this.timesheetService.getStats(
      canViewAllStats,
      this.getUserId(req.user),
    );
  }

  @Get(":id")
  @RequirePermission([
    "TIMESHEET_MANAGEMENT_VIEW",
    "TIMESHEET_MANAGEMENT_MANAGE",
    "TIMESHEET_APPROVALS_VIEW",
    "TIMESHEET_APPROVALS_MANAGE",
    "TIMESHEET_MY_VIEW",
  ])
  async findOne(@Param("id") id: string, @Request() req) {
    const canManageAll = await this.hasManagementAccess(req.user);
    const canApprove = await this.hasApprovalAccess(req.user);
    return await this.timesheetService.findOne(
      id,
      canManageAll || canApprove,
      this.getUserId(req.user),
    );
  }

  @Patch(":id")
  @RequirePermission([
    "TIMESHEET_MANAGEMENT_VIEW",
    "TIMESHEET_MANAGEMENT_MANAGE",
    "TIMESHEET_MY_VIEW",
    "TIMESHEET_MY_MANAGE",
  ])
  async update(
    @Param("id") id: string,
    @Body() updateTimesheetDto: UpdateTimesheetDto,
    @Request() req,
  ) {
    const canManageAll = await this.hasManagementEditAccess(req.user);
    const canManageSelf = await this.permissionService.userHasPermissions(
      req.user,
      ["TIMESHEET_MY_MANAGE"],
    );

    if (!canManageAll && !canManageSelf) {
      throw new ForbiddenException(
        "You need MANAGE permission to update timesheets",
      );
    }

    const timesheet = await this.timesheetService.update(
      id,
      updateTimesheetDto,
      canManageAll,
      this.getUserId(req.user),
    );
    return this.responseService.success(
      timesheet,
      "Timesheet updated successfully",
    );
  }

  @Patch(":id/approve")
  @RequirePermission([
    "TIMESHEET_APPROVALS_MANAGE",
    "TEAM_TIMESHEET_APPROVALS_MANAGE",
  ])
  async approve(@Param("id") id: string, @Request() req) {
    if (!(await this.hasApprovalEditAccess(req.user))) {
      throw new ForbiddenException(
        "You are not allowed to approve timesheets.",
      );
    }
    return await this.timesheetService.approve(id, this.getUserId(req.user)!);
  }

  @Patch(":id/reject")
  @RequirePermission([
    "TIMESHEET_APPROVALS_MANAGE",
    "TEAM_TIMESHEET_APPROVALS_MANAGE",
  ])
  async reject(
    @Param("id") id: string,
    @Body() body: { rejectedReason?: string },
    @Request() req,
  ) {
    if (!(await this.hasApprovalEditAccess(req.user))) {
      throw new ForbiddenException("You are not allowed to reject timesheets.");
    }
    return await this.timesheetService.reject(
      id,
      this.getUserId(req.user)!,
      body.rejectedReason,
    );
  }

  @Patch(":id/decision")
  @RequirePermission([
    "TIMESHEET_APPROVALS_VIEW",
    "TIMESHEET_APPROVALS_MANAGE",
    "TEAM_TIMESHEET_APPROVALS_MANAGE",
    "TIMESHEET_MANAGEMENT_MANAGE",
  ])
  async decideTimesheet(
    @Param("id") id: string,
    @Body() body: { action: WorkflowDecision; remarks?: string },
    @Request() req,
  ) {
    if (
      ![WorkflowDecision.APPROVED, WorkflowDecision.REJECTED].includes(
        body.action,
      )
    ) {
      throw new BadRequestException("Invalid workflow action");
    }

    const actorId = this.getUserId(req.user);
    if (!actorId) {
      throw new BadRequestException("Authenticated user context is required");
    }

    let actorRole: WorkflowRole;
    const isAdmin =
      req.user.role?.toLowerCase() === UserRole.ADMIN?.toLowerCase();
    if (isAdmin) {
      actorRole = WorkflowRole.ADMIN_POOL;
    } else {
      const pendingRole = await this.timesheetService.getPendingRoleForActor(
        id,
        actorId,
      );
      if (!pendingRole) {
        throw new ForbiddenException(
          "You are not authorized to act on this timesheet",
        );
      }
      actorRole = pendingRole;
    }

    return this.timesheetService.performWorkflowAction(
      id,
      actorId,
      actorRole,
      body.action,
      body.remarks,
    );
  }

  @Delete(":id")
  @RequirePermission([
    "TIMESHEET_MANAGEMENT_VIEW",
    "TIMESHEET_MANAGEMENT_MANAGE",
    "TIMESHEET_MY_VIEW",
    "TIMESHEET_MY_MANAGE",
    "TEAM_TIMESHEET_APPROVALS_MANAGE",
  ])
  async remove(@Param("id") id: string, @Request() req) {
    const canManageAll = await this.hasManagementEditAccess(req.user);
    const canManageSelf = await this.permissionService.userHasPermissions(
      req.user,
      ["TIMESHEET_MY_MANAGE"],
    );

    if (!canManageAll && !canManageSelf) {
      throw new ForbiddenException(
        "You need MANAGE permission to delete timesheets",
      );
    }

    await this.timesheetService.remove(
      id,
      canManageAll,
      this.getUserId(req.user),
    );
    return { message: "Timesheet deleted successfully" };
  }
}
