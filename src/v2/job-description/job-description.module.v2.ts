import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JobDescriptionControllerV2 } from './job-description.controller.v2';
import { JobDescriptionServiceV2 } from './job-description.service.v2';

@Module({
  imports: [ConfigModule],
  controllers: [JobDescriptionControllerV2],
  providers: [JobDescriptionServiceV2],
  exports: [JobDescriptionServiceV2],
})
export class JobDescriptionModuleV2 {}
