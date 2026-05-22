import { ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsIn, IsOptional } from 'class-validator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

export class BulkCreateAssignmentDtoV2 {
  @ApiPropertyOptional({
    description:
      'Array of User ObjectIds. Use with setIds to assign all sets to all users, or with setId to assign one set to many users.',
    example: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsObjectId({ each: true })
  userIds?: string[];

  @ApiPropertyOptional({
    description: 'Single User ObjectId (for assigning multiple sets to one user)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  userId?: string;

  @ApiPropertyOptional({
    description:
      'Array of KPI Set ObjectIds. Use with userIds to assign all sets to all users, or with userId to assign many sets to one user.',
    example: ['507f1f77bcf86cd799439012', '507f1f77bcf86cd799439013'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsObjectId({ each: true })
  setIds?: string[];

  @ApiPropertyOptional({
    description: 'Single KPI Set ObjectId (for assigning one set to multiple users)',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsObjectId()
  setId?: string;

  @ApiPropertyOptional({
    description:
      'When using userIds + setIds: "add" = add sets to existing assignments, "replace" = remove existing then add selected sets',
    enum: ['add', 'replace'],
    default: 'add',
  })
  @IsOptional()
  @IsIn(['add', 'replace'])
  assignmentMode?: 'add' | 'replace';
}
