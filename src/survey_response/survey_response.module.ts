import { Module } from "@nestjs/common";
import { SurveyResponseService } from "./survey_response.service";
import { SurveyResponseController } from "./survey_response.controller";
import { MongooseModule } from "@nestjs/mongoose";
import {
  SurveyResponse,
  SurveyResponseSchema,
} from "./entities/survey_response.entity";
import { RbacModule } from "../rbac/rbac.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SurveyResponse.name, schema: SurveyResponseSchema },
    ]),
    RbacModule,
  ],
  controllers: [SurveyResponseController],
  providers: [SurveyResponseService],
})
export class SurveyResponseModule {}
