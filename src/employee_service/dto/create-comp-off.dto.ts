import { Type } from "class-transformer";
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsDateString,
  IsArray,
} from "class-validator";
import { Types } from "mongoose";

export class CreateCompOffDto {
  @IsArray()
  @IsNotEmpty({ each: true })
  @Type(() => Types.ObjectId)
  userIds: Types.ObjectId[];

  @IsNotEmpty()
  @IsDateString()
  leaveDate: string;

  @IsNotEmpty()
  @IsString()
  comment: string;

  @IsOptional()
  @IsBoolean()
  isFirstHalf?: boolean;

  @IsOptional()
  @IsBoolean()
  isSecondHalf?: boolean;

  @IsOptional()
  @IsBoolean()
  isAdmin?: boolean;

  @IsOptional()
  @Type(() => Types.ObjectId)
  actorId?: Types.ObjectId;
}
