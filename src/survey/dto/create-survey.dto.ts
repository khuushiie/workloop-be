import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDate, IsMongoId, IsNotEmpty, IsObject, IsOptional, IsString, ValidateIf } from 'class-validator';
import { Types } from 'mongoose';

export class CreateSurveyDto {
  @IsString()
  @IsNotEmpty()
  title: string;

    @IsArray()
    @IsNotEmpty({ each: true })
    @Type(() => Types.ObjectId)
    userIds: Types.ObjectId[]; 

    @IsMongoId()
    @IsOptional()
    id?: string

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsObject()
  @IsNotEmpty()
  survey_json: Record<string, any>;

  @IsDate()
  @Type(() => Date)
  startDate: Date;

  @IsDate()
  @Type(() => Date)
  endDate: Date;

  @IsBoolean()
  anonymity: boolean;

  @IsBoolean()
  isActive?: boolean;

  @IsString()
  status: string = "draft";
}
