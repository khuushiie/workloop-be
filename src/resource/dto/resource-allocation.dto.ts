import { Transform } from 'class-transformer';
import { 
  IsNotEmpty, 
  IsMongoId, 
  IsNumber, 
  IsDateString, 
  Min, 
  IsString,
  IsOptional, 
  Max,
  IsInt
} from 'class-validator';
import { Types } from 'mongoose';

export class CreateResourceAllocationDto {
  @IsOptional()
  @Transform(({ value }) => new Types.ObjectId(value as string))
  id?: Types.ObjectId;

  @IsNotEmpty()
  @Transform(({ value }) => new Types.ObjectId(value as string))
  userId: Types.ObjectId;

  @IsNotEmpty()
  @Transform(({ value }) => new Types.ObjectId(value as string))
  projectId: Types.ObjectId;

  @IsNotEmpty()
  @Transform(({ value }) => new Types.ObjectId(value as string))
  assignedBy: Types.ObjectId;

  @IsNotEmpty()
  @IsInt({ message: 'Allocation percentage must be a whole number' })
  @Min(1, { message: 'Allocation must be at least 1%' })
  @Max(100, {message: 'Allocation must be less than equal to 100%'})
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

export class UpdateResourceAllocationDto {
  @IsOptional()
  @Transform(({ value }) => new Types.ObjectId(value as string))
  id?: Types.ObjectId;

  @IsNotEmpty()
  @Transform(({ value }) => new Types.ObjectId(value as string))
  userId: Types.ObjectId;

  @IsNotEmpty()
  @Transform(({ value }) => new Types.ObjectId(value as string))
  projectId: Types.ObjectId;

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