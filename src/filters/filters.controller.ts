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
} from "@nestjs/common";
import { FiltersService } from "./filters.service";
import { CreateFilterDto } from "./dto/create-filter.dto";
import { UpdateFilterDto } from "./dto/update-filter.dto";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { PermissionGuard } from "../rbac/guards/permission.guard";
import { RequirePermission } from "../rbac/decorators/require-permission.decorator";

@Controller("filters")
export class FiltersController {
  constructor(private readonly filtersService: FiltersService) {}

  @Get("category-codes")
  getAllCategoryCodes() {
    return this.filtersService.getAllCategoryCodes();
  }

  @Get("all")
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ADMIN_CONFIG_FEATURE_FLAGS_VIEW")
  getAllFiltersWithPagination(
    @Query("skip") skip?: string,
    @Query("limit") limit?: string,
  ) {
    const skipNum = skip ? parseInt(skip, 10) : undefined;
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    return this.filtersService.getAllFiltersWithPagination(skipNum, limitNum);
  }

  @Get("grouped-by-category")
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ADMIN_CONFIG_FEATURE_FLAGS_VIEW")
  getAllFiltersGroupedByCategory() {
    return this.filtersService.getAllFiltersGroupedByCategory();
  }

  @Get("by-category/:categoryCode")
  findByCategoryCode(
    @Param("categoryCode") categoryCode: string,
    @Query("skip") skip?: string,
    @Query("limit") limit?: string,
  ) {
    const skipNum = skip ? parseInt(skip, 10) : undefined;
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    return this.filtersService.findByCategoryCode(
      categoryCode,
      skipNum,
      limitNum,
    );
  }

  @Get("active/:categoryCode")
  getActiveCodes(@Param("categoryCode") categoryCode: string) {
    return this.filtersService.getActiveCodes(categoryCode);
  }

  @Get("options/:categoryCode")
  getActiveOptions(@Param("categoryCode") categoryCode: string) {
    return this.filtersService.getActiveOptions(categoryCode);
  }

  @Post()
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ADMIN_CONFIG_FEATURE_FLAGS_MANAGE")
  create(@Body() createFilterDto: CreateFilterDto) {
    return this.filtersService.create(createFilterDto);
  }

  @Get()
  findAll() {
    return this.filtersService.findAll();
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.filtersService.findOne(id);
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission("ADMIN_CONFIG_FEATURE_FLAGS_MANAGE")
  update(@Param("id") id: string, @Body() updateFilterDto: UpdateFilterDto) {
    return this.filtersService.update(id, updateFilterDto);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.filtersService.remove(id);
  }
}
