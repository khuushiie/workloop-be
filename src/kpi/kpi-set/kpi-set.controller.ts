import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { KpiSetService } from "./kpi-set.service";
import { TimeLineType } from "../schemas/kpi-set.schema";
import { PermissionGuard } from "../../rbac/guards/permission.guard";
import { RequirePermission } from "../../rbac/decorators/require-permission.decorator";

@Controller("kpi-sets")
@UseGuards(JwtAuthGuard)
@RequirePermission(["KPI_ASSIGNMENTS_MANAGE", "KPI_SCORES_MANAGE"])
export class KpiSetController {
  constructor(private readonly service: KpiSetService) {}

  @Post()
  create(
    @Body()
    dto: {
      code: string;
      name: string;
      description?: string;
      timeline: TimeLineType;
      kpis: string[];
      createdBy?: string;
      minKpisToComplete?: number;
    },
  ) {
    return this.service.create(dto);
  }

  @Get()
  findAll(@Query() query: { timeline?: TimeLineType; isActive?: string }) {
    const filters: any = {};
    if (query.timeline) {
      filters.timeline = query.timeline;
    }
    if (query.isActive !== undefined) {
      filters.isActive = query.isActive === "true";
    }
    return this.service.findAll(filters);
  }

  @Get("grouped/timeline")
  getByTimeline() {
    return this.service.getSetsbyTimeline();
  }

  @Get(":id")
  findById(@Param("id") id: string) {
    return this.service.findById(id);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() updateDto: any) {
    return this.service.update(id, updateDto);
  }

  @Delete(":id")
  delete(@Param("id") id: string) {
    return this.service.delete(id);
  }
}
