import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class LocationDtoV2 {
  @ApiProperty({ example: 19.076 })
  @IsNumber()
  latitude!: number;

  @ApiProperty({ example: 72.8777 })
  @IsNumber()
  longitude!: number;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsNumber()
  accuracy?: number;
}

export class CheckInDtoV2 {
  @ApiProperty({
    example: '2026-01-14',
    description:
      'Attendance date in YYYY-MM-DD format. This represents the logical calendar date for attendance (e.g., "January 14th").',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Date must be in YYYY-MM-DD format',
  })
  date!: string;

  @ApiProperty({
    example: '03:30:00',
    description:
      'Check-in time in UTC (HH:mm:ss format). Frontend must convert local time to UTC. Example: 9:00 AM IST = 03:30:00 UTC.',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{2}:\d{2}(:\d{2})?$/, {
    message: 'Time must be in HH:mm:ss or HH:mm format (UTC)',
  })
  checkInTime!: string;

  @ApiProperty({
    type: LocationDtoV2,
    description: 'Geolocation data for check-in verification',
  })
  @ValidateNested()
  @Type(() => LocationDtoV2)
  checkInLocation!: LocationDtoV2;
}
