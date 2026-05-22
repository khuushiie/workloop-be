import { Type } from 'class-transformer';
import { IsInt, IsOptional } from 'class-validator';
import { Types } from 'mongoose';

export class FilterCompOffDtoV2 {
  @IsOptional()
  status?: string;

  @IsOptional()
  @Type(() => Types.ObjectId)
  userId?: Types.ObjectId;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  limit?: number;
}
