import { ApiProperty } from '@nestjs/swagger';

/**
 * Response for GET /v2/users/dashboard/stats – dashboard counts (active employees, pending leave, pending timesheet).
 */
export class DashboardStatsDtoV2 {
  @ApiProperty({
    example: 142,
    description: 'Number of active employees (employment status: active, SuperAdmin excluded)',
  })
  activeEmployees!: number;

  @ApiProperty({
    example: 8,
    description:
      'Number of leave requests in any pending status (pending_l1, pending, pending_l2, submitted, pending_admin)',
  })
  pendingLeave!: number;

  @ApiProperty({
    example: 12,
    description:
      'Number of timesheets in any pending status (draft, pending_l1, pending, pending_l2, submitted, pending_admin)',
  })
  pendingTimesheet!: number;
}
