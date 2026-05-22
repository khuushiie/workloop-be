import { Injectable, NotFoundException } from '@nestjs/common';
import { EmailConfigRepositoryV2 } from './repositories/email-config.repository.v2';
import { EmailTemplateRepositoryV2 } from './repositories/email-template.repository.v2';
import { CreateEmailConfigDtoV2 } from './dto/create-email-config.dto.v2';
import { UpdateEmailConfigDtoV2 } from './dto/update-email-config.dto.v2';
import { EmailConfigDocumentV2 } from './schemas/email-config.schema.v2';
import { EMAIL_TEMPLATE_TYPE_LABELS, EmailTemplateType } from './enums/email-template-type.enum';

export interface EmailConfigTypeInfo {
  value: string;
  label: string;
}

@Injectable()
export class EmailConfigServiceV2 {
  constructor(
    private readonly configRepo: EmailConfigRepositoryV2,
    private readonly templateRepo: EmailTemplateRepositoryV2,
  ) {}

  /**
   * Return the enum values with human-readable labels for the frontend dropdown.
   */
  getTypes(): EmailConfigTypeInfo[] {
    return Object.values(EmailTemplateType).map((value) => ({
      value,
      label: EMAIL_TEMPLATE_TYPE_LABELS[value] ?? value,
    }));
  }

  /**
   * List all config rows. Fills in defaults for types that have no row yet.
   */
  async findAll(
    organizationId: string,
    applicationId = 'hrms',
  ): Promise<Record<string, unknown>[]> {
    const existing = await this.configRepo.findAll(organizationId, applicationId);
    const byType = new Map(existing.map((c) => [c.templateType, c]));

    return Object.values(EmailTemplateType).map((type) => {
      const config = byType.get(type);
      if (config) {
        return {
          ...config,
          label: EMAIL_TEMPLATE_TYPE_LABELS[type] ?? type,
        };
      }
      return {
        templateType: type,
        label: EMAIL_TEMPLATE_TYPE_LABELS[type] ?? type,
        templateId: null,
        isActive: true,
        applicationId,
        subjectOverride: '',
      };
    });
  }

  /**
   * Upsert a config row. Validates that the referenced template exists.
   */
  async upsert(
    dto: CreateEmailConfigDtoV2,
    organizationId: string,
    applicationId = 'hrms',
  ): Promise<EmailConfigDocumentV2> {
    if (dto.templateId) {
      const tpl = await this.templateRepo.findById(dto.templateId, organizationId);
      if (!tpl) {
        throw new NotFoundException(`Email template ${dto.templateId} not found`);
      }
    }
    return this.configRepo.upsert(dto, organizationId, applicationId);
  }

  /**
   * Partial update.
   */
  async update(
    templateType: string,
    dto: UpdateEmailConfigDtoV2,
    organizationId: string,
    applicationId = 'hrms',
  ): Promise<EmailConfigDocumentV2> {
    if (dto.templateId) {
      const tpl = await this.templateRepo.findById(dto.templateId, organizationId);
      if (!tpl) {
        throw new NotFoundException(`Email template ${dto.templateId} not found`);
      }
    }
    const updated = await this.configRepo.update(templateType, dto, organizationId, applicationId);
    if (!updated) {
      throw new NotFoundException(`Email config for type ${templateType} not found`);
    }
    return updated;
  }

  /**
   * Delete (reset to default) a config row.
   */
  async delete(
    templateType: string,
    organizationId: string,
    applicationId = 'hrms',
  ): Promise<void> {
    const ok = await this.configRepo.delete(templateType, organizationId, applicationId);
    if (!ok) {
      throw new NotFoundException(`Email config for type ${templateType} not found`);
    }
  }
}
