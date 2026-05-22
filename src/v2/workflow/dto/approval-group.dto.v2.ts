import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsMongoId, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ApprovalGroupType } from '../../common/constants/workflow.constants';

/**
 * DTO for creating an approval group
 */
export class CreateApprovalGroupDtoV2 {
  @ApiProperty({ description: 'Group name', example: 'Finance Approvers' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({
    description: 'Group description',
    example: 'Responsible for finance-related approvals',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Status ID from MasterConfigV2 (active/inactive)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  @IsNotEmpty()
  status!: string;

  @ApiProperty({
    description: 'Array of user IDs who are members of this group',
    example: ['507f1f77bcf86cd799439012', '507f1f77bcf86cd799439013'],
    type: [String],
  })
  @IsArray()
  @IsMongoId({ each: true })
  memberIds!: string[];
}

/**
 * DTO for updating an approval group
 */
export class UpdateApprovalGroupDtoV2 {
  @ApiPropertyOptional({ description: 'Group name' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ description: 'Group description' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    description: 'Status ID from MasterConfigV2',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  @IsOptional()
  status?: string;

  @ApiPropertyOptional({
    description: 'Array of user IDs who are members of this group',
    type: [String],
  })
  @IsArray()
  @IsMongoId({ each: true })
  @IsOptional()
  memberIds?: string[];
}

/**
 * Response DTO for an approval group
 */
export class ApprovalGroupResponseDtoV2 {
  @ApiProperty({ description: 'Group ID' })
  id!: string;

  @ApiProperty({ description: 'Group name' })
  name!: string;

  @ApiPropertyOptional({ description: 'Group description' })
  description?: string;

  @ApiProperty({ description: 'Status ID from MasterConfigV2' })
  status!: string;

  @ApiProperty({ description: 'Array of member user IDs', type: [String] })
  memberIds!: string[];

  @ApiProperty({ description: 'Organization ID' })
  organizationId!: string;

  @ApiProperty({
    description: 'Group type (standard, reporting_authority, functional_authority)',
    enum: ApprovalGroupType,
  })
  groupType!: string;

  @ApiProperty({
    description: 'Whether this is a system-managed group (non-editable/non-deletable)',
  })
  isSystemGroup!: boolean;

  @ApiProperty({ description: 'When the group was created' })
  createdAt!: Date;

  @ApiProperty({ description: 'When the group was last updated' })
  updatedAt!: Date;
}
