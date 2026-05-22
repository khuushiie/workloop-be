import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  Inject,
  forwardRef,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  Attendance,
  AttendanceDocument,
  AttendanceStatus,
  BreakType,
} from "./schemas/attendance.schema";
import {
  AttendanceRegularization,
  AttendanceRegularizationDocument,
} from "./schemas/attendance-regularization.schema";
import {
  CheckInDto,
  CheckOutDto,
  StartBreakDto,
  EndBreakDto,
  UpdateAttendanceStatusDto,
  AttendanceReportDto,
  BulkAttendanceUpdateDto,
  AttendanceReportResponse,
  AttendanceDayStatus,
  AttendanceSummary,
  UserAttendanceData,
  CalendarDto,
  CalendarResponse,
  CalendarDayData,
} from "./dto/attendance.dto";
import { EmployeesService } from "../employees/employees.service";
import { User, UserDocument } from "../users/schemas/user.schema";
import { HolidayService } from "../holiday/holiday.service";
import { LeaveService } from "../leave/leave.service";

@Injectable()
export class AttendanceService {
  // IST offset in milliseconds (5 hours 30 minutes = 5.5 * 60 * 60 * 1000)
  private readonly IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

  /**
   * Get the IST day of month from a UTC date.
   * Since dates are stored as UTC (e.g., 18:30 UTC represents IST midnight),
   * we need to convert to IST before extracting the day.
   * This ensures consistent behavior regardless of server timezone.
   */
  private getISTDayOfMonth(date: Date): number {
    const utcTime = date.getTime();
    const istTime = utcTime + this.IST_OFFSET_MS;
    const istDate = new Date(istTime);
    return istDate.getUTCDate();
  }

  /**
   * Get the IST month (0-indexed) from a UTC date.
   */
  private getISTMonth(date: Date): number {
    const utcTime = date.getTime();
    const istTime = utcTime + this.IST_OFFSET_MS;
    const istDate = new Date(istTime);
    return istDate.getUTCMonth();
  }

  /**
   * Get the IST year from a UTC date.
   */
  private getISTYear(date: Date): number {
    const utcTime = date.getTime();
    const istTime = utcTime + this.IST_OFFSET_MS;
    const istDate = new Date(istTime);
    return istDate.getUTCFullYear();
  }

  // Office coordinates from environment variables
  private readonly OFFICE_LATITUDE =
    Number(process.env.OFFICE_LATITUDE) || 18.5824222;
  private readonly OFFICE_LONGITUDE =
    Number(process.env.OFFICE_LONGITUDE) || 73.7260936;
  private readonly ALLOWED_RADIUS_METERS =
    Number(process.env.ALLOWED_RADIUS_METERS) || 3000;

  // Office timing configuration from environment variables
  private readonly OFFICE_START_HOUR =
    Number(process.env.OFFICE_START_HOUR) || 10;
  private readonly OFFICE_START_MINUTE =
    Number(process.env.OFFICE_START_MINUTE) || 30;

  // Office end time configuration for automatic logout
  private readonly OFFICE_END_HOUR = Number(process.env.OFFICE_END_HOUR) || 17; // 5 PM
  private readonly OFFICE_END_MINUTE =
    Number(process.env.OFFICE_END_MINUTE) || 26; // 5:26 PM

  constructor(
    @InjectModel(Attendance.name)
    private attendanceModel: Model<AttendanceDocument>,
    @InjectModel(AttendanceRegularization.name)
    private regularizationModel: Model<AttendanceRegularizationDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    private employeesService: EmployeesService,
    private holidayService: HolidayService,
    @Inject(forwardRef(() => LeaveService))
    private leaveService: LeaveService,
  ) {}

  /**
   * Calculate distance between two points using Haversine formula
   */
  private calculateDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 6371e3; // Earth's radius in meters
    const φ1 = (lat1 * Math.PI) / 180;
    const φ2 = (lat2 * Math.PI) / 180;
    const Δφ = ((lat2 - lat1) * Math.PI) / 180;
    const Δλ = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c; // Distance in meters
  }

  /**
   * Validate if user is within allowed radius
   */
  private validateLocation(latitude: number, longitude: number): boolean {
    const distance = this.calculateDistance(
      this.OFFICE_LATITUDE,
      this.OFFICE_LONGITUDE,
      latitude,
      longitude,
    );
    return true;
    return distance <= this.ALLOWED_RADIUS_METERS;
  }

  /**
   * Check if attendance already exists for the day
   */
  private async checkExistingAttendance(
    userId: string,
    date: Date,
  ): Promise<AttendanceDocument | null> {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    return this.attendanceModel.findOne({
      $or: [
        { userId: new Types.ObjectId(userId) }, // ObjectId format
        { userId: userId }, // String format (for legacy records)
      ],
      date: { $gte: startOfDay, $lte: endOfDay },
    });
  }

  /**
   * Calculate work hours
   */
  calculateWorkHours(checkInTime: Date, checkOutTime: Date): number {
    const diffMs = checkOutTime.getTime() - checkInTime.getTime();
    return diffMs / (1000 * 60 * 60); // Convert to hours
  }

  /**
   * Calculate break hours
   */
  calculateBreakHours(breaks: any[]): number {
    return breaks.reduce((total, breakItem) => {
      if (breakItem.endTime && breakItem.startTime) {
        const breakMs =
          new Date(breakItem.endTime).getTime() -
          new Date(breakItem.startTime).getTime();
        return total + breakMs / (1000 * 60 * 60);
      }
      return total;
    }, 0);
  }

  /**
   * Format time in HH:MM format
   */
  formatTimeHoursMinutes(hours: number): string {
    const totalMinutes = Math.round(hours * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;

    // Format as HH:MM
    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
  }

  /**
   * Calculate total minutes from hours
   */
  calculateTotalMinutes(hours: number): number {
    return Math.round(hours * 60);
  }

  /**
   * Check in for attendance
   */
  async checkIn(checkInDto: CheckInDto): Promise<AttendanceDocument> {
    const { userId, date, checkInTime, checkInLocation, notes } = checkInDto;

    // Validate location
    if (
      !this.validateLocation(
        checkInLocation.latitude,
        checkInLocation.longitude,
      )
    ) {
      throw new ForbiddenException(
        `Attendance can only be marked within ${this.ALLOWED_RADIUS_METERS} meters of the office location. ` +
          `Your current distance: ${this.calculateDistance(
            this.OFFICE_LATITUDE,
            this.OFFICE_LONGITUDE,
            checkInLocation.latitude,
            checkInLocation.longitude,
          ).toFixed(0)} meters`,
      );
    }

    const attendanceDate = new Date(date);
    const existingAttendance = await this.checkExistingAttendance(
      userId,
      attendanceDate,
    );
    if (existingAttendance) {
      throw new BadRequestException("Attendance already marked for this date");
    }

    // Determine status based on check-in time
    const checkInDateTime = new Date(checkInTime);
    const checkInHour = checkInDateTime.getHours();
    const checkInMinute = checkInDateTime.getMinutes();
    let status = AttendanceStatus.PRESENT;

    // Consider late if check-in is after office start time (10:30 AM)
    if (
      checkInHour > this.OFFICE_START_HOUR ||
      (checkInHour === this.OFFICE_START_HOUR &&
        checkInMinute > this.OFFICE_START_MINUTE)
    ) {
      status = AttendanceStatus.LATE;
    }

    const attendance = new this.attendanceModel({
      userId: new Types.ObjectId(userId),
      date: attendanceDate,
      checkInTime: checkInDateTime,
      checkInLocation,
      status,
      notes,
    });

    const savedAttendance = await attendance.save();

    // Clear employee cache to ensure fresh status
    this.employeesService.clearEmployeeCache(userId);

    return savedAttendance;
  }

  /**
   * Check out from attendance
   */
  async checkOut(checkOutDto: CheckOutDto): Promise<AttendanceDocument> {
    const { attendanceId, checkOutTime, checkOutLocation, notes } = checkOutDto;

    const attendance = await this.attendanceModel.findById(attendanceId);
    if (!attendance) {
      throw new NotFoundException("Attendance record not found");
    }

    if (attendance.checkOutTime) {
      throw new BadRequestException("Already checked out for this day");
    }

    // Validate location for check-out
    if (
      !this.validateLocation(
        checkOutLocation.latitude,
        checkOutLocation.longitude,
      )
    ) {
      throw new ForbiddenException(
        `Check-out can only be marked within ${this.ALLOWED_RADIUS_METERS} meters of the office location`,
      );
    }

    const checkOutDateTime = new Date(checkOutTime);
    const totalWorkHours = this.calculateWorkHours(
      attendance.checkInTime,
      checkOutDateTime,
    );
    const totalBreakHours = this.calculateBreakHours(attendance.breaks);

    // **KEY FIX**: Properly calculate net work hours by subtracting break hours
    const netWorkHours = totalWorkHours - totalBreakHours;

    // Update status based on net work hours (not total work hours)
    let status = attendance.status;

    // Determine final status based on net work hours
    // >= 7 hours = Present
    // >= 4 hours AND < 7 hours = Half Day
    // < 4 hours = Absent
    if (netWorkHours >= 7) {
      // Full day work (7+ hours)
      status =
        attendance.status === AttendanceStatus.LATE
          ? AttendanceStatus.LATE
          : AttendanceStatus.PRESENT;
    } else if (netWorkHours >= 4) {
      // Half day work (4-7 hours)
      status = AttendanceStatus.HALF_DAY;
    } else {
      // Less than 4 hours = Absent
      status = AttendanceStatus.ABSENT;
    }

    attendance.checkOutTime = checkOutDateTime;
    attendance.checkOutLocation = checkOutLocation;
    attendance.totalWorkHours = totalWorkHours;
    attendance.totalBreakHours = totalBreakHours;
    attendance.netWorkHours = netWorkHours; // This is the key field for actual work done
    attendance.status = status;
    if (notes) attendance.notes = notes;

    const savedAttendance = await attendance.save();

    this.employeesService.clearEmployeeCache(attendance.userId.toString());

    return savedAttendance;
  }

  /**
   * Start a break
   */
  async startBreak(startBreakDto: StartBreakDto): Promise<AttendanceDocument> {
    const { attendanceId, type, startTime, notes } = startBreakDto;

    const attendance = await this.attendanceModel.findById(attendanceId);
    if (!attendance) {
      throw new NotFoundException("Attendance record not found");
    }

    if (!attendance.checkInTime) {
      throw new BadRequestException("Must check in before starting a break");
    }

    if (attendance.checkOutTime) {
      throw new BadRequestException("Cannot start break after check-out");
    }

    // Check if there's already an active break
    const activeBreak = attendance.breaks.find(
      (breakItem) => breakItem.isActive,
    );
    if (activeBreak) {
      throw new BadRequestException("There is already an active break");
    }

    const newBreak = {
      type,
      startTime: new Date(startTime),
      isActive: true,
      notes,
    };

    attendance.breaks.push(newBreak);
    const savedAttendance = await attendance.save();

    // Clear employee cache to ensure fresh status
    this.employeesService.clearEmployeeCache(attendance.userId.toString());

    return savedAttendance;
  }

  /**
   * End a break
   */
  async endBreak(endBreakDto: EndBreakDto): Promise<AttendanceDocument> {
    const { attendanceId, breakId, endTime, notes } = endBreakDto;

    const attendance = await this.attendanceModel.findById(attendanceId);
    if (!attendance) {
      throw new NotFoundException("Attendance record not found");
    }

    const breakItem = attendance.breaks.find(
      (breakItem: any) => breakItem._id.toString() === breakId,
    );
    if (!breakItem) {
      throw new NotFoundException("Break not found");
    }

    if (!breakItem.isActive) {
      throw new BadRequestException("This break is already ended");
    }

    const endDateTime = new Date(endTime);
    const durationInMinutes =
      (endDateTime.getTime() - breakItem.startTime.getTime()) / (1000 * 60);

    breakItem.endTime = endDateTime;
    breakItem.duration = durationInMinutes;
    breakItem.isActive = false;
    if (notes) breakItem.notes = notes;

    // Recalculate break hours
    attendance.totalBreakHours = this.calculateBreakHours(attendance.breaks);

    // **KEY FIX**: Properly calculate net work hours after break ends
    if (attendance.totalWorkHours) {
      attendance.netWorkHours =
        attendance.totalWorkHours - attendance.totalBreakHours;
    }

    // Update status based on net work hours if checked out
    // >= 7 hours = Present, >= 4 AND < 7 hours = Half Day, < 4 hours = Absent
    if (attendance.checkOutTime) {
      if (attendance.netWorkHours >= 7) {
        attendance.status =
          attendance.status === AttendanceStatus.LATE
            ? AttendanceStatus.LATE
            : AttendanceStatus.PRESENT;
      } else if (attendance.netWorkHours >= 4) {
        attendance.status = AttendanceStatus.HALF_DAY;
      } else {
        attendance.status = AttendanceStatus.ABSENT;
      }
    }

    const savedAttendance = await attendance.save();

    // Clear employee cache to ensure fresh status
    this.employeesService.clearEmployeeCache(attendance.userId.toString());

    return savedAttendance;
  }

  /**
   * Get attendance for a user on a specific date
   */
  async getAttendanceByDate(
    userId: string,
    date: Date,
  ): Promise<AttendanceDocument | null> {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    return this.attendanceModel.findOne({
      $or: [{ userId: new Types.ObjectId(userId) }, { userId: userId }],
      date: { $gte: startOfDay, $lte: endOfDay },
    });
  }

  /**
   * Check if a user is a functional manager (has users with this user as functionalManager)
   */
  async isFunctionalManager(userId: string): Promise<boolean> {
    const userObjectId = new Types.ObjectId(userId);
    const count = await this.userModel.countDocuments({
      $or: [{ functionalManager: userId }, { functionalManager: userObjectId }],
    });
    return count > 0;
  }

  /**
   * Check if a user is a reporting manager (has users with this user as reportingManager)
   */
  async isReportingManager(userId: string): Promise<boolean> {
    const userObjectId = new Types.ObjectId(userId);
    const count = await this.userModel.countDocuments({
      $or: [{ reportingManager: userId }, { reportingManager: userObjectId }],
    });
    return count > 0;
  }

  /**
   * Get all direct reportees for a reporting manager
   */
  async getDirectReportees(managerId: string): Promise<string[]> {
    const managerObjectId = new Types.ObjectId(managerId);
    const reportees = await this.userModel
      .find({
        $or: [
          { reportingManager: managerId },
          { reportingManager: managerObjectId },
        ],
      })
      .select("_id")
      .exec();

    return reportees.map((user) => user._id.toString());
  }

  /**
   * Get all reportees in the lower hierarchy for a functional manager (recursive)
   * This includes all users who have this manager as functionalManager, plus their reporting managers
   */
  async getFunctionalManagerReportees(managerId: string): Promise<string[]> {
    const managerObjectId = new Types.ObjectId(managerId);
    const reporteeIds = new Set<string>();

    // Get all users who have this manager as functionalManager
    const directFunctionalReportees = await this.userModel
      .find({
        $or: [
          { functionalManager: managerId },
          { functionalManager: managerObjectId },
        ],
      })
      .select("_id reportingManager")
      .exec();

    for (const reportee of directFunctionalReportees) {
      const reporteeId = reportee._id.toString();
      reporteeIds.add(reporteeId);

      // Also include their reporting manager if they have one
      if (reportee.reportingManager) {
        const reportingManager = reportee.reportingManager as any;
        const reportingManagerId =
          reportingManager instanceof Types.ObjectId
            ? reportingManager.toString()
            : String(reportingManager);
        reporteeIds.add(reportingManagerId);
      }

      // Recursively get all reportees under this functional reportee
      const nestedReportees =
        await this.getFunctionalManagerReportees(reporteeId);
      nestedReportees.forEach((id) => reporteeIds.add(id));
    }

    return Array.from(reporteeIds);
  }

  /**
   * Get attendance report with combined data (employees, attendance table, summaries, holidays)
   */
  async getAttendanceReport(
    reportDto: AttendanceReportDto,
  ): Promise<AttendanceReportResponse> {
    const {
      userId,
      startDate,
      endDate,
      status,
      isHalfDay,
      userIds,
      month,
      year,
      department,
      page,
      limit,
      search,
      statuses,
    } = reportDto;

    // Determine month and year from dates or params
    const reportYear =
      year ||
      (startDate
        ? new Date(startDate).getFullYear()
        : new Date().getFullYear());
    const reportMonth =
      month ||
      (startDate
        ? new Date(startDate).getMonth() + 1
        : new Date().getMonth() + 1);

    // Calculate date range for the month
    const monthStartDate =
      startDate || `${reportYear}-${String(reportMonth).padStart(2, "0")}-01`;
    const monthEndDate =
      endDate ||
      `${reportYear}-${String(reportMonth).padStart(2, "0")}-${new Date(
        reportYear,
        reportMonth,
        0,
      ).getDate()}`;

    const daysInMonth = new Date(reportYear, reportMonth, 0).getDate();

    // 1. Fetch employees
    const employeesResult = await this.fetchEmployeesForReport(
      userId,
      userIds,
      department,
      statuses,
      search,
      page,
      limit,
      reportYear,
      reportMonth,
    );

    const employees = employeesResult.employees;
    const totalEmployees = employeesResult.total;
    const employeeIds = employees.map((emp) => emp._id);

    // 2. Fetch attendance records for these employees
    const attendanceRecords = await this.fetchAttendanceRecords(
      employeeIds,
      monthStartDate,
      monthEndDate,
      status,
      isHalfDay,
    );

    // 3. Fetch approved leave requests for these employees
    const leaveRequests = await this.fetchApprovedLeaveRequests(
      employeeIds,
      monthStartDate,
      monthEndDate,
    );

    // 4. Fetch holidays for the year
    const holidays = await this.fetchHolidays(reportYear);

    // 5. Generate user-centric data with attendance status and summaries embedded
    const users: UserAttendanceData[] = this.generateUserAttendanceData(
      employees,
      attendanceRecords,
      leaveRequests,
      reportYear,
      reportMonth,
      daysInMonth,
    );

    // 6. Build and return the response
    const response: AttendanceReportResponse = {
      users,
      holidays,
    };

    // Add pagination if page and limit are provided
    if (page !== undefined && limit !== undefined) {
      response.pagination = {
        page,
        limit,
        total: totalEmployees,
      };
    }

    return response;
  }

  /**
   * Fetch employees for the attendance report
   */
  private async fetchEmployeesForReport(
    userId?: string,
    userIds?: string[],
    department?: string,
    statuses?: string,
    search?: string,
    page?: number,
    limit?: number,
    year?: number,
    month?: number,
  ): Promise<{ employees: any[]; total: number }> {
    const query: any = { isSuperAdmin: false };

    // Filter by specific user IDs
    if (userIds && Array.isArray(userIds) && userIds.length > 0) {
      const objectIds = userIds
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));
      query._id = { $in: objectIds };
    } else if (userId) {
      query._id = new Types.ObjectId(userId);
    }

    // Filter by department
    if (department && department.trim() !== "") {
      query.department = department;
    }

    // Filter by status
    if (statuses && statuses.trim() !== "") {
      const statusList = statuses.split(",").map((s) => s.trim().toLowerCase());
      query.status = { $in: statusList };
    }

    // Add search filter
    if (search && search.trim() !== "") {
      const searchRegex = new RegExp(search.trim(), "i");
      query.$or = [
        { firstName: searchRegex },
        { lastName: searchRegex },
        { name: searchRegex },
        { employeeId: searchRegex },
        { workEmail: searchRegex },
      ];
    }

    // For month/year filtering - include employees who were active during that period
    if (year && month) {
      const reportStartDate = new Date(year, month - 1, 1);
      query.$and = [
        ...(query.$and || []),
        {
          $or: [
            { status: "active" },
            {
              status: "inactive",
              $or: [
                { deactivatedAt: { $gte: reportStartDate } },
                { deactivatedAt: { $exists: false } },
                { deactivatedAt: null },
              ],
            },
            {
              status: "terminated",
              $or: [
                { terminatedAt: { $gte: reportStartDate } },
                { terminatedAt: { $exists: false } },
                { terminatedAt: null },
              ],
            },
          ],
        },
      ];
    }

    const total = await this.userModel.countDocuments(query).exec();

    let queryBuilder = this.userModel
      .find(query)
      .select(
        "_id name firstName lastName workEmail department employeeId joiningDate status deactivatedAt terminatedAt",
      )
      .sort({ firstName: 1, lastName: 1 })
      .lean();

    // Apply pagination if provided
    if (page !== undefined && limit !== undefined && page > 0 && limit > 0) {
      const skip = (page - 1) * limit;
      queryBuilder = queryBuilder.skip(skip).limit(limit);
    }

    const users = await queryBuilder.exec();

    const employees = users.map((user: any) => ({
      _id: user._id.toString(),
      name:
        user.name || `${user.firstName || ""} ${user.lastName || ""}`.trim(),
      workEmail: user.workEmail || "",
      department: user.department || "",
      employeeId: user.employeeId,
      firstName: user.firstName,
      lastName: user.lastName || null,
      joiningDate: user.joiningDate,
      status: user.status,
      deactivatedAt: user.deactivatedAt?.toISOString?.() || user.deactivatedAt,
      terminatedAt: user.terminatedAt?.toISOString?.() || user.terminatedAt,
    }));

    return { employees, total };
  }

  /**
   * Fetch attendance records for given employee IDs and date range
   */
  private async fetchAttendanceRecords(
    employeeIds: string[],
    startDate: string,
    endDate: string,
    status?: AttendanceStatus,
    isHalfDay?: boolean,
  ): Promise<any[]> {
    if (employeeIds.length === 0) {
      return [];
    }

    const query: any = {
      date: {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      },
    };

    // Build user ID conditions
    const objectIds = employeeIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));

    query.$or = [
      { userId: { $in: objectIds } },
      { userId: { $in: employeeIds } },
    ];

    if (status) query.status = status;
    if (isHalfDay !== undefined) query.isHalfDay = isHalfDay;

    let attendanceRecords = await this.attendanceModel
      .find(query)
      .populate(
        "userId",
        "name workEmail department status isActive joiningDate",
      )
      .populate("approvedBy", "name")
      .sort({ date: -1 })
      .lean()
      .exec();

    // Also get approved regularizations
    const regularizationQuery: any = {
      status: "approved",
      date: {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      },
      userId: { $in: objectIds },
    };

    const approvedRegularizations = await this.regularizationModel
      .find(regularizationQuery)
      .populate("userId", "name workEmail department status")
      .lean()
      .exec();

    // Apply regularizations to attendance records
    for (const regularization of approvedRegularizations) {
      const regularizationDate = new Date(regularization.date);
      const regUserId = (regularization.userId as any)?._id?.toString();

      const existingRecordIndex = attendanceRecords.findIndex((record) => {
        const recordUserId = (record.userId as any)?._id?.toString();
        const recordDate = new Date(record.date);
        return (
          recordUserId === regUserId &&
          recordDate.toDateString() === regularizationDate.toDateString()
        );
      });

      if (existingRecordIndex === -1) {
        // Create virtual record for regularization
        const regCheckInTime = regularization.requestedCheckInTime as Date;
        const regCheckOutTime = regularization.requestedCheckOutTime as Date;
        const regularizationHours = this.calculateWorkHours(
          new Date(regCheckInTime),
          new Date(regCheckOutTime),
        );

        // Determine status: >= 7 hours = Present, 4-7 hours = Half Day, < 4 hours = Absent
        let virtualStatus = "absent";
        let virtualIsHalfDay = false;
        if (regularizationHours >= 7) {
          virtualStatus = "present";
          virtualIsHalfDay = false;
        } else if (regularizationHours >= 4) {
          virtualStatus = "half_day";
          virtualIsHalfDay = true;
        }

        const virtualRecord = {
          _id: `virtual_${regularization._id}`,
          userId: regularization.userId,
          date: regularizationDate,
          checkInTime: regCheckInTime,
          checkOutTime: regCheckOutTime,
          status: virtualStatus,
          isRegularized: true,
          regularizationId: regularization._id?.toString(),
          breaks: [],
          isHalfDay: virtualIsHalfDay,
          totalWorkHours: regularizationHours,
          totalBreakHours: 0,
          netWorkHours: regularizationHours,
          notes: `Regularized: ${regularization.reason}`,
        };

        attendanceRecords.push(virtualRecord as any);
      } else {
        // Apply regularization to existing record
        const existingRecord = attendanceRecords[existingRecordIndex] as any;
        const regCheckInTime = new Date(
          regularization.requestedCheckInTime as Date,
        );
        const regCheckOutTime = new Date(
          regularization.requestedCheckOutTime as Date,
        );

        const currentCheckInTime = new Date(existingRecord.checkInTime);
        const currentCheckOutTime = existingRecord.checkOutTime
          ? new Date(existingRecord.checkOutTime)
          : null;

        const finalCheckInTime = new Date(
          Math.min(currentCheckInTime.getTime(), regCheckInTime.getTime()),
        );
        const finalCheckOutTime = currentCheckOutTime
          ? new Date(
              Math.max(
                currentCheckOutTime.getTime(),
                regCheckOutTime.getTime(),
              ),
            )
          : regCheckOutTime;

        const totalWorkHours = this.calculateWorkHours(
          finalCheckInTime,
          finalCheckOutTime,
        );
        const totalBreakHours = this.calculateBreakHours(
          existingRecord.breaks || [],
        );
        const netWorkHours = totalWorkHours - totalBreakHours;

        existingRecord.checkInTime = finalCheckInTime;
        existingRecord.checkOutTime = finalCheckOutTime;
        existingRecord.totalWorkHours = totalWorkHours;
        existingRecord.totalBreakHours = totalBreakHours;
        existingRecord.netWorkHours = netWorkHours;
        existingRecord.isRegularized = true;
        existingRecord.regularizationId = regularization._id?.toString();

        // >= 7 hours = Present, >= 4 AND < 7 hours = Half Day, < 4 hours = Absent
        if (netWorkHours >= 7) {
          existingRecord.status = "present";
          existingRecord.isHalfDay = false;
        } else if (netWorkHours >= 4) {
          existingRecord.status = "half_day";
          existingRecord.isHalfDay = true;
        } else {
          existingRecord.status = "absent";
          existingRecord.isHalfDay = false;
        }
      }
    }

    return attendanceRecords;
  }

  /**
   * Fetch approved leave requests for given employee IDs and date range
   */
  private async fetchApprovedLeaveRequests(
    employeeIds: string[],
    startDate: string,
    endDate: string,
  ): Promise<any[]> {
    if (employeeIds.length === 0) {
      return [];
    }

    try {
      const result = await this.leaveService.findAllWithFilters({
        fromDate: startDate,
        toDate: endDate,
        status: "approved,approved_admin",
      });

      // Handle both array and paginated response
      const leaves = Array.isArray(result) ? result : result.data || [];

      // Filter to only include leaves for the requested employee IDs
      const filteredLeaves = leaves.filter((leave: any) => {
        const leaveUserId =
          typeof leave.userId === "string"
            ? leave.userId
            : leave.userId?.toString?.();
        return employeeIds.includes(leaveUserId);
      });

      return filteredLeaves;
    } catch (error) {
      console.error("Error fetching leave requests:", error);
      return [];
    }
  }

  /**
   * Fetch holidays for a given year
   */
  private async fetchHolidays(year: number): Promise<any[]> {
    try {
      const result = await this.holidayService.findAll({ year });
      // Handle both array and paginated response
      return Array.isArray(result) ? result : result.data || [];
    } catch (error) {
      console.error("Error fetching holidays:", error);
      return [];
    }
  }

  /**
   * Get leave status label from leave type
   */
  private getLeaveStatusLabel(leaveType: string): string {
    switch (leaveType?.toLowerCase()) {
      case "earned":
        return "EL";
      case "sick":
        return "SL";
      case "lwp":
        return "LWP";
      case "wfh":
        return "WFH";
      case "flexi_weekend":
        return "FWL";
      case "compensatory_leave":
        return "CPL";
      case "optional_holiday":
        return "OH";
      default:
        return "EL";
    }
  }

  /**
   * Get attendance status label
   */
  private getAttendanceStatusLabel(status: string): string {
    switch (status?.toLowerCase()) {
      case "present":
        return "P";
      case "absent":
        return "A";
      case "half_day":
        return "HD";
      case "leave":
        return "EL";
      case "sick_leave":
        return "SL";
      case "lwp":
        return "LWP";
      case "late":
        return "P"; // Show late as present
      default:
        return status?.toUpperCase?.() || "";
    }
  }

  /**
   * Generate user-centric attendance data with attendance status and summary embedded in each user
   */
  private generateUserAttendanceData(
    employees: any[],
    attendanceRecords: any[],
    leaveRequests: any[],
    year: number,
    month: number,
    daysInMonth: number,
  ): UserAttendanceData[] {
    // Build leave days map: employeeId -> { day: leaveType }
    const employeeLeaveDays: { [key: string]: { [key: string]: string } } = {};
    const employeeHalfDayLeaves: { [key: string]: Set<string> } = {};

    for (const request of leaveRequests) {
      const reqStatus = request.status?.toLowerCase?.();
      if (reqStatus !== "approved" && reqStatus !== "approved_admin") continue;

      const employeeId =
        typeof request.userId === "string"
          ? request.userId
          : request.userId?.toString?.();

      if (!employeeId) continue;

      // Parse dates
      const requestStartDate = new Date(request.startDate);
      requestStartDate.setHours(0, 0, 0, 0);
      const requestEndDate = new Date(request.endDate);
      requestEndDate.setHours(23, 59, 59, 999);

      // Check overlap with selected month
      const monthStart = new Date(year, month - 1, 1);
      monthStart.setHours(0, 0, 0, 0);
      const monthEnd = new Date(year, month, 0);
      monthEnd.setHours(23, 59, 59, 999);

      if (requestStartDate <= monthEnd && requestEndDate >= monthStart) {
        if (!employeeLeaveDays[employeeId]) {
          employeeLeaveDays[employeeId] = {};
        }
        if (!employeeHalfDayLeaves[employeeId]) {
          employeeHalfDayLeaves[employeeId] = new Set<string>();
        }

        // Calculate overlapping days
        const overlapStart = new Date(
          Math.max(requestStartDate.getTime(), monthStart.getTime()),
        );
        const overlapEnd = new Date(
          Math.min(requestEndDate.getTime(), monthEnd.getTime()),
        );

        for (
          let d = new Date(overlapStart);
          d <= overlapEnd;
          d.setDate(d.getDate() + 1)
        ) {
          const dayOfMonth = d.getDate().toString();
          employeeLeaveDays[employeeId][dayOfMonth] = this.getLeaveStatusLabel(
            request.leaveType,
          );

          if (request.isHalfDay) {
            employeeHalfDayLeaves[employeeId].add(dayOfMonth);
          }
        }
      }
    }

    // Build attendance map: employeeId -> day -> record
    const attendanceMap: { [key: string]: { [key: string]: any } } = {};
    // Build attendance records map: employeeId -> records[]
    const attendanceRecordsMap: { [key: string]: any[] } = {};

    for (const record of attendanceRecords) {
      const employeeId =
        (record.userId as any)?._id?.toString?.() ||
        (typeof record.userId === "string" ? record.userId : null);

      if (!employeeId) continue;

      const recordDate = new Date(record.date);
      // Use IST day extraction to ensure consistent behavior regardless of server timezone
      const day = this.getISTDayOfMonth(recordDate).toString();

      if (!attendanceMap[employeeId]) {
        attendanceMap[employeeId] = {};
      }
      attendanceMap[employeeId][day] = record;

      // Also collect raw records per employee
      if (!attendanceRecordsMap[employeeId]) {
        attendanceRecordsMap[employeeId] = [];
      }
      attendanceRecordsMap[employeeId].push(record);
    }

    // Process each employee and build user-centric data
    const users: UserAttendanceData[] = [];

    for (const employee of employees) {
      const employeeId = employee._id;
      const attendanceStatus: AttendanceDayStatus = {};

      let presentDays = 0;
      let absentDays = 0;
      let halfDays = 0;
      let leaveDays = 0;
      let totalWorkHours = 0;
      let totalBreakHours = 0;
      let netWorkHours = 0;

      const employeeAttendance = attendanceMap[employeeId] || {};
      const employeeLeaves = employeeLeaveDays[employeeId] || {};
      const employeeHalfDays = employeeHalfDayLeaves[employeeId] || new Set();

      for (let day = 1; day <= daysInMonth; day++) {
        const dayStr = day.toString();
        const record = employeeAttendance[dayStr];
        const hasLeaveForDay = employeeLeaves[dayStr];
        const isHalfDayLeave = employeeHalfDays.has(dayStr);

        let status = "";

        if (record) {
          const workHours = record.netWorkHours || 0;

          // Accumulate hours
          totalWorkHours += record.totalWorkHours || 0;
          totalBreakHours += record.totalBreakHours || 0;
          netWorkHours += record.netWorkHours || 0;

          if (isHalfDayLeave && hasLeaveForDay) {
            // Half-day leave with attendance - show combined status like "P/EL"
            // Format: P/{LeaveType} to indicate half-day present + half-day leave
            status = `P/${hasLeaveForDay}`;
            presentDays += 0.5; // Half day present
            leaveDays += 0.5; // Half day leave
          } else if (hasLeaveForDay) {
            // Full-day leave but has attendance (partial day)
            status = hasLeaveForDay;
            leaveDays++;
          } else if (workHours < 4) {
            // Less than 4 hours work = absent
            status = "A";
            absentDays++;
          } else if (workHours >= 4 && workHours < 7) {
            // 4-7 hours work = half day
            status = "HD";
            halfDays++;
          } else {
            // 7+ hours = present
            status = "P";
            presentDays++;
          }
        } else if (hasLeaveForDay) {
          // No attendance record but has leave
          if (isHalfDayLeave) {
            // Half-day leave without attendance record - show just the leave type with HD indicator
            status = `HD/${hasLeaveForDay}`;
            leaveDays += 0.5;
          } else {
            // Full-day leave
            status = hasLeaveForDay;
            leaveDays++;
          }
        }

        // Only add to attendanceStatus if there's a status
        if (status) {
          attendanceStatus[dayStr] = status;
        }
      }

      // Calculate total absent days (including half days as 0.5)
      const totalAbsentDays = absentDays + halfDays * 0.5;

      const summary: AttendanceSummary = {
        totalDays: daysInMonth,
        presentDays: Math.round(presentDays * 100) / 100, // Round to handle 0.5 values
        absentDays: Math.round(totalAbsentDays * 100) / 100,
        halfDays,
        leaveDays: Math.round(leaveDays * 100) / 100, // Round to handle 0.5 values
        totalLeaves: Math.round(leaveDays * 100) / 100,
        totalWorkHours: Math.round(totalWorkHours * 100) / 100,
        totalBreakHours: Math.round(totalBreakHours * 100) / 100,
        netWorkHours: Math.round(netWorkHours * 100) / 100,
      };

      // Build user-centric object with all data embedded
      const userData: UserAttendanceData = {
        _id: employeeId,
        name: employee.name,
        workEmail: employee.workEmail,
        department: employee.department,
        employeeId: employee.employeeId,
        firstName: employee.firstName,
        lastName: employee.lastName || null,
        joiningDate: employee.joiningDate,
        status: employee.status,
        deactivatedAt: employee.deactivatedAt,
        terminatedAt: employee.terminatedAt,
        // Embedded attendance data
        attendanceStatus,
        summary,
        attendanceRecords: attendanceRecordsMap[employeeId] || [],
      };

      users.push(userData);
    }

    return users;
  }

  /**
   * Update attendance status (admin only)
   */
  async updateAttendanceStatus(
    updateDto: UpdateAttendanceStatusDto,
  ): Promise<AttendanceDocument> {
    const { attendanceId, status, isHalfDay, notes } = updateDto;

    const attendance = await this.attendanceModel.findById(attendanceId);
    if (!attendance) {
      throw new NotFoundException("Attendance record not found");
    }

    attendance.status = status;
    if (isHalfDay !== undefined) attendance.isHalfDay = isHalfDay;
    if (notes) attendance.notes = notes;

    return attendance.save();
  }

  /**
   * Bulk update attendance (admin only)
   */
  async bulkUpdateAttendance(bulkDto: BulkAttendanceUpdateDto): Promise<any> {
    const { attendances } = bulkDto;
    const results = [];

    for (const attendanceData of attendances) {
      try {
        const existingAttendance = await this.getAttendanceByDate(
          attendanceData.userId,
          new Date(attendanceData.date),
        );

        if (existingAttendance) {
          // Update existing attendance
          existingAttendance.status = attendanceData.status;
          if (attendanceData.isHalfDay !== undefined) {
            existingAttendance.isHalfDay = attendanceData.isHalfDay;
          }
          if (attendanceData.notes) {
            existingAttendance.notes = attendanceData.notes;
          }
          await existingAttendance.save();
          results.push({
            userId: attendanceData.userId,
            date: attendanceData.date,
            action: "updated",
          });
        } else {
          // Create new attendance record with default values for required fields
          const defaultCheckInTime = new Date(
            `${attendanceData.date}T09:00:00.000Z`,
          );
          const newAttendance = new this.attendanceModel({
            userId: new Types.ObjectId(attendanceData.userId),
            date: new Date(attendanceData.date),
            status: attendanceData.status,
            isHalfDay: attendanceData.isHalfDay || false,
            notes: attendanceData.notes,
            // Provide default values for required fields
            checkInTime: defaultCheckInTime,
            checkInLocation: {
              latitude: this.OFFICE_LATITUDE,
              longitude: this.OFFICE_LONGITUDE,
            },
            // Initialize work hours as 0 since no checkout time is provided
            totalWorkHours: 0,
            totalBreakHours: 0,
            netWorkHours: 0,
          });
          await newAttendance.save();
          results.push({
            userId: attendanceData.userId,
            date: attendanceData.date,
            action: "created",
          });
        }
      } catch (error) {
        results.push({
          userId: attendanceData.userId,
          date: attendanceData.date,
          action: "error",
          error: error.message,
        });
      }
    }

    return results;
  }

  /**
   * Get attendance statistics
   */
  async getAttendanceStats(
    userId?: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<any> {
    const query: any = {};

    if (userId) query.userId = userId;
    if (startDate && endDate) {
      query.date = { $gte: startDate, $lte: endDate };
    }

    const stats = await this.attendanceModel.aggregate([
      { $match: query },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          totalWorkHours: { $sum: "$netWorkHours" },
          avgWorkHours: { $avg: "$netWorkHours" },
        },
      },
    ]);

    return stats;
  }

  /**
   * Get office timing configuration
   */
  getOfficeTiming() {
    return {
      startHour: this.OFFICE_START_HOUR,
      startMinute: this.OFFICE_START_MINUTE,
      startTime:
        process.env.OFFICE_START_TIME ||
        `${this.OFFICE_START_HOUR.toString().padStart(2, "0")}:${this.OFFICE_START_MINUTE.toString().padStart(2, "0")}`,
    };
  }

  private async handleForgottenCheckout(
    userId: string,
    currentDate: string,
  ): Promise<void> {
    try {
      // Get yesterday's date
      const today = new Date(currentDate);
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);

      // Check if user has an open attendance record from yesterday (checked in but not checked out)
      const yesterdayAttendance = await this.attendanceModel.findOne({
        $or: [
          { userId: new Types.ObjectId(userId) }, // ObjectId format
          { userId: userId }, // String format (for legacy records)
        ],
        date: {
          $gte: new Date(
            yesterday.getFullYear(),
            yesterday.getMonth(),
            yesterday.getDate(),
          ),
          $lt: new Date(
            yesterday.getFullYear(),
            yesterday.getMonth(),
            yesterday.getDate() + 1,
          ),
        },
        checkOutTime: null, // User forgot to checkout
      });

      if (yesterdayAttendance) {
        // Set checkout time to 12:00 AM (midnight) of the current day
        const midnightCheckout = new Date(currentDate);
        midnightCheckout.setHours(0, 0, 0, 0); // 12:00 AM

        // Update the attendance record with automatic checkout
        await this.attendanceModel.updateOne(
          { _id: yesterdayAttendance._id },
          {
            $set: {
              checkOutTime: midnightCheckout,
              notes: yesterdayAttendance.notes
                ? `${yesterdayAttendance.notes} [Auto-checkout at 12:00 AM - User forgot to checkout]`
                : "Auto-checkout at 12:00 AM - User forgot to checkout",
            },
          },
        );

        console.log(
          `Auto-checkout applied for user ${userId} on ${yesterday.toDateString()} at 12:00 AM`,
        );
      }
    } catch (error) {
      console.error("Error handling forgotten checkout:", error);
      // Don't throw error to prevent blocking the check-in process
    }
  }

  /**
   * Get calendar data for a specific user and month
   */
  async getCalendarData(calendarDto: CalendarDto): Promise<CalendarResponse> {
    const { userId, month, year } = calendarDto;

    if (!userId) {
      throw new BadRequestException("UserId is required");
    }

    if (month < 1 || month > 12) {
      throw new BadRequestException("Month must be between 1 and 12");
    }

    // Calculate date range for the month
    const monthStartDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const monthEndDate = `${year}-${String(month).padStart(2, "0")}-${new Date(
      year,
      month,
      0,
    ).getDate()}`;

    const daysInMonth = new Date(year, month, 0).getDate();

    // 1. Fetch attendance records for the user
    const attendanceRecords = await this.fetchAttendanceRecords(
      [userId],
      monthStartDate,
      monthEndDate,
    );

    // 2. Fetch approved leave requests for the user
    const leaveRequests = await this.fetchApprovedLeaveRequests(
      [userId],
      monthStartDate,
      monthEndDate,
    );

    // 3. Fetch holidays for the year
    const holidays = await this.fetchHolidays(year);

    // 4. Build leave days map
    const leaveDaysMap: { [day: string]: string } = {};
    const halfDayLeaves = new Set<string>();

    for (const request of leaveRequests) {
      const reqStatus = request.status?.toLowerCase?.();
      if (reqStatus !== "approved" && reqStatus !== "approved_admin") continue;

      const requestStartDate = new Date(request.startDate);
      requestStartDate.setHours(0, 0, 0, 0);
      const requestEndDate = new Date(request.endDate);
      requestEndDate.setHours(23, 59, 59, 999);

      // Check overlap with selected month
      const monthStart = new Date(year, month - 1, 1);
      monthStart.setHours(0, 0, 0, 0);
      const monthEnd = new Date(year, month, 0);
      monthEnd.setHours(23, 59, 59, 999);

      if (requestStartDate <= monthEnd && requestEndDate >= monthStart) {
        const overlapStart = new Date(
          Math.max(requestStartDate.getTime(), monthStart.getTime()),
        );
        const overlapEnd = new Date(
          Math.min(requestEndDate.getTime(), monthEnd.getTime()),
        );

        for (
          let d = new Date(overlapStart);
          d <= overlapEnd;
          d.setDate(d.getDate() + 1)
        ) {
          const dayOfMonth = d.getDate().toString();
          leaveDaysMap[dayOfMonth] = this.getLeaveStatusLabel(
            request.leaveType,
          );

          if (request.isHalfDay) {
            halfDayLeaves.add(dayOfMonth);
          }
        }
      }
    }

    // 5. Build attendance map by day
    const attendanceMap: { [day: string]: any } = {};
    for (const record of attendanceRecords) {
      const recordDate = new Date(record.date);
      // Use IST day extraction to ensure consistent behavior regardless of server timezone
      const day = this.getISTDayOfMonth(recordDate).toString();
      attendanceMap[day] = record;
    }

    // 6. Build holidays map by day
    const holidaysMap: { [day: string]: any } = {};
    for (const holiday of holidays) {
      const holidayDate = new Date(holiday.date);
      // Use IST-aware date extraction for holidays
      if (
        this.getISTYear(holidayDate) === year &&
        this.getISTMonth(holidayDate) + 1 === month
      ) {
        const day = this.getISTDayOfMonth(holidayDate).toString();
        holidaysMap[day] = holiday;
      }
    }

    // 7. Build calendar days array
    const days: CalendarDayData[] = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const dayStr = day.toString();
      const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const record = attendanceMap[dayStr];
      const hasLeaveForDay = leaveDaysMap[dayStr];
      const isHalfDayLeave = halfDayLeaves.has(dayStr);
      const holiday = holidaysMap[dayStr];

      let status = "";

      // Determine status
      // Work hours rule: < 4 hours = Absent, 4-7 hours = Half Day, >= 7 hours = Present
      // For holidays: Mandatory holidays show "HL", Optional holidays show "OH" only if user has approved optional leave
      if (holiday && holiday.isMandatory !== false) {
        // Mandatory holiday - always show HL
        status = "HL";
      } else if (holiday && holiday.isMandatory === false && hasLeaveForDay === "OH") {
        // Optional holiday with approved optional leave - show OH
        status = "OH";
      } else if (record) {
        const workHours = record.totalWorkHours || 0;

        if (isHalfDayLeave && hasLeaveForDay) {
          status = `P/${hasLeaveForDay}`;
        } else if (hasLeaveForDay) {
          status = hasLeaveForDay;
        } else if (workHours < 4) {
          status = "A"; // Absent
        } else if (workHours >= 4 && workHours < 7) {
          status = "HD"; // Half Day
        } else {
          status = "P"; // Present (7+ hours)
        }
      } else if (hasLeaveForDay) {
        if (isHalfDayLeave) {
          status = `HD/${hasLeaveForDay}`;
        } else {
          status = hasLeaveForDay;
        }
      }

      const dayData: CalendarDayData = {
        day,
        date,
        status: status || "",
        notes: record?.notes,
        checkInTime: record?.checkInTime
          ? new Date(record.checkInTime).toISOString()
          : undefined,
        checkOutTime: record?.checkOutTime
          ? new Date(record.checkOutTime).toISOString()
          : undefined,
        isHoliday: !!holiday,
        holidayName: holiday?.name,
      };

      days.push(dayData);
    }

    return {
      month,
      year,
      days,
      holidays: holidays.filter((h) => {
        const holidayDate = new Date(h.date);
        return (
          holidayDate.getFullYear() === year &&
          holidayDate.getMonth() + 1 === month
        );
      }),
    };
  }
}
