import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Patch,
  UseGuards,
} from "@nestjs/common";
import { CreateCompOffDto } from "./dto/create-comp-off.dto";
import { FilterCompOffDto } from "./dto/filter-comp-off.dto";
import { EmployeeSelfService } from "./employee-service.service";
import { JwtAuthGuard } from "src/common/guards/jwt-auth.guard";
import { PermissionGuard } from "src/rbac/guards/permission.guard";
import { RequirePermission } from "src/rbac/decorators/require-permission.decorator";

@Controller("comp-off")
@UseGuards(JwtAuthGuard, PermissionGuard)
export class EmployeeSelfServiceController {
  constructor(private readonly employeeSelfService: EmployeeSelfService) {}

  @Post()
  @RequirePermission([
    "EMPLOYEE_SERVICE_MANAGE",
    "EMPLOYEE_SELF_SERVICE_MANAGE",
  ])
  create(@Body() createDto: CreateCompOffDto) {
    return this.employeeSelfService.createCompOff(createDto);
  }

  @Get()
  @RequirePermission(["EMPLOYEE_SERVICE_VIEW", "EMPLOYEE_SELF_SERVICE_VIEW"])
  findAll(@Query() filterDto: FilterCompOffDto) {
    return this.employeeSelfService.findAllCompOff(filterDto);
  }

  @Get(":id")
  @RequirePermission(["EMPLOYEE_SERVICE_VIEW", "EMPLOYEE_SELF_SERVICE_VIEW"])
  findOne(@Param("id") id: string) {
    return this.employeeSelfService.findOneCompOff(id);
  }

  @Patch(":id/approve")
  @RequirePermission(["EMPLOYEE_SERVICE_MANAGE"])
  approve(@Param("id") id: string, @Body("actorId") actorId: string) {
    return this.employeeSelfService.approveCompOff(id, actorId);
  }

  @Patch(":id/reject")
  @RequirePermission(["EMPLOYEE_SERVICE_MANAGE"])
  reject(
    @Param("id") id: string,
    @Body() body: { actorId: string; reason: string },
  ) {
    return this.employeeSelfService.rejectCompOff(
      id,
      body.actorId,
      body.reason,
    );
  }

  @Patch(":id/pull-back")
  @RequirePermission(["EMPLOYEE_SELF_SERVICE_MANAGE"])
  pullBack(@Param("id") id: string, @Body("userId") userId: string) {
    return this.employeeSelfService.pullBackCompOff(id, userId);
  }
}
