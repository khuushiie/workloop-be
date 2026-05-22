import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SurveySchemaV2, SurveyV2 } from './schemas/survey.schema.v2';
import { SurveyControllerV2 } from './survey.controller.v2';
import { SurveyServiceV2 } from './survey.service.v2';
import { SurveyRepositoryV2 } from './survey.repository.v2';
import { SurveySubmissionSchemaV2, SurveySubmissionV2 } from './schemas';
import { UserSchemaV2, UserV2 } from '../users';
import { MasterConfigModuleV2 } from '../master-config';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SurveyV2.name, schema: SurveySchemaV2 },
      { name: SurveySubmissionV2.name, schema: SurveySubmissionSchemaV2 },
      { name: UserV2.name, schema: UserSchemaV2 },
    ]),
    MasterConfigModuleV2,
  ],
  controllers: [SurveyControllerV2],
  providers: [SurveyRepositoryV2, SurveyServiceV2],
  exports: [SurveyServiceV2],
})
export class SurveyModuleV2 {}
