import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';

export class StartBreakDtoV2 {
  @ApiProperty({
    example: '2026-01-14',
    description: 'Attendance date in YYYY-MM-DD format.',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Date must be in YYYY-MM-DD format',
  })
  date!: string;

  @ApiProperty({
    example: '07:00:00',
    description:
      'Break start time in UTC (HH:mm:ss format). Frontend must convert local time to UTC.',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{2}:\d{2}(:\d{2})?$/, {
    message: 'Time must be in HH:mm:ss or HH:mm format (UTC)',
  })
  startTime!: string;

  @ApiPropertyOptional({
    example: 'lunch',
    description: 'Type of break (e.g., lunch, tea, personal)',
  })
  @IsOptional()
  @IsString()
  type?: string;
}

export class EndBreakDtoV2 {
  @ApiProperty({
    example: '2026-01-14',
    description: 'Attendance date in YYYY-MM-DD format.',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Date must be in YYYY-MM-DD format',
  })
  date!: string;

  @ApiProperty({
    example: '07:30:00',
    description:
      'Break end time in UTC (HH:mm:ss format). Frontend must convert local time to UTC.',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{2}:\d{2}(:\d{2})?$/, {
    message: 'Time must be in HH:mm:ss or HH:mm format (UTC)',
  })
  endTime!: string;
}
