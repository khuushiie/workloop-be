import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Bank details subset for user list
 */
export class BankDetailsDtoV2 {
  @ApiPropertyOptional({ example: 'John Doe' })
  accountHolderName?: string;

  @ApiPropertyOptional({ example: '1234567890' })
  accountNumber?: string;

  @ApiPropertyOptional({ example: 'HDFC0001234' })
  ifscCode?: string;

  @ApiPropertyOptional({ example: 'HDFC Bank' })
  bankName?: string;

  @ApiPropertyOptional({ example: 'Mumbai Branch' })
  branchName?: string;
}

/**
 * DTO for user list items - contains all essential user information
 * Used in GET /api/v2/users response
 * Includes both IDs and display names for department, designation, and managers.
 */
export class UserListItemDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  id!: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439099',
    description: 'Organization ID (null for platform users)',
  })
  organizationId?: string | null;

  @ApiProperty({
    example: 'John Doe',
    description: 'Full name (firstName + lastName)',
  })
  fullName!: string;

  @ApiProperty({ example: 'EMP001' })
  employeeId!: string;

  @ApiPropertyOptional({
    example: 'john.doe@company.com',
    description: 'Primary email',
  })
  email?: string;

  @ApiProperty({ example: 'john.doe@company.com', description: 'Work email' })
  workEmail!: string;

  @ApiProperty({
    example: '507f1f77bcf86cd799439200',
    description: 'Department ObjectId',
  })
  department!: string;

  @ApiProperty({
    example: 'Engineering',
    description: 'Department display name from MasterConfig',
  })
  departmentName!: string;

  @ApiProperty({
    example: '507f1f77bcf86cd799439201',
    description: 'Designation ObjectId',
  })
  designation!: string;

  @ApiProperty({
    example: 'Software Engineer',
    description: 'Designation display name from MasterConfig',
  })
  designationName!: string;

  @ApiProperty({
    example: '507f1f77bcf86cd799439202',
    description: 'Employment type ObjectId',
  })
  employmentType!: string;

  @ApiProperty({
    example: 'Full-time',
    description: 'Employment type display name from MasterConfig',
  })
  employmentTypeName!: string;

  @ApiPropertyOptional({
    example: '2024-01-15',
    description: 'Date of joining',
  })
  joiningDate?: string;

  @ApiPropertyOptional({
    example: '123456789012',
    description: 'Aadhaar card number',
  })
  aadhaarNumber?: string;

  @ApiPropertyOptional({
    example: 'ABCDE1234F',
    description: 'PAN card number',
  })
  panNumber?: string;

  @ApiPropertyOptional({
    example: 'HDFC Bank',
    description: 'Bank name from bank details',
  })
  bankName?: string;

  @ApiPropertyOptional({
    type: BankDetailsDtoV2,
    description: 'Bank account details',
  })
  bankDetails?: BankDetailsDtoV2;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439030',
    description: 'Reporting manager user ObjectId',
  })
  reportingManagerId?: string;

  @ApiPropertyOptional({
    example: 'Jane Smith',
    description: 'Reporting manager full name',
  })
  reportingManagerName?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439031',
    description: 'Functional manager user ObjectId',
  })
  functionalManagerId?: string;

  @ApiPropertyOptional({
    example: 'Bob Johnson',
    description: 'Functional manager full name',
  })
  functionalManagerName?: string;

  @ApiProperty({
    example: 'active',
    description: 'Status filter code for display',
  })
  status!: string;
}
