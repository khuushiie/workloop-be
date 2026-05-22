import { ApiProperty } from '@nestjs/swagger';

/**
 * Response for GET /v2/users/stats – dashboard counts.
 */
export class UserStatsDtoV2 {
  @ApiProperty({
    example: 150,
    description: 'Total number of employees (excluding SuperAdmin)',
  })
  totalEmployees!: number;

  @ApiProperty({
    example: 142,
    description: 'Number of employees with active employment status (from master config)',
  })
  activeEmployees!: number;

  @ApiProperty({
    example: 12,
    description: 'Number of active departments in master config (categoryCode: department)',
  })
  totalActiveDepartments!: number;

  @ApiProperty({
    example: 5,
    description:
      'Number of employees whose joining date (employment info joinDate) falls in the current month (UTC)',
  })
  newEmployeesThisMonth!: number;
}
