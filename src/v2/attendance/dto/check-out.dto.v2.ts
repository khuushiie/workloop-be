import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { LocationDtoV2 } from './check-in.dto.v2';

export class CheckOutDtoV2 {
  @ApiProperty({
    example: '2026-01-14',
    description: 'Attendance date in YYYY-MM-DD format. Must match the check-in date.',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Date must be in YYYY-MM-DD format',
  })
  date!: string;

  @ApiProperty({
    example: '12:30:00',
    description:
      'Check-out time in UTC (HH:mm:ss format). Frontend must convert local time to UTC. Example: 6:00 PM IST = 12:30:00 UTC.',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{2}:\d{2}(:\d{2})?$/, {
    message: 'Time must be in HH:mm:ss or HH:mm format (UTC)',
  })
  checkOutTime!: string;

  @ApiProperty({
    type: LocationDtoV2,
    description: 'Geolocation data for check-out verification',
  })
  @ValidateNested()
  @Type(() => LocationDtoV2)
  checkOutLocation!: LocationDtoV2;
}
