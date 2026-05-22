import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HolidayControllerV2 } from './holiday.controller.v2';
import { HolidayServiceV2 } from './holiday.service.v2';
import { HolidayRepositoryV2 } from './holiday.repository.v2';
import { HolidaySchemaV2, HolidayV2 } from './schemas';

@Module({
  imports: [MongooseModule.forFeature([{ name: HolidayV2.name, schema: HolidaySchemaV2 }])],
  controllers: [HolidayControllerV2],
  providers: [HolidayServiceV2, HolidayRepositoryV2],
  exports: [HolidayServiceV2, HolidayRepositoryV2],
})
export class HolidayModuleV2 {}
