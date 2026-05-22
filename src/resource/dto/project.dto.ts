import { IsString, IsOptional, IsNumber, IsDateString, IsEnum, IsBoolean, IsMongoId, Min, IsNotEmpty, IsArray, ValidateNested } from 'class-validator';
import { Types } from 'mongoose';
import { Transform, Type } from 'class-transformer';

export class CreateProjectDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsNotEmpty()
  @IsString()
  description: string;

  @IsString()
  @IsNotEmpty()
  clientName: string;

  @IsNumber()
  @Min(0)
  capacity: number;

  @IsDateString()
  startDate: Date;

  @IsDateString()
  endDate: Date;

  @IsString()
  @IsNotEmpty()
  domain: string;

  @IsString()
  @IsNotEmpty()
  status: string;

  @IsNotEmpty()
  @Transform(({ value }) => new Types.ObjectId(value as string))
  poc: Types.ObjectId; 

  @IsString()
  @IsNotEmpty()
  priority: string;

  @IsBoolean()
  billable: boolean;

  @IsString()
  @IsNotEmpty()
  category: string;

  @IsNotEmpty()
  @Transform(({ value }) => new Types.ObjectId(value as string))
  createdBy: Types.ObjectId; 

  @IsOptional()
  @IsString()
  inActiveReason?: string;
}

export class UpdateAllocationsDto {
  @IsOptional()
  @Transform(({ value }) => new Types.ObjectId(value as string))
  id?: Types.ObjectId;

  @IsNotEmpty()
  @Transform(({ value }) => new Types.ObjectId(value as string))
  userId: Types.ObjectId;

  @IsNotEmpty()
  @IsNumber()
  @Min(1, { message: 'Allocation must be at least 1%' })
  allocationPercentage: number;

  @IsNotEmpty()
  @IsDateString()
  startDate: Date; 

  @IsNotEmpty()
  @IsDateString()
  endDate: Date; 

  @IsNotEmpty()
  @IsString()
  projectRole: string; 

  @IsOptional()
  @IsString()
  grade?: string;
}

export class UpdateProjectDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsNotEmpty()
  @IsString()
  description: string;

  @IsString()
  @IsNotEmpty()
  clientName: string;

  @IsNumber()
  @Min(0)
  capacity: number;

  @IsDateString()
  startDate: Date;

  @IsDateString()
  endDate: Date;

  @IsString()
  @IsNotEmpty()
  domain: string;

  @IsString()
  @IsNotEmpty()
  status: string;

  @IsNotEmpty()
  @IsString()
  poc: Types.ObjectId; 

  @IsString()
  @IsNotEmpty()
  priority: string;

  @IsBoolean()
  billable: boolean;

  @IsString()
  @IsNotEmpty()
  category: string;

  @IsOptional()
  @IsString()
  inActiveReason?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true }) 
  @Type(() => UpdateAllocationsDto) 
  allocatedResources?: UpdateAllocationsDto[];
}
