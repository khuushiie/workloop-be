import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDate,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ToDate } from '../../common/decorators/to-date.decorator';

/**
 * DTO for creating a holiday
 */
export class CreateHolidayDtoV2 {
  @ApiProperty({
    description: 'Holiday name',
    example: 'Independence Day',
    maxLength: 200,
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty({
    description: 'Holiday date (UTC)',
    example: '2026-08-15T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  date!: Date;

  @ApiProperty({
    description: 'Year of the holiday',
    example: 2026,
    minimum: 2020,
    maximum: 2100,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(2020)
  @Max(2100)
  year!: number;

  @ApiPropertyOptional({
    description: 'Is this a mandatory holiday?',
    example: true,
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;

  @ApiPropertyOptional({
    description: 'Holiday description',
    example: 'National Independence Day celebration',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
