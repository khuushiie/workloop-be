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
  UseInterceptors,
  UploadedFile,
  Request,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { EmployeesService } from "./employees.service";
import {
  CreateEmployeeDto,
  UpdateEmployeeDto,
} from "../common/dto/employee.dto";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";
import { PermissionService } from "../rbac/services/permission.service";
import { UserRole } from "src/common/enum/user-role.enum";

@Controller("employees")
@UseGuards(JwtAuthGuard, PermissionGuard)
export class EmployeesController {
  constructor(
    private readonly employeesService: EmployeesService,
    private readonly permissionService: PermissionService,
  ) {}

  private async canAccessDirectory(user: any): Promise<boolean> {
    return this.permissionService.userHasPermissions(user, [
      "EMPLOYEES_VIEW",
      "EMPLOYEES_MANAGE",
    ]);
  }

  @Post()
  @RequirePermission("EMPLOYEES_MANAGE")
  create(@Body() createEmployeeDto: CreateEmployeeDto) {
    return this.employeesService.create(createEmployeeDto);
  }

  @Get("birthdays")
  @RequirePermission(["EMPLOYEES_VIEW", "MY_EMPLOYEE_PROFILE_VIEW"])
  getUpcomingBirthdays() {
    return this.employeesService.getUpcomingBirthdays();
  }

  @Get("anniversaries")
  @RequirePermission(["EMPLOYEES_VIEW", "MY_EMPLOYEE_PROFILE_VIEW"])
  getUpcomingAnniversaries() {
    return this.employeesService.getUpcomingAnniversaries();
  }

  @Get("recent-joiners")
  @RequirePermission(["EMPLOYEES_VIEW", "MY_EMPLOYEE_PROFILE_VIEW"])
  getRecentJoiners() {
    return this.employeesService.getRecentJoiners();
  }

  @Get()
  @RequirePermission(["EMPLOYEES_VIEW", "REPORTS_ATTENDANCE_VIEW"])
  async findAll(
    @Request() req,
    @Query("search") search?: string,
    @Query("year") year?: string,
    @Query("month") month?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("department") department?: string,
    @Query("status") status?: string,
  ) {
    const currentUserId = req.user.sub;
    const userRole = req.user.role;
    const userDepartment = req.user.department;
    const canViewEmployees = await this.permissionService.userHasPermissions(
      req.user,
      ["EMPLOYEES_VIEW"],
    );
    if (userRole !== UserRole.ADMIN) {
      const isReportingManager =
        await this.employeesService.isReportingManager(currentUserId);
      const isFunctionalManager =
        await this.employeesService.isFunctionalManager(currentUserId);

      if (!isFunctionalManager && !isReportingManager && !canViewEmployees) {
        throw new BadRequestException(
          "Access denied. Only admins, HR department, and managers can view employee data.",
        );
      }
    }

    const yearNum = year ? parseInt(year) : undefined;
    const monthNum = month ? parseInt(month) : undefined;
    const pageNum = page ? parseInt(page) : undefined;
    const limitNum = limit ? parseInt(limit) : undefined;
    return this.employeesService.findAll(
      search,
      yearNum,
      monthNum,
      pageNum,
      limitNum,
      department,
      status,
      currentUserId,
      userRole,
      userDepartment,
    );
  }

  @Get("stats")
  @RequirePermission("EMPLOYEES_VIEW")
  getStats() {
    return this.employeesService.getStats();
  }

  @Get("next-id")
  @RequirePermission("EMPLOYEES_MANAGE")
  getNextEmployeeId() {
    return this.employeesService.generateNextEmployeeId();
  }

  @Get("departments")
  @RequirePermission("EMPLOYEES_VIEW")
  getDepartments() {
    return this.employeesService.getDepartments();
  }

  @Get("active")
  @RequirePermission("EMPLOYEES_VIEW")
  getActiveEmployees() {
    return this.employeesService.getActiveEmployees();
  }

  @Get("with-status")
  @RequirePermission(["EMPLOYEES_VIEW", "MY_EMPLOYEE_PROFILE_VIEW"])
  getEmployeesWithStatus() {
    return this.employeesService.getEmployeesWithStatus();
  }

  @Get("status/:userId")
  @RequirePermission(["EMPLOYEES_VIEW", "MY_EMPLOYEE_PROFILE_VIEW"])
  async getEmployeeStatus(@Param("userId") userId: string, @Request() req) {
    if (!(await this.canAccessDirectory(req.user)) && req.user.sub !== userId) {
      throw new BadRequestException(
        "You can only view your own employee status.",
      );
    }
    return this.employeesService.getEmployeeStatus(userId);
  }

  @Get("me")
  @RequirePermission(["MY_EMPLOYEE_PROFILE_VIEW"])
  getMyEmployeeInfo(@Request() req) {
    return this.employeesService.getMyEmployeeInfo(req.user.sub);
  }

  @Get("manager-status")
  @RequirePermission(["MY_EMPLOYEE_PROFILE_VIEW"])
  getManagerStatus(@Request() req) {
    return this.employeesService.getManagerStatus(req.user.sub);
  }

  @Post("clear-cache/:userId")
  @RequirePermission("EMPLOYEES_MANAGE")
  clearEmployeeCache(@Param("userId") userId: string) {
    this.employeesService.clearEmployeeCache(userId);
    return { message: "Cache cleared successfully" };
  }

  @Get("department/:department")
  @RequirePermission("EMPLOYEES_VIEW")
  findByDepartment(@Param("department") department: string) {
    return this.employeesService.findByDepartment(department);
  }

  @Get("status/:status")
  @RequirePermission("EMPLOYEES_VIEW")
  findByStatus(@Param("status") status: string) {
    return this.employeesService.findByStatus(status);
  }

  @Get(":id")
  @RequirePermission("EMPLOYEES_VIEW")
  findOne(@Param("id") id: string) {
    return this.employeesService.findOne(id);
  }

  @Patch(":id")
  @RequirePermission([
    "EMPLOYEES_MANAGE",
    "MY_EMPLOYEE_PROFILE_VIEW",
    "MY_EMPLOYEE_PROFILE_MANAGE",
  ])
  async update(
    @Param("id") id: string,
    @Body() updateEmployeeDto: UpdateEmployeeDto,
    @Request() req: any,
  ) {
    const canManageAll = await this.permissionService.userHasPermissions(
      req.user,
      ["EMPLOYEES_MANAGE"],
    );
    const canManageSelf = await this.permissionService.userHasPermissions(
      req.user,
      ["MY_EMPLOYEE_PROFILE_MANAGE"],
    );
    if (!canManageAll && !canManageSelf) {
      throw new ForbiddenException(
        "You need MANAGE permission to update profile",
      );
    }

    return this.employeesService.update(id, updateEmployeeDto);
  }

  @Delete(":id")
  @RequirePermission("EMPLOYEES_MANAGE")
  remove(@Param("id") id: string) {
    return this.employeesService.remove(id);
  }

  @Post("bulk-upload")
  @RequirePermission("EMPLOYEES_MANAGE")
  @UseInterceptors(FileInterceptor("file"))
  async bulkUpload(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new Error("No file uploaded");
    }

    if (!file.originalname.toLowerCase().endsWith(".csv")) {
      throw new Error("Only CSV files are allowed");
    }

    return this.employeesService.bulkUpload(file);
  }
}
