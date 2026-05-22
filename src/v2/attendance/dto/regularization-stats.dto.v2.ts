import { ApiProperty } from '@nestjs/swagger';

/**
 * Overall regularization statistics without filters
 */
export class RegularizationStatsResponseDtoV2 {
  @ApiProperty({ description: 'Total number of regularization requests' })
  total!: number;

  @ApiProperty({ description: 'Number of pending requests' })
  pending!: number;

  @ApiProperty({ description: 'Number of approved requests' })
  approved!: number;

  @ApiProperty({ description: 'Number of rejected requests' })
  rejected!: number;

  @ApiProperty({
    description: 'Approval rate as percentage',
    example: '75.50%',
  })
  approvalRate!: string;
}
