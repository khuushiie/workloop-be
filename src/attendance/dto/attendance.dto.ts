import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsDateString,
  IsBoolean,
  IsArray,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { AttendanceStatus, BreakType } from "../schemas/attendance.schema";

export class LocationDto {
  @IsNumber()
  latitude: number;

  @IsNumber()
  longitude: number;
}

export class BreakDto {
  @IsEnum(BreakType)
  type: BreakType;

  @IsDateString()
  startTime: string;

  @IsOptional()
  @IsDateString()
  endTime?: string;

  @IsOptional()
  @IsNumber()
  duration?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CheckInDto {
  @IsOptional()
  @IsString()
  userId?: string;

  @IsDateString()
  date: string;

  @IsDateString()
  checkInTime: string;

  @ValidateNested()
  @Type(() => LocationDto)
  checkInLocation: LocationDto;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CheckOutDto {
  @IsOptional()
  @IsString()
  attendanceId?: string;

  @IsDateString()
  checkOutTime: string;

  @ValidateNested()
  @Type(() => LocationDto)
  checkOutLocation: LocationDto;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class StartBreakDto {
  @IsOptional()
  @IsString()
  attendanceId?: string;

  @IsEnum(BreakType)
  type: BreakType;

  @IsDateString()
  startTime: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class EndBreakDto {
  @IsOptional()
  @IsString()
  attendanceId?: string;

  @IsOptional()
  @IsString()
  breakId?: string;

  @IsDateString()
  endTime: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateAttendanceStatusDto {
  @IsString()
  attendanceId: string;

  @IsEnum(AttendanceStatus)
  status: AttendanceStatus;

  @IsOptional()
  @IsBoolean()
  isHalfDay?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class AttendanceReportDto {
  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  userIds?: string[];

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsEnum(AttendanceStatus)
  status?: AttendanceStatus;

  @IsOptional()
  @IsBoolean()
  isHalfDay?: boolean;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  month?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  year?: number;

  @IsOptional()
  @IsString()
  department?: string;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  page?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limit?: number;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  statuses?: string;
}

// Response interfaces for the combined attendance report
export interface AttendanceDayStatus {
  [day: string]: string; // e.g., "1": "P", "2": "A", "3": "EL"
}

export interface AttendanceSummary {
  totalDays: number;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  leaveDays: number;
  totalLeaves: number;
  totalWorkHours: number;
  totalBreakHours: number;
  netWorkHours: number;
}

// Location interface for check-in/check-out
export interface AttendanceLocation {
  latitude: number;
  longitude: number;
}

// Break record interface
export interface AttendanceBreakRecord {
  type: string;
  startTime: string;
  endTime?: string;
  duration?: number;
  isActive?: boolean;
  notes?: string;
}

// User info embedded in attendance record (from populated userId)
export interface AttendanceRecordUser {
  _id: string;
  name: string;
  workEmail: string;
  department: string;
  joiningDate?: string;
  isActive?: boolean;
}

// Full attendance record interface
export interface AttendanceRecord {
  _id: string;
  userId: AttendanceRecordUser;
  date: string;
  checkInTime: string;
  checkOutTime?: string;
  status: string;
  checkInLocation: AttendanceLocation;
  checkOutLocation?: AttendanceLocation;
  breaks?: AttendanceBreakRecord[];
  totalWorkHours?: number;
  totalBreakHours?: number;
  netWorkHours?: number;
  isHalfDay: boolean;
  isRegularized?: boolean;
  regularizationId?: string;
  notes?: string;
  approvedBy?: string;
  approvedAt?: string;
  isApproved?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

// Holiday interface
export interface HolidayRecord {
  _id: string;
  name: string;
  date: string;
  description?: string;
  isMandatory: boolean;
  year: number;
}

// User-centric data structure - each user contains all their attendance data
export interface UserAttendanceData {
  _id: string;
  name: string;
  workEmail: string;
  department: string;
  employeeId?: string;
  firstName?: string;
  lastName?: string;
  joiningDate?: string;
  status?: string;
  deactivatedAt?: string;
  terminatedAt?: string;
  // Attendance data embedded in user object
  attendanceStatus: AttendanceDayStatus;
  summary: AttendanceSummary;
  attendanceRecords: AttendanceRecord[];
}

export interface AttendanceReportResponse {
  users: UserAttendanceData[];
  holidays: HolidayRecord[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
  };
}

export class BulkAttendanceUpdateDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BulkAttendanceItemDto)
  attendances: BulkAttendanceItemDto[];
}

export class BulkAttendanceItemDto {
  @IsString()
  userId: string;

  @IsDateString()
  date: string;

  @IsEnum(AttendanceStatus)
  status: AttendanceStatus;

  @IsOptional()
  @IsBoolean()
  isHalfDay?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CalendarDto {
  @IsOptional()
  @IsString()
  userId?: string;

  @IsNumber()
  @Type(() => Number)
  month: number;

  @IsNumber()
  @Type(() => Number)
  year: number;
}

export interface CalendarDayData {
  day: number;
  date: string;
  status: string;
  notes?: string;
  checkInTime?: string;
  checkOutTime?: string;
  isHoliday?: boolean;
  holidayName?: string;
}

export interface CalendarResponse {
  month: number;
  year: number;
  days: CalendarDayData[];
  holidays: HolidayRecord[];
}
