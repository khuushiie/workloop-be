import {
  IsString,
  IsEmail,
  IsNumber,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  ValidateIf,
} from "class-validator";
import { Transform } from "class-transformer";
import { UserRole } from "../enum/user-role.enum";
import { ApiProperty } from "@nestjs/swagger";

export class AddressDto {
  @IsString()
  @IsOptional()
  street: string;

  @IsString()
  @IsOptional()
  city: string;

  @IsString()
  @IsOptional()
  state: string;

  @IsString()
  @IsOptional()
  zipCode: string;

  @IsString()
  @IsOptional()
  country: string;
}

export class EmergencyContactDto {
  @IsString()
  @IsOptional()
  name: string;

  @IsString()
  @IsOptional()
  relationship: string;

  @IsString()
  @IsOptional()
  phone: string;
}

export class BankDetailsDto {
  @IsString()
  @IsOptional()
  accountHolderName: string;

  @IsString()
  @IsOptional()
  accountNumber: string;

  @IsString()
  @IsOptional()
  ifscCode: string;

  @IsString()
  @IsOptional()
  branchName: string;

  @IsString()
  @IsOptional()
  bankName: string;
}

export class EducationDetailDto {
  @IsString()
  @IsOptional()
  institutionName: string;

  @IsString()
  @IsOptional()
  discipline: string;

  @IsString()
  @IsOptional()
  startDate: string;

  @IsString()
  @IsOptional()
  endDate: string;

  @IsString()
  @IsOptional()
  grade: string;

  @IsString()
  @IsOptional()
  reason: string;
}

export class PreviousEmploymentsDto {
  @IsString()
  @IsOptional()
  employerName: string;

  @IsString()
  @IsOptional()
  designation: string;

  @IsString()
  @IsOptional()
  startDate: string;

  @IsString()
  @IsOptional()
  endDate: string;

  @IsString()
  @IsOptional()
  annualCTC: number;

  @IsString()
  @IsOptional()
  breakReason: string;
}

export class CreateEmployeeDto {
  @IsString()
  @IsNotEmpty()
  employeeId: string;

  @IsString()
  @IsOptional()
  profilePic: string;

  @IsString()
  @IsNotEmpty()
  firstName: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @Transform(({ value }) =>
    typeof value === "string" ? value.trim() || undefined : value,
  )
  @ValidateIf(
    (o) => o.email !== undefined && o.email !== null && o.email !== "",
  )
  @IsEmail()
  @IsOptional()
  email?: string;

  @Transform(({ value }) =>
    typeof value === "string" ? value.trim() || undefined : value,
  )
  @IsEmail()
  @IsNotEmpty()
  workEmail: string;

  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsString()
  @IsNotEmpty()
  gender: string;

  @IsString()
  @IsOptional()
  bloodGroup: string;

  @IsString()
  @IsOptional()
  uanNumber: string;

  @IsString()
  @IsOptional()
  dob?: string;

  @IsString()
  @IsOptional()
  aadharCardNo?: string;

  @IsString()
  @IsOptional()
  panCardNo?: string;

  @IsString()
  @IsNotEmpty()
  department: string;

  @IsEnum(UserRole)
  @IsNotEmpty()
  role: UserRole;

  @IsString()
  @IsNotEmpty()
  position: string;

  @IsString()
  @IsNotEmpty()
  joinDate: string;

  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toLowerCase() : value,
  )
  @IsEnum([
    "permanent",
    "contract",
    "intern",
    "trainee",
    "part-time",
    "consultant",
  ])
  @IsNotEmpty()
  employmentType:
    | "permanent"
    | "contract"
    | "intern"
    | "trainee"
    | "part-time"
    | "consultant";

  @Transform(({ value }) =>
    typeof value === "string"
      ? value.trim().replace(/\s+/g, " ").replace(/\s/g, "_").toLowerCase()
      : value,
  )
  @IsString()
  @IsNotEmpty()
  status: string;

  @IsString()
  @IsOptional()
  reportingManager?: string;

  @IsString()
  @IsOptional()
  functionalManager?: string;

  @IsNotEmpty()
  address: AddressDto;

  @IsNotEmpty()
  emergencyContact: EmergencyContactDto;

  @IsOptional()
  bankDetails?: BankDetailsDto;

  @IsOptional()
  educationDetails?: EducationDetailDto[];

  @IsOptional()
  previousEmployments?: PreviousEmploymentsDto[];
}

export class BulkUploadErrorDetailDto {
  @ApiProperty()
  row: number;

  @ApiProperty()
  field: string;

  @ApiProperty()
  message: string;
}

export class BulkUploadDataDto {
  @ApiProperty()
  totalRecords: number;

  @ApiProperty()
  successfulImports: number;

  @ApiProperty()
  failedImports: number;

  @ApiProperty()
  duplicates: string[];

  @ApiProperty({ type: () => [BulkUploadErrorDetailDto] }) 
  errors: BulkUploadErrorDetailDto[];
}

export class BulkUploadResultDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  message: string;

  @ApiProperty({ type: () => BulkUploadDataDto, required: false })
  data?: BulkUploadDataDto;
}

export class UpdateEmployeeDto {
  @IsString()
  @IsOptional()
  employeeId?: string;

  @IsString()
  @IsOptional()
  profilePic?: string;

  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsString()
  @IsOptional()
  name?: string;

  @Transform(({ value }) =>
    typeof value === "string" ? value.trim() || undefined : value,
  )
  @ValidateIf(
    (o) => o.email !== undefined && o.email !== null && o.email !== "",
  )
  @IsEmail()
  @IsOptional()
  email?: string;

  @Transform(({ value }) =>
    typeof value === "string" ? value.trim() || undefined : value,
  )
  @ValidateIf(
    (o) =>
      o.workEmail !== undefined && o.workEmail !== null && o.workEmail !== "",
  )
  @IsEmail()
  @IsOptional()
  workEmail?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  gender?: string;

  @IsString()
  @IsOptional()
  bloodGroup?: string;

  @IsString()
  @IsOptional()
  uanNumber?: string;

  // Optional Date of Birth
  @IsString()
  @IsOptional()
  dob?: string;

  @IsString()
  @IsOptional()
  aadharCardNo?: string;

  @IsString()
  @IsOptional()
  panCardNo?: string;

  @IsString()
  @IsOptional()
  department?: string;

  @IsEnum(UserRole)
  @IsOptional()
  role?: UserRole;

  @IsString()
  @IsOptional()
  position?: string;

  @IsString()
  @IsOptional()
  joinDate?: string;

  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toLowerCase() : value,
  )
  @IsEnum([
    "permanent",
    "contract",
    "intern",
    "trainee",
    "part-time",
    "consultant",
  ])
  @IsOptional()
  employmentType?:
    | "permanent"
    | "contract"
    | "intern"
    | "trainee"
    | "part-time"
    | "consultant";

  @Transform(({ value }) =>
    typeof value === "string"
      ? value.trim().replace(/\s+/g, " ").replace(/\s/g, "_").toLowerCase()
      : value,
  )
  @IsString()
  @IsOptional()
  status?: string;

  @IsString()
  @IsOptional()
  reportingManager?: string;

  @IsString()
  @IsOptional()
  functionalManager?: string;

  @IsOptional()
  address?: AddressDto;

  @IsOptional()
  emergencyContact?: EmergencyContactDto;

  @IsOptional()
  bankDetails?: BankDetailsDto;

  @IsOptional()
  educationDetails?: EducationDetailDto[];

  @IsOptional()
  previousEmployments?: PreviousEmploymentsDto[];
}
