import { ApiProperty } from "@nestjs/swagger";
import {
  IsString,
  IsDateString,
  IsNumber,
  IsBoolean,
  IsOptional,
} from "class-validator";

export class CreateHolidayDto {
  @IsString()
  name: string;

  @IsDateString()
  date: string;

  @IsNumber()
  year: number;

  @IsBoolean()
  isMandatory: boolean;

  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateHolidayDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsDateString()
  date?: string;

  @IsOptional()
  @IsNumber()
  year?: number;

  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;

  @IsOptional()
  @IsString()
  description?: string;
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