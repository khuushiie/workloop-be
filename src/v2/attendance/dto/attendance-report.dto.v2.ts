import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { AttendanceStatus } from '../../common/constants';

/**
 * Query DTO for attendance report
 */
export class AttendanceReportQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Filter by department (ObjectId from master config, department category)',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsObjectId()
  department?: string;

  @ApiPropertyOptional({ description: 'Month (1-12)', example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(12)
  month?: number;

  @ApiPropertyOptional({ description: 'Year', example: 2026 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  year?: number;

  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Items per page', default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({
    description:
      'Search by user full name, first name, last name, or employee ID (case-insensitive)',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description:
      'Filter by specific user/employee (ObjectId). When set, report shows only this user.',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsObjectId()
  userId?: string;

  @ApiPropertyOptional({
    description: 'Filter by user status (active, inactive)',
    example: 'active',
  })
  @IsOptional()
  @IsString()
  statuses?: string;
}

/**
 * Attendance status for each day of the month
 * Key is day number as string ("1", "2", etc.)
 * Value is status code:
 * - Attendance: "P" (Present), "A" (Absent), "HD" (Half Day), "NM" (Not Marked)
 * - Leave codes: "EL" (Earned), "SL" (Sick), "LWP", "WFH", "FWL", "CPL", "OH" (Optional Holiday)
 * - Combined (Half-day leave + attendance): "P/EL", "P/SL", "P/LWP", "P/CPL", "P/WFH"
 * - Combined (Half-day leave without attendance): "HD/EL", "HD/SL", "HD/LWP", "HD/CPL", "HD/WFH"
 * - Holiday: "HL" (Holiday)
 */
export type AttendanceDayStatusV2 = Record<string, string>;

/**
 * Summary of attendance for the period
 */
export class AttendanceSummaryDtoV2 {
  @ApiProperty({ description: 'Total days in the period' })
  totalDays!: number;

  @ApiProperty({ description: 'Present days (including 0.5 for half days)' })
  presentDays!: number;

  @ApiProperty({ description: 'Absent days (including 0.5 for half days)' })
  absentDays!: number;

  @ApiProperty({ description: 'Number of half days' })
  halfDays!: number;

  @ApiProperty({
    description: 'Total leave days (including 0.5 for half-day leaves)',
  })
  leaveDays!: number;

  @ApiProperty({ description: 'Total work hours' })
  totalWorkHours!: number;

  @ApiProperty({ description: 'Total break hours' })
  totalBreakHours!: number;

  @ApiProperty({ description: 'Net work hours (total - breaks)' })
  netWorkHours!: number;
}

/**
 * Break details for attendance record
 */
export class BreakDetailDtoV2 {
  @ApiProperty()
  startTime!: Date;

  @ApiPropertyOptional()
  endTime?: Date;

  @ApiPropertyOptional()
  type?: string;

  @ApiPropertyOptional()
  duration?: number;
}

/**
 * Individual attendance record for detailed view
 */
export class AttendanceRecordDtoV2 {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  date!: Date;

  @ApiPropertyOptional()
  checkInTime?: Date;

  @ApiPropertyOptional()
  checkOutTime?: Date;

  @ApiProperty({ enum: AttendanceStatus })
  status!: string;

  @ApiProperty()
  totalWorkHours!: number;

  @ApiProperty()
  netWorkHours!: number;

  @ApiProperty()
  isRegularized!: boolean;

  @ApiPropertyOptional()
  notes?: string;

  @ApiPropertyOptional({
    description: 'Break details',
    type: [BreakDetailDtoV2],
  })
  breaks?: BreakDetailDtoV2[];
}

/**
 * User attendance data with embedded attendance status and summary
 */
export class UserAttendanceDataDtoV2 {
  @ApiProperty({ description: 'User ID' })
  _id!: string;

  @ApiProperty({ description: 'Full name' })
  name!: string;

  @ApiPropertyOptional({ description: 'First name' })
  firstName?: string;

  @ApiPropertyOptional({ description: 'Last name' })
  lastName?: string | null;

  @ApiPropertyOptional({ description: 'Work email' })
  workEmail?: string;

  @ApiPropertyOptional({ description: 'Department' })
  department?: string;

  @ApiPropertyOptional({ description: 'Employee ID' })
  employeeId?: string;

  @ApiPropertyOptional({ description: 'Joining date' })
  joiningDate?: Date;

  @ApiPropertyOptional({
    description: 'User status (active, inactive, terminated)',
  })
  status?: string;

  @ApiProperty({
    description: 'Attendance status per day (key: day number, value: status code)',
    example: { '1': 'P', '2': 'A', '3': 'EL' },
  })
  attendanceStatus!: AttendanceDayStatusV2;

  @ApiProperty({
    description: 'Attendance summary for the period',
    type: AttendanceSummaryDtoV2,
  })
  summary!: AttendanceSummaryDtoV2;

  @ApiPropertyOptional({
    description: 'Detailed attendance records',
    type: [AttendanceRecordDtoV2],
  })
  attendanceRecords?: AttendanceRecordDtoV2[];
}

/**
 * Pagination metadata
 */
export class PaginationMetaDtoV2 {
  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  totalPages!: number;
}

/**
 * Holiday info for attendance report
 */
export class HolidayInfoDtoV2 {
  @ApiProperty({ description: 'Holiday date' })
  date!: Date;

  @ApiProperty({ description: 'Holiday name' })
  name!: string;

  @ApiProperty({ description: 'Is this a mandatory holiday?' })
  isMandatory!: boolean;

  @ApiPropertyOptional({ description: 'Holiday description' })
  description?: string;
}

/**
 * Attendance report response
 */
export class AttendanceReportResponseDtoV2 {
  @ApiProperty({
    description: 'User attendance data',
    type: [UserAttendanceDataDtoV2],
  })
  users!: UserAttendanceDataDtoV2[];

  @ApiPropertyOptional({
    description: 'Holidays for the report period',
    type: [HolidayInfoDtoV2],
  })
  holidays?: HolidayInfoDtoV2[];

  @ApiPropertyOptional({
    description: 'Pagination info',
    type: PaginationMetaDtoV2,
  })
  pagination?: PaginationMetaDtoV2;
}
