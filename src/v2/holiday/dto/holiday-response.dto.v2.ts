import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * DTO for holiday response
 */
export class HolidayResponseDtoV2 {
  @ApiProperty({
    description: 'Holiday ID',
    example: '507f1f77bcf86cd799439011',
  })
  id!: string;

  @ApiPropertyOptional({
    description: 'Organization ID the holiday belongs to',
    example: '507f1f77bcf86cd799439099',
  })
  organizationId?: string;

  @ApiProperty({
    description: 'Holiday name',
    example: 'Independence Day',
  })
  name!: string;

  @ApiProperty({
    description: 'Holiday date',
    example: '2026-08-15T00:00:00.000Z',
  })
  date!: Date;

  @ApiProperty({
    description: 'Year of the holiday',
    example: 2026,
  })
  year!: number;

  @ApiProperty({
    description: 'Is this a mandatory holiday?',
    example: true,
  })
  isMandatory!: boolean;

  @ApiPropertyOptional({
    description: 'Holiday description',
    example: 'National Independence Day celebration',
  })
  description?: string;

  @ApiProperty({
    description: 'Created timestamp',
    example: '2026-01-30T10:00:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Updated timestamp',
    example: '2026-01-30T10:00:00.000Z',
  })
  updatedAt!: Date;
}
