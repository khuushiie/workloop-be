import {
  IsArray,
  IsNotEmpty,
  IsString,
  IsEnum,
  IsMongoId,
} from "class-validator";
import { ObjectId } from "mongoose";
import { QuestionType } from "../../common/enum/survey.enum";

class ResponseItemDto {
  @IsString()
  @IsNotEmpty()
  questionId: string;

  @IsEnum(QuestionType)
  type: QuestionType;

  @IsNotEmpty()
  answer: any;
}

export class CreateSurveyResponseDto {
  @IsMongoId()
  @IsNotEmpty()
  user: ObjectId;

  @IsMongoId()
  @IsNotEmpty()
  survey: ObjectId;

  @IsArray()
  @IsNotEmpty()
  responses: ResponseItemDto[];
}
