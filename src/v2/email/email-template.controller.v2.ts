import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IAuthenticatedRequest, JwtAuthGuardV2 } from '../common';
import { PermissionCodeV2 } from '../common/constants';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { EmailTemplateServiceV2 } from './email-template.service.v2';
import { CreateEmailTemplateDtoV2, SendTestEmailDtoV2, UpdateEmailTemplateDtoV2 } from './dto';
import { EmailTemplateDocumentV2 } from './schemas/email-template.schema.v2';

@ApiTags('Email Templates V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@Controller('v2/email-templates')
export class EmailTemplateControllerV2 {
  constructor(private readonly service: EmailTemplateServiceV2) {}

  @Get()
  @RequirePermissionV2(PermissionCodeV2.EMAIL_TEMPLATES_VIEW)
  @ApiOperation({ summary: 'List email templates' })
  @ApiQuery({
    name: 'applicationId',
    required: false,
    description: 'Filter by application ID',
  })
  @ApiResponse({ status: 200, description: 'List of email templates' })
  async findAll(
    @Req() req: IAuthenticatedRequest,
    @Query('applicationId') applicationId?: string,
  ): Promise<EmailTemplateDocumentV2[]> {
    return this.service.findAll(req.user?.organizationId || '', applicationId || 'hrms');
  }

  @Get(':id')
  @RequirePermissionV2(PermissionCodeV2.EMAIL_TEMPLATES_VIEW)
  @ApiOperation({ summary: 'Get email template by ID' })
  @ApiResponse({ status: 200, description: 'Email template' })
  @ApiResponse({ status: 404, description: 'Not found' })
  async findById(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<EmailTemplateDocumentV2> {
    return this.service.findById(id, req.user?.organizationId ?? undefined);
  }

  @Post()
  @RequirePermissionV2(PermissionCodeV2.EMAIL_TEMPLATES_MANAGE)
  @ApiOperation({ summary: 'Create email template' })
  @ApiResponse({ status: 201, description: 'Created template' })
  async create(
    @Body() dto: CreateEmailTemplateDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<EmailTemplateDocumentV2> {
    return this.service.create(dto, req.user?.organizationId || '', req.user?.sub);
  }

  @Patch(':id')
  @RequirePermissionV2(PermissionCodeV2.EMAIL_TEMPLATES_MANAGE)
  @ApiOperation({ summary: 'Update email template' })
  @ApiResponse({ status: 200, description: 'Updated template' })
  @ApiResponse({ status: 404, description: 'Not found' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateEmailTemplateDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<EmailTemplateDocumentV2> {
    return this.service.update(id, dto, req.user?.organizationId ?? undefined);
  }

  @Delete(':id')
  @RequirePermissionV2(PermissionCodeV2.EMAIL_TEMPLATES_MANAGE)
  @ApiOperation({ summary: 'Delete email template' })
  @ApiResponse({ status: 200, description: 'Deleted' })
  @ApiResponse({ status: 404, description: 'Not found' })
  async delete(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{ deleted: boolean }> {
    await this.service.delete(id, req.user?.organizationId ?? undefined);
    return { deleted: true };
  }

  @Post(':id/duplicate')
  @RequirePermissionV2(PermissionCodeV2.EMAIL_TEMPLATES_MANAGE)
  @ApiOperation({ summary: 'Duplicate email template' })
  @ApiResponse({ status: 201, description: 'Duplicated template' })
  @ApiResponse({ status: 404, description: 'Source not found' })
  async duplicate(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<EmailTemplateDocumentV2> {
    return this.service.duplicate(id, req.user?.organizationId ?? undefined, req.user?.sub);
  }

  @Post(':id/send-test')
  @RequirePermissionV2(PermissionCodeV2.EMAIL_TEMPLATES_MANAGE)
  @ApiOperation({ summary: 'Send a test email with the template' })
  @ApiResponse({ status: 200, description: 'Test email sent' })
  @ApiResponse({ status: 404, description: 'Template not found' })
  async sendTest(
    @Param('id') id: string,
    @Body() dto: SendTestEmailDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{ sent: boolean }> {
    await this.service.sendTestEmail(
      id,
      dto.testEmail,
      dto.variables,
      req.user?.organizationId ?? undefined,
    );
    return { sent: true };
  }
}
