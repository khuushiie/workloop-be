import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IAuthenticatedRequest, JwtAuthGuardV2, PermissionCodeV2 } from '../common';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { EmployeeServiceServiceV2 } from './employee-service.service.v2';
import {
  CompOffListItemDtoV2,
  CompOffListResponseDtoV2,
  CreateCompOffDtoV2,
  FilterCompOffDtoV2,
} from './dto';

/**
 * Comp-off request API V2
 *
 * Request to add comp-off to the leave balance of the user.
 * Comp-off can only be requested for Sundays or 2nd Saturday of the month.
 */
@ApiTags('Employee Service V2 - Comp-Off')
@Controller('v2/comp-off')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@ApiBearerAuth('access-token')
export class CompOffControllerV2 {
  constructor(private readonly employeeServiceService: EmployeeServiceServiceV2) {}

  @Post()
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_SERVICE_MANAGE,
    PermissionCodeV2.EMPLOYEE_SELF_SERVICE_MANAGE,
  )
  @ApiOperation({
    summary: 'Create comp-off request(s)',
    description: 'Create one or more comp-off requests. Dates must be in UTC (ISO 8601).',
  })
  @ApiResponse({ status: 201, description: 'Comp-off request(s) created' })
  @ApiResponse({
    status: 400,
    description: 'Invalid date (only Sunday or 2nd Saturday allowed)',
  })
  create(
    @Body() dto: CreateCompOffDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{ results: CompOffListItemDtoV2[]; skipped: string[] }> {
    return this.employeeServiceService.createCompOff(dto, req.user);
  }

  @Get()
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_SERVICE_VIEW,
    PermissionCodeV2.EMPLOYEE_SELF_SERVICE_VIEW,
  )
  @ApiOperation({
    summary: 'List comp-off requests',
    description: 'List with optional filters (status, userId) and pagination (page, limit).',
  })
  @ApiResponse({
    status: 200,
    description: 'List of comp-off requests or paginated result',
    type: CompOffListResponseDtoV2,
  })
  findAll(
    @Query() filterDto: FilterCompOffDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<CompOffListResponseDtoV2> {
    return this.employeeServiceService.findAllCompOff(
      filterDto,
      req.user?.organizationId ?? undefined,
    );
  }

  @Get(':id')
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_SERVICE_VIEW,
    PermissionCodeV2.EMPLOYEE_SELF_SERVICE_VIEW,
  )
  @ApiOperation({ summary: 'Get one comp-off request by ID' })
  @ApiParam({ name: 'id', description: 'Comp-off request ID' })
  @ApiResponse({ status: 200, description: 'Comp-off request' })
  @ApiResponse({ status: 404, description: 'Not found' })
  findOne(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<CompOffListItemDtoV2> {
    return this.employeeServiceService.findOneCompOff(id, req.user?.organizationId);
  }

  @Patch(':id/approve')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_SERVICE_MANAGE)
  @ApiOperation({
    summary: 'Approve comp-off request and credit leave balance',
  })
  @ApiParam({ name: 'id', description: 'Comp-off request ID' })
  @ApiResponse({ status: 200, description: 'Approved comp-off request' })
  @ApiResponse({
    status: 400,
    description: 'Only PENDING requests can be approved',
  })
  @ApiResponse({ status: 404, description: 'Not found' })
  approve(
    @Param('id') id: string,
    @Body('actorId') actorId: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<CompOffListItemDtoV2> {
    return this.employeeServiceService.approveCompOff(id, actorId, req.user?.organizationId);
  }

  @Patch(':id/reject')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_SERVICE_MANAGE)
  @ApiOperation({ summary: 'Reject comp-off request' })
  @ApiParam({ name: 'id', description: 'Comp-off request ID' })
  @ApiResponse({ status: 200, description: 'Rejected comp-off request' })
  @ApiResponse({
    status: 400,
    description: 'Only PENDING requests can be rejected',
  })
  reject(
    @Param('id') id: string,
    @Body() body: { actorId: string; reason: string },
    @Req() req: IAuthenticatedRequest,
  ): Promise<CompOffListItemDtoV2> {
    return this.employeeServiceService.rejectCompOff(
      id,
      body.actorId,
      body.reason,
      req.user?.organizationId,
    );
  }

  @Patch(':id/pull-back')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_SELF_SERVICE_MANAGE)
  @ApiOperation({
    summary: 'Pull back own comp-off request',
    description: 'Only the requester can pull back a PENDING request.',
  })
  @ApiParam({ name: 'id', description: 'Comp-off request ID' })
  @ApiResponse({ status: 200, description: 'Request cancelled (pulled back)' })
  @ApiResponse({
    status: 400,
    description: 'Only own PENDING requests can be pulled back',
  })
  pullBack(
    @Param('id') id: string,
    @Body('userId') userId: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<CompOffListItemDtoV2> {
    return this.employeeServiceService.pullBackCompOff(id, userId, req.user?.organizationId);
  }
}
