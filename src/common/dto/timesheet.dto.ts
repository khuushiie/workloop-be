import {
  IsString,
  IsNumber,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
} from "class-validator";

export class CreateTimesheetDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  userName: string;

  @IsDateString()
  @IsNotEmpty()
  date: string;

  @IsNumber()
  @IsNotEmpty()
  hoursWorked: number;

  @IsString()
  @IsNotEmpty()
  description: string;
}

export class UpdateTimesheetDto {
  @IsEnum(["pending", "approved", "rejected"])
  @IsNotEmpty()
  status: "pending" | "approved" | "rejected";

  @IsString()
  @IsOptional()
  approvedBy?: string;

  @IsDateString()
  @IsOptional()
  approvedDate?: string;
}
