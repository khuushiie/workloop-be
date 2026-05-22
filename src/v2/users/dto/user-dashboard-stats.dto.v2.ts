import { ApiProperty } from '@nestjs/swagger';

/**
 * Response for GET /v2/users/dashboard/admin-stats – admin dashboard stats (value + name).
 */
export class UserDashboardStatsDtoV2 {
  @ApiProperty({
    example: 12,
    description: 'Total leave balance (days) for the user across all leave types (overall period)',
  })
  leaveBalance!: number;

  @ApiProperty({
    example: 120.5,
    description: 'Total timesheet hours filled by the user in the current month',
  })
  timesheetHoursThisMonth!: number;

  @ApiProperty({
    example: 5,
    description: 'Count of leave requests approved for the user',
  })
  leaveApproved!: number;

  @ApiProperty({
    example: 2,
    description:
      'Count of the user’s timesheet requests in pending status (draft or any pending workflow)',
  })
  pendingTimesheetRequests!: number;
}
