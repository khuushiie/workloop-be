import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TimesheetStatusCode } from '../../common/constants/timesheet.constants';

/**
 * Task item in response
 */
export class TimesheetTaskResponseDtoV2 {
  @ApiPropertyOptional({
    description: 'Task subdocument id (for reference/update)',
  })
  id?: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  startTime!: Date;

  @ApiProperty()
  endTime!: Date;

  @ApiProperty()
  hours!: number;

  @ApiPropertyOptional()
  description?: string;

  @ApiPropertyOptional()
  project?: string;
}

/**
 * Response DTO for a single timesheet
 */
export class TimesheetResponseDtoV2 {
  @ApiProperty({ description: 'Timesheet ID' })
  id!: string;

  @ApiProperty({ description: 'User ID' })
  userId!: string;

  @ApiPropertyOptional({ description: 'User full name' })
  fullName?: string;

  @ApiPropertyOptional({ description: 'Employee ID' })
  employeeId?: string;

  @ApiPropertyOptional({ description: 'User work email' })
  workEmail?: string;

  @ApiPropertyOptional({
    description: 'Reporting manager user ID (of the timesheet owner)',
  })
  reportingManagerId?: string;

  @ApiPropertyOptional({ description: 'Reporting manager full name' })
  reportingManagerName?: string;

  @ApiPropertyOptional({
    description: 'Functional manager user ID (of the timesheet owner)',
  })
  functionalManagerId?: string;

  @ApiPropertyOptional({ description: 'Functional manager full name' })
  functionalManagerName?: string;

  @ApiProperty({ description: 'Timesheet date (UTC)' })
  date!: Date;

  @ApiProperty({
    description: 'Tasks',
    type: [TimesheetTaskResponseDtoV2],
  })
  tasks!: TimesheetTaskResponseDtoV2[];

  @ApiProperty({ description: 'Total hours' })
  totalHours!: number;

  @ApiProperty({
    description:
      'Status code. For workflow-driven approvals this is dynamic (e.g. pending_seq_1, pending_seq_2) or terminal (approved/rejected/cancelled/pulled-back).',
    example: 'pending_seq_1',
  })
  status!: TimesheetStatusCode;

  @ApiPropertyOptional({ description: 'Status label' })
  statusLabel?: string;

  @ApiPropertyOptional({
    description:
      'IDs of users who can currently act (derived from the approval instance; includes skippable-next group members when applicable).',
    type: [String],
  })
  currentActorIds?: string[];

  @ApiPropertyOptional({
    description: 'Name of the current approver group (derived from the active workflow step).',
    example: 'L1 Approvers',
  })
  currentActorName?: string;

  @ApiPropertyOptional({ description: 'Approved by user ID' })
  approvedById?: string;

  @ApiPropertyOptional({ description: 'Approved by user full name' })
  approvedByName?: string;

  @ApiPropertyOptional({ description: 'Approval date' })
  approvedAt?: Date;

  @ApiPropertyOptional({ description: 'Rejection reason' })
  rejectedReason?: string;

  @ApiPropertyOptional({
    description: 'Applied date (when timesheet was created/submitted)',
  })
  appliedDate?: Date;

  @ApiProperty({ description: 'Created at' })
  createdAt!: Date;

  @ApiProperty({ description: 'Updated at' })
  updatedAt!: Date;
}

/**
 * Paginated list response
 */
export class TimesheetListResponseDtoV2 {
  @ApiProperty({
    description: 'List of timesheets',
    type: [TimesheetResponseDtoV2],
  })
  data!: TimesheetResponseDtoV2[];

  @ApiProperty({ description: 'Total count' })
  total!: number;

  @ApiProperty({ description: 'Current page' })
  page!: number;

  @ApiProperty({ description: 'Items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages!: number;
}

/**
 * Stats response for timesheet dashboard
 */
export class TimesheetStatsResponseDtoV2 {
  @ApiProperty({ description: 'Sum of total hours (all timesheets in scope)' })
  totalHours!: number;

  @ApiProperty({ description: 'Sum of hours for approved timesheets' })
  approvedHours!: number;

  @ApiProperty({
    description: 'Sum of hours for timesheets in the current month',
  })
  thisMonthHours!: number;

  @ApiProperty({ description: 'Total number of timesheet entries in scope' })
  totalEntries!: number;

  @ApiProperty({ description: 'Count of timesheets pending approval' })
  pending!: number;

  @ApiProperty({
    description: 'Month-over-month change in pending count (e.g. +10% or -5%)',
  })
  change!: string;
}
