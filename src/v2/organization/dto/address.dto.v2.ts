import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class AddressDtoV2 {
  @ApiProperty({ description: 'Street address', example: '123 Main Street' })
  @IsString()
  street!: string;

  @ApiProperty({ description: 'City', example: 'New York' })
  @IsString()
  city!: string;

  @ApiProperty({ description: 'State', example: 'New York' })
  @IsString()
  state!: string;

  @ApiProperty({ description: 'ZIP code', example: '10001' })
  @IsString()
  zipCode!: string;

  @ApiProperty({ description: 'Country', example: 'United States' })
  @IsString()
  country!: string;
}

export class AddressOptionalDtoV2 {
  @ApiPropertyOptional({ description: 'Street address' })
  @IsOptional()
  @IsString()
  street?: string;

  @ApiPropertyOptional({ description: 'City' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ description: 'State' })
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional({ description: 'ZIP code' })
  @IsOptional()
  @IsString()
  zipCode?: string;

  @ApiPropertyOptional({ description: 'Country' })
  @IsOptional()
  @IsString()
  country?: string;
}
