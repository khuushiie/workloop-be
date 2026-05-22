import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { LicensesServiceV2 } from './licenses.service.v2';
import { AddLicensesDtoV2 } from './dto/add-licenses.dto.v2';
import { LicenseSummaryResponseDtoV2 } from './dto/license-summary.response.dto.v2';
import { IAuthenticatedRequest, JwtAuthGuardV2 } from '../common';
import { PermissionCodeV2 } from '../common/constants';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';

@ApiTags('Licenses V2')
@Controller('v2/organization/license')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@ApiBearerAuth('access-token')
export class LicensesControllerV2 {
  constructor(private readonly licensesService: LicensesServiceV2) {}

  @Get('summary')
  @RequirePermissionV2(PermissionCodeV2.BILLING_LICENSE_VIEW)
  @ApiOperation({ summary: 'Get license usage summary' })
  @ApiQuery({
    name: 'organizationId',
    required: false,
    description: 'Organization ID (SuperAdmin only; org users use their org)',
  })
  @ApiResponse({
    status: 200,
    description: 'License summary',
    type: LicenseSummaryResponseDtoV2,
  })
  async getSummary(
    @Req() req: IAuthenticatedRequest,
    @Query('organizationId') organizationIdQuery?: string,
  ) {
    const orgId = this.resolveOrganizationId(req, organizationIdQuery);
    return this.licensesService.getLicenseSummary(orgId);
  }

  @Post('add')
  @RequirePermissionV2(PermissionCodeV2.BILLING_LICENSE_MANAGE)
  @ApiOperation({ summary: 'Add licenses to organization' })
  @ApiQuery({
    name: 'organizationId',
    required: false,
    description: 'Organization ID (SuperAdmin only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Updated license summary',
    type: LicenseSummaryResponseDtoV2,
  })
  async addLicenses(
    @Body() dto: AddLicensesDtoV2,
    @Req() req: IAuthenticatedRequest,
    @Query('organizationId') organizationIdQuery?: string,
  ) {
    const orgId = this.resolveOrganizationId(req, organizationIdQuery);
    const userId = req.user?.sub ?? '';
    return this.licensesService.addLicenses(orgId, dto.count, userId);
  }

  private resolveOrganizationId(req: IAuthenticatedRequest, organizationIdQuery?: string): string {
    const userOrgId = req.user?.organizationId;
    if (userOrgId) return userOrgId;
    if (organizationIdQuery?.trim()) return organizationIdQuery.trim();
    throw new Error('Organization context required. Provide organizationId for SuperAdmin.');
  }
}
