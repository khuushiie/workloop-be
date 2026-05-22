import { ApiProperty } from '@nestjs/swagger';

export class LicenseSummaryResponseDtoV2 {
  @ApiProperty({
    description: 'Total licenses purchased/allocated',
    example: 50,
  })
  totalLicenses!: number;

  @ApiProperty({ description: 'Licenses currently in use', example: 42 })
  usedLicenses!: number;

  @ApiProperty({ description: 'Available licenses', example: 8 })
  availableLicenses!: number;

  @ApiProperty({
    description: 'Subscription plan type',
    example: 'STARTER',
    enum: ['STARTER', 'GROWTH', 'ENTERPRISE'],
  })
  subscriptionPlan!: string;

  @ApiProperty({
    description:
      'Minimum licenses that must remain purchased per organization (cannot be reduced below this)',
    example: 20,
  })
  minLicensesPerPlan!: number;

  @ApiProperty({
    description: 'True when approaching limit (e.g. available < 10% of total)',
    example: true,
  })
  isNearLimit!: boolean;
}
