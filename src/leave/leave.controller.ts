import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Query,
  Request,
  BadRequestException,
  ForbiddenException,
  Res,
} from "@nestjs/common";
import { Response } from 'express';
import { LeaveService } from "./leave.service";
import {
  CreateLeaveRequestDto,
  UpdateLeaveRequestDto,
  CreateLeaveCreditDto,
  UpdateLeaveCreditDto,
  BulkCreateLeaveCreditDto,
  LeaveDecisionDto,
  DebitLeaveDto,
  BulkDebitLeaveDto,
} from "../common/dto/leave.dto";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";
import { NormalizeLeaveTypePipe } from "../common/pipes/normalize-leave-type.pipe";
import { WorkflowDecision, WorkflowRole } from "../common/enum/workflow.enum";
import { PermissionService } from "../rbac/services/permission.service";

@Controller("leave")
@UseGuards(JwtAuthGuard, PermissionGuard)
export class LeaveController {
  constructor(
    private readonly leaveService: LeaveService,
    private readonly permissionService: PermissionService,
  ) {}

  private async hasAnyPermission(
    user: any,
    codes: string | string[],
  ): Promise<boolean> {
    const list = Array.isArray(codes) ? codes : [codes];
    return this.permissionService.userHasPermissions(user, list);
  }

  private getUserId(user: any): string | undefined {
    return user?.sub || user?.id || user?._id;
  }

  private normalizeUserRef(userRef: any): string | undefined {
    if (!userRef) return undefined;
    if (typeof userRef === "string") return userRef;
    if (typeof userRef === "object") {
      if (typeof userRef._id === "string") return userRef._id;
      if (userRef._id) return String(userRef._id);
    }
    return undefined;
  }

  private async assertSelfOrPrivileged(
    user: any,
    targetUserId: string,
    privilegeCodes: string | string[],
  ): Promise<void> {
    if (await this.hasAnyPermission(user, privilegeCodes)) return;
    const requesterId = this.getUserId(user);
    if (!requesterId || requesterId !== targetUserId) {
      throw new ForbiddenException(
        "You are not allowed to access this resource.",
      );
    }
  }

  // Leave Request Endpoints
  @Post("requests")
  @RequirePermission([
    "LEAVE_REQUESTS_MANAGE",
    "ADMIN_CREATE_LEAVE_MANAGE",
    "MY_LEAVE_REQUESTS_VIEW",
    "MY_LEAVE_REQUESTS_MANAGE",
  ])
  async createLeaveRequest(
    @Body() createLeaveRequestDto: CreateLeaveRequestDto,
    @Request() req: any,
  ) {
    const requesterId = this.getUserId(req.user);
    if (!requesterId) {
      throw new ForbiddenException("User context missing");
    }
    const canSubmitForOthers = await this.hasAnyPermission(req.user, [
      "LEAVE_REQUESTS_MANAGE",
      "ADMIN_CREATE_LEAVE_MANAGE",
    ]);
    const canManageSelf = await this.hasAnyPermission(req.user, [
      "MY_LEAVE_REQUESTS_MANAGE",
    ]);

    if (!canSubmitForOthers && !canManageSelf) {
      throw new ForbiddenException(
        "You need MANAGE permission to create leave requests",
      );
    }

    if (!canSubmitForOthers) {
      createLeaveRequestDto.userId = requesterId;
      createLeaveRequestDto.userName =
        req.user?.username || req.user?.name || createLeaveRequestDto.userName;
    }
    return this.leaveService.createLeaveRequest(createLeaveRequestDto);
  }

  @Get("requests")
  @RequirePermission([
    "LEAVE_REQUESTS_MANAGE",
    "ADMIN_CREATE_LEAVE_MANAGE",
    "ADMIN_CREATE_LEAVE_VIEW",
    "TEAM_LEAVE_APPROVALS_MANAGE",
    "MY_LEAVE_REQUESTS_VIEW",
  ])
  findAllLeaveRequests(
    @Request() req,
    @Query("status") status?: string,
    @Query("userId") userId?: string,
    @Query("department") department?: string,
    @Query("search") search?: string,
    @Query("fromDate") fromDate?: string,
    @Query("toDate") toDate?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("approverId") approverId?: string,
    @Query("managerId") managerId?: string,
    @Query("view") view?: string,
    @Query("reporteesOnly") reporteesOnly?: string,
  ) {
    const requesterId = this.getUserId(req.user);
    return this.leaveService.findAllWithFilters(
      {
        status,
        userId,
        department,
        search,
        fromDate,
        toDate,
        currentApproverId: approverId,
        managerId,
        reporteesOnly: reporteesOnly === "true",
        page: page ? parseInt(page, 10) : undefined,
        limit: limit ? parseInt(limit, 10) : undefined,
      },
      requesterId,
      req.user?.role,
    );
  }

  @Get("requests/pending")
  @RequirePermission([
    "LEAVE_REQUESTS_VIEW",
    "LEAVE_REQUESTS_MANAGE",
    "ADMIN_CREATE_LEAVE_VIEW",
    "ADMIN_CREATE_LEAVE_MANAGE",
  ])
  async findPendingLeaveRequests(
    @Request() req,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    const canViewAll = await this.hasAnyPermission(req.user, [
      "LEAVE_REQUESTS_VIEW",
      "LEAVE_REQUESTS_MANAGE",
      "ADMIN_CREATE_LEAVE_VIEW",
      "ADMIN_CREATE_LEAVE_MANAGE",
    ]);
    const effectiveApproverId = canViewAll ? undefined : req?.user?.sub;
    return this.leaveService.findAllWithFilters({
      status: "pending",
      currentApproverId: effectiveApproverId,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get("requests/user/:userId")
  @RequirePermission([
    "LEAVE_REQUESTS_VIEW",
    "LEAVE_REQUESTS_MANAGE",
    "MY_LEAVE_REQUESTS_VIEW",
  ])
  async findLeaveRequestsByUserId(
    @Param("userId") userId: string,
    @Request() req: any,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    await this.assertSelfOrPrivileged(req.user, userId, [
      "LEAVE_REQUESTS_VIEW",
      "LEAVE_REQUESTS_MANAGE",
    ]);
    const pageNumber = page ? parseInt(page, 10) : undefined;
    const limitNumber = limit ? parseInt(limit, 10) : undefined;

    if (pageNumber && limitNumber) {
      return this.leaveService.findLeaveRequestsByUserId(userId, {
        page: pageNumber,
        limit: limitNumber,
      });
    }

    return this.leaveService.findLeaveRequestsByUserId(userId);
  }

  @Get("requests/:id")
  @RequirePermission([
    "LEAVE_REQUESTS_VIEW",
    "LEAVE_REQUESTS_MANAGE",
    "MY_LEAVE_REQUESTS_VIEW",
  ])
  async findLeaveRequestById(@Param("id") id: string, @Request() req: any) {
    const request = await this.leaveService.findLeaveRequestById(id);
    const ownerId = this.normalizeUserRef(request.userId);
    if (ownerId) {
      await this.assertSelfOrPrivileged(req.user, ownerId, [
        "LEAVE_REQUESTS_VIEW",
        "LEAVE_REQUESTS_MANAGE",
      ]);
    }
    return request;
  }

  @Patch("requests/:id")
  @RequirePermission([
    "LEAVE_REQUESTS_MANAGE",
    "TEAM_LEAVE_APPROVALS_MANAGE",
    "MY_LEAVE_REQUESTS_MANAGE",
  ])
  async updateLeaveRequest(
    @Param("id") id: string,
    @Body() updateLeaveRequestDto: UpdateLeaveRequestDto,
    @Request() req: any,
  ) {
    const canManageAll = await this.hasAnyPermission(req.user, [
      "LEAVE_REQUESTS_MANAGE",
    ]);
    const canManageSelf = await this.hasAnyPermission(req.user, [
      "MY_LEAVE_REQUESTS_MANAGE",
    ]);

    if (!canManageAll && !canManageSelf) {
      throw new ForbiddenException(
        "You need MANAGE permission to update leave requests",
      );
    }

    return this.leaveService.updateLeaveRequest(id, updateLeaveRequestDto);
  }

  @Patch("requests/:id/decision")
  @RequirePermission(["LEAVE_REQUESTS_MANAGE", "TEAM_LEAVE_APPROVALS_MANAGE"])
  async decideLeaveRequest(
    @Param("id") id: string,
    @Body() body: LeaveDecisionDto,
    @Request() req,
  ) {
    if (
      ![
        WorkflowDecision.APPROVED,
        WorkflowDecision.REJECTED,
        WorkflowDecision.CANCELLED,
      ].includes(body.action)
    ) {
      throw new BadRequestException("Unsupported workflow action");
    }

    const actorId = req.user?.sub;
    if (!actorId) {
      throw new BadRequestException("Authenticated user context is required");
    }

    let actorRole =
      (await this.leaveService.getPendingRoleForActor(id, actorId)) || null;

    if (!actorRole) {
      const canActAsAdmin = await this.hasAnyPermission(req.user, [
        "LEAVE_REQUESTS_MANAGE",
        "ADMIN_CREATE_LEAVE_MANAGE",
      ]);
      if (!canActAsAdmin) {
        throw new ForbiddenException(
          "You are not authorized to act on this leave request",
        );
      }
      actorRole = WorkflowRole.ADMIN_POOL;
    }

    return this.leaveService.performWorkflowAction(
      id,
      actorId,
      actorRole,
      body.action,
      body.remarks,
    );
  }

  @Patch("requests/:id/approve")
  @RequirePermission(["LEAVE_REQUESTS_MANAGE", "TEAM_LEAVE_APPROVALS_MANAGE"])
  approveLeaveRequest(
    @Param("id") id: string,
    @Body() body: { approvedBy?: string },
    @Request() req,
  ) {
    const actorId = body.approvedBy || req.user?.sub;
    if (!actorId) {
      throw new BadRequestException("approvedBy is required");
    }
    return this.leaveService.approveLeaveRequest(id, actorId);
  }

  @Patch("requests/:id/reject")
  @RequirePermission(["LEAVE_REQUESTS_MANAGE", "TEAM_LEAVE_APPROVALS_MANAGE"])
  rejectLeaveRequest(
    @Param("id") id: string,
    @Body() body: { approvedBy?: string; rejectionReason: string },
    @Request() req,
  ) {
    const actorId = body.approvedBy || req.user?.sub;
    if (!actorId) {
      throw new BadRequestException("approvedBy is required");
    }
    return this.leaveService.rejectLeaveRequest(
      id,
      actorId,
      body.rejectionReason,
    );
  }

  @Patch("requests/:id/pullback")
  @RequirePermission([
    "LEAVE_REQUESTS_VIEW",
    "LEAVE_REQUESTS_MANAGE",
    "MY_LEAVE_REQUESTS_VIEW",
    "MY_LEAVE_REQUESTS_MANAGE",
    "TEAM_LEAVE_APPROVALS_MANAGE",
  ])
  async pullbackLeaveRequest(
    @Param("id") id: string,
    @Body() body: { cancelledBy?: string },
    @Request() req,
  ) {
    const canManageAll = await this.hasAnyPermission(req.user, [
      "LEAVE_REQUESTS_MANAGE",
    ]);
    const canManageSelf = await this.hasAnyPermission(req.user, [
      "MY_LEAVE_REQUESTS_MANAGE",
    ]);

    if (!canManageAll && !canManageSelf) {
      throw new ForbiddenException(
        "You need MANAGE permission to cancel leave requests",
      );
    }
    const actorId = body.cancelledBy || req.user?.sub;
    if (!actorId) {
      throw new BadRequestException("cancelledBy is required");
    }
    return this.leaveService.pullbackLeaveRequest(id, actorId);
  }

  @Delete("requests/:id")
  @RequirePermission([
    "LEAVE_REQUESTS_MANAGE",
    "TEAM_LEAVE_APPROVALS_MANAGE",
    "MY_LEAVE_REQUESTS_MANAGE",
  ])
  async removeLeaveRequest(@Param("id") id: string, @Request() req: any) {
    const canManageAll = await this.hasAnyPermission(req.user, [
      "LEAVE_REQUESTS_MANAGE",
    ]);
    const canManageSelf = await this.hasAnyPermission(req.user, [
      "MY_LEAVE_REQUESTS_MANAGE",
    ]);

    if (!canManageAll && !canManageSelf) {
      throw new ForbiddenException(
        "You need MANAGE permission to delete leave requests",
      );
    }

    return this.leaveService.removeLeaveRequest(id);
  }

  // Leave Credit Endpoints
  @Post("credits")
  @RequirePermission("LEAVE_BALANCES_MANAGE")
  createLeaveCredit(@Body() createLeaveCreditDto: CreateLeaveCreditDto) {
    return this.leaveService.createLeaveCredit(createLeaveCreditDto);
  }

  @Post("debit")
  @RequirePermission("LEAVE_BALANCES_MANAGE")
  async debitLeaveCredit(@Body() debitLeaveCreditDto: DebitLeaveDto) {
    try {
      return await this.leaveService.debitLeaveCredit(debitLeaveCreditDto);
    } catch (error) {
      throw new BadRequestException(
        error.message || "Failed to debit leave balance",
      );
    }
  }

  @Post("debit/bulk")
  @RequirePermission("LEAVE_BALANCES_MANAGE")
  async bulkDebitLeaveCredits(@Body() bulkDebitLeaveDto: BulkDebitLeaveDto) {
    try {
      return await this.leaveService.bulkDebitLeaveCredits(
        bulkDebitLeaveDto.debits,
      );
    } catch (error) {
      throw new BadRequestException(
        error.message || "Failed to debit leave balances",
      );
    }
  }

  @Post("credits/bulk")
  @RequirePermission("LEAVE_BALANCES_MANAGE")
  bulkCreateLeaveCredits(
    @Body() bulkCreateLeaveCreditDto: BulkCreateLeaveCreditDto,
  ) {
    return this.leaveService.bulkCreateLeaveCredits(
      bulkCreateLeaveCreditDto.credits,
    );
  }

  @Get("credits")
  @RequirePermission([
    "LEAVE_BALANCES _VIEW",
    "LEAVE_BALANCES_MANAGE",
    "MY_LEAVE_REQUESTS_VIEW",
  ])
  findAllLeaveCredits(
    @Request() req,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("search") search?: string,
    @Query("year") year?: string,
    @Query("month") month?: string,
    @Query("leaveType") leaveType?: string,
  ) {
    return this.leaveService.findAllLeaveCredits({
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
      search,
      year,
      month,
      leaveType,
    });
  }

  @Get("credits/user/:userId")
  @RequirePermission([
    "LEAVE_BALANCES_VIEW",
    "LEAVE_BALANCES_MANAGE",
    "MY_LEAVE_REQUESTS_VIEW",
  ])
  findLeaveCreditsByUserId(
    @Param("userId") userId: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.leaveService.findLeaveCreditsByUserId(userId, {
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }
  @Get("credits/:id")
  @RequirePermission([
    "LEAVE_BALANCES_VIEW",
    "LEAVE_BALANCES_MANAGE",
    "MY_LEAVE_REQUESTS_VIEW",
  ])
  findLeaveCreditById(@Param("id") id: string) {
    return this.leaveService.findLeaveCreditById(id);
  }

  @Patch("credits/:id")
  @RequirePermission("LEAVE_BALANCES_MANAGE")
  updateLeaveCredit(
    @Param("id") id: string,
    @Body() updateLeaveCreditDto: UpdateLeaveCreditDto,
  ) {
    return this.leaveService.updateLeaveCredit(id, updateLeaveCreditDto);
  }

  @Delete("credits/:id")
  @RequirePermission("LEAVE_BALANCES_MANAGE")
  removeLeaveCredit(@Param("id") id: string) {
    return this.leaveService.removeLeaveCredit(id);
  }

  @Get("balance/:userId/:leaveType")
  @RequirePermission([
    "LEAVE_BALANCES_VIEW",
    "LEAVE_BALANCES_MANAGE",
    "MY_LEAVE_REQUESTS_VIEW",
  ])
  async getAvailableBalance(
    @Param("userId") userId: string,
    @Param("leaveType", new NormalizeLeaveTypePipe()) leaveType: string,
    @Request() req: any,
  ) {
    await this.assertSelfOrPrivileged(req.user, userId, [
      "LEAVE_BALANCES_VIEW",
      "LEAVE_BALANCES_MANAGE",
    ]);
    return this.leaveService
      .getAvailableLeaveBalance(userId, leaveType)
      .then((balance) => ({ balance }));
  }

  @Get("balances/all")
  @RequirePermission(["LEAVE_BALANCES_VIEW", "LEAVE_BALANCES_MANAGE"])
  async getAllEmployeeLeaveBalances(
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("search") search?: string,
    @Query("department") department?: string,
    @Query("sortBy") sortBy?: string,
    @Query("sortOrder") sortOrder?: "asc" | "desc",
  ) {
    return this.leaveService.getAllEmployeeLeaveBalances({
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
      search,
      department,
      sortBy,
      sortOrder,
    });
  }

  @Get('balances/export-excel')
  async exportExcel(@Query() query: any, @Res() res: Response) {
    return await this.leaveService.exportEmployeeLeaveBalances(res, query);
  }

  @Get("balances/:userId")
  @RequirePermission([
    "LEAVE_BALANCES_VIEW",
    "LEAVE_BALANCES_MANAGE",
    "MY_LEAVE_REQUESTS_VIEW",
  ])
  async getAllBalances(@Param("userId") userId: string, @Request() req: any) {
    await this.assertSelfOrPrivileged(req.user, userId, [
      "LEAVE_BALANCES_VIEW",
      "LEAVE_BALANCES_MANAGE",
    ]);
    return this.leaveService.getAllLeaveBalances(userId);
  }

  @Get("stats")
  @RequirePermission(["LEAVE_BALANCES_VIEW", "LEAVE_BALANCES_MANAGE"])
  getLeaveStats() {
    return this.leaveService.getLeaveStats();
  }

  @Get("test-employee/:userId")
  @RequirePermission([
    "LEAVE_REQUESTS_VIEW",
    "LEAVE_REQUESTS_MANAGE",
    "ADMIN_CREATE_LEAVE_VIEW",
    "ADMIN_CREATE_LEAVE_MANAGE",
  ])
  async testEmployee(@Param("userId") userId: string) {
    try {
      const employee = await this.leaveService["employeeModel"]
        .findOne({ email: "john.doe@company.com" })
        .exec();
      return { success: true, employee };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}
