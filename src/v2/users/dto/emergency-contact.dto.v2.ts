import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

// ============================================
// EMERGENCY CONTACT DTOs
// ============================================

export class CreateEmergencyContactDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  @IsObjectId()
  userId!: string;

  @ApiProperty({ example: 'Jane Doe' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439010',
    description: 'Master config ID (categoryCode: relationship)',
  })
  @IsOptional()
  @IsString()
  relationshipId?: string;

  @ApiProperty({ example: '+91-9876543211' })
  @IsString()
  @IsNotEmpty()
  phone!: string;
}

export class UpdateEmergencyContactDtoV2 {
  @ApiPropertyOptional({ example: 'Jane Doe' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'Spouse' })
  @IsOptional()
  @IsString()
  relationship?: string;

  @ApiPropertyOptional({ example: '+91-9876543211' })
  @IsOptional()
  @IsString()
  phone?: string;
}

export class EmergencyContactResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439040' })
  id!: string;

  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  userId!: string;

  @ApiProperty({ example: 'Jane Doe' })
  name!: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439010' })
  relationshipId?: string;

  @ApiPropertyOptional({
    example: 'Spouse',
    description: 'Display name from master config',
  })
  relationshipName?: string;

  @ApiProperty({ example: '+91-9876543211' })
  phone!: string;
}
