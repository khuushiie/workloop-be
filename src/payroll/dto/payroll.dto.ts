import {
  IsString,
  IsNumber,
  IsOptional,
  IsDateString,
  IsEnum,
  IsArray,
  ValidateNested,
  Min,
  Max,
} from "class-validator";
import { Type, Transform } from "class-transformer";

export enum PayrollStatus {
  UNPAID = "Unpaid",
  PAID = "Paid",
}

export class CreatePayrollDto {
  @IsString()
  employeeId: string;

  @IsString()
  employeeName: string;

  @IsNumber()
  monthlySalary: number;

  @IsNumber()
  workingDaysInMonth: number;

  @IsNumber()
  daysWorked: number;

  @IsNumber()
  proRatedSalary: number;

  @IsNumber()
  pfDeductionPercentage: number;

  @IsNumber()
  pfDeductionAmount: number;

  @IsNumber()
  professionalTax: number;

  @IsNumber()
  @IsOptional()
  houseRentAllowance?: number;

  @IsNumber()
  @IsOptional()
  transportAllowance?: number;

  @IsNumber()
  @IsOptional()
  medicalAllowance?: number;

  @IsNumber()
  @IsOptional()
  specialAllowance?: number;

  @IsNumber()
  @IsOptional()
  performanceBonus?: number;

  @IsNumber()
  @IsOptional()
  otherAllowances?: number;

  @IsNumber()
  @IsOptional()
  conveyanceAllowance?: number;

  @IsNumber()
  @IsOptional()
  foodVoucher?: number;

  @IsNumber()
  @IsOptional()
  variablePay?: number;

  @IsNumber()
  bonuses: number;

  @IsNumber()
  deductions: number;

  @IsNumber()
  tdsPercentage: number;

  @IsNumber()
  tdsDeductionAmount: number;

  @IsNumber()
  amountPayable: number;

  @IsDateString()
  @IsOptional()
  paymentDate?: string;

  @IsEnum(PayrollStatus)
  @IsOptional()
  status?: PayrollStatus;

  @IsNumber()
  finalAmount: number;

  @IsString()
  month: string;

  @IsNumber()
  year: number;

  @IsString()
  @IsOptional()
  department?: string;

  @IsString()
  @IsOptional()
  position?: string;
}

export class PayrollFiltersDto {
  @IsString()
  @IsOptional()
  month?: string;

  @IsNumber()
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  year?: number;

  @IsString()
  @IsOptional()
  employeeId?: string;

  @IsString()
  @IsOptional()
  department?: string;

  @IsEnum(PayrollStatus)
  @IsOptional()
  status?: PayrollStatus;

  @IsNumber()
  @IsOptional()
  @Min(1)
  page?: number;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class UpdatePayrollStatusDto {
  @IsEnum(PayrollStatus)
  status: PayrollStatus;

  @IsDateString()
  @IsOptional()
  paymentDate?: string;
}

export class PayrollStatsDto {
  @IsString()
  @IsOptional()
  month?: string;

  @IsNumber()
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  year?: number;

  @IsString()
  @IsOptional()
  department?: string;

  @IsEnum(PayrollStatus)
  @IsOptional()
  status?: PayrollStatus;
}

export class PayrollExportDto {
  @IsString()
  @IsOptional()
  month?: string;

  @IsNumber()
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  year?: number;

  @IsString()
  @IsOptional()
  employeeId?: string;

  @IsString()
  @IsOptional()
  department?: string;

  @IsEnum(PayrollStatus)
  @IsOptional()
  status?: PayrollStatus;

  @IsString()
  @IsOptional()
  format?: string; // 'excel' | 'csv'
}

export class GeneratePayrollDto {
  @IsString()
  month: string; // Format: YYYY-MM

  @IsNumber()
  @Transform(({ value }) => parseInt(value))
  year: number;

  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  employeeIds?: string[]; // Optional: generate for specific employees only

  @IsString()
  @IsOptional()
  department?: string; // Optional: generate for specific department only
}

// Response DTOs
export class PayrollRecordResponseDto {
  _id: string;
  employeeId: string;
  employeeName: string;
  monthlySalary: number;
  workingDaysInMonth: number;
  daysWorked: number;
  proRatedSalary: number;
  pfDeductionPercentage: number;
  pfDeductionAmount: number;
  professionalTax: number;
  houseRentAllowance?: number;
  transportAllowance?: number;
  medicalAllowance?: number;
  specialAllowance?: number;
  performanceBonus?: number;
  otherAllowances?: number;
  conveyanceAllowance?: number;
  foodVoucher?: number;
  variablePay?: number;
  bonuses: number;
  deductions: number;
  tdsPercentage: number;
  tdsDeductionAmount: number;
  amountPayable: number;
  paymentDate?: Date;
  status: PayrollStatus;
  finalAmount: number;
  month: string;
  year: number;
  department?: string;
  position?: string;
  createdAt: Date;
  updatedAt: Date;
}
