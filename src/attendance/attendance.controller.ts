import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  BadRequestException,
} from "@nestjs/common";
import { AttendanceService } from "./attendance.service";
import {
  CheckInDto,
  CheckOutDto,
  StartBreakDto,
  EndBreakDto,
  UpdateAttendanceStatusDto,
  AttendanceReportDto,
  BulkAttendanceUpdateDto,
  CalendarDto,
} from "./dto/attendance.dto";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";
import { PermissionService } from "../rbac/services/permission.service";

@Controller("attendance")
@UseGuards(JwtAuthGuard, PermissionGuard)
export class AttendanceController {
  constructor(
    private readonly attendanceService: AttendanceService,
    private readonly permissionService: PermissionService,
  ) {}

  @Post("check-in")
  @RequirePermission("MY_ATTENDANCE_VIEW")
  async checkIn(@Body() checkInDto: CheckInDto, @Request() req) {
    // Auto-populate userId from JWT token if not provided
    if (!checkInDto.userId) {
      checkInDto.userId = req.user.sub;
    }

    const canManageAll = await this.permissionService.userHasPermissions(
      req.user,
      ["ADMIN_REGULARIZATION_MANAGEMENT_VIEW"],
    );

    if (!canManageAll && req.user.sub !== checkInDto.userId) {
      checkInDto.userId = req.user.sub;
    }
    return this.attendanceService.checkIn(checkInDto);
  }

  @Post("check-out")
  @RequirePermission("MY_ATTENDANCE_VIEW")
  async checkOut(@Body() checkOutDto: CheckOutDto, @Request() req) {
    // If no attendanceId provided, get today's attendance
    if (!checkOutDto.attendanceId) {
      const today = new Date();
      const todayAttendance = await this.attendanceService.getAttendanceByDate(
        req.user.sub,
        today,
      );
      if (!todayAttendance) {
        throw new BadRequestException(
          "No attendance record found for today. Please check in first.",
        );
      }
      checkOutDto.attendanceId = todayAttendance._id.toString();
    }
    return this.attendanceService.checkOut(checkOutDto);
  }

  @Post("break/start")
  @RequirePermission("MY_ATTENDANCE_VIEW")
  async startBreak(@Body() startBreakDto: StartBreakDto, @Request() req) {
    // If no attendanceId provided, get today's attendance
    if (!startBreakDto.attendanceId) {
      const today = new Date();
      const todayAttendance = await this.attendanceService.getAttendanceByDate(
        req.user.sub,
        today,
      );
      if (!todayAttendance) {
        throw new BadRequestException(
          "No attendance record found for today. Please check in first.",
        );
      }
      startBreakDto.attendanceId = todayAttendance._id.toString();
    }
    return this.attendanceService.startBreak(startBreakDto);
  }

  @Post("break/end")
  @RequirePermission("MY_ATTENDANCE_VIEW")
  async endBreak(@Body() endBreakDto: EndBreakDto, @Request() req) {
    // If no attendanceId provided, get today's attendance
    if (!endBreakDto.attendanceId) {
      const today = new Date();
      const todayAttendance = await this.attendanceService.getAttendanceByDate(
        req.user.sub,
        today,
      );
      if (!todayAttendance) {
        throw new BadRequestException(
          "No attendance record found for today. Please check in first.",
        );
      }
      endBreakDto.attendanceId = todayAttendance._id.toString();
    }

    // If no breakId provided, find the active break
    if (!endBreakDto.breakId) {
      const today = new Date();
      const todayAttendance = await this.attendanceService.getAttendanceByDate(
        req.user.sub,
        today,
      );
      if (!todayAttendance) {
        throw new BadRequestException(
          "No attendance record found for today. Please check in first.",
        );
      }

      const activeBreak = todayAttendance.breaks.find(
        (breakItem: any) => breakItem.isActive,
      );
      if (!activeBreak) {
        throw new BadRequestException(
          "No active break found. Please start a break first.",
        );
      }
      endBreakDto.breakId = (activeBreak as any)._id.toString();
    }

    return this.attendanceService.endBreak(endBreakDto);
  }

  @Get("my-attendance/:date")
  @RequirePermission("MY_ATTENDANCE_VIEW")
  async getMyAttendance(@Param("date") date: string, @Request() req) {
    return this.attendanceService.getAttendanceByDate(
      req.user.sub,
      new Date(date),
    );
  }

  @Get("my-attendance")
  @RequirePermission("MY_ATTENDANCE_VIEW")
  async getMyAttendanceHistory(
    @Request() req,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
  ) {
    const reportDto: AttendanceReportDto = {
      userId: req.user.sub,
      startDate,
      endDate,
    };
    return this.attendanceService.getAttendanceReport(reportDto);
  }

  @Get("report")
  @RequirePermission(["REPORTS_ATTENDANCE_VIEW", "MY_ATTENDANCE_VIEW"])
  async getAttendanceReport(
    @Query() query: AttendanceReportDto,
    @Request() req,
  ) {
    // If user doesn't have admin permission, they can only access their own attendance data
    const canManageAll = await this.permissionService.userHasPermissions(
      req.user,
      ["REPORTS_ATTENDANCE_MANAGE"],
    );
    const currentUserId = req.user.sub;

    if (!canManageAll) {
      query.userId = req.user.sub;
    }

    // Check if user is a functional manager or reporting manager
    const isFunctionalManager =
      await this.attendanceService.isFunctionalManager(currentUserId);
    const isReportingManager =
      await this.attendanceService.isReportingManager(currentUserId);

    if (isFunctionalManager && !canManageAll) {
      const reporteeIdSet = new Set(
        await this.attendanceService.getFunctionalManagerReportees(
          currentUserId,
        ),
      );

      if (isReportingManager && !canManageAll) {
        const directReportees =
          await this.attendanceService.getDirectReportees(currentUserId);
        directReportees.forEach((id) => reporteeIdSet.add(id));
      }

      // Include the functional manager themselves
      reporteeIdSet.add(currentUserId);
      query.userIds = Array.from(reporteeIdSet);
      delete query.userId;
    } else if (isReportingManager && !canManageAll) {
      // Reporting Manager: Get direct reportees only
      const reporteeIds =
        await this.attendanceService.getDirectReportees(currentUserId);
      reporteeIds.push(currentUserId);
      query.userIds = reporteeIds;
      delete query.userId;
    }

    return this.attendanceService.getAttendanceReport(query);
  }

  @Get("my-attendance")
  @RequirePermission("MY_ATTENDANCE_VIEW")
  async getMyAttendanceReport(
    @Query() query: AttendanceReportDto,
    @Request() req,
  ) {
    // Users can only access their own attendance report
    const userQuery = { ...query, userId: req.user.sub };
    return this.attendanceService.getAttendanceReport(userQuery);
  }

  @Get("stats")
  @RequirePermission("REPORTS_ATTENDANCE_MANAGE")
  async getAttendanceStats(
    @Request() req,
    @Query("userId") userId?: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
  ) {
    // Only users with admin permission can access attendance stats
    const canManageAll = await this.permissionService.userHasPermissions(
      req.user,
      ["REPORTS_ATTENDANCE_MANAGE"],
    );

    if (!canManageAll) {
      throw new BadRequestException(
        "Access denied. You need attendance management permission to view attendance statistics.",
      );
    }

    return this.attendanceService.getAttendanceStats(
      userId,
      startDate ? new Date(startDate) : undefined,
      endDate ? new Date(endDate) : undefined,
    );
  }

  @Put("status/:id")
  @RequirePermission("ADMIN_REGULARIZATION_MANAGEMENT_MANAGE")
  async updateAttendanceStatus(
    @Param("id") id: string,
    @Body() updateDto: UpdateAttendanceStatusDto,
  ) {
    updateDto.attendanceId = id;
    return this.attendanceService.updateAttendanceStatus(updateDto);
  }

  @Post("bulk-update")
  @RequirePermission("ADMIN_REGULARIZATION_MANAGEMENT_MANAGE")
  async bulkUpdateAttendance(@Body() bulkDto: BulkAttendanceUpdateDto) {
    return this.attendanceService.bulkUpdateAttendance(bulkDto);
  }

  @Get("today-status")
  @RequirePermission("MY_ATTENDANCE_VIEW")
  async getTodayStatus(@Request() req) {
    const today = new Date();
    const attendance = await this.attendanceService.getAttendanceByDate(
      req.user.sub,
      today,
    );

    if (!attendance) {
      return {
        status: "not_checked_in",
        message: "No attendance record for today",
        canCheckIn: true,
        canCheckOut: false,
        canStartBreak: false,
        canEndBreak: false,
        id: null,
        checkInTime: null,
        checkOutTime: null,
        totalWorkHours: 0,
        totalBreakHours: 0,
        netWorkHours: 0,
        breaks: [],
        activeBreak: null,
      };
    }

    const activeBreak = attendance.breaks.find(
      (breakItem) => breakItem.isActive,
    );

    // Calculate current work hours if not checked out
    let currentWorkHours = 0;
    let currentNetHours = 0;

    if (attendance.checkInTime && !attendance.checkOutTime) {
      const now = new Date();
      currentWorkHours = this.attendanceService.calculateWorkHours(
        attendance.checkInTime,
        now,
      );
      const currentBreakHours = this.attendanceService.calculateBreakHours(
        attendance.breaks,
      );
      currentNetHours = currentWorkHours - currentBreakHours;
    } else if (attendance.netWorkHours) {
      currentNetHours = attendance.netWorkHours;
      currentWorkHours = attendance.totalWorkHours || 0;
    }

    return {
      status: attendance.status,
      checkInTime: attendance.checkInTime,
      checkOutTime: attendance.checkOutTime,
      totalWorkHours: attendance.totalWorkHours || currentWorkHours,
      totalBreakHours: attendance.totalBreakHours || 0,
      netWorkHours: attendance.netWorkHours || currentNetHours,
      breaks: attendance.breaks,
      activeBreak,
      canCheckIn: false,
      canCheckOut: !attendance.checkOutTime,
      canStartBreak: !attendance.checkOutTime && !activeBreak,
      canEndBreak: activeBreak ? true : false,
      id: attendance._id,
      isHalfDay: attendance.isHalfDay,
      notes: attendance.notes,
    };
  }

  @Get("office-location")
  @RequirePermission([
    "ADMIN_REGULARIZATION_MANAGEMENT_VIEW",
    "MY_ATTENDANCE_VIEW",
  ])
  async getOfficeLocation() {
    return {
      latitude: this.attendanceService["OFFICE_LATITUDE"],
      longitude: this.attendanceService["OFFICE_LONGITUDE"],
      allowedRadius: this.attendanceService["ALLOWED_RADIUS_METERS"],
      officeTiming: this.attendanceService.getOfficeTiming(),
    };
  }

  @Get("calendar")
  @RequirePermission(["MY_ATTENDANCE_VIEW", "REPORTS_ATTENDANCE_VIEW"])
  async getCalendar(@Query() query: CalendarDto, @Request() req) {
    const canManageAll = await this.permissionService.userHasPermissions(
      req.user,
      ["REPORTS_ATTENDANCE_MANAGE"],
    );
    if (!query.userId || !canManageAll) {
      query.userId = req.user.sub;
    }

    return this.attendanceService.getCalendarData(query);
  }
}
