import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsNumber, IsOptional, Min, ValidateIf } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * DTO for per-org office location geofence settings.
 * When `enforceOfficeCheckin` is true, `latitude` and `longitude` become mandatory.
 */
export class LocationConfigDtoV2 {
  @ApiProperty({
    description: 'Whether to restrict check-in to the office location',
    example: true,
  })
  @IsBoolean()
  enforceOfficeCheckin!: boolean;

  @ApiPropertyOptional({
    description: 'Office latitude (required when enforceOfficeCheckin is true)',
    example: 18.5824222,
  })
  @ValidateIf((o) => o.enforceOfficeCheckin === true)
  @IsNumber()
  @IsNotEmpty()
  @Type(() => Number)
  latitude?: number;

  @ApiPropertyOptional({
    description: 'Office longitude (required when enforceOfficeCheckin is true)',
    example: 73.7260936,
  })
  @ValidateIf((o) => o.enforceOfficeCheckin === true)
  @IsNumber()
  @IsNotEmpty()
  @Type(() => Number)
  longitude?: number;

  @ApiPropertyOptional({
    description: 'Allowed radius in meters from the office location (defaults to 100)',
    example: 100,
    minimum: 10,
  })
  @IsOptional()
  @IsNumber()
  @Min(10)
  @Type(() => Number)
  allowedRadiusMeters?: number;
}
