import { Controller, Get, Query, Request, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";
import { RegularizationService } from "../attendance/regularization.service";
import { LeaveBalanceReportService } from "../leave/leave-balance-report.service";
import { RegularizationFiltersDto } from "../attendance/dto/regularization.dto";
import { LeaveBalanceReportFilters } from "./dto/reports.dto";

@Controller("reports")
@UseGuards(JwtAuthGuard, PermissionGuard)
export class ReportsController {
  constructor(
    private readonly regularizationService: RegularizationService,
    private readonly leaveBalanceReportService: LeaveBalanceReportService,
  ) {}

  @Get("regularization")
  @RequirePermission("REPORTS_REGULARIZATION_VIEW")
  async getRegularizationReport(
    @Query() filters: RegularizationFiltersDto,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 10;

    return this.regularizationService.getRegularizationReport(
      filters,
      pageNum,
      limitNum,
    );
  }

  @Get("regularization/stats")
  @RequirePermission("REPORTS_REGULARIZATION_VIEW")
  async getRegularizationStats(
    @Query() filters: RegularizationFiltersDto,
    @Request() req: any,
  ) {
    return this.regularizationService.getRegularizationStats(filters);
  }

  @Get("leave-balance")
  @RequirePermission("REPORTS_LEAVE_BALANCE_VIEW")
  async getLeaveBalanceReport(
    @Query() filters: LeaveBalanceReportFilters,
    @Request() req: any,
  ) {
    const processedFilters = {
      department: filters.department,
      userId: filters.userId,
      year: filters.year ? parseInt(filters.year, 10) : undefined,
      month: filters.month ? parseInt(filters.month, 10) : undefined,
    };

    return this.leaveBalanceReportService.getLeaveBalanceReport(
      processedFilters,
    );
  }

  @Get("leave-balance/department-summary")
  @RequirePermission("REPORTS_LEAVE_BALANCE_VIEW")
  async getDepartmentWiseBalanceSummary(
    @Query("year") year: string | undefined,
    @Request() req: any,
  ) {
    const reportYear = year ? parseInt(year, 10) : new Date().getFullYear();
    return this.leaveBalanceReportService.getDepartmentWiseBalanceSummary(
      reportYear,
    );
  }

  @Get("leave-balance/utilization-trends")
  @RequirePermission("REPORTS_LEAVE_BALANCE_VIEW")
  async getLeaveUtilizationTrends(
    @Query("year") year: string | undefined,
    @Request() req: any,
  ) {
    const reportYear = year ? parseInt(year, 10) : new Date().getFullYear();
    return this.leaveBalanceReportService.getLeaveUtilizationTrends(reportYear);
  }
}
