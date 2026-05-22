import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
// ToObjectId removed - Mongoose handles string to ObjectId conversion automatically
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { ToDate, ToOptionalDate } from '../../common/decorators/to-date.decorator';

export class AddressInputDtoV2 {
  @ApiPropertyOptional({ example: '123 Main Street' })
  @IsOptional()
  @IsString()
  street?: string;

  @ApiPropertyOptional({ example: 'Mumbai' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ example: 'Maharashtra' })
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional({ example: '400001' })
  @IsOptional()
  @IsString()
  zipCode?: string;

  @ApiPropertyOptional({ example: 'India' })
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional({ example: 'current', enum: ['current', 'permanent'] })
  @IsOptional()
  @IsString()
  addressType?: string;
}

export class EmergencyContactInputDtoV2 {
  @ApiProperty({ example: 'Jane Doe' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439010',
    description: 'Master config ID (categoryCode: relationship)',
  })
  @IsOptional()
  @IsString()
  relationshipId?: string;

  @ApiProperty({ example: '9876543217' })
  @IsString()
  @IsNotEmpty()
  phone!: string;
}

export class BankDetailsInputDtoV2 {
  @ApiPropertyOptional({ example: 'John Doe' })
  @IsOptional()
  @IsString()
  accountHolderName?: string;

  @ApiPropertyOptional({ example: '1234567890123456' })
  @IsOptional()
  @IsString()
  accountNumber?: string;

  @ApiPropertyOptional({ example: 'HDFC0001234' })
  @IsOptional()
  @IsString()
  ifscCode?: string;

  @ApiPropertyOptional({ example: 'HDFC Bank' })
  @IsOptional()
  @IsString()
  bankName?: string;

  @ApiPropertyOptional({ example: 'Andheri Branch' })
  @IsOptional()
  @IsString()
  branchName?: string;
}

export class EducationInputDtoV2 {
  @ApiPropertyOptional({ example: 'MIT' })
  @IsOptional()
  @IsString()
  institutionName?: string;

  @ApiPropertyOptional({ example: 'Computer Science' })
  @IsOptional()
  @IsString()
  discipline?: string;

  @ApiPropertyOptional({ example: '2016-07-01' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  startDate?: string;

  @ApiPropertyOptional({ example: '2020-06-30' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  endDate?: string;

  @ApiPropertyOptional({ example: 'A' })
  @IsOptional()
  @IsString()
  grade?: string;

  @ApiPropertyOptional({ example: 85.5 })
  @IsOptional()
  @IsNumber()
  percentage?: number;

  @ApiPropertyOptional({ example: 'Gap year for travel' })
  @IsOptional()
  @IsString()
  explainBreaks?: string;
}

export class PreviousEmploymentInputDtoV2 {
  @ApiPropertyOptional({ example: 'Google' })
  @IsOptional()
  @IsString()
  employerName?: string;

  @ApiPropertyOptional({ example: 'Software Engineer' })
  @IsOptional()
  @IsString()
  designation?: string;

  @ApiPropertyOptional({ example: '2020-07-01' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  startDate?: string;

  @ApiPropertyOptional({ example: '2023-12-31' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  endDate?: string;

  @ApiPropertyOptional({ example: 2500000 })
  @IsOptional()
  @IsNumber()
  annualCTC?: number;

  @ApiPropertyOptional({ example: 'Better opportunity' })
  @IsOptional()
  @IsString()
  breakReason?: string;
}

// ============================================
// MAIN COMPREHENSIVE DTO
// ============================================

export class CreateUserDtoV2 {
  // ---- User Core Fields ----
  @ApiPropertyOptional({
    example: 'rahul@gmail.com',
    description: 'Primary email (optional; if omitted, workEmail is used)',
  })
  @IsOptional()
  @ValidateIf((o) => o.email != null && o.email !== '')
  @IsEmail()
  email?: string;

  @ApiProperty({
    example: 'rahul01@company.com',
    description: 'Work email (required, unique)',
  })
  @IsEmail()
  @IsNotEmpty({ message: 'workEmail should not be empty' })
  workEmail!: string;

  // Password is auto-generated as firstName@123 when creating a user

  @ApiPropertyOptional({
    description: 'Employment status: master config ObjectId (employment_status)',
    example: '507f1f77bcf86cd799439202',
  })
  @IsOptional()
  @IsObjectId()
  status?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isSuperAdmin?: boolean;

  @ApiPropertyOptional({
    description:
      'Organization ID - MongoDB ObjectId (ref: organizations_v2). SuperAdmin can override; otherwise from auth context.',
    example: '507f1f77bcf86cd799439099',
  })
  @IsOptional()
  @IsObjectId()
  organizationId?: string;

  @ApiPropertyOptional({
    description: 'Role ID - MongoDB ObjectId (ref: roles_v2). Links user to RBAC role.',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  roleId?: string;

  @ApiPropertyOptional({ example: '694bc5360edda531c3b9b915' })
  @IsOptional()
  @IsObjectId()
  reportingManager?: string;

  @ApiPropertyOptional({ example: '693c1570ec4b2588d6f6d894' })
  @IsOptional()
  @IsObjectId()
  functionalManager?: string;

  // ---- Profile Fields ----
  @ApiProperty({ example: 'EMP061', description: 'Unique employee ID' })
  @IsString()
  @IsNotEmpty()
  employeeId!: string;

  @ApiPropertyOptional({ example: 'Rahul' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Kumar' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({ example: '9876546788' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({
    description: 'Gender: master config ObjectId (categoryCode: gender)',
    example: '507f1f77bcf86cd799439203',
  })
  @IsNotEmpty({ message: 'Gender is required' })
  @IsObjectId()
  gender!: string;

  @ApiPropertyOptional({ example: 'O-' })
  @IsOptional()
  @IsString()
  bloodGroup?: string;

  @ApiPropertyOptional({ example: '100123456789' })
  @IsOptional()
  @IsString()
  uanNumber?: string;

  @ApiPropertyOptional({ example: '123456789012' })
  @IsOptional()
  @IsString()
  aadharCardNo?: string;

  @ApiPropertyOptional({ example: 'QUARS9999O' })
  @IsOptional()
  @IsString()
  panCardNo?: string;

  @ApiPropertyOptional({ example: '1980-01-08' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  dob?: string;

  @ApiPropertyOptional({ example: 'https://example.com/profile.jpg' })
  @IsOptional()
  @IsString()
  profilePic?: string;

  @ApiPropertyOptional({ example: 'Mary Doe' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  motherName?: string;

  @ApiPropertyOptional({ example: 'James Doe' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  fatherName?: string;

  // ---- User Work Fields (required ObjectId refs to MasterConfig) ----
  @ApiProperty({
    example: '507f1f77bcf86cd799439200',
    description: 'Department ObjectId (ref to MasterConfig categoryCode: DEPARTMENT)',
  })
  @IsObjectId()
  department!: string;

  @ApiProperty({
    example: '507f1f77bcf86cd799439201',
    description: 'Designation ObjectId (ref to MasterConfig categoryCode: DESIGNATION)',
  })
  @IsObjectId()
  designation!: string;

  @ApiProperty({ example: '2026-01-15', description: 'Join date (required)' })
  @ToDate()
  @IsDate()
  joinDate!: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439100',
    description: 'Employment type ObjectId (ref to MasterConfig categoryCode: employment_type)',
  })
  @IsOptional()
  @IsObjectId()
  employmentType?: string;

  @ApiPropertyOptional({ example: 'Mumbai Office' })
  @IsOptional()
  @IsString()
  workLocation?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439101',
    description: 'Work mode ObjectId (ref to MasterConfig categoryCode: work_mode)',
  })
  @IsOptional()
  @IsObjectId()
  workMode?: string;

  // ---- Nested Objects ----
  @ApiPropertyOptional({ type: AddressInputDtoV2 })
  @IsOptional()
  @ValidateNested()
  @Type(() => AddressInputDtoV2)
  address?: AddressInputDtoV2;

  @ApiPropertyOptional({ type: AddressInputDtoV2 })
  @IsOptional()
  @ValidateNested()
  @Type(() => AddressInputDtoV2)
  permanentAddress?: AddressInputDtoV2;

  @ApiPropertyOptional({ type: EmergencyContactInputDtoV2 })
  @IsOptional()
  @ValidateNested()
  @Type(() => EmergencyContactInputDtoV2)
  emergencyContact?: EmergencyContactInputDtoV2;

  @ApiPropertyOptional({ type: BankDetailsInputDtoV2 })
  @IsOptional()
  @ValidateNested()
  @Type(() => BankDetailsInputDtoV2)
  bankDetails?: BankDetailsInputDtoV2;

  // ---- Arrays ----
  @ApiPropertyOptional({ type: [EducationInputDtoV2] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EducationInputDtoV2)
  educationDetails?: EducationInputDtoV2[];

  @ApiPropertyOptional({ type: [PreviousEmploymentInputDtoV2] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PreviousEmploymentInputDtoV2)
  previousEmployments?: PreviousEmploymentInputDtoV2[];
}
