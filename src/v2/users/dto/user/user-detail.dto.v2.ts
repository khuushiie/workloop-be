import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BankDetailsDtoV2 } from './user-list-item.dto.v2';
import { Types } from 'mongoose';

export class AddressDtoV2 {
  @ApiPropertyOptional({ example: '123 Main Street' })
  street?: string;

  @ApiPropertyOptional({ example: 'Mumbai' })
  city?: string;

  @ApiPropertyOptional({ example: 'Maharashtra' })
  state?: string;

  @ApiPropertyOptional({ example: '400001' })
  zipCode?: string;

  @ApiPropertyOptional({ example: 'India' })
  country?: string;
}

export class EmergencyContactDtoV2 {
  @ApiPropertyOptional({ example: 'Jane Doe' })
  name?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439010',
    description: 'Master config ID (relationship)',
  })
  relationshipId?: string;

  @ApiPropertyOptional({
    example: 'Brother',
    description: 'Resolved display name from master config',
  })
  relationshipName?: string;

  @ApiPropertyOptional({ example: '9876543217' })
  phone?: string;
}

export class EducationDetailDtoV2 {
  @ApiPropertyOptional({ example: 'MIT' })
  institutionName?: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439010' })
  discipline?: Types.ObjectId;

  @ApiPropertyOptional({ example: '2016-07-01' })
  startDate?: string;

  @ApiPropertyOptional({ example: '2020-06-30' })
  endDate?: string;

  @ApiPropertyOptional({ example: 'A' })
  grade?: string;

  @ApiPropertyOptional({ example: 85.5 })
  percentage?: number;

  @ApiPropertyOptional({ example: 'Gap year for travel' })
  explainBreaks?: string;
}

export class PreviousEmploymentDtoV2 {
  @ApiPropertyOptional({ example: 'Google' })
  employerName?: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439010' })
  designation?: Types.ObjectId;

  @ApiPropertyOptional({ example: '2020-07-01' })
  startDate?: string;

  @ApiPropertyOptional({ example: '2023-12-31' })
  endDate?: string;

  @ApiPropertyOptional({ example: 2500000 })
  annualCTC?: number;

  @ApiPropertyOptional({ example: 'Better opportunity' })
  breakReason?: string;
}

export class UserDetailDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  id!: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439099',
    description: 'Organization ID (null for platform users)',
    nullable: true,
  })
  organizationId?: string | null;

  @ApiPropertyOptional({
    example: 'Acme Corp',
    description: 'Organization name (null when user has no organization)',
    nullable: true,
  })
  organizationName?: string | null;

  // User basic info
  @ApiProperty({ example: 'rahul@gmail.com' })
  email!: string;

  @ApiPropertyOptional({ example: 'rahul01@gmail.com' })
  workEmail?: string;

  @ApiProperty({
    example: 'Employee',
    description: 'User role type (Admin, HR, Manager, Employee) — RBAC category from roles_v2.type',
  })
  role!: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439011' })
  roleId?: string;

  @ApiPropertyOptional({
    example: 'Org Employee',
    description: 'Display name of the assigned custom role (roles_v2.name)',
    nullable: true,
  })
  roleName?: string | null;

  /** Master config ID (employment_status). */
  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439010' })
  status?: string;

  /** Display name for status (e.g. Active, Inactive). */
  @ApiPropertyOptional({ example: 'Active' })
  statusName?: string;

  // Profile info
  @ApiPropertyOptional({ example: 'EMP061' })
  employeeId?: string;

  @ApiPropertyOptional({ example: 'Rahul' })
  firstName?: string;

  @ApiPropertyOptional({ example: 'Kumar' })
  lastName?: string;

  @ApiPropertyOptional({ example: '9876546788' })
  phone?: string;

  /** Master config ID (gender). */
  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439203' })
  gender?: string;
  /** Display name for gender (e.g. Male, Female). */
  @ApiPropertyOptional({ example: 'Male' })
  genderName?: string;

  @ApiPropertyOptional({ example: 'O-' })
  bloodGroup?: string;

  @ApiPropertyOptional({ example: '100123456789' })
  uanNumber?: string;

  @ApiPropertyOptional({ example: '123456789012' })
  aadharCardNo?: string;

  @ApiPropertyOptional({ example: 'QUARS9999O' })
  panCardNo?: string;

  @ApiPropertyOptional({ example: '1980-01-08' })
  dob?: string;

  @ApiPropertyOptional({ example: 'https://example.com/profile.jpg' })
  profilePic?: string;

  @ApiPropertyOptional({ example: 'Mary Doe' })
  motherName?: string;

  @ApiPropertyOptional({ example: 'James Doe' })
  fatherName?: string;

  // Department and Designation (IDs + display names)
  @ApiPropertyOptional({ example: '69664182d84011fa2b7a2d0b' })
  department?: string;

  @ApiPropertyOptional({ example: 'Engineering' })
  departmentName?: string;

  @ApiPropertyOptional({ example: '69664183d84011fa2b7a2db0' })
  designation?: string;

  @ApiPropertyOptional({ example: 'Software Engineer' })
  designationName?: string;

  // Managers (IDs + display names)
  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439010' })
  reportingManagerId?: string;

  @ApiPropertyOptional({ example: 'John Doe' })
  reportingManagerName?: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439011' })
  functionalManagerId?: string;

  @ApiPropertyOptional({ example: 'Jane Doe' })
  functionalManagerName?: string;

  // Employment info
  @ApiPropertyOptional({ example: '2026-01-15' })
  joinDate?: string;

  /** Master config ID (employment_type). */
  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439100' })
  employmentType?: string;

  /** Display name for employment type (e.g. Permanent, Full-time). */
  @ApiPropertyOptional({ example: 'Permanent' })
  employmentTypeName?: string;

  @ApiPropertyOptional({ example: 'Mumbai Office' })
  workLocation?: string;

  /** Master config ID (work_mode). */
  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439101' })
  workMode?: string;

  /** Display name for work mode (e.g. WFO, WFH). */
  @ApiPropertyOptional({ example: 'Work From Office' })
  workModeName?: string;

  // Address
  @ApiPropertyOptional({ type: AddressDtoV2 })
  address?: AddressDtoV2;

  @ApiPropertyOptional({ type: AddressDtoV2, description: 'Permanent address' })
  permanentAddress?: AddressDtoV2;

  // Emergency contact
  @ApiPropertyOptional({ type: EmergencyContactDtoV2 })
  emergencyContact?: EmergencyContactDtoV2;

  // Bank details
  @ApiPropertyOptional({ type: BankDetailsDtoV2 })
  bankDetails?: BankDetailsDtoV2;

  // Education details (array)
  @ApiPropertyOptional({ type: [EducationDetailDtoV2] })
  educationDetails?: EducationDetailDtoV2[];

  // Previous employments (array)
  @ApiPropertyOptional({ type: [PreviousEmploymentDtoV2] })
  previousEmployments?: PreviousEmploymentDtoV2[];
}
