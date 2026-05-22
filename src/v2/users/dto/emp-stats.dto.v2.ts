import { ApiProperty } from '@nestjs/swagger';

/**
 * Response for GET /v2/users/emp-stats – counts only (numbers).
 */
export class EmpStatsDtoV2 {
  @ApiProperty({
    example: 150,
    description: 'Total number of employees (excluding super admins)',
  })
  totalEmployees!: number;

  @ApiProperty({
    example: 142,
    description: 'Number of employees with active employment status',
  })
  activeEmployees!: number;

  @ApiProperty({
    example: 12,
    description: 'Number of active department options in master config (categoryCode: department)',
  })
  departments!: number;

  @ApiProperty({
    example: 5,
    description: 'Number of employees created in the current month',
  })
  newThisMonth!: number;
}
