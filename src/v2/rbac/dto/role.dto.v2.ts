import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { RoleType } from '../enums';

export class CreateRoleDtoV2 {
  @ApiProperty({ example: 'HR Manager' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => value?.trim())
  name!: string;

  @ApiProperty({ enum: RoleType, example: RoleType.HR })
  @IsNotEmpty()
  @IsEnum(RoleType)
  type?: RoleType;

  @ApiPropertyOptional({
    example: 'Manages HR operations and employee records',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    example: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'],
    description: 'Permission IDs to assign',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissionIds?: string[];

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: '699d7fb2fefd48f8b305e4df' })
  @IsOptional()
  @IsString()
  @IsMongoId()
  organizationId?: string | null;
}

export class UpdateRoleDtoV2 extends PartialType(CreateRoleDtoV2) {}

export class RoleResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  id!: string;

  @ApiProperty({ example: 'HR Manager' })
  name!: string;

  @ApiProperty({ enum: RoleType, example: RoleType.HR })
  type?: RoleType;

  @ApiPropertyOptional({ example: 'Manages HR operations' })
  description?: string;

  @ApiProperty({ example: ['507f1f77bcf86cd799439011'] })
  permissions!: string[];

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439012' })
  createdBy?: string;

  @ApiPropertyOptional({ example: '699d7fb2fefd48f8b305e4df', nullable: true })
  organizationId?: string | null;
}

export class RoleQueryDtoV2 {
  @ApiPropertyOptional({ example: 'true' })
  @IsOptional()
  @IsString()
  active?: string;

  @ApiPropertyOptional({ example: '699d7fb2fefd48f8b305e4df' })
  @IsOptional()
  @IsString()
  organizationId?: string;

  @ApiPropertyOptional({ example: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ example: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  limit?: number;

  @ApiPropertyOptional({ example: 'manager' })
  @IsOptional()
  @IsString()
  search?: string;
}
