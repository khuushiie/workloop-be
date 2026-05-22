import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ReferralControllerV2 } from './referral.controller.v2';
import { ReferralServiceV2 } from './referral.service.v2';
import { ReferralRepositoryV2 } from './referral.repository.v2';
import { ReferralSchemaV2, ReferralV2 } from './schemas/referral.schema.v2';

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([{ name: ReferralV2.name, schema: ReferralSchemaV2 }]),
  ],
  controllers: [ReferralControllerV2],
  providers: [ReferralServiceV2, ReferralRepositoryV2],
  exports: [ReferralServiceV2],
})
export class ReferralModuleV2 {}
