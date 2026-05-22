import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class WeekOffRuleDtoV2 {
  @ApiProperty({
    description: 'Luxon weekday (1 = Monday … 7 = Sunday)',
    example: 6,
    minimum: 1,
    maximum: 7,
  })
  @IsInt()
  @Min(1)
  @Max(7)
  weekday!: number;

  @ApiProperty({
    description: 'EVERY = all occurrences in a month; NTH = only the listed occurrences',
    enum: ['EVERY', 'NTH'],
    example: 'NTH',
  })
  @IsString()
  @IsIn(['EVERY', 'NTH'])
  pattern!: 'EVERY' | 'NTH';

  @ApiPropertyOptional({
    description:
      'Required when pattern is NTH. Which occurrences are off (1 = first, 2 = second, etc.)',
    example: [1, 2],
    type: [Number],
  })
  @ValidateIf((o) => o.pattern === 'NTH')
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(5, { each: true })
  occurrences?: number[];
}

export class UpdateWeekOffConfigDtoV2 {
  @ApiProperty({
    description: 'List of week-off rules for the organization',
    type: [WeekOffRuleDtoV2],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WeekOffRuleDtoV2)
  rules!: WeekOffRuleDtoV2[];

  @ApiPropertyOptional({
    description: 'Display label for week-off days in calendar (default: "Week off")',
    example: 'Week off',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  label?: string;

  @ApiProperty({
    description: 'ISO date from which this config takes effect',
    example: '2024-06-01',
  })
  @IsDateString()
  effectiveFrom!: string;

  @ApiPropertyOptional({
    description: 'Optional reason for the change (shown in history)',
    example: 'Switching to alternate Saturdays per new HR policy',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeReason?: string;
}
