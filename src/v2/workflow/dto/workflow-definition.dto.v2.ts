import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

/**
 * Query DTO for listing workflow definitions
 */
export class DefinitionsQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Filter definitions by module ID (PermissionV2)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsMongoId()
  moduleId?: string;
}

/**
 * DTO for a workflow step definition
 */
export class WorkflowStepDefinitionDtoV2 {
  @ApiProperty({
    description: 'Approval group ID',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  @IsNotEmpty()
  groupId!: string;

  @ApiProperty({ description: 'Step sequence number', example: 1 })
  @IsNumber()
  @IsNotEmpty()
  sequence!: number;

  @ApiPropertyOptional({
    description: 'Whether this step can be skipped if the next group approves first',
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  canBeSkipped?: boolean;
}

/**
 * DTO for creating a workflow definition
 */
export class CreateWorkflowDefinitionDtoV2 {
  @ApiProperty({
    description: 'Workflow name',
    example: 'Leave Approval Flow',
  })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({
    description: 'Workflow description',
    example: 'Standard leave approval flow through managers',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Permission code from PermissionV2 (e.g., LEAVE_APPROVALS, APPLY_AR)',
    example: 'LEAVE_APPROVALS',
  })
  @IsString()
  @IsNotEmpty()
  permissionCode!: string;

  @ApiProperty({
    description: 'Whether this workflow definition is active',
    example: true,
  })
  @IsBoolean()
  isActive!: boolean;

  @ApiPropertyOptional({
    description: 'Whether admin can approve mid-flow and skip all remaining groups',
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  canAdminApproveMidFlow?: boolean;

  @ApiProperty({
    description: 'Workflow steps',
    type: [WorkflowStepDefinitionDtoV2],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepDefinitionDtoV2)
  steps!: WorkflowStepDefinitionDtoV2[];
}

/**
 * DTO for updating a workflow definition
 */
export class UpdateWorkflowDefinitionDtoV2 {
  @ApiPropertyOptional({ description: 'Workflow name' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ description: 'Workflow description' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    description: 'Permission code from PermissionV2 (e.g., LEAVE_APPROVALS, APPLY_AR)',
    example: 'LEAVE_APPROVALS',
  })
  @IsString()
  @IsOptional()
  permissionCode?: string;

  @ApiPropertyOptional({
    description: 'Whether this workflow definition is active',
  })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({
    description: 'Whether admin can approve mid-flow',
  })
  @IsBoolean()
  @IsOptional()
  canAdminApproveMidFlow?: boolean;

  @ApiPropertyOptional({
    description: 'Workflow steps',
    type: [WorkflowStepDefinitionDtoV2],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepDefinitionDtoV2)
  @IsOptional()
  steps?: WorkflowStepDefinitionDtoV2[];
}

/**
 * Response DTO for a workflow definition
 */
export class WorkflowDefinitionResponseDtoV2 {
  @ApiProperty({ description: 'Definition ID' })
  id!: string;

  @ApiProperty({ description: 'Workflow name' })
  name!: string;

  @ApiPropertyOptional({ description: 'Workflow description' })
  description?: string;

  @ApiProperty({ description: 'Module ID from PermissionV2' })
  moduleId!: string;

  @ApiProperty({
    description: 'Permission code from PermissionV2 (e.g., LEAVE_APPROVALS, APPLY_AR)',
    example: 'LEAVE_APPROVALS',
  })
  permissionCode!: string;

  @ApiProperty({ description: 'Whether this workflow definition is active' })
  isActive!: boolean;

  @ApiProperty({ description: 'Whether admin can approve mid-flow' })
  canAdminApproveMidFlow!: boolean;

  @ApiProperty({
    description: 'Workflow steps',
    type: [WorkflowStepDefinitionDtoV2],
  })
  steps!: WorkflowStepDefinitionDtoV2[];

  @ApiProperty({ description: 'When the definition was created' })
  createdAt!: Date;

  @ApiProperty({ description: 'When the definition was last updated' })
  updatedAt!: Date;
}

export class WorkflowDefinitionStatsDtoV2 {
  @ApiProperty({ description: 'Total number of workflows', example: 10 })
  total_workflows!: number;

  @ApiProperty({ description: 'Number of active workflows', example: 7 })
  active!: number;

  @ApiProperty({ description: 'Number of inactive workflows', example: 3 })
  inactive!: number;
}

export class WorkflowDefinitionListResponseDtoV2 {
  @ApiProperty({
    description: 'List of workflow definitions',
    type: [WorkflowDefinitionResponseDtoV2],
  })
  definitions!: WorkflowDefinitionResponseDtoV2[];

  @ApiProperty({
    description: 'Workflow statistics',
    type: WorkflowDefinitionStatsDtoV2,
  })
  stats!: WorkflowDefinitionStatsDtoV2;
}
