import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDate,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ToDate } from '../../common/decorators/to-date.decorator';

export class CreateGameBookingDtoV2 {
  @ApiProperty({ description: 'Game ID', example: '653a4c0c1234567890abcdef' })
  @IsNotEmpty()
  @IsString()
  gameId!: string;

  @ApiProperty({
    description: 'Booking start time (ISO 8601)',
    example: '2026-03-12T15:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  startTime!: Date;

  @ApiPropertyOptional({
    description: 'Duration in minutes (default: 30)',
    example: 30,
    default: 30,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  duration?: number;

  @ApiPropertyOptional({
    description: 'Participant user IDs',
    type: [String],
    example: ['653a4c0c1234567890abcdef'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  participants?: string[];

  @ApiPropertyOptional({
    description: 'Notes for the booking',
    example: 'Team building session',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
