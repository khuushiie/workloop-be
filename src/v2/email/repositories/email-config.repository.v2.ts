import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { EmailConfigDocumentV2, EmailConfigV2 } from '../schemas/email-config.schema.v2';
import { CreateEmailConfigDtoV2 } from '../dto/create-email-config.dto.v2';
import { UpdateEmailConfigDtoV2 } from '../dto/update-email-config.dto.v2';

@Injectable()
export class EmailConfigRepositoryV2 {
  constructor(
    @InjectModel(EmailConfigV2.name)
    private readonly model: Model<EmailConfigDocumentV2>,
  ) {}

  /**
   * List all config rows for a given organization and application.
   */
  async findAll(organizationId: string, applicationId: string): Promise<EmailConfigDocumentV2[]> {
    return this.model
      .find({
        organizationId: new Types.ObjectId(organizationId),
        applicationId,
      })
      .populate('templateId', 'name subject')
      .sort({ templateType: 1 })
      .lean()
      .exec();
  }

  /**
   * Find a single config row by template type + organization + application.
   */
  async findByType(
    templateType: string,
    organizationId: string,
    applicationId = 'hrms',
  ): Promise<EmailConfigDocumentV2 | null> {
    return this.model
      .findOne({
        templateType,
        organizationId: new Types.ObjectId(organizationId),
        applicationId,
      })
      .populate('templateId', 'name subject htmlContent')
      .lean()
      .exec();
  }

  /**
   * Upsert: create or update a config row keyed by (templateType, organizationId, applicationId).
   */
  async upsert(
    dto: CreateEmailConfigDtoV2,
    organizationId: string,
    applicationId = 'hrms',
  ): Promise<EmailConfigDocumentV2> {
    const templateId = dto.templateId ? new Types.ObjectId(dto.templateId) : null;

    const result = await this.model
      .findOneAndUpdate(
        {
          templateType: dto.templateType,
          organizationId: new Types.ObjectId(organizationId),
          applicationId,
        },
        {
          $set: {
            templateId,
            isActive: dto.isActive ?? true,
            subjectOverride: dto.subjectOverride ?? '',
          },
        },
        { new: true, upsert: true, lean: true },
      )
      .exec();

    return result as EmailConfigDocumentV2;
  }

  /**
   * Partial update of an existing config row.
   */
  async update(
    templateType: string,
    dto: UpdateEmailConfigDtoV2,
    organizationId: string,
    applicationId = 'hrms',
  ): Promise<EmailConfigDocumentV2 | null> {
    const update: Record<string, unknown> = {};
    if (dto.templateId !== undefined) {
      update.templateId = dto.templateId ? new Types.ObjectId(dto.templateId) : null;
    }
    if (dto.isActive !== undefined) update.isActive = dto.isActive;
    if (dto.subjectOverride !== undefined) update.subjectOverride = dto.subjectOverride;

    return this.model
      .findOneAndUpdate(
        {
          templateType,
          organizationId: new Types.ObjectId(organizationId),
          applicationId,
        },
        { $set: update },
        { new: true, lean: true },
      )
      .exec();
  }

  /**
   * Delete (reset to default) a config row.
   */
  async delete(
    templateType: string,
    organizationId: string,
    applicationId = 'hrms',
  ): Promise<boolean> {
    const result = await this.model
      .deleteOne({
        templateType,
        organizationId: new Types.ObjectId(organizationId),
        applicationId,
      })
      .exec();
    return result.deletedCount > 0;
  }
}
