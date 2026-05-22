import { Body, Controller, Delete, Get, Param, Put, Query, Req, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IAuthenticatedRequest, JwtAuthGuardV2 } from '../common';
import { PermissionCodeV2 } from '../common/constants';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { EmailConfigServiceV2 } from './email-config.service.v2';
import { CreateEmailConfigDtoV2 } from './dto/create-email-config.dto.v2';
import { EmailConfigDocumentV2 } from './schemas/email-config.schema.v2';

@ApiTags('Email Config V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@Controller('v2/email-configs')
export class EmailConfigControllerV2 {
  constructor(private readonly service: EmailConfigServiceV2) {}

  @Get()
  @RequirePermissionV2(PermissionCodeV2.EMAIL_CONFIG_VIEW)
  @ApiOperation({
    summary: 'List all email config rows (fills defaults for unconfigured types)',
  })
  @ApiQuery({ name: 'applicationId', required: false })
  @ApiResponse({ status: 200, description: 'List of email configs' })
  async findAll(
    @Req() req: IAuthenticatedRequest,
    @Query('applicationId') applicationId?: string,
  ): Promise<Record<string, unknown>[]> {
    return this.service.findAll(req?.user?.organizationId || '', applicationId || 'hrms');
  }

  @Get('types')
  @RequirePermissionV2(PermissionCodeV2.EMAIL_CONFIG_VIEW)
  @ApiOperation({
    summary: 'Return enum values with labels for the frontend dropdown',
  })
  @ApiResponse({ status: 200, description: 'List of template type options' })
  getTypes(): Array<{ value: string; label: string }> {
    return this.service.getTypes();
  }

  @Put(':templateType')
  @RequirePermissionV2(PermissionCodeV2.EMAIL_CONFIG_MANAGE)
  @ApiOperation({ summary: 'Upsert config for a specific template type' })
  @ApiParam({
    name: 'templateType',
    description: 'EmailTemplateType enum value',
  })
  @ApiResponse({ status: 200, description: 'Upserted config' })
  async upsert(
    @Param('templateType') templateType: string,
    @Body() dto: CreateEmailConfigDtoV2,
    @Req() req: IAuthenticatedRequest,
    @Query('applicationId') applicationId?: string,
  ): Promise<EmailConfigDocumentV2> {
    dto.templateType = templateType as CreateEmailConfigDtoV2['templateType'];
    return this.service.upsert(dto, req.user?.organizationId || '', applicationId || 'hrms');
  }

  @Delete(':templateType')
  @RequirePermissionV2(PermissionCodeV2.EMAIL_CONFIG_MANAGE)
  @ApiOperation({
    summary: 'Reset config for a template type (delete override)',
  })
  @ApiParam({
    name: 'templateType',
    description: 'EmailTemplateType enum value',
  })
  @ApiResponse({
    status: 200,
    description: 'Config deleted (reset to default)',
  })
  async remove(
    @Param('templateType') templateType: string,
    @Req() req: IAuthenticatedRequest,
    @Query('applicationId') applicationId?: string,
  ): Promise<{ deleted: boolean }> {
    await this.service.delete(
      templateType,
      req.user?.organizationId || '',
      applicationId || 'hrms',
    );
    return { deleted: true };
  }
}
