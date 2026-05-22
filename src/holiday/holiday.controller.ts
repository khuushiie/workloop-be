import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { HolidayService } from "./holiday.service";
import { CreateHolidayDto, UpdateHolidayDto } from "./dto/holiday.dto";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";

@Controller("holidays")
@UseGuards(JwtAuthGuard, PermissionGuard)
export class HolidayController {
  constructor(private readonly holidayService: HolidayService) {}

  @Post()
  @RequirePermission("HOLIDAY_MANAGE")
  create(@Body() createHolidayDto: CreateHolidayDto) {
    return this.holidayService.create(createHolidayDto);
  }

  @Get()
  @RequirePermission([
    "HOLIDAY_VIEW",
    "REPORTS_ATTENDANCE_VIEW",
    "MY_ATTENDANCE_VIEW",
  ])
  findAll(
    @Query("year") year?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    const yearNumber = year ? parseInt(year, 10) : undefined;
    const parsedPage =
      page !== undefined && page !== "" ? parseInt(page, 10) : undefined;
    const parsedLimit =
      limit !== undefined && limit !== "" ? parseInt(limit, 10) : undefined;

    const pageNumber =
      parsedPage && !isNaN(parsedPage) ? parsedPage : undefined;
    const limitNumber =
      parsedLimit && !isNaN(parsedLimit) ? parsedLimit : undefined;

    return this.holidayService.findAll({
      year: yearNumber,
      page: pageNumber,
      limit: limitNumber,
    });
  }

  @Get("current-year")
  @RequirePermission(["HOLIDAY_VIEW", "MY_ATTENDANCE_VIEW"])
  getCurrentYearHolidays() {
    return this.holidayService.getCurrentYearHolidays();
  }

  @Get(":id")
  @RequirePermission("HOLIDAY_VIEW")
  findOne(@Param("id") id: string) {
    return this.holidayService.findOne(id);
  }

  @Patch(":id")
  @RequirePermission("HOLIDAY_MANAGE")
  update(@Param("id") id: string, @Body() updateHolidayDto: UpdateHolidayDto) {
    return this.holidayService.update(id, updateHolidayDto);
  }

  @Delete(":id")
  @RequirePermission("HOLIDAY_MANAGE")
  remove(@Param("id") id: string) {
    return this.holidayService.remove(id);
  }

  @Post("bulk-upload")
  @UseInterceptors(FileInterceptor("file"))
  @RequirePermission("HOLIDAY_MANAGE")
  async bulkUpload(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new Error("No file uploaded");
    }

    if (!file.originalname.toLowerCase().endsWith(".csv")) {
      throw new Error("Only CSV files are allowed");
    }

    return this.holidayService.bulkUpload(file);
  }
}
