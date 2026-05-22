import { Injectable, NotFoundException } from '@nestjs/common';
import * as Handlebars from 'handlebars';
import { EmailTemplateRepositoryV2 } from './repositories/email-template.repository.v2';
import { EmailTemplateDocumentV2 } from './schemas/email-template.schema.v2';
import { CreateEmailTemplateDtoV2 } from './dto/create-email-template.dto.v2';
import { UpdateEmailTemplateDtoV2 } from './dto/update-email-template.dto.v2';
import { MailerServiceV2 } from './mailer.service.v2';

@Injectable()
export class EmailTemplateServiceV2 {
  constructor(
    private readonly repo: EmailTemplateRepositoryV2,
    private readonly mailer: MailerServiceV2,
  ) {}

  async findAll(organizationId: string, applicationId: string): Promise<EmailTemplateDocumentV2[]> {
    return this.repo.findAll(organizationId, applicationId);
  }

  async findById(id: string, organizationId?: string): Promise<EmailTemplateDocumentV2> {
    const tpl = await this.repo.findById(id, organizationId);
    if (!tpl) throw new NotFoundException(`Email template ${id} not found`);
    return tpl;
  }

  async create(
    dto: CreateEmailTemplateDtoV2,
    organizationId: string,
    userId?: string,
  ): Promise<EmailTemplateDocumentV2> {
    return this.repo.create(dto, organizationId, userId);
  }

  async update(
    id: string,
    dto: UpdateEmailTemplateDtoV2,
    organizationId?: string,
  ): Promise<EmailTemplateDocumentV2> {
    const updated = await this.repo.update(id, dto, organizationId);
    if (!updated) throw new NotFoundException(`Email template ${id} not found`);
    return updated;
  }

  async delete(id: string, organizationId?: string): Promise<void> {
    const ok = await this.repo.delete(id, organizationId);
    if (!ok) throw new NotFoundException(`Email template ${id} not found`);
  }

  async duplicate(
    id: string,
    organizationId?: string,
    userId?: string,
  ): Promise<EmailTemplateDocumentV2> {
    const dup = await this.repo.duplicate(id, organizationId, userId);
    if (!dup) throw new NotFoundException(`Email template ${id} not found`);
    return dup;
  }

  /**
   * Compile the template's htmlContent with Handlebars, resolve variables,
   * then send via the existing Graph API mailer.
   */
  async sendTestEmail(
    id: string,
    testEmail: string,
    variables?: Record<string, string>,
    organizationId?: string,
  ): Promise<void> {
    const tpl = await this.findById(id, organizationId);
    const compiled = Handlebars.compile(tpl.htmlContent);
    const html = compiled(variables ?? {});

    await this.mailer.sendEmail({ to: testEmail, subject: `[Test] ${tpl.subject}`, html }, false);
  }
}
