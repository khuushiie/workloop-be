import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { AttendanceRepositoryV2 } from './attendance.repository.v2';
import { RegularizationRepositoryV2 } from './regularization.repository.v2';
import {
  AttendanceReportQueryDtoV2,
  AttendanceReportResponseDtoV2,
  AttendanceSummaryDtoV2,
  CalendarResponseDtoV2,
  CheckInDtoV2,
  CheckOutDtoV2,
  EndBreakDtoV2,
  StartBreakDtoV2,
  TodayStatusResponseDtoV2,
  UserAttendanceDataDtoV2,
} from './dto';
import { ApiResponseDto } from '../common/dto';
import { AttendanceResponseDtoV2, BreakResponseDtoV2 } from './dto/attendance-response.dto.v2';
import { AttendanceDocumentV2, AttendanceRegularizationDocumentV2 } from './schemas';
import { AttendanceStatus, WorkflowStatus } from '../common/constants';
import { UsersRepositoryV2 } from '../users/users.repository.v2';
import { UserRole } from '../users/schemas';
import { LeaveRepositoryV2 } from '../leave/leave.repository.v2';
import { LeaveRequestDocumentV2 } from '../leave/schemas';
import { HolidayRepositoryV2 } from '../holiday/holiday.repository.v2';
import { OrganizationRepositoryV2 } from '../organization/organization.repository.v2';
import {
  DateRangeConfig,
  isWeekOffDate as isWeekOffDateUtil,
  resolveConfigForDate,
} from '../common/week-off';
import { DateTime } from 'luxon';
import { Types } from 'mongoose';

/**
 * Represents a document whose `userId` field has been replaced by a full user
 * object via a Mongoose `$lookup`/`$unwind` aggregation stage.
 * The original `userId: Types.ObjectId` becomes either the populated object
 * (which always carries `_id`) or the raw ObjectId when the lookup finds
 * no match.
 */
type WithPopulatedUserId<T> = Omit<T, 'userId'> & {
  userId: Types.ObjectId | { _id: Types.ObjectId };
};

/**
 * Access control context for report APIs
 */
interface ReportAccessControl {
  currentUserId: string;
  role: string;
  organizationId?: string;
}

@Injectable()
export class AttendanceServiceV2 {
  constructor(
    private readonly attendanceRepository: AttendanceRepositoryV2,
    private readonly usersRepository: UsersRepositoryV2,
    private readonly leaveRepository: LeaveRepositoryV2,
    private readonly holidayRepository: HolidayRepositoryV2,
    private readonly regularizationRepository: RegularizationRepositoryV2,
    private readonly organizationRepository: OrganizationRepositoryV2,
  ) {}

  async checkIn(
    userId: string,
    dto: CheckInDtoV2,
  ): Promise<ApiResponseDto<AttendanceResponseDtoV2>> {
    /**
     * UTC STRATEGY:
     *
     * 1. `date` field: Logical attendance date (e.g., "2026-01-10")
     *    - Stored as Date object at 00:00:00 UTC: 2026-01-10T00:00:00.000Z
     *    - Semantically represents the attendance day (e.g., Jan 10)
     *    - Used for querying attendance by date
     *
     * 2. `checkInTime`, `checkOutTime`: Actual UTC timestamps
     *    - Stores the exact moment in UTC
     *    - Used for calculating work hours, late arrival, etc.
     *
     * Example: User in IST checks in on Jan 10, 2026 at 9:00 AM IST
     * - Frontend sends: date="2026-01-10", checkInTime="03:30:00" (9 AM IST = 3:30 AM UTC)
     * - We store: date=2026-01-10T00:00:00.000Z, checkInTime=2026-01-10T03:30:00.000Z
     * - Query by date: Just match on date field (2026-01-10T00:00:00.000Z)
     */

    // Parse and validate date and time
    const { date: attendanceDate, year, month, day } = this.parseDateString(dto.date);
    const { hours, minutes, seconds } = this.parseTimeString(dto.checkInTime);
    const checkInDateTime = this.createUTCDateTime(year, month, day, hours, minutes, seconds);

    const nowUTC = new Date();
    if (attendanceDate > nowUTC) {
      throw new BadRequestException('Cannot check in for a future date');
    }

    const existingAttendance = await this.attendanceRepository.findAttendanceByDate(
      userId,
      attendanceDate,
    );

    if (existingAttendance) {
      throw new ConflictException('You have already checked in for this date');
    }

    const attendance = await this.attendanceRepository.createAttendance({
      userId,
      date: attendanceDate,
      checkInTime: checkInDateTime,
      checkInLocation: dto.checkInLocation,
      status: AttendanceStatus.PRESENT,
    });

    return ApiResponseDto.success(
      this.mapToAttendanceResponse(
        attendance as AttendanceDocumentV2 & {
          createdAt: Date;
          updatedAt: Date;
        },
      ),
      'Check-in successful',
    );
  }

  async checkOut(
    userId: string,
    dto: CheckOutDtoV2,
  ): Promise<ApiResponseDto<AttendanceResponseDtoV2>> {
    // Parse and validate date and time
    const { date: attendanceDate, year, month, day } = this.parseDateString(dto.date);
    const { hours, minutes, seconds } = this.parseTimeString(dto.checkOutTime);
    const checkOutDateTime = this.createUTCDateTime(year, month, day, hours, minutes, seconds);

    // Verify attendance exists
    const existingAttendance = await this.attendanceRepository.findAttendanceByDate(
      userId,
      attendanceDate,
    );

    if (!existingAttendance) {
      throw new NotFoundException('No check-in record found for this date. Please check in first.');
    }

    if (existingAttendance.checkOutTime) {
      throw new ConflictException('You have already checked out for this date');
    }

    // Validate checkout time is after check-in time
    if (checkOutDateTime <= existingAttendance.checkInTime!) {
      throw new BadRequestException('Check-out time must be after check-in time');
    }

    // Update checkout
    const attendance = await this.attendanceRepository.updateCheckOut(
      userId,
      attendanceDate,
      checkOutDateTime,
      dto.checkOutLocation,
    );

    if (!attendance) {
      throw new NotFoundException('Failed to update check-out');
    }

    return ApiResponseDto.success(
      this.mapToAttendanceResponse(
        attendance as AttendanceDocumentV2 & {
          createdAt: Date;
          updatedAt: Date;
        },
      ),
      'Check-out successful',
    );
  }

  async startBreak(
    userId: string,
    dto: StartBreakDtoV2,
  ): Promise<ApiResponseDto<AttendanceResponseDtoV2>> {
    // Parse and validate date and time
    const { date: attendanceDate, year, month, day } = this.parseDateString(dto.date);
    const { hours, minutes, seconds } = this.parseTimeString(dto.startTime);
    const startDateTime = this.createUTCDateTime(year, month, day, hours, minutes, seconds);

    // Verify attendance exists
    const existingAttendance = await this.attendanceRepository.findAttendanceByDate(
      userId,
      attendanceDate,
    );

    if (!existingAttendance) {
      throw new NotFoundException('No check-in record found for this date. Please check in first.');
    }

    // Validate break start time is after check-in time
    if (startDateTime <= existingAttendance.checkInTime!) {
      throw new BadRequestException('Break start time must be after check-in time');
    }

    // Add break
    const attendance = await this.attendanceRepository.addBreakStart(
      userId,
      attendanceDate,
      startDateTime,
      dto.type,
    );

    if (!attendance) {
      throw new ConflictException('Cannot start a new break. There is already an ongoing break.');
    }

    return ApiResponseDto.success(
      this.mapToAttendanceResponse(
        attendance as AttendanceDocumentV2 & {
          createdAt: Date;
          updatedAt: Date;
        },
      ),
      'Break started successfully',
    );
  }

  async endBreak(
    userId: string,
    dto: EndBreakDtoV2,
  ): Promise<ApiResponseDto<AttendanceResponseDtoV2>> {
    // Parse and validate date and time
    const { date: attendanceDate, year, month, day } = this.parseDateString(dto.date);
    const { hours, minutes, seconds } = this.parseTimeString(dto.endTime);
    const endDateTime = this.createUTCDateTime(year, month, day, hours, minutes, seconds);

    // Verify attendance exists
    const existingAttendance = await this.attendanceRepository.findAttendanceByDate(
      userId,
      attendanceDate,
    );

    if (!existingAttendance) {
      throw new NotFoundException('No check-in record found for this date');
    }

    // Find ongoing break
    const ongoingBreak = existingAttendance.breaks?.find((b) => !b.endTime);
    if (!ongoingBreak) {
      throw new NotFoundException('No ongoing break to end');
    }

    // Validate end time is after start time
    if (endDateTime <= new Date(ongoingBreak.startTime)) {
      throw new BadRequestException('Break end time must be after break start time');
    }

    // End break
    const attendance = await this.attendanceRepository.endBreak(
      userId,
      attendanceDate,
      endDateTime,
    );

    if (!attendance) {
      throw new NotFoundException('Failed to end break');
    }

    return ApiResponseDto.success(
      this.mapToAttendanceResponse(
        attendance as AttendanceDocumentV2 & {
          createdAt: Date;
          updatedAt: Date;
        },
      ),
      'Break ended successfully',
    );
  }

  /**
   * Get today's attendance status
   *
   * @param userId - User ID
   * @param date - Optional date in YYYY-MM-DD format (defaults to current UTC date)
   * @returns TodayStatusResponseDtoV2 with all times in UTC
   */
  async getTodayStatus(
    userId: string,
    date?: string,
  ): Promise<ApiResponseDto<TodayStatusResponseDtoV2>> {
    // Parse the date or use current UTC date
    let attendanceDate: Date;

    if (date) {
      const [year, month, day] = date.split('-').map(Number);
      attendanceDate = new Date(Date.UTC(year!, month! - 1, day!, 0, 0, 0, 0));
    } else {
      // Use current UTC date at 00:00:00
      const now = new Date();
      attendanceDate = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
      );
    }

    // Find attendance record for the date
    const attendance = await this.attendanceRepository.findAttendanceByDate(userId, attendanceDate);

    // No attendance record - user hasn't checked in
    if (!attendance) {
      const response: TodayStatusResponseDtoV2 = {
        status: 'not_checked_in',
        message: 'No attendance record for this date',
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
        date: attendanceDate,
      };
      return ApiResponseDto.success(response, 'Not checked in');
    }

    // Find active break (break without end time)
    const activeBreak = attendance.breaks?.find((b) => !b.endTime);

    // Calculate current work hours if not checked out
    let currentWorkHours = 0;
    let currentBreakHours = 0;
    let currentNetHours = 0;

    if (attendance.checkInTime && !attendance.checkOutTime) {
      // User is still working - calculate in real-time
      const now = new Date();
      const checkInTime = new Date(attendance.checkInTime);
      currentWorkHours = (now.getTime() - checkInTime.getTime()) / (1000 * 60 * 60);

      // Calculate break hours
      if (attendance.breaks && attendance.breaks.length > 0) {
        for (const breakItem of attendance.breaks) {
          if (breakItem.endTime) {
            // Completed break
            const breakMs =
              new Date(breakItem.endTime).getTime() - new Date(breakItem.startTime).getTime();
            currentBreakHours += breakMs / (1000 * 60 * 60);
          } else {
            // Ongoing break - count from start to now
            const breakMs = now.getTime() - new Date(breakItem.startTime).getTime();
            currentBreakHours += breakMs / (1000 * 60 * 60);
          }
        }
      }

      currentNetHours = currentWorkHours - currentBreakHours;
    } else if (attendance.checkOutTime) {
      // Already checked out - use stored values
      currentWorkHours = attendance.totalWorkHours || 0;
      currentNetHours = attendance.netWorkHours || 0;

      // Calculate break hours from stored breaks
      if (attendance.breaks && attendance.breaks.length > 0) {
        for (const breakItem of attendance.breaks) {
          if (breakItem.endTime) {
            const breakMs =
              new Date(breakItem.endTime).getTime() - new Date(breakItem.startTime).getTime();
            currentBreakHours += breakMs / (1000 * 60 * 60);
          }
        }
      }
    }

    // Map breaks to response format
    const breaksResponse: BreakResponseDtoV2[] = (attendance.breaks || []).map((b) => ({
      startTime: b.startTime,
      endTime: b.endTime,
      type: b.type,
      duration: b.duration,
    }));

    // Map active break if exists
    const activeBreakResponse: BreakResponseDtoV2 | null = activeBreak
      ? {
          startTime: activeBreak.startTime,
          endTime: activeBreak.endTime,
          type: activeBreak.type,
          duration: activeBreak.duration,
        }
      : null;

    // Determine status text
    let statusText = attendance.status || AttendanceStatus.PRESENT;
    if (!attendance.checkOutTime) {
      statusText = AttendanceStatus.PRESENT; // Still working
    }

    // Build response - all times are in UTC
    const response: TodayStatusResponseDtoV2 = {
      status: statusText,
      message: this.getStatusMessage(attendance),
      canCheckIn: false, // Already checked in
      canCheckOut: !attendance.checkOutTime,
      canStartBreak: !attendance.checkOutTime && !activeBreak,
      canEndBreak: !!activeBreak,
      id: (attendance._id as unknown as string)?.toString(),
      checkInTime: attendance.checkInTime || null,
      checkOutTime: attendance.checkOutTime || null,
      totalWorkHours: Number(currentWorkHours.toFixed(2)),
      totalBreakHours: Number(currentBreakHours.toFixed(2)),
      netWorkHours: Number(currentNetHours.toFixed(2)),
      breaks: breaksResponse,
      activeBreak: activeBreakResponse,
      notes: attendance.notes,
      date: attendanceDate,
    };

    return ApiResponseDto.success(response, 'Status retrieved');
  }

  /**
   * Safely extract a string ID from a field that is either a raw ObjectId
   * (when no $lookup was performed) or a populated sub-document that carries
   * an `_id` property (after a Mongoose aggregation $lookup/$unwind).
   */
  private extractUserId(userId: Types.ObjectId | { _id: Types.ObjectId }): string {
    return userId instanceof Types.ObjectId ? userId.toString() : userId._id.toString();
  }

  /**
   * Get human-readable status message
   */
  private getStatusMessage(attendance: AttendanceDocumentV2): string {
    if (!attendance.checkOutTime) {
      const activeBreak = attendance.breaks?.find((b) => !b.endTime);
      if (activeBreak) {
        return 'On break';
      }
      return 'Working';
    }

    return attendance.status;
  }

  /**
   * Get attendance report with role-based access control
   *
   * Access Control Logic:
   * - Super Admin / Admin: Can see ALL users' attendance data
   * - Functional/Reporting Manager: Can see their direct reportees + themselves
   * - Regular Employee: Can see only their own data
   */
  async getAttendanceReport(
    query: AttendanceReportQueryDtoV2,
    accessControl: ReportAccessControl,
  ): Promise<ApiResponseDto<AttendanceReportResponseDtoV2>> {
    const { currentUserId, role, organizationId } = accessControl;

    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;

    const isAdmin =
      role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN || role === UserRole.HR;

    // Determine date range
    const { startDate, endDate, year, month } = this.determineDateRange(query);
    const daysInMonth = new Date(year, month, 0).getDate();

    // Determine which users to include based on access control
    let targetUserIds: string[] = [];
    let totalQualifyingUsers = 0; // Track total count before pagination for admin

    if (isAdmin) {
      const { users: allQualifyingUsers } = await this.usersRepository.findAllUsersForReport(
        organizationId,
        {
          statuses: query.statuses,
          department: query.department,
          search: query.search,
          sortBy: 'name',
        },
      );

      // When userId filter is set, restrict to that user only (if they qualify)
      let filteredUsers = allQualifyingUsers;
      if (query.userId) {
        const match = allQualifyingUsers.find((u) => u._id?.toString() === query.userId);
        filteredUsers = match ? [match] : [];
      }

      // Store total count before pagination
      totalQualifyingUsers = filteredUsers.length;

      // Now apply pagination manually to get the correct subset
      const page = query.page || 1;
      const limit = query.limit || 10;
      const skip = (page - 1) * limit;
      const paginatedUsers = filteredUsers.slice(skip, skip + limit);

      targetUserIds = paginatedUsers.map((u) => u._id?.toString() ?? '');
    } else {
      // Non-admin: Check if user is a manager
      const isFunctionalManager = await this.usersRepository.isFunctionalManager(currentUserId);
      const isReportingManager = await this.usersRepository.isReportingManager(currentUserId);

      let allAccessibleUserIds: string[] = [];

      if (isFunctionalManager || isReportingManager) {
        // Get all direct reportees
        const reporteeIds = await this.usersRepository.findDirectReportees(currentUserId, {
          includeFunctional: true,
          organizationId: organizationId ?? undefined,
        });

        // Include self + reportees
        allAccessibleUserIds = [currentUserId, ...reporteeIds];
      } else {
        // Regular employee: only themselves
        allAccessibleUserIds = [currentUserId];
      }

      // When userId filter is set, restrict to that user (must be in accessible list)
      if (query.userId) {
        const isAccessible = allAccessibleUserIds.includes(query.userId);
        allAccessibleUserIds = isAccessible ? [query.userId] : [];
      }

      // Apply search filter: restrict to users matching firstName, lastName, fullName, or employeeId
      if (query.search?.trim()) {
        const matchingProfiles = await this.usersRepository.searchProfiles({
          name: query.search.trim(),
          employeeId: query.search.trim(),
        });
        const matchingUserIds = new Set(
          matchingProfiles.map((p) => (p.userId as Types.ObjectId).toString()),
        );
        allAccessibleUserIds = allAccessibleUserIds.filter((id) => matchingUserIds.has(id));
      }

      totalQualifyingUsers = allAccessibleUserIds.length;

      // Apply pagination to accessible user IDs
      const page = query.page || 1;
      const limit = query.limit || 10;
      const skip = (page - 1) * limit;
      targetUserIds = allAccessibleUserIds.slice(skip, skip + limit);
    }

    if (targetUserIds.length === 0) {
      const emptyResponse: AttendanceReportResponseDtoV2 = {
        users: [],
        pagination: {
          page: query.page || 1,
          limit: query.limit || 10,
          total: 0,
          totalPages: 0,
        },
      };
      return ApiResponseDto.success(emptyResponse, 'No users found');
    }

    // Fetch attendance records for paginated target users only
    const attendanceRecords = await this.attendanceRepository.findAttendanceByUserIdsAndDateRange(
      targetUserIds,
      startDate,
      endDate,
    );

    // Fetch approved leave requests for target users.
    // No limit is passed so the repository returns ALL matching leaves.
    const { data: approvedLeaves } = await this.leaveRepository.findLeaveRequests(
      {
        userId: { $in: targetUserIds.map((id) => new Types.ObjectId(id)) },
        $or: [{ startDate: { $lte: endDate }, endDate: { $gte: startDate } }],
      },
      organizationIdObj,
      {
        statuses: [WorkflowStatus.APPROVED],
        populate: 'leaveType',
        // limit intentionally omitted → unlimited fetch (see leave.repository.v2.ts)
      },
    );

    console.log('approvedLeaves', approvedLeaves);

    // Fetch approved regularizations for target users
    const { data: approvedRegularizations } =
      await this.regularizationRepository.findRegularizations(
        organizationIdObj,
        {
          userId: { $in: targetUserIds.map((id) => new Types.ObjectId(id)) },
          date: { $gte: startDate, $lte: endDate },
        },
        {
          statuses: [WorkflowStatus.APPROVED],
        },
      );

    // Fetch holidays for the report year, scoped by organization
    const holidays = await this.holidayRepository.findAllHolidays({
      year,
      organizationId: organizationId?.toString() ?? undefined,
    });
    const holidayDays = new Set<number>();
    for (const holiday of holidays) {
      const holidayDate = new Date(holiday.date);
      if (holidayDate.getUTCMonth() === month - 1 && holidayDate.getUTCFullYear() === year) {
        holidayDays.add(holidayDate.getUTCDate());
      }
    }

    let reportWeekOffRangeConfigs: DateRangeConfig[] = [];
    if (organizationId) {
      const historyRecords = await this.organizationRepository.findWeekOffHistoryForRange(
        organizationId.toString(),
        startDate,
        endDate,
      );
      if (historyRecords.length > 0) {
        reportWeekOffRangeConfigs = historyRecords.map((r) => ({
          effectiveFrom: r.effectiveFrom,
          effectiveTo: r.effectiveTo ?? null,
          config: { rules: r.rules, label: r.label },
        }));

        const earliestHistoryStart = reportWeekOffRangeConfigs[0]?.effectiveFrom;
        if (earliestHistoryStart && earliestHistoryStart > startDate) {
          const orgDoc = await this.organizationRepository.findById(organizationId.toString());
          const embedded = orgDoc?.weekOffConfig ?? null;
          if (embedded?.rules?.length) {
            reportWeekOffRangeConfigs.unshift({
              effectiveFrom: startDate,
              effectiveTo: earliestHistoryStart,
              config: { rules: embedded.rules, label: embedded.label },
            });
          }
        }
      } else {
        const orgDoc = await this.organizationRepository.findById(organizationId.toString());
        const fallback = orgDoc?.weekOffConfig ?? null;
        if (fallback) {
          reportWeekOffRangeConfigs = [
            {
              effectiveFrom: startDate,
              effectiveTo: null,
              config: { rules: fallback.rules, label: fallback.label },
            },
          ];
        }
      }
    }

    // Build leave map: userId -> day -> { leaveTypeCode, isHalfDay }
    const leaveMap = new Map<string, Map<string, { leaveTypeCode: string; isHalfDay: boolean }>>();

    // After the $lookup in the aggregation pipeline, `userId` is a populated
    // user object rather than a raw ObjectId — cast once to the populated type.
    const populatedLeaves =
      approvedLeaves as unknown as WithPopulatedUserId<LeaveRequestDocumentV2>[];

    for (const leave of populatedLeaves) {
      const userId = this.extractUserId(leave.userId);
      if (!userId) continue;

      if (!leaveMap.has(userId)) {
        leaveMap.set(userId, new Map());
      }

      const userLeaveMap = leaveMap.get(userId)!;

      // Get leave type code from populated leaveType (MasterConfigV2)
      let leaveTypeCode = 'EL'; // Default to earned leave
      if (
        leave.leaveType &&
        typeof leave.leaveType === 'object' &&
        'filterCode' in leave.leaveType
      ) {
        leaveTypeCode = (leave.leaveType as { filterCode?: string }).filterCode || 'EL';
      }

      // Calculate which days of the month overlap with this leave
      const leaveStartDate = new Date(leave.startDate);
      leaveStartDate.setUTCHours(0, 0, 0, 0);
      const leaveEndDate = new Date(leave.endDate);
      leaveEndDate.setUTCHours(0, 0, 0, 0);

      const monthStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
      const monthEnd = new Date(Date.UTC(year, month - 1, daysInMonth, 0, 0, 0, 0));

      if (leaveStartDate <= monthEnd && leaveEndDate >= monthStart) {
        const overlapStart = new Date(Math.max(leaveStartDate.getTime(), monthStart.getTime()));
        const overlapEnd = new Date(Math.min(leaveEndDate.getTime(), monthEnd.getTime()));

        for (let d = new Date(overlapStart); d <= overlapEnd; d.setUTCDate(d.getUTCDate() + 1)) {
          const dayOfMonth = d.getUTCDate().toString();
          userLeaveMap.set(dayOfMonth, {
            leaveTypeCode,
            isHalfDay: leave.isHalfDay || false,
          });
        }
      }
    }

    // Build regularization map: userId -> day -> regularization data
    const regularizationMap = new Map<
      string,
      Map<
        string,
        {
          requestedCheckInTime?: Date;
          requestedCheckOutTime?: Date;
        }
      >
    >();

    // Same $lookup population applies to regularizations.
    const populatedRegularizations =
      approvedRegularizations as unknown as WithPopulatedUserId<AttendanceRegularizationDocumentV2>[];

    for (const reg of populatedRegularizations) {
      const userId = this.extractUserId(reg.userId);
      if (!userId) continue;

      if (!regularizationMap.has(userId)) {
        regularizationMap.set(userId, new Map());
      }

      const dayOfMonth = new Date(reg.date).getUTCDate().toString();
      regularizationMap.get(userId)!.set(dayOfMonth, {
        requestedCheckInTime: reg.requestedCheckInTime,
        requestedCheckOutTime: reg.requestedCheckOutTime,
      });
    }

    // Fetch user profiles for names
    const profiles = await this.usersRepository.findProfilesByUserIds(targetUserIds);
    const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

    // Fetch user objects for status and get the "active" status ID for comparison
    const activeStatusConfigs = await this.usersRepository['resolveEmploymentStatusIds'](
      ['active'],
      organizationId,
    );
    const activeStatusId = activeStatusConfigs[0]?.toString();

    const userObjectIds = targetUserIds.map((id) => new Types.ObjectId(id));
    const users = await this.usersRepository['userModel']
      .find({ _id: { $in: userObjectIds } })
      .lean()
      .exec();
    type UserLean = {
      _id?: Types.ObjectId;
      email?: string;
      workEmail?: string;
      status?: string;
    };
    const userMap = new Map(users.map((u) => [u._id?.toString() ?? '', u as unknown as UserLean]));

    // Build attendance map by userId
    const attendanceByUser = new Map<string, AttendanceDocumentV2[]>();
    for (const record of attendanceRecords) {
      const userId = record.userId?.toString() ?? '';
      if (!attendanceByUser.has(userId)) {
        attendanceByUser.set(userId, []);
      }
      const userRecords = attendanceByUser.get(userId);
      if (userRecords) {
        userRecords.push(record);
      }
    }

    // Build user attendance data
    const usersData: UserAttendanceDataDtoV2[] = targetUserIds.map((userId) => {
      const profile = profileMap.get(userId);
      const user = userMap.get(userId);
      const userAttendance = attendanceByUser.get(userId) || [];
      const userLeaves = leaveMap.get(userId) || new Map();
      const userRegularizations = regularizationMap.get(userId) || new Map();

      // Build attendance status per day
      const attendanceStatus: Record<string, string> = {};
      let presentDays = 0;
      let absentDays = 0;
      let halfDays = 0;
      let leaveDays = 0;
      let totalWorkHours = 0;
      let totalBreakHours = 0;

      // Create a map of attendance by day for quick lookup
      const attendanceByDay = new Map<string, AttendanceDocumentV2>();
      for (const att of userAttendance) {
        const day = new Date(att.date).getUTCDate().toString();
        attendanceByDay.set(day, att);
      }

      // Process each day of the month
      for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
        const dayStr = dayNum.toString();
        const att = attendanceByDay.get(dayStr);
        const leaveForDay = userLeaves.get(dayStr);
        const regForDay = userRegularizations.get(dayStr);

        // Apply regularization if exists
        let effectiveCheckInTime = att?.checkInTime;
        let effectiveCheckOutTime = att?.checkOutTime;
        // Status is based on netWorkHours (totalWorkHours - breaks), not totalWorkHours
        let effectiveWorkHours = att?.netWorkHours ?? att?.totalWorkHours ?? 0;
        let effectiveBreakHours = 0;

        if (regForDay) {
          // Merge regularization with attendance
          if (att) {
            // When attendance exists (and was updated by regularization), use att.netWorkHours
            // as the source of truth - it reflects the finalized, approved state.
            // Recalculating from reg times can produce wrong results (timezone, stale reg data).
            if (att.netWorkHours !== undefined && att.netWorkHours !== null) {
              effectiveWorkHours = att.netWorkHours;
            } else {
              // Fallback: recalculate from reg times if netWorkHours missing
              effectiveCheckInTime = regForDay.requestedCheckInTime || att.checkInTime;
              effectiveCheckOutTime = regForDay.requestedCheckOutTime || att.checkOutTime;
              if (effectiveCheckInTime && effectiveCheckOutTime) {
                const workMs =
                  new Date(effectiveCheckOutTime).getTime() -
                  new Date(effectiveCheckInTime).getTime();
                effectiveWorkHours = workMs / (1000 * 60 * 60);
                if (att.breaks) {
                  for (const b of att.breaks) {
                    if (b.endTime) {
                      const breakMs =
                        new Date(b.endTime).getTime() - new Date(b.startTime).getTime();
                      effectiveBreakHours += breakMs / (1000 * 60 * 60);
                    }
                  }
                }
                effectiveWorkHours -= effectiveBreakHours;
              }
            }
          } else if (regForDay.requestedCheckInTime && regForDay.requestedCheckOutTime) {
            // Create virtual attendance record for regularization without attendance
            const workMs =
              new Date(regForDay.requestedCheckOutTime).getTime() -
              new Date(regForDay.requestedCheckInTime).getTime();
            effectiveWorkHours = workMs / (1000 * 60 * 60);
          }
        }

        // Determine status
        if (leaveForDay) {
          const leaveCode = this.getLeaveStatusCode(leaveForDay.leaveTypeCode);

          if (leaveForDay.isHalfDay) {
            if (att || regForDay) {
              // Half-day leave with attendance/regularization
              attendanceStatus[dayStr] = `P/${leaveCode}`;
              presentDays += 0.5;
              leaveDays += 0.5;
            } else {
              // Half-day leave without attendance
              attendanceStatus[dayStr] = `HD/${leaveCode}`;
              leaveDays += 0.5;
            }
          } else {
            // Full-day leave
            attendanceStatus[dayStr] = leaveCode;
            leaveDays += 1;
          }
        } else if (att || regForDay) {
          // Has attendance or regularization (not on leave)
          const netWorkHours = effectiveWorkHours;

          if (netWorkHours < 4) {
            attendanceStatus[dayStr] = 'A';
            absentDays += 1;
          } else if (netWorkHours >= 4 && netWorkHours < 7) {
            attendanceStatus[dayStr] = 'HD';
            halfDays += 1;
            presentDays += 0.5;
            absentDays += 0.5;
          } else {
            attendanceStatus[dayStr] = 'P';
            presentDays += 1;
          }

          // Accumulate hours
          if (att) {
            totalWorkHours += att.totalWorkHours || 0;
            if (att.breaks) {
              for (const b of att.breaks) {
                if (b.endTime) {
                  const breakMs = new Date(b.endTime).getTime() - new Date(b.startTime).getTime();
                  totalBreakHours += breakMs / (1000 * 60 * 60);
                }
              }
            }
          }
        } else if (holidayDays.has(dayNum)) {
          attendanceStatus[dayStr] = 'HL';
        } else {
          const reportDayDate = new Date(Date.UTC(year, month - 1, dayNum));
          const reportDayConfig =
            reportWeekOffRangeConfigs.length > 0
              ? resolveConfigForDate(reportDayDate, reportWeekOffRangeConfigs)
              : null;
          if (reportDayConfig) {
            const dtReport = DateTime.fromObject({ year, month, day: dayNum }, { zone: 'utc' });
            if (isWeekOffDateUtil(dtReport, reportDayConfig)) {
              attendanceStatus[dayStr] = 'HL';
            }
          }
        }
      }

      const netWorkHours = totalWorkHours - totalBreakHours;

      const summary: AttendanceSummaryDtoV2 = {
        totalDays: daysInMonth,
        presentDays: Math.round(presentDays * 100) / 100,
        absentDays: Math.round(absentDays * 100) / 100,
        halfDays,
        leaveDays: Math.round(leaveDays * 100) / 100,
        totalWorkHours: Number(totalWorkHours.toFixed(2)),
        totalBreakHours: Number(totalBreakHours.toFixed(2)),
        netWorkHours: Number(netWorkHours.toFixed(2)),
      };

      const firstName = profile?.get?.('firstName') as string | undefined;
      const lastName = profile?.get?.('lastName') as string | undefined;
      const fullName = ((firstName || '') + (lastName ? ' ' + lastName : '')).trim() || 'Unknown';

      const attendanceRecords = userAttendance.map((att) => ({
        id: att._id?.toString() ?? '',
        date: att.date,
        checkInTime: att.checkInTime,
        checkOutTime: att.checkOutTime,
        status: att.status,
        totalWorkHours: att.totalWorkHours || 0,
        netWorkHours: att.netWorkHours || 0,
        isRegularized: att.isRegularized || false,
        notes: att.notes,
        // duration is stored in minutes; convert to hours for totalBreakHours
        totalBreakHours: Number(
          ((att.breaks?.reduce((acc, b) => acc + (b?.duration || 0), 0) || 0) / 60).toFixed(2),
        ),
        breaks:
          att.breaks?.map((b) => ({
            startTime: b?.startTime,
            endTime: b?.endTime,
            type: b?.type,
            duration: b?.duration,
          })) || [],
      }));

      return {
        _id: userId,
        name: fullName,
        firstName,
        lastName: lastName || null,
        workEmail: profile?.get?.('workEmail') as string | undefined,
        employeeId: profile?.get?.('employeeId') as string | undefined,
        status: user?.status?.toString() === activeStatusId ? 'active' : 'inactive',
        attendanceStatus,
        summary,
        attendanceRecords,
      };
    });

    // Filter out inactive/terminated users who have no actual attendance records
    // Keep: (1) All active users, (2) Inactive/terminated users with at least one attendance record
    const filteredUsersData = usersData.filter((userData) => {
      // Keep all active users
      if (userData.status === 'active') {
        return true;
      }

      // For inactive/terminated users, only keep if they have at least one attendance record
      // (attendanceRecords contains actual check-in/check-out records, not just holidays)
      return (userData.attendanceRecords?.length ?? 0) > 0;
    });

    // Use the total count from before pagination (correct total of ALL qualifying users)
    const finalTotal = totalQualifyingUsers;

    const response: AttendanceReportResponseDtoV2 = {
      users: filteredUsersData,
      holidays: holidays
        .filter((h) => {
          const hDate = new Date(h.date);
          return hDate.getUTCMonth() === month - 1 && hDate.getUTCFullYear() === year;
        })
        .map((h) => ({
          date: h.date,
          name: h.name,
          isMandatory: h.isMandatory,
          description: h.description,
        })),
      pagination: {
        page: query.page || 1,
        limit: query.limit || 10,
        total: finalTotal,
        totalPages: Math.ceil(finalTotal / (query.limit || 10)),
      },
    };

    return ApiResponseDto.success(response, 'Attendance report retrieved successfully');
  }

  /** Max rows for Excel export to avoid excessive memory use */
  private static readonly EXCEL_EXPORT_MAX_ROWS = 10000;

  /**
   * Generate attendance report as Excel file.
   * Uses same data and filters as getAttendanceReport; fetches up to EXCEL_EXPORT_MAX_ROWS users.
   */
  async generateAttendanceReportExcel(
    query: AttendanceReportQueryDtoV2,
    accessControl: ReportAccessControl,
  ): Promise<Buffer> {
    try {
      const exportQuery: AttendanceReportQueryDtoV2 = {
        ...query,
        page: 1,
        limit: AttendanceServiceV2.EXCEL_EXPORT_MAX_ROWS,
      };

      const result = await this.getAttendanceReport(exportQuery, accessControl);
      const data = result.data as AttendanceReportResponseDtoV2;

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Attendance Report');

      const year = query.year || new Date().getUTCFullYear();
      const month = query.month || new Date().getUTCMonth() + 1;
      const monthName = new Date(year, month - 1, 1).toLocaleString('default', {
        month: 'long',
      });

      const titleRow = worksheet.addRow([`ATTENDANCE REPORT - ${monthName} ${year}`]);
      worksheet.mergeCells('A1:AP1');
      titleRow.font = { bold: true, size: 16 };
      titleRow.alignment = { horizontal: 'center', vertical: 'middle' };
      titleRow.height = 30;

      const filterParts: string[] = [];
      if (query.department) filterParts.push(`Department: ${query.department}`);
      if (query.search) filterParts.push(`Search: "${query.search}"`);
      if (query.statuses) filterParts.push(`Status: ${query.statuses}`);
      const activeFilters = filterParts.length > 0 ? filterParts.join(' | ') : 'None';

      const filterRow = worksheet.addRow([`Active Filters: ${activeFilters}`]);
      worksheet.mergeCells('A2:AP2');
      filterRow.font = { italic: true, color: { argb: 'FF444444' } };

      const generatedAt = `Generated on: ${new Date().toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
      })}`;
      const metaRow = worksheet.addRow([generatedAt]);
      worksheet.mergeCells('A3:AP3');
      metaRow.font = { size: 9, color: { argb: 'FF888888' } };

      worksheet.addRow([]);

      const dayHeaders = Array.from({ length: 31 }, (_, i) => `Day ${i + 1}`);
      const headers = [
        'Employee Name',
        'Employee ID',
        'Work Email',
        'Status',
        ...dayHeaders,
        'Present Days',
        'Absent Days',
        'Half Days',
        'Leave Days',
        'Total Work Hrs',
        'Break Hrs',
        'Net Work Hrs',
      ];
      const headerRow = worksheet.addRow(headers);

      worksheet.columns = [
        { width: 25 },
        { width: 15 },
        { width: 25 },
        { width: 10 },
        ...Array(31).fill({ width: 8 }),
        { width: 12 },
        { width: 12 },
        { width: 10 },
        { width: 12 },
        { width: 14 },
        { width: 10 },
        { width: 12 },
      ];

      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF4F81BD' },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      });

      const users = data.users || [];
      users.forEach((user) => {
        const dayValues = Array.from({ length: 31 }, (_, i) => {
          const dayStr = (i + 1).toString();
          return user.attendanceStatus?.[dayStr] ?? '';
        });

        worksheet.addRow([
          user.name || '—',
          user.employeeId || '—',
          user.workEmail || '—',
          user.status || '—',
          ...dayValues,
          user.summary?.presentDays ?? '—',
          user.summary?.absentDays ?? '—',
          user.summary?.halfDays ?? '—',
          user.summary?.leaveDays ?? '—',
          user.summary?.totalWorkHours ?? '—',
          user.summary?.totalBreakHours ?? '—',
          user.summary?.netWorkHours ?? '—',
        ]);
      });

      const lastRowNumber = worksheet.rowCount;
      const lastColNumber = headers.length;
      for (let i = 5; i <= lastRowNumber; i++) {
        const row = worksheet.getRow(i);
        for (let j = 1; j <= lastColNumber; j++) {
          const cell = row.getCell(j);
          cell.border = {
            top: { style: 'thin' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' },
          };
        }
      }

      const buffer = await workbook.xlsx.writeBuffer();
      return buffer as unknown as Buffer;
    } catch (error) {
      console.error('Error generating attendance Excel file:', error);
      throw new InternalServerErrorException('Failed to generate the attendance report.');
    }
  }

  /**
   * Get calendar data for a user and month (same shape as v1 calendar API).
   * Includes attendance, approved leave, holidays, and approved regularizations.
   * Work hours: < 4 = Absent, 4–7 = Half Day, >= 7 = Present.
   */
  async getCalendarData(
    userId: string,
    month: number,
    year: number,
  ): Promise<ApiResponseDto<CalendarResponseDtoV2>> {
    if (month < 1 || month > 12) {
      throw new BadRequestException('Month must be between 1 and 12');
    }

    const user = await this.usersRepository.findUserById(userId);
    const organizationId = user?.organizationId;

    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;

    const daysInMonth = new Date(year, month, 0).getDate();
    const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(year, month - 1, daysInMonth, 0, 0, 0, 0));

    let weekOffRangeConfigs: DateRangeConfig[] = [];
    if (organizationId) {
      const historyRecords = await this.organizationRepository.findWeekOffHistoryForRange(
        organizationId.toString(),
        startDate,
        endDate,
      );
      if (historyRecords.length > 0) {
        weekOffRangeConfigs = historyRecords.map((r) => ({
          effectiveFrom: r.effectiveFrom,
          effectiveTo: r.effectiveTo ?? null,
          config: { rules: r.rules, label: r.label },
        }));

        const earliestHistoryStart = weekOffRangeConfigs[0]?.effectiveFrom;
        if (earliestHistoryStart && earliestHistoryStart > startDate) {
          const orgDoc = await this.organizationRepository.findById(organizationId.toString());
          const embedded = orgDoc?.weekOffConfig ?? null;
          if (embedded?.rules?.length) {
            weekOffRangeConfigs.unshift({
              effectiveFrom: startDate,
              effectiveTo: earliestHistoryStart,
              config: { rules: embedded.rules, label: embedded.label },
            });
          }
        }
      } else {
        const orgDoc = await this.organizationRepository.findById(organizationId.toString());
        const fallback = orgDoc?.weekOffConfig ?? null;
        if (fallback) {
          weekOffRangeConfigs = [
            {
              effectiveFrom: startDate,
              effectiveTo: null,
              config: { rules: fallback.rules, label: fallback.label },
            },
          ];
        }
      }
    }

    const [attendanceRecords, leaveResult, holidays, regResult] = await Promise.all([
      this.attendanceRepository.findAttendancesByDateRange(userId, startDate, endDate),
      this.leaveRepository.findLeaveRequests(
        {
          userId: new Types.ObjectId(userId),
          $or: [{ startDate: { $lte: endDate }, endDate: { $gte: startDate } }],
        },
        organizationIdObj,
        {
          statuses: [WorkflowStatus.APPROVED],
          populate: 'leaveType',
          // limit intentionally omitted → unlimited fetch (see leave.repository.v2.ts)
        },
      ),
      this.holidayRepository.findAllHolidays({
        year,
        organizationId: organizationId?.toString() ?? undefined,
      }),
      this.regularizationRepository.findRegularizations(
        organizationIdObj,
        {
          userId: new Types.ObjectId(userId),
          date: { $gte: startDate, $lte: endDate },
        },
        { statuses: [WorkflowStatus.APPROVED] },
      ),
    ]);

    const approvedLeaves = leaveResult.data;
    const approvedRegularizations = regResult.data;

    const leaveMap = new Map<string, { leaveTypeCode: string; isHalfDay: boolean }>();
    for (const leave of approvedLeaves) {
      let leaveTypeCode = 'EL';
      if (
        leave.leaveType &&
        typeof leave.leaveType === 'object' &&
        'filterCode' in leave.leaveType
      ) {
        leaveTypeCode = (leave.leaveType as { filterCode?: string }).filterCode || 'EL';
      }
      const leaveStartDate = new Date(leave.startDate);
      leaveStartDate.setUTCHours(0, 0, 0, 0);
      const leaveEndDate = new Date(leave.endDate);
      leaveEndDate.setUTCHours(0, 0, 0, 0);
      const monthStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
      const monthEnd = new Date(Date.UTC(year, month - 1, daysInMonth, 0, 0, 0, 0));
      if (leaveStartDate <= monthEnd && leaveEndDate >= monthStart) {
        const overlapStart = new Date(Math.max(leaveStartDate.getTime(), monthStart.getTime()));
        const overlapEnd = new Date(Math.min(leaveEndDate.getTime(), monthEnd.getTime()));
        for (let d = new Date(overlapStart); d <= overlapEnd; d.setUTCDate(d.getUTCDate() + 1)) {
          const dayOfMonth = d.getUTCDate().toString();
          leaveMap.set(dayOfMonth, {
            leaveTypeCode,
            isHalfDay: leave.isHalfDay || false,
          });
        }
      }
    }

    const attendanceByDay = new Map<string, AttendanceDocumentV2>();
    for (const att of attendanceRecords) {
      const day = new Date(att.date).getUTCDate().toString();
      attendanceByDay.set(day, att);
    }

    const regularizationMap = new Map<
      string,
      { requestedCheckInTime?: Date; requestedCheckOutTime?: Date }
    >();
    for (const reg of approvedRegularizations) {
      const dayOfMonth = new Date(reg.date).getUTCDate().toString();
      regularizationMap.set(dayOfMonth, {
        requestedCheckInTime: reg.requestedCheckInTime,
        requestedCheckOutTime: reg.requestedCheckOutTime,
      });
    }

    const holidaysInMonth = holidays.filter((h) => {
      const hDate = new Date(h.date);
      return hDate.getUTCMonth() === month - 1 && hDate.getUTCFullYear() === year;
    });
    const holidaysMap = new Map<string, (typeof holidays)[0]>();
    for (const h of holidaysInMonth) {
      const day = new Date(h.date).getUTCDate().toString();
      holidaysMap.set(day, h);
    }

    const days: CalendarResponseDtoV2['days'] = [];

    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const dayStr = dayNum.toString();
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const att = attendanceByDay.get(dayStr);
      const leaveForDay = leaveMap.get(dayStr);
      const regForDay = regularizationMap.get(dayStr);
      const holiday = holidaysMap.get(dayStr);

      // Status is based on netWorkHours (totalWorkHours - breaks), not totalWorkHours
      let effectiveWorkHours = att?.netWorkHours ?? att?.totalWorkHours ?? 0;
      let effectiveCheckInTime = att?.checkInTime;
      let effectiveCheckOutTime = att?.checkOutTime;

      if (regForDay) {
        if (att) {
          // Use att.netWorkHours as source of truth when attendance was updated by regularization
          if (att.netWorkHours !== undefined && att.netWorkHours !== null) {
            effectiveWorkHours = att.netWorkHours;
          } else {
            effectiveCheckInTime = regForDay.requestedCheckInTime || att.checkInTime;
            effectiveCheckOutTime = regForDay.requestedCheckOutTime || att.checkOutTime;
            if (effectiveCheckInTime && effectiveCheckOutTime) {
              const workMs =
                new Date(effectiveCheckOutTime).getTime() -
                new Date(effectiveCheckInTime).getTime();
              let breakHours = 0;
              if (att.breaks) {
                for (const b of att.breaks) {
                  if (b.endTime) {
                    breakHours +=
                      (new Date(b.endTime).getTime() - new Date(b.startTime).getTime()) /
                      (1000 * 60 * 60);
                  }
                }
              }
              effectiveWorkHours = workMs / (1000 * 60 * 60) - breakHours;
            }
          }
          effectiveCheckInTime = regForDay.requestedCheckInTime || att.checkInTime;
          effectiveCheckOutTime = regForDay.requestedCheckOutTime || att.checkOutTime;
        } else if (regForDay.requestedCheckInTime && regForDay.requestedCheckOutTime) {
          effectiveWorkHours =
            (new Date(regForDay.requestedCheckOutTime).getTime() -
              new Date(regForDay.requestedCheckInTime).getTime()) /
            (1000 * 60 * 60);
          effectiveCheckInTime = regForDay.requestedCheckInTime;
          effectiveCheckOutTime = regForDay.requestedCheckOutTime;
        }
      }

      const dayDate = new Date(Date.UTC(year, month - 1, dayNum));
      const dayWeekOffConfig =
        weekOffRangeConfigs.length > 0 ? resolveConfigForDate(dayDate, weekOffRangeConfigs) : null;
      const dtForWeekOff = DateTime.fromObject({ year, month, day: dayNum }, { zone: 'utc' });
      const isWeekOff = dayWeekOffConfig
        ? isWeekOffDateUtil(dtForWeekOff, dayWeekOffConfig)
        : false;

      let status = '';
      let dayIsHoliday = !!holiday;
      let dayHolidayName = holiday?.name;

      if (holiday && holiday.isMandatory !== false) {
        status = 'HL';
      } else if (
        holiday &&
        holiday.isMandatory === false &&
        leaveForDay &&
        this.getLeaveStatusCode(leaveForDay.leaveTypeCode) === 'OH'
      ) {
        status = 'OH';
      } else if (leaveForDay) {
        const leaveCode = this.getLeaveStatusCode(leaveForDay.leaveTypeCode);
        if (leaveForDay.isHalfDay) {
          status = att || regForDay ? `P/${leaveCode}` : `HD/${leaveCode}`;
        } else {
          status = leaveCode;
        }
      } else if (att || regForDay) {
        if (effectiveWorkHours < 4) {
          status = 'A';
        } else if (effectiveWorkHours >= 4 && effectiveWorkHours < 7) {
          status = 'HD';
        } else {
          status = 'P';
        }
      } else if (isWeekOff) {
        status = 'HL';
        dayIsHoliday = true;
        dayHolidayName = dayWeekOffConfig?.label ?? 'Week off';
      }

      const dayData: CalendarResponseDtoV2['days'][0] = {
        day: dayNum,
        date: dateStr,
        status,
        notes: att?.notes,
        checkInTime: effectiveCheckInTime
          ? new Date(effectiveCheckInTime).toISOString()
          : undefined,
        checkOutTime: effectiveCheckOutTime
          ? new Date(effectiveCheckOutTime).toISOString()
          : undefined,
        isHoliday: dayIsHoliday,
        holidayName: dayHolidayName,
      };
      days.push(dayData);
    }

    const responseData: CalendarResponseDtoV2 = {
      month,
      year,
      days,
      holidays: holidaysInMonth.map((h) => ({
        _id: (h._id as Types.ObjectId).toString(),
        name: h.name,
        date: new Date(h.date).toISOString(),
        description: h.description,
        isMandatory: h.isMandatory,
        year: h.year,
      })),
    };

    return ApiResponseDto.success(responseData, 'Calendar data retrieved successfully');
  }

  /**
   * Determine date range from query parameters
   */
  private determineDateRange(query: AttendanceReportQueryDtoV2): {
    startDate: Date;
    endDate: Date;
    year: number;
    month: number;
  } {
    const now = new Date();
    const year = query.year || now.getUTCFullYear();
    const month = query.month || now.getUTCMonth() + 1;

    const daysInMonth = new Date(year, month, 0).getDate();

    const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(year, month - 1, daysInMonth, 0, 0, 0, 0));

    return { startDate, endDate, year, month };
  }

  /**
   * Get short status code for leave type
   * Maps leave type codes from the database to display status codes
   * @param leaveTypeCode - The leave type code from leaveTypeId.leaveTypeCode
   * @returns Short status code: EL, SL, LWP, WFH, FWL, CPL
   */
  private getLeaveStatusCode(leaveTypeCode: string): string {
    // Normalize to lowercase for matching
    const normalized = leaveTypeCode?.toLowerCase() || '';

    // Map leave type codes to status codes
    const leaveTypeCodes: Record<string, string> = {
      earned: 'EL',
      earned_leave: 'EL',
      el: 'EL',
      sick: 'SL',
      sick_leave: 'SL',
      sl: 'SL',
      lwp: 'LWP',
      leave_without_pay: 'LWP',
      wfh: 'WFH',
      work_from_home: 'WFH',
      flexi_weekend: 'FWL',
      flexi_weekend_leave: 'FWL',
      fwl: 'FWL',
      compensatory: 'CPL',
      compensatory_leave: 'CPL',
      cpl: 'CPL',
      optional_holiday: 'OH',
      oh: 'OH',
    };

    return leaveTypeCodes[normalized] || leaveTypeCode.toUpperCase().slice(0, 3);
  }

  // ============================================================
  // PRIVATE HELPER METHODS - PARSING & VALIDATION
  // ============================================================

  /**
   * Parse and validate a date string in YYYY-MM-DD format
   * @returns UTC Date at 00:00:00
   * @throws BadRequestException if format is invalid
   */
  private parseDateString(dateStr: string): {
    date: Date;
    year: number;
    month: number;
    day: number;
  } {
    const dateParts = dateStr.split('-');
    if (dateParts.length !== 3) {
      throw new BadRequestException('Invalid date format. Expected YYYY-MM-DD');
    }

    const [yearStr, monthStr, dayStr] = dateParts;
    const year = parseInt(yearStr!, 10);
    const month = parseInt(monthStr!, 10);
    const day = parseInt(dayStr!, 10);

    if (isNaN(year) || isNaN(month) || isNaN(day)) {
      throw new BadRequestException('Invalid date values. Year, month, and day must be numbers');
    }

    if (month < 1 || month > 12) {
      throw new BadRequestException('Invalid month. Must be between 1 and 12');
    }

    if (day < 1 || day > 31) {
      throw new BadRequestException('Invalid day. Must be between 1 and 31');
    }

    const date = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));

    // Verify the date is valid (handles cases like Feb 30)
    if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      throw new BadRequestException('Invalid date. The day does not exist for the given month');
    }

    return { date, year, month, day };
  }

  /**
   * Parse and validate a time string in HH:MM:SS or HH:MM format
   * @returns Time components { hours, minutes, seconds }
   * @throws BadRequestException if format is invalid
   */
  private parseTimeString(timeStr: string): {
    hours: number;
    minutes: number;
    seconds: number;
  } {
    const timeParts = timeStr.split(':');
    if (timeParts.length < 2 || timeParts.length > 3) {
      throw new BadRequestException('Invalid time format. Expected HH:MM or HH:MM:SS');
    }

    const hours = parseInt(timeParts[0]!, 10);
    const minutes = parseInt(timeParts[1]!, 10);
    const seconds = timeParts[2] ? parseInt(timeParts[2], 10) : 0;

    if (isNaN(hours) || isNaN(minutes) || isNaN(seconds)) {
      throw new BadRequestException(
        'Invalid time values. Hours, minutes, and seconds must be numbers',
      );
    }

    if (hours < 0 || hours > 23) {
      throw new BadRequestException('Invalid hours. Must be between 0 and 23');
    }

    if (minutes < 0 || minutes > 59) {
      throw new BadRequestException('Invalid minutes. Must be between 0 and 59');
    }

    if (seconds < 0 || seconds > 59) {
      throw new BadRequestException('Invalid seconds. Must be between 0 and 59');
    }

    return { hours, minutes, seconds };
  }

  /**
   * Create a UTC DateTime from date and time components
   */
  private createUTCDateTime(
    year: number,
    month: number,
    day: number,
    hours: number,
    minutes: number,
    seconds: number,
  ): Date {
    return new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds, 0));
  }

  /**
   * Map attendance document to response DTO
   * DRY helper to avoid code duplication across check-in, check-out, etc.
   */
  private mapToAttendanceResponse(
    doc: AttendanceDocumentV2 & { createdAt?: Date; updatedAt?: Date },
  ): AttendanceResponseDtoV2 {
    return {
      id: (doc._id as unknown as string)?.toString() ?? '',
      userId: (doc.userId as unknown as string)?.toString() ?? '',
      date: doc.date,
      checkInTime: doc.checkInTime,
      checkOutTime: doc.checkOutTime,
      status: doc.status,
      checkInLocation: doc.checkInLocation,
      checkOutLocation: doc.checkOutLocation,
      breaks: doc.breaks || [],
      totalWorkHours: doc.totalWorkHours,
      netWorkHours: doc.netWorkHours,
      isRegularized: doc.isRegularized,
      createdAt: doc.createdAt!,
      updatedAt: doc.updatedAt!,
    };
  }
}
