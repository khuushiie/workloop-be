import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

// ============================================
// ADDRESS DTOs
// ============================================

export class CreateAddressDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  @IsObjectId()
  userId!: string;

  @ApiPropertyOptional({ example: 'current', enum: ['current', 'permanent'] })
  @IsOptional()
  @IsString()
  addressType?: string;

  @ApiPropertyOptional({ example: '123 Main Street' })
  @IsOptional()
  @IsString()
  street?: string;

  @ApiPropertyOptional({ example: 'Mumbai' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ example: 'Maharashtra' })
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional({ example: '400001' })
  @IsOptional()
  @IsString()
  zipCode?: string;

  @ApiPropertyOptional({ example: 'India' })
  @IsOptional()
  @IsString()
  country?: string;
}

export class UpdateAddressDtoV2 {
  @ApiPropertyOptional({ example: 'current', enum: ['current', 'permanent'] })
  @IsOptional()
  @IsString()
  addressType?: string;

  @ApiPropertyOptional({ example: '123 Main Street' })
  @IsOptional()
  @IsString()
  street?: string;

  @ApiPropertyOptional({ example: 'Mumbai' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ example: 'Maharashtra' })
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional({ example: '400001' })
  @IsOptional()
  @IsString()
  zipCode?: string;

  @ApiPropertyOptional({ example: 'India' })
  @IsOptional()
  @IsString()
  country?: string;
}

export class AddressResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439030' })
  id!: string;

  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  userId!: string;

  @ApiPropertyOptional({ example: 'current' })
  addressType?: string;

  @ApiPropertyOptional({ example: '123 Main Street' })
  street?: string;

  @ApiPropertyOptional({ example: 'Mumbai' })
  city?: string;

  @ApiPropertyOptional({ example: 'Maharashtra' })
  state?: string;

  @ApiPropertyOptional({ example: '400001' })
  zipCode?: string;

  @ApiPropertyOptional({ example: 'India' })
  country?: string;
}
