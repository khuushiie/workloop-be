import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { PermissionType } from '../enums';

/** DTO for creating a permission entity (module/submodule/action) */
export class CreatePermissionDtoV2 {
  @ApiProperty({
    example: 'View Users',
    description: 'Display name of the permission',
  })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    example: '507f1f77bcf86cd799439010',
    description: 'Parent permission ID (null for root modules)',
  })
  @IsString()
  parentId!: string | null;

  @ApiProperty({
    enum: PermissionType,
    example: PermissionType.MODULE,
    description: 'Type of permission entity',
  })
  @IsEnum(PermissionType)
  entityType!: PermissionType;

  @ApiPropertyOptional({
    example: true,
    description: 'Whether to create default View/Edit actions (for MODULE/SUBMODULE)',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  createDefaultActions?: boolean;
}

/** DTO for updating a permission */
export class UpdatePermissionDtoV2 {
  @ApiProperty({ example: 'Updated Name' })
  @IsString()
  name!: string;
}

/** Response for created entity with actions */
export class CreatedEntityResponseDtoV2 {
  @ApiProperty({ description: 'Created entity details' })
  entity!: {
    id: string;
    code: string;
    name: string;
    type: PermissionType;
  };

  @ApiPropertyOptional({
    description: 'Created default actions (if applicable)',
  })
  actions?: Array<{ id: string; code: string; name: string }>;
}

export class PermissionDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  id!: string;

  @ApiProperty({ example: 'USERS_VIEW' })
  code!: string;

  @ApiProperty({ example: 'View Users' })
  name!: string;

  @ApiProperty({ enum: PermissionType, example: PermissionType.ACTION })
  type!: PermissionType;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439010' })
  parentId?: string | null;

  @ApiProperty({ example: 1 })
  order!: number;

  @ApiPropertyOptional({ type: () => [PermissionDtoV2] })
  children?: PermissionDtoV2[];
}

export class SubmoduleHierarchyDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439012' })
  id!: string;

  @ApiProperty({ example: 'USERS_LIST' })
  code!: string;

  @ApiProperty({ example: 'User List' })
  name!: string;

  @ApiProperty({ example: 1 })
  order!: number;
}

export class ModuleHierarchyDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  id!: string;

  @ApiProperty({ example: 'USERS' })
  code!: string;

  @ApiProperty({ example: 'Users Management' })
  name!: string;

  @ApiProperty({ example: 1 })
  order!: number;

  @ApiProperty({ type: () => [SubmoduleHierarchyDtoV2] })
  submodules!: SubmoduleHierarchyDtoV2[];
}
