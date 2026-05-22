import {
  IsString,
  IsDateString,
  IsArray,
  ValidateNested,
  IsNumber,
  IsOptional,
  Min,
  Max,
} from "class-validator";
import { Type } from "class-transformer";

export class CreateTimesheetTaskDto {
  @IsString()
  name: string;

  @IsString()
  startTime: string; // HH:MM format

  @IsString()
  endTime: string; // HH:MM format

  @IsNumber()
  @Min(0)
  @Max(24)
  hours: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(480) // Max 8 hours break
  breakMinutes?: number;

  @IsOptional()
  @IsString()
  project?: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateTimesheetDto {
  @IsDateString()
  date: string;

  @IsOptional()
  @IsString()
  project: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateTimesheetTaskDto)
  tasks: CreateTimesheetTaskDto[];

  @IsOptional()
  @IsString()
  notes?: string;
}
