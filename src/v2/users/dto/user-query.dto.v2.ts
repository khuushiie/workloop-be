import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';
import { Transform } from 'class-transformer';
import { SearchQueryDto, SortOrder } from '../../common/dto';
import { UserRole } from '../schemas';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

/**
 * Query DTO for filtering users.
 * Default sort is by fullName (firstName + lastName from user_profile) ascending.
 */
export class UserQueryDtoV2 extends SearchQueryDto {
  @ApiPropertyOptional({
    example: 'fullName',
    description:
      'Sort by field (default: fullName from user profile). Use workEmail for email sort.',
  })
  @IsOptional()
  @IsString()
  override sortBy?: string = 'fullName';

  @ApiPropertyOptional({
    enum: SortOrder,
    description: 'Sort order (default: asc for alphabetical)',
  })
  @IsOptional()
  @IsEnum(SortOrder)
  override sortOrder?: SortOrder = SortOrder.ASC;

  @ApiPropertyOptional({
    description:
      'If true, returns only reportees (direct reports) of the current user. ' +
      'For non-admin users, this is always true (they can only see their reportees). ' +
      'For admin/super-admin users, set to true to see only their reportees, or false to see all users.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  reporteesOnly?: boolean;

  @ApiPropertyOptional({
    description: 'Search by name (firstName or lastName)',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.trim())
  name?: string;

  @ApiPropertyOptional({ description: 'Filter by email (partial match)' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.trim()?.toLowerCase())
  email?: string;

  @ApiPropertyOptional({
    description: 'Filter by status: employment_status master config ObjectId',
    example: '507f1f77bcf86cd799439200',
  })
  @IsOptional()
  @IsObjectId()
  status?: string;

  @ApiPropertyOptional({ enum: UserRole, description: 'Filter by role' })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({
    description: 'Filter by department ObjectId',
    example: '507f1f77bcf86cd799439200',
  })
  @IsOptional()
  @IsObjectId()
  department?: string;

  @ApiPropertyOptional({
    description: 'Filter by designation ObjectId',
    example: '507f1f77bcf86cd799439201',
  })
  @IsOptional()
  @IsObjectId()
  designation?: string;

  @ApiPropertyOptional({
    description: 'Filter by employment type ObjectId',
    example: '507f1f77bcf86cd799439202',
  })
  @IsOptional()
  @IsObjectId()
  employmentType?: string;

  @ApiPropertyOptional({ description: 'Filter by employee ID' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.trim())
  employeeId?: string;
}
