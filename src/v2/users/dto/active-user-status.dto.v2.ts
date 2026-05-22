import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Attendance status for dashboard active-users API.
 * not_checked_in | checked_in | on_break | checked_out
 */
export const ACTIVE_USER_STATUS = [
  'not_checked_in',
  'checked_in',
  'on_break',
  'checked_out',
] as const;
export type ActiveUserStatusType = (typeof ACTIVE_USER_STATUS)[number];

/**
 * Single active user with current attendance status.
 */
export class ActiveUserStatusItemDtoV2 {
  @ApiProperty({ description: 'User ID' })
  userId!: string;

  @ApiProperty({ description: 'Full name (from profile)' })
  name!: string;

  @ApiPropertyOptional({ description: 'Employee ID' })
  employeeId?: string;

  @ApiProperty({ description: 'Work email' })
  email!: string;

  @ApiProperty({
    description: 'Current attendance status for today',
    enum: ACTIVE_USER_STATUS,
  })
  status!: ActiveUserStatusType;
}

/**
 * Optional counts by status (for dashboard summary).
 */
export class ActiveUsersStatusCountsDtoV2 {
  @ApiProperty()
  not_checked_in!: number;
  @ApiProperty()
  checked_in!: number;
  @ApiProperty()
  on_break!: number;
  @ApiProperty()
  checked_out!: number;
}

/**
 * Response for GET /v2/users/dashboard/active-status
 */
export class ActiveUsersStatusResponseDtoV2 {
  @ApiProperty({ type: [ActiveUserStatusItemDtoV2] })
  users!: ActiveUserStatusItemDtoV2[];

  @ApiPropertyOptional({ type: ActiveUsersStatusCountsDtoV2 })
  counts?: ActiveUsersStatusCountsDtoV2;
}
