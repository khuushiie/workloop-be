import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  UseGuards,
  Param,
  Query,
} from "@nestjs/common";
import { KpisService } from "./kpis.service";
import { CapabilitiesGuard } from "../security/capabilities.guard";
import { Capabilities } from "../security/capabilities.decorator";
import { JwtAuthGuard } from "../../auth/guards/jwt-auth.guard";
import { PermissionGuard } from "../../rbac/guards/permission.guard";
import { RequirePermission } from "../../rbac/decorators/require-permission.decorator";

@Controller("kpis")
@UseGuards(JwtAuthGuard, PermissionGuard, CapabilitiesGuard)
@RequirePermission(["KPI_ASSIGNMENTS_MANAGE", "KPI_SCORES_MANAGE"])
export class KpisController {
  constructor(private readonly service: KpisService) {}

  @Post()
  @Capabilities("kpi:create")
  create(@Body() dto: any) {
    return this.service.create(dto);
  }

  @Get()
  @Capabilities("kpi:read-all")
  findAll(@Query("activeOnly") activeOnly?: string) {
    return this.service.findAll({ activeOnly });
  }

  @Patch(":id")
  @Capabilities("kpi:update")
  update(@Param("id") id: string, @Body() dto: any) {
    return this.service.update(id, dto);
  }

  @Delete(":id")
  @Capabilities("kpi:delete")
  delete(@Param("id") id: string) {
    return this.service.delete(id);
  }
}
