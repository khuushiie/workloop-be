import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsMongoId, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ModuleHierarchyDtoV2 } from './permission.dto.v2';

export class AssignRoleDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  @IsNotEmpty()
  @IsString()
  roleId!: string;
}

export class BulkAssignRoleDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  @IsNotEmpty()
  @IsString()
  @IsMongoId()
  roleId!: string;

  @ApiProperty({
    example: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'],
  })
  @IsNotEmpty()
  @IsArray()
  @IsMongoId({ each: true })
  userIds!: string[];
}

export class UpdateUserPermissionsDtoV2 {
  @ApiPropertyOptional({
    example: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'],
    description: 'Permission IDs to add',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  add?: string[];

  @ApiPropertyOptional({
    example: ['507f1f77bcf86cd799439013'],
    description: 'Permission IDs to remove',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  remove?: string[];
}

export class UserRoleInfoDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  userId!: string;

  @ApiPropertyOptional({
    example: { id: '507f1f77bcf86cd799439012', name: 'HR Manager', type: 'HR' },
    nullable: true,
  })
  role?: { id: string; name: string; type?: string } | null;
}

export class AdditionalPermissionsDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  userId!: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439012' })
  roleId?: string;

  @ApiProperty({ example: ['507f1f77bcf86cd799439013'] })
  rolePermissions!: string[];

  @ApiProperty({ example: ['507f1f77bcf86cd799439014'] })
  additionalPermissions!: string[];
}

export class EffectivePermissionsResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  userId!: string;

  @ApiProperty({
    example: [
      {
        id: '507f1f77bcf86cd799439013',
        code: 'USERS_VIEW',
        name: 'View Users',
      },
    ],
  })
  permissions!: Array<{ id: string; code: string; name: string }>;

  @ApiProperty({ type: () => [ModuleHierarchyDtoV2] })
  hierarchy!: ModuleHierarchyDtoV2[];
}

export class AssignRoleResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  userId!: string;

  @ApiProperty({ example: '507f1f77bcf86cd799439012' })
  roleId!: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439010' })
  previousRoleId?: string | null;

  @ApiProperty({ example: true })
  assigned!: boolean;
}

export class UserAccessListDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  id!: string;

  @ApiProperty({ example: 'John Doe' })
  fullname!: string;

  @ApiPropertyOptional({ example: 'john.doe@company.com' })
  workEmail?: string | null;

  @ApiPropertyOptional({ example: 'EMP001' })
  employeeId?: string | null;

  @ApiPropertyOptional({ example: 'Engineering' })
  department?: string | null;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439012' })
  roleId?: string | null;

  @ApiPropertyOptional({ example: 'HR Manager' })
  role?: string | null;

  @ApiPropertyOptional({ example: 'active' })
  status?: string | null;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439013', nullable: true })
  reportingManager?: string | null;

  @ApiPropertyOptional({ example: 'Jane Smith', nullable: true })
  reportingManagerName?: string | null;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439014', nullable: true })
  functionalManager?: string | null;

  @ApiPropertyOptional({ example: 'Bob Lee', nullable: true })
  functionalManagerName?: string | null;
}

export class UserAccessPaginationDtoV2 {
  @ApiProperty({ example: 100 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 10 })
  totalPages!: number;
}

export class UserAccessPaginatedResponseDtoV2 {
  @ApiProperty({ type: () => [UserAccessListDtoV2] })
  data!: UserAccessListDtoV2[];

  @ApiProperty({ type: () => UserAccessPaginationDtoV2 })
  pagination!: UserAccessPaginationDtoV2;
}
