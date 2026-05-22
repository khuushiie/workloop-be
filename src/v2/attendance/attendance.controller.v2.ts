import { Body, Controller, Get, Post, Query, Request, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AttendanceServiceV2 } from './attendance.service.v2';
import {
  AttendanceReportQueryDtoV2,
  AttendanceReportResponseDtoV2,
  AttendanceResponseDtoV2,
  CalendarQueryDtoV2,
  CalendarResponseDtoV2,
  CheckInDtoV2,
  CheckOutDtoV2,
  EndBreakDtoV2,
  StartBreakDtoV2,
  TodayStatusQueryDtoV2,
  TodayStatusResponseDtoV2,
} from './dto';
import { JwtAuthGuardV2, PermissionCodeV2 } from '../common';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { PermissionCheckServiceV2 } from '../rbac/services/permission-check.service.v2';
import { ApiResponseDto } from '../common/dto';
import { AuthenticatedRequest, IAuthenticatedRequest } from '../common/interfaces';

@ApiTags('Attendance V2')
@Controller('v2/attendance')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@ApiBearerAuth('access-token')
export class AttendanceControllerV2 {
  constructor(
    private readonly attendanceService: AttendanceServiceV2,
    private readonly permissionCheckService: PermissionCheckServiceV2,
  ) {}

  @Post('check-in')
  @RequirePermissionV2(PermissionCodeV2.MY_ATTENDANCE_MANAGE)
  @ApiOperation({
    summary: 'Record employee check-in time with location verification',
  })
  @ApiResponse({
    status: 201,
    description: 'Check-in successful',
    type: ApiResponseDto<AttendanceResponseDtoV2>,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - Invalid data or future date',
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict - Already checked in for this date',
  })
  async checkIn(
    @Body() checkInDto: CheckInDtoV2,
    @Request() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<AttendanceResponseDtoV2>> {
    const userId = req.user.sub;
    return this.attendanceService.checkIn(userId, checkInDto);
  }

  @Post('check-out')
  @RequirePermissionV2(PermissionCodeV2.MY_ATTENDANCE_MANAGE)
  @ApiOperation({
    summary: 'Record employee check-out time with location verification',
  })
  @ApiResponse({
    status: 200,
    description: 'Check-out successful',
    type: ApiResponseDto<AttendanceResponseDtoV2>,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - Invalid data or checkout before checkin',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - No check-in record found',
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict - Already checked out for this date',
  })
  async checkOut(
    @Body() checkOutDto: CheckOutDtoV2,
    @Request() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<AttendanceResponseDtoV2>> {
    const userId = req.user.sub;
    return this.attendanceService.checkOut(userId, checkOutDto);
  }

  @Post('break/start')
  @RequirePermissionV2(PermissionCodeV2.MY_ATTENDANCE_MANAGE)
  @ApiOperation({ summary: 'Start a break during work hours' })
  @ApiResponse({
    status: 200,
    description: 'Break started successfully',
    type: ApiResponseDto<AttendanceResponseDtoV2>,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - Break time before check-in',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - No check-in record found',
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict - Already have an ongoing break',
  })
  async startBreak(
    @Body() startBreakDto: StartBreakDtoV2,
    @Request() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<AttendanceResponseDtoV2>> {
    const userId = req.user.sub;
    return this.attendanceService.startBreak(userId, startBreakDto);
  }

  @Post('break/end')
  @RequirePermissionV2(PermissionCodeV2.MY_ATTENDANCE_MANAGE)
  @ApiOperation({ summary: 'End the current ongoing break' })
  @ApiResponse({
    status: 200,
    description: 'Break ended successfully',
    type: ApiResponseDto<AttendanceResponseDtoV2>,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - End time before start time',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - No ongoing break found',
  })
  async endBreak(
    @Body() endBreakDto: EndBreakDtoV2,
    @Request() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<AttendanceResponseDtoV2>> {
    const userId = req.user.sub;
    return this.attendanceService.endBreak(userId, endBreakDto);
  }

  @Get('today-status')
  @RequirePermissionV2(PermissionCodeV2.MY_ATTENDANCE_VIEW)
  @ApiOperation({
    summary: "Get today's attendance status with action flags",
    description:
      'Returns current attendance status including check-in/out times (in UTC), ' +
      'work hours, breaks, and action flags (canCheckIn, canCheckOut, etc.). ' +
      'All times are returned in UTC format. Frontend should convert to local timezone for display.',
  })
  @ApiQuery({
    name: 'date',
    required: false,
    description:
      'Date in YYYY-MM-DD format (defaults to current UTC date). ' +
      'Frontend should send the logical date the user is interested in.',
    example: '2026-01-19',
  })
  @ApiResponse({
    status: 200,
    description: 'Status retrieved successfully',
    type: ApiResponseDto<TodayStatusResponseDtoV2>,
  })
  async getTodayStatus(
    @Query() query: TodayStatusQueryDtoV2,
    @Request() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<TodayStatusResponseDtoV2>> {
    const userId = req.user.sub;
    return this.attendanceService.getTodayStatus(userId, query.date);
  }

  @Get('calendar')
  @RequirePermissionV2(PermissionCodeV2.MY_ATTENDANCE_VIEW)
  @ApiOperation({
    summary: 'Get calendar data for a month',
    description:
      'Returns calendar data (days with status, holidays) for the given month and year. ' +
      'Same shape as v1: month, year, days (day, date, status, notes, checkInTime, checkOutTime, isHoliday, holidayName), holidays. ' +
      'If userId is provided, requires REPORTS_ATTENDANCE_MANAGE; otherwise uses current user.',
  })
  @ApiResponse({
    status: 200,
    description: 'Calendar data retrieved',
    type: CalendarResponseDtoV2,
  })
  async getCalendar(
    @Query() query: CalendarQueryDtoV2,
    @Request() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<CalendarResponseDtoV2>> {
    let userId = req.user.sub;
    if (query.userId) {
      const canManageAll = await this.permissionCheckService.hasPermissionByCode(
        req.user.sub,
        PermissionCodeV2.REPORTS_ATTENDANCE_MANAGE,
      );
      if (canManageAll) {
        userId = query.userId;
      }
    }
    return this.attendanceService.getCalendarData(userId, query.month, query.year);
  }

  @Get('report/doc')
  @RequirePermissionV2(PermissionCodeV2.REPORTS_ATTENDANCE_VIEW)
  @ApiOperation({
    summary: 'Download attendance report as Excel',
    description:
      'Returns the same data as the attendance report as an Excel file for download. ' +
      'Uses the same filters as the report API: month, year (required for date range), ' +
      'search (user search by name or employee ID), userId (filter by specific employee), ' +
      'department, statuses. Export is limited to 10,000 rows. Filename: attendance-report-YYYY-MM-DD.xlsx',
  })
  @ApiResponse({
    status: 200,
    description: 'Excel file',
    content: {
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {},
    },
  })
  async getAttendanceReportDoc(
    @Query() query: AttendanceReportQueryDtoV2,
    @Request() req: IAuthenticatedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const buffer = await this.attendanceService.generateAttendanceReportExcel(query, {
      currentUserId: req.user.sub,
      role: req.user.role,
    });

    const dateStamp = new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });

    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="attendance-report-${dateStamp}.xlsx"`,
      'Content-Length': buffer.length,
    });
    res.send(buffer);
  }

  @Get('report')
  @RequirePermissionV2(PermissionCodeV2.REPORTS_ATTENDANCE_VIEW)
  @ApiOperation({
    summary: 'Get attendance report with role-based access control',
    description:
      'Returns attendance report for users based on access control:\n' +
      "- **Admin/Super Admin**: Can view all users' attendance data (paginated)\n" +
      '- **Functional/Reporting Manager**: Can view their direct reportees + themselves\n' +
      '- **Regular Employee**: Can only view their own data\n\n' +
      'The report includes daily attendance status codes (P=Present, A=Absent, HD=Half Day, NCI=Not Checked In) ' +
      'and summary statistics for the period.',
  })
  @ApiResponse({
    status: 200,
    description: 'Attendance report retrieved successfully',
    type: ApiResponseDto<AttendanceReportResponseDtoV2>,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing JWT token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - User does not have access to requested data',
  })
  async getAttendanceReport(
    @Query() query: AttendanceReportQueryDtoV2,
    @Request() req: AuthenticatedRequest,
  ): Promise<ApiResponseDto<AttendanceReportResponseDtoV2>> {
    return this.attendanceService.getAttendanceReport(query, {
      currentUserId: req.user.sub,
      role: req.user.role,
      organizationId: req.user.organizationId ?? undefined,
    });
  }
}
