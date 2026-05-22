import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { HolidayService } from "./holiday.service";
import { HolidayController } from "./holiday.controller";
import { Holiday, HolidaySchema } from "./schemas/holiday.schema";
import { RbacModule } from "../rbac/rbac.module";

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Holiday.name, schema: HolidaySchema }]),
    RbacModule,
  ],
  controllers: [HolidayController],
  providers: [HolidayService],
  exports: [HolidayService],
})
export class HolidayModule {}
