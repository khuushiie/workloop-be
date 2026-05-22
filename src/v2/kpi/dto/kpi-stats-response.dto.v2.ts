import { ApiProperty } from '@nestjs/swagger';

export class KpiStatsResponseDtoV2 {
  @ApiProperty({
    description: 'Total number of active KPI sets',
    example: 5,
  })
  totalActiveSets!: number;

  @ApiProperty({
    description: 'Total number of active KPIs',
    example: 20,
  })
  totalActiveKpis!: number;

  @ApiProperty({
    description: 'Total number of active employees',
    example: 150,
  })
  totalActiveEmployees!: number;

  @ApiProperty({
    description: 'Total number of users with at least one active KPI set assignment',
    example: 45,
  })
  totalAssignedUsersActive!: number;
}
