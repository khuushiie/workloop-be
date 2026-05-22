import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsInt, Max, Min } from 'class-validator';
import { SubscriptionPlanType } from '../enums';

export class CreateBillingRecordDtoV2 {
  @ApiProperty({
    description: 'Year of the billing month (e.g. 2025)',
    example: 2025,
    minimum: 2020,
    maximum: 2030,
  })
  @IsInt()
  @Min(2020)
  @Max(2030)
  year!: number;

  @ApiProperty({
    description: 'Month (1–12, 1 = January)',
    example: 2,
    minimum: 1,
    maximum: 12,
  })
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

  @ApiProperty({
    description:
      'Subscription plan used to resolve cost per developer (see SUBSCRIPTION_PLAN_CONFIG)',
    enum: SubscriptionPlanType,
    example: SubscriptionPlanType.STARTER,
  })
  @IsEnum(SubscriptionPlanType)
  planType!: SubscriptionPlanType;
}
