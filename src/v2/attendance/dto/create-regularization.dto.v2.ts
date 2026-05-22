import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDate, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ToDate, ToDateOnly } from '../../common/decorators/to-date.decorator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

/**
 * DTO for creating an attendance regularization request
 */
export class CreateRegularizationDtoV2 {
  @ApiProperty({
    description: 'Date of the attendance to regularize (normalized to start of day in UTC)',
    example: '2026-01-18T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDateOnly()
  @IsDate()
  date!: Date;

  @ApiProperty({
    description:
      'Regularization type ID from master config (attendance_regularization_reason category)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  regularizationType!: string;

  @ApiProperty({
    description: 'Requested check-in time (UTC)',
    example: '2026-01-18T04:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  requestedCheckInTime!: Date;

  @ApiProperty({
    description: 'Requested check-out time (UTC)',
    example: '2026-01-18T13:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  requestedCheckOutTime!: Date;

  @ApiPropertyOptional({
    description: 'Additional notes/remarks for regularization',
    example: 'Had an urgent client meeting',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
