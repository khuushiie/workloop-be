import { Module } from "@nestjs/common";
import { SurveyService } from "./survey.service";
import { SurveyController } from "./survey.controller";
import { Survey, SurveySchema } from "./entities/survey.entity";
import { MongooseModule } from "@nestjs/mongoose";
import { SurveyTemplateModule } from "../survey_template/survey_template.module";
import { RbacModule } from "../rbac/rbac.module";

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Survey.name, schema: SurveySchema }]),
    SurveyTemplateModule,
    RbacModule,
  ],
  controllers: [SurveyController],
  providers: [SurveyService],
})
export class SurveyModule {}
