import {
  IsString,
  IsNumber,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  IsBoolean,
  IsArray,
  ValidateNested,
  MaxLength,
} from "class-validator";
import { Type } from "class-transformer";
import {
  WorkflowDecision,
  WorkflowStatusCode,
} from "../../common/enum/workflow.enum";

export class CreateLeaveRequestDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  userName: string;

  @IsString()
  @IsNotEmpty()
  leaveType: string;

  @IsDateString()
  @IsNotEmpty()
  startDate: string;

  @IsDateString()
  @IsNotEmpty()
  endDate: string;

  @IsNumber()
  @IsNotEmpty()
  days: number;

  @IsString()
  @IsNotEmpty()
  reason: string;

  @IsBoolean()
  @IsOptional()
  isHalfDay?: boolean;
}

export class UpdateLeaveRequestDto {
  @IsEnum(Object.values(WorkflowStatusCode))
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

  @IsEnum(Object.values(WorkflowDecision))
  @IsOptional()
  decision?: WorkflowDecision;

  @IsString()
  @IsOptional()
  remarks?: string;
}

export class LeaveDecisionDto {
  @IsEnum(Object.values(WorkflowDecision))
  action: WorkflowDecision;

  @IsString()
  @IsOptional()
  @MaxLength(512)
  remarks?: string;
}

export class CreateLeaveCreditDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  userName: string;

  @IsString()
  @IsNotEmpty()
  leaveType: string;

  @IsNumber()
  @IsNotEmpty()
  credited: number;

  @IsString()
  @IsNotEmpty()
  creditedOn: Date;

  @IsNumber()
  @IsNotEmpty()
  month: number;

  @IsNumber()
  @IsNotEmpty()
  year: number;
}

export class DebitLeaveDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  userName: string;

  @IsString()
  @IsNotEmpty()
  leaveType: string;

  @IsNumber()
  @IsNotEmpty()
  debited: number;

  @IsString()
  @IsNotEmpty()
  debitedOn: Date;

  @IsNumber()
  @IsNotEmpty()
  month: number;

  @IsNumber()
  @IsNotEmpty()
  year: number;
}

export class UpdateLeaveCreditDto {
  @IsNumber()
  @IsOptional()
  credited?: number;

  @IsString()
  @IsOptional()
  creditedOn?: string;

  @IsNumber()
  @IsOptional()
  month?: number;

  @IsNumber()
  @IsOptional()
  year?: number;
}

export class BulkCreateLeaveCreditDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateLeaveCreditDto)
  credits: CreateLeaveCreditDto[];
}

export class BulkDebitLeaveDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DebitLeaveDto)
  debits: DebitLeaveDto[];
}
