import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UserResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  id!: string;

  @ApiPropertyOptional({
    example: 'John Doe',
    description: 'Full name from user profile (firstName + lastName)',
  })
  fullName?: string;

  @ApiProperty({
    example: 'john.doe@company.com',
    description: 'Primary email (unique identifier)',
  })
  email!: string;

  @ApiPropertyOptional({
    example: 'john.doe@work.com',
    description: 'Work email (if different)',
  })
  workEmail!: string;

  @ApiProperty({ example: 'Employee', description: 'User role name' })
  role!: string;

  @ApiProperty({
    example: 'active',
    description: 'Status filter code or display',
  })
  status!: string;

  @ApiProperty({ example: 'Engineering' })
  department!: string;

  @ApiPropertyOptional({ example: 'Software Engineer' })
  designation?: string;

  @ApiPropertyOptional({ example: '+919876543210' })
  phone?: string;

  @ApiPropertyOptional({ example: 'https://example.com/avatar.jpg' })
  profilePic?: string;

  @ApiProperty({ example: 'EMP001' })
  employeeId!: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439011' })
  roleId?: string;

  @ApiPropertyOptional({ example: true })
  isFirstLogin?: boolean;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439012' })
  reportingManagerId?: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439013' })
  functionalManagerId?: string;

  @ApiPropertyOptional({
    example: '2026-01-15T00:00:00.000Z',
    description: 'Joining date in UTC (ISO 8601)',
  })
  joinDate?: string;

  @ApiPropertyOptional({ example: 'Jane Smith' })
  reportingManagerName?: string;

  @ApiPropertyOptional({ example: 'Bob Johnson' })
  functionalManagerName?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439014',
    description: 'Organization ID the user belongs to (null for SuperAdmin)',
  })
  organizationId?: string | null;
}

export class UserListResponseDtoV2 {
  @ApiProperty({ type: [UserResponseDtoV2] })
  users!: UserResponseDtoV2[];

  @ApiProperty({ example: 100 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;
}
