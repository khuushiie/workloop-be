import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuditLogServiceV2 } from './audit-log.service.v2';
import { IAuthenticatedRequest, JwtAuthGuardV2 } from '../common';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { AuditLogQueryDtoV2 } from './dto/audit-log-query.dto.v2';
import {
  AuditLogItemDtoV2,
  AuditLogListResponseDtoV2,
  AuditLogUserDto,
} from './dto/audit-log-response.dto.v2';

@ApiTags('Audit Logs V2')
@Controller('v2/audit-logs')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@ApiBearerAuth('access-token')
@ApiExtraModels(AuditLogListResponseDtoV2, AuditLogItemDtoV2, AuditLogUserDto)
export class AuditLogControllerV2 {
  constructor(private readonly auditLogService: AuditLogServiceV2) {}

  @Get()
  @ApiOperation({
    summary: 'Get paginated audit logs',
    description:
      'Returns audit logs for the organization with optional search and entity/category filtering. ' +
      'Supports pagination, sorting, and free-text search across action labels, details, and user names.',
  })
  @ApiResponse({
    status: 200,
    description: 'Paginated audit logs',
    type: AuditLogListResponseDtoV2,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized – missing or invalid token',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden – insufficient permissions',
  })
  async getAuditLogs(@Req() req: IAuthenticatedRequest, @Query() query: AuditLogQueryDtoV2) {
    const orgId = this.resolveOrganizationId(req, query.organizationId);
    return this.auditLogService.getAuditLogs(orgId, query);
  }

  private resolveOrganizationId(req: IAuthenticatedRequest, organizationIdQuery?: string): string {
    const userOrgId = req.user?.organizationId;
    if (userOrgId) return userOrgId;
    if (organizationIdQuery?.trim()) return organizationIdQuery.trim();
    throw new Error('Organization context required. Provide organizationId for SuperAdmin.');
  }
}
