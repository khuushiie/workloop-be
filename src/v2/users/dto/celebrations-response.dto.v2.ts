import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Month joiner or celebration item (name, workEmail, employeeId).
 */
export class MonthJoinerItemDtoV2 {
  @ApiProperty()
  name!: string;
  @ApiProperty()
  workEmail!: string;
  @ApiPropertyOptional()
  employeeId?: string;
}

/**
 * Birthday item for a given date (active users whose DOB is on that date).
 */
export class BirthdayItemDtoV2 {
  @ApiProperty()
  userId!: string;
  @ApiProperty()
  name!: string;
  @ApiProperty()
  workEmail!: string;
  @ApiPropertyOptional()
  employeeId?: string;
}

/**
 * Work anniversary item (active users whose join date month-day is on the given date).
 */
export class AnniversaryItemDtoV2 {
  @ApiProperty()
  userId!: string;
  @ApiProperty()
  name!: string;
  @ApiProperty()
  workEmail!: string;
  @ApiPropertyOptional()
  employeeId?: string;
  @ApiProperty({ description: 'Join date (ISO string)' })
  joinDate!: string;
  @ApiProperty({ description: 'Years of service' })
  yearsOfService!: number;
}

/**
 * Response for GET /v2/users/dashboard/celebrations
 */
export class CelebrationsResponseDtoV2 {
  @ApiProperty({
    type: [MonthJoinerItemDtoV2],
    description: 'Active users who joined in the current month',
  })
  monthJoiners!: MonthJoinerItemDtoV2[];

  @ApiProperty({
    type: [BirthdayItemDtoV2],
    description: 'Active users whose birthday is on the requested date',
  })
  birthdays!: BirthdayItemDtoV2[];

  @ApiProperty({
    type: [AnniversaryItemDtoV2],
    description: 'Active users whose work anniversary is on the requested date',
  })
  anniversaries!: AnniversaryItemDtoV2[];
}
