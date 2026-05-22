import {
  IsNotEmpty,
  IsMongoId,
  IsNumber,
  IsDateString,
  Min,
  Max,
  IsOptional,
} from "class-validator";

export class CreateResourceDto {
  @IsNotEmpty()
  @IsMongoId({ message: "User ID must be a valid Id" })
  userId: string;

  @IsNotEmpty()
  @IsMongoId({ message: "Project ID must be a valid Id" })
  projectId: string;

  @IsNotEmpty()
  @IsNumber()
  @Min(1, { message: "Involvement must be at least 1%" })
  @Max(100, { message: "Involvement cannot exceed 100%" })
  involvement: number;

  @IsNotEmpty()
  @IsDateString()
  assignedDate: Date;

  @IsNotEmpty()
  @IsDateString()
  completionDate: Date;
}
