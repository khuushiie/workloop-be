import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Response } from "express";
import { PayrollService } from "./payroll.service";
import {
  GeneratePayrollDto,
  PayrollExportDto,
  PayrollFiltersDto,
  PayrollStatsDto,
  UpdatePayrollStatusDto,
} from "./dto/payroll.dto";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";

@Controller("payroll")
@UseGuards(JwtAuthGuard, PermissionGuard)
export class PayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  @Post("generate")
  @RequirePermission("PAYROLL_MANAGE")
  async generatePayroll(
    @Body() generatePayrollDto: GeneratePayrollDto,
    @Request() req: any,
  ) {
    return this.payrollService.generatePayroll(generatePayrollDto);
  }

  @Get("records")
  @RequirePermission("PAYROLL_VIEW")
  async getPayrollRecords(
    @Query() filters: PayrollFiltersDto,
    @Request() req: any,
  ) {
    return this.payrollService.getPayrollRecords(filters);
  }

  @Get("stats")
  @RequirePermission("PAYROLL_VIEW")
  async getPayrollStats(
    @Query() filters: PayrollStatsDto,
    @Request() req: any,
  ) {
    return this.payrollService.getPayrollStats(filters);
  }

  @Get("export")
  @RequirePermission("PAYROLL_MANAGE")
  async exportPayroll(
    @Query() filters: PayrollExportDto,
    @Res() res: Response,
    @Request() req: any,
  ) {
    const buffer = await this.payrollService.exportPayroll(filters);

    const filename = `payroll-${filters.month || "all"}-${
      filters.year || new Date().getFullYear()
    }.xlsx`;

    res.set({
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": buffer.length,
    });

    res.send(buffer);
  }

  @Patch("records/:id/status")
  @RequirePermission("PAYROLL_MANAGE")
  async updatePayrollStatus(
    @Param("id") id: string,
    @Body() updateStatusDto: UpdatePayrollStatusDto,
    @Request() req: any,
  ) {
    return this.payrollService.updatePayrollStatus(id, updateStatusDto);
  }
}
