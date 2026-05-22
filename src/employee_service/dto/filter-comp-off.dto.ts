import { Type } from "class-transformer";
import { IsOptional, IsString, IsNumber, Min, IsInt } from "class-validator";
import { Types } from "mongoose";

export class FilterCompOffDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @Type(() => Types.ObjectId)
  userId: Types.ObjectId;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 10;
}
