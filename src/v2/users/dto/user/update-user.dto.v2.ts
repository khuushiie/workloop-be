import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDate,
  IsEmail,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { IsObjectId } from '../../../common/decorators/is-object-id.decorator';
import { ToOptionalDate } from '../../../common/decorators/to-date.decorator';

export class UpdateAddressInputDtoV2 {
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

export class UpdateEmergencyContactInputDtoV2 {
  @ApiPropertyOptional({ example: 'Jane Doe' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439010',
    description: 'Master config ID (categoryCode: relationship)',
  })
  @IsOptional()
  @IsString()
  relationshipId?: string;

  @ApiPropertyOptional({ example: '9876543217' })
  @IsOptional()
  @IsString()
  phone?: string;
}

export class UpdateBankDetailsInputDtoV2 {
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

export class UpdateEducationInputDtoV2 {
  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439011',
    description: 'Existing education record ID (for update). Omit to create new.',
  })
  @IsOptional()
  @IsObjectId()
  id?: string;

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

export class UpdatePreviousEmploymentInputDtoV2 {
  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439011',
    description: 'Existing employment record ID (for update). Omit to create new.',
  })
  @IsOptional()
  @IsObjectId()
  id?: string;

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

export class UpdateUserDtoV2 {
  @ApiPropertyOptional({
    example: 'john.doe@personal.com',
    description: 'Primary email (must be unique). Omit or send empty to leave unchanged.',
  })
  @IsOptional()
  @ValidateIf((_o, v) => v != null && String(v).trim() !== '')
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({
    example: 'john.doe@company.com',
    description: 'Work email (must be unique). Omit or send empty to leave unchanged.',
  })
  @IsOptional()
  @ValidateIf((_o, v) => v != null && String(v).trim() !== '')
  @IsEmail()
  workEmail?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439010',
    description:
      'Employment status: master config ID (employment_status) or filter code (active/inactive/terminated)',
  })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439011' })
  @IsOptional()
  @IsObjectId()
  roleId?: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439012' })
  @IsOptional()
  @IsObjectId()
  reportingManager?: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439013' })
  @IsOptional()
  @IsObjectId()
  functionalManager?: string;

  @ApiPropertyOptional({
    example: 'EMP001',
    description: 'Employee ID (must be unique)',
  })
  @IsOptional()
  @IsString()
  employeeId?: string;

  @ApiPropertyOptional({ example: 'John' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Doe' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({ example: '9876543210' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({
    description: 'Gender: master config ObjectId (categoryCode: gender)',
    example: '507f1f77bcf86cd799439203',
  })
  @IsOptional()
  @IsObjectId()
  gender?: string;

  @ApiPropertyOptional({ example: 'O+' })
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

  @ApiPropertyOptional({ example: 'ABCDE1234F' })
  @IsOptional()
  @IsString()
  panCardNo?: string;

  @ApiPropertyOptional({ example: '1990-05-15' })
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

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439200',
    description: 'Department ObjectId (ref to MasterConfig)',
  })
  @IsOptional()
  @IsObjectId()
  department?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439201',
    description: 'Designation ObjectId (ref to MasterConfig)',
  })
  @IsOptional()
  @IsObjectId()
  designation?: string;

  @ApiPropertyOptional({ example: '2024-01-15', description: 'Join date' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  joinDate?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439100',
    description: 'Employment type ObjectId',
  })
  @IsOptional()
  @IsString()
  employmentType?: string;

  @ApiPropertyOptional({ example: 'Mumbai Office' })
  @IsOptional()
  @IsString()
  workLocation?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439101',
    description: 'Work mode ObjectId',
  })
  @IsOptional()
  @IsString()
  workMode?: string;

  @ApiPropertyOptional({ type: UpdateAddressInputDtoV2 })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateAddressInputDtoV2)
  address?: UpdateAddressInputDtoV2;

  @ApiPropertyOptional({ type: UpdateAddressInputDtoV2 })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateAddressInputDtoV2)
  permanentAddress?: UpdateAddressInputDtoV2;

  @ApiPropertyOptional({ type: UpdateEmergencyContactInputDtoV2 })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateEmergencyContactInputDtoV2)
  emergencyContact?: UpdateEmergencyContactInputDtoV2;

  @ApiPropertyOptional({ type: UpdateBankDetailsInputDtoV2 })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateBankDetailsInputDtoV2)
  bankDetails?: UpdateBankDetailsInputDtoV2;

  @ApiPropertyOptional({
    type: [UpdateEducationInputDtoV2],
    description: 'Education records. Include id to update existing, omit id to create new.',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateEducationInputDtoV2)
  educationDetails?: UpdateEducationInputDtoV2[];

  @ApiPropertyOptional({
    type: [UpdatePreviousEmploymentInputDtoV2],
    description:
      'Previous employment records. Include id to update existing, omit id to create new.',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdatePreviousEmploymentInputDtoV2)
  previousEmployments?: UpdatePreviousEmploymentInputDtoV2[];
}
