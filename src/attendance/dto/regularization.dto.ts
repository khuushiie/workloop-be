import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsOptional,
  IsDateString,
  IsBoolean,
  Matches,
  IsNumber,
  Min,
  MaxLength,
  Validate,
  IsArray,
  ArrayMinSize,
  IsMongoId,
} from "class-validator";
import { Transform, Type } from "class-transformer";
import { RegularizationType } from "../schemas/attendance-regularization.schema";
import {
  WorkflowDecision,
  WorkflowStatusCode,
} from "../../common/enum/workflow.enum";
import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from "class-validator";

@ValidatorConstraint({
  name: "isWorkflowStatusCodeOrCommaSeparated",
  async: false,
})
export class IsWorkflowStatusCodeOrCommaSeparatedConstraint
  implements ValidatorConstraintInterface
{
  validate(value: any, args: ValidationArguments) {
    if (!value) return true;

    if (typeof value !== "string") return false;

    const statuses = value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const validStatuses = Object.values(WorkflowStatusCode);

    return statuses.every((status) =>
      validStatuses.includes(status as WorkflowStatusCode),
    );
  }

  defaultMessage(args: ValidationArguments) {
    return `status must be a valid WorkflowStatusCode or comma-separated list of valid statuses: ${Object.values(WorkflowStatusCode).join(", ")}`;
  }
}

export class CreateRegularizationDto {
  @IsString()
  @IsOptional()
  userId?: string;

  @IsString()
  @IsNotEmpty()
  userName: string;

  @IsString()
  @IsOptional()
  employeeId?: string;

  @IsString()
  @IsNotEmpty()
  department: string;

  @IsDateString()
  @IsNotEmpty()
  date: string; // ISO timestamp string (frontend sends UTC, e.g., "2025-11-21T00:00:00.000Z")

  @IsEnum(RegularizationType)
  @IsNotEmpty()
  regularizationType: RegularizationType;

  @IsDateString()
  @IsNotEmpty()
  requestedCheckInTime: string; // ISO timestamp string (frontend sends UTC, e.g., "2025-11-21T05:00:00.000Z")

  @IsDateString()
  @IsNotEmpty()
  requestedCheckOutTime: string; // ISO timestamp string (frontend sends UTC, e.g., "2025-11-21T13:30:00.000Z")

  @IsDateString()
  @IsOptional()
  actualCheckInTime?: string; // ISO timestamp string (UTC)

  @IsDateString()
  @IsOptional()
  actualCheckOutTime?: string; // ISO timestamp string (UTC)

  @IsString()
  @IsNotEmpty()
  reason: string;

  @IsString()
  @IsOptional()
  manager?: string;

  @IsString()
  @IsOptional()
  originalAttendanceId?: string;
}

export class UpdateRegularizationDto {
  @IsEnum(WorkflowStatusCode)
  @IsOptional()
  status?: WorkflowStatusCode;

  @IsString()
  @IsOptional()
  approvedBy?: string;

  @IsDateString()
  @IsOptional()
  approvedDate?: string;

  @IsString()
  @IsOptional()
  rejectionReason?: string;

  @IsBoolean()
  @IsOptional()
  attendanceUpdated?: boolean;
}

export class RegularizationFiltersDto {
  @IsString()
  @IsOptional()
  userId?: string;

  @IsString()
  @IsOptional()
  department?: string;

  @IsString()
  @IsOptional()
  @Validate(IsWorkflowStatusCodeOrCommaSeparatedConstraint)
  status?: string;

  @IsEnum(RegularizationType)
  @IsOptional()
  regularizationType?: RegularizationType;

  @IsDateString()
  @IsOptional()
  startDate?: string;

  @IsDateString()
  @IsOptional()
  endDate?: string;

  @IsString()
  @IsOptional()
  month?: string; // YYYY-MM format

  @IsString()
  @IsOptional()
  year?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @IsOptional()
  page?: number;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @IsOptional()
  limit?: number;

  @IsString()
  @IsOptional()
  managerId?: string;

  @IsString()
  @IsOptional()
  currentApproverId?: string;

  @IsBoolean()
  @IsOptional()
  @Type(() => Boolean)
  reporteesOnly?: boolean;
}

export class ApproveRegularizationDto {
  @IsString()
  @IsOptional()
  approvedBy?: string;
}

export class RejectRegularizationDto {
  @IsString()
  @IsOptional()
  approvedBy?: string;

  @IsString()
  @IsNotEmpty()
  rejectionReason: string;
}

export class RegularizationDecisionDto {
  @Transform(({ value }) => {
    if (typeof value === "string") return [value];
    return value;
  })
  @IsArray()
  @ArrayMinSize(1, { message: "At least one ID must be provided" })
  @IsMongoId({ each: true, message: "Each ID must be a valid MongoId" })
  ids: string[];

  @IsEnum(WorkflowDecision)
  action: WorkflowDecision;

  @IsString()
  @IsOptional()
  @MaxLength(512)
  remarks?: string;
}
