import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { BillingServiceV2 } from './billing.service.v2';
import { IAuthenticatedRequest, JwtAuthGuardV2 } from '../common';
import { PermissionCodeV2 } from '../common/constants';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import {
  BillingCurrentMonthResponseDtoV2,
  BillingCurrentResponseDtoV2,
  BillingHistoryQueryDtoV2,
  BillingHistoryResponseDtoV2,
  CreateBillingRecordDtoV2,
} from './dto';
import { MarkPaidDtoV2 } from './dto/mark-paid.dto.v2';

@ApiTags('Billing V2')
@Controller('v2/organization/billing')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@ApiBearerAuth('access-token')
export class BillingControllerV2 {
  constructor(private readonly billingService: BillingServiceV2) {}

  @Get('current')
  @RequirePermissionV2(PermissionCodeV2.BILLING_LICENSE_VIEW)
  @ApiOperation({ summary: 'Get current month billing preview' })
  @ApiQuery({
    name: 'organizationId',
    required: false,
    description: 'Organization ID (SuperAdmin only; org users use their org)',
  })
  @ApiResponse({
    status: 200,
    description: 'Current month billing (preview or stored)',
    type: BillingCurrentMonthResponseDtoV2,
  })
  async getCurrent(
    @Req() req: IAuthenticatedRequest,
    @Query('organizationId') organizationIdQuery?: string,
  ) {
    const orgId = this.resolveOrganizationId(req, organizationIdQuery);
    return this.billingService.getCurrentMonthPreview(orgId);
  }

  @Get('history')
  @RequirePermissionV2(PermissionCodeV2.BILLING_LICENSE_VIEW)
  @ApiOperation({
    summary: 'Get billing history (paginated)',
    description:
      'Optional filters: `status` (pending, paid, overdue). `year` and `month` (1–12) together narrow to one billing month (UTC).',
  })
  @ApiResponse({
    status: 200,
    description: 'Paginated billing history',
    type: BillingHistoryResponseDtoV2,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid filters (e.g. year without month)',
  })
  async getHistory(@Req() req: IAuthenticatedRequest, @Query() query: BillingHistoryQueryDtoV2) {
    const orgId = this.resolveOrganizationId(req, query.organizationId);
    const page = query.page ?? 1;
    const limit = Math.min(100, Math.max(1, query.limit ?? 10));
    return this.billingService.getBillingHistory(orgId, page, limit, {
      status: query.status,
      year: query.year,
      month: query.month,
    });
  }

  @Post('record')
  @RequirePermissionV2(PermissionCodeV2.BILLING_LICENSE_MANAGE)
  @ApiOperation({
    summary: 'Create billing record for a month (plan + purchased licenses)',
    description:
      'Uses organization ID from the JWT (or organizationId query for SuperAdmin). Amount = cost per developer × organization **userLimit** (total purchased licenses), full calendar month.',
  })
  @ApiQuery({
    name: 'organizationId',
    required: false,
    description: 'Organization ID (SuperAdmin only when the token has no org)',
  })
  @ApiResponse({
    status: 201,
    description: 'Billing record created or already exists',
  })
  @ApiResponse({
    status: 400,
    description: 'Future month or purchased licenses below minimum',
  })
  async createBillingRecord(
    @Body() dto: CreateBillingRecordDtoV2,
    @Req() req: IAuthenticatedRequest,
    @Query('organizationId') organizationIdQuery?: string,
  ) {
    const orgId = this.resolveOrganizationId(req, organizationIdQuery);
    return this.billingService.createBillingRecordFromPlan(
      orgId,
      dto.year,
      dto.month,
      dto.planType,
    );
  }

  @Get(':id')
  @RequirePermissionV2(PermissionCodeV2.BILLING_LICENSE_VIEW)
  @ApiOperation({ summary: 'Get single billing record by ID' })
  @ApiParam({ name: 'id', description: 'Billing record ID' })
  @ApiQuery({
    name: 'organizationId',
    required: false,
    description: 'Organization ID (SuperAdmin only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Billing record details',
    type: BillingCurrentResponseDtoV2,
  })
  async getById(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
    @Query('organizationId') organizationIdQuery?: string,
  ) {
    const orgId = req.user?.organizationId ?? null;
    const orgIdForScope = organizationIdQuery && !orgId ? organizationIdQuery : orgId;
    return this.billingService.getBillingRecord(id, orgIdForScope);
  }

  @Post(':id/pay')
  @RequirePermissionV2(PermissionCodeV2.BILLING_LICENSE_MANAGE)
  @ApiOperation({ summary: 'Mark billing record as paid with payment proof' })
  @ApiParam({ name: 'id', description: 'Billing record ID' })
  @ApiQuery({
    name: 'organizationId',
    required: false,
    description: 'Organization ID (SuperAdmin only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Updated billing record',
    type: BillingCurrentResponseDtoV2,
  })
  async markPaid(
    @Param('id') id: string,
    @Body() dto: MarkPaidDtoV2,
    @Req() req: IAuthenticatedRequest,
    @Query('organizationId') organizationIdQuery?: string,
  ) {
    //const userId = req.user?.sub ?? '';
    const orgId = req.user?.organizationId ?? null;
    const orgIdForScope = organizationIdQuery && !orgId ? organizationIdQuery : orgId;
    const paymentProofUrls = dto.paymentProofUrls ?? [];
    return this.billingService.markAsPaid(id, paymentProofUrls, orgIdForScope);
  }

  private resolveOrganizationId(req: IAuthenticatedRequest, organizationIdQuery?: string): string {
    const userOrgId = req.user?.organizationId;
    if (userOrgId) return userOrgId;
    if (organizationIdQuery?.trim()) return organizationIdQuery.trim();
    throw new Error('Organization context required. Provide organizationId for SuperAdmin.');
  }
}
