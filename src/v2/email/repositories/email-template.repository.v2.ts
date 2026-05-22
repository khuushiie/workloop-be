import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { EmailTemplateDocumentV2, EmailTemplateV2 } from '../schemas/email-template.schema.v2';
import { CreateEmailTemplateDtoV2 } from '../dto/create-email-template.dto.v2';
import { UpdateEmailTemplateDtoV2 } from '../dto/update-email-template.dto.v2';

@Injectable()
export class EmailTemplateRepositoryV2 {
  constructor(
    @InjectModel(EmailTemplateV2.name)
    private readonly model: Model<EmailTemplateDocumentV2>,
  ) {}

  /**
   * List all templates for a given application, sorted newest-first.
   */
  async findAll(organizationId: string, applicationId: string): Promise<EmailTemplateDocumentV2[]> {
    const orgFilter = organizationId ? { organizationId: new Types.ObjectId(organizationId) } : {};
    return this.model
      .find({ ...orgFilter, applicationId })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
  }

  async findById(id: string, organizationId?: string): Promise<EmailTemplateDocumentV2 | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const filter: Record<string, unknown> = { _id: id };
    if (organizationId) filter.organizationId = new Types.ObjectId(organizationId);
    return this.model.findOne(filter).lean().exec();
  }

  async create(
    dto: CreateEmailTemplateDtoV2,
    organizationId: string,
    userId?: string,
  ): Promise<EmailTemplateDocumentV2> {
    const doc = new this.model({
      ...dto,
      organizationId: new Types.ObjectId(organizationId),
      createdBy: userId ? new Types.ObjectId(userId) : undefined,
    });
    const saved = await doc.save();
    return saved.toObject();
  }

  async update(
    id: string,
    dto: UpdateEmailTemplateDtoV2,
    organizationId?: string,
  ): Promise<EmailTemplateDocumentV2 | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const filter: Record<string, unknown> = { _id: id };
    if (organizationId) filter.organizationId = new Types.ObjectId(organizationId);
    return this.model.findOneAndUpdate(filter, { $set: dto }, { new: true }).lean().exec();
  }

  async delete(id: string, organizationId?: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(id)) return false;
    const filter: Record<string, unknown> = { _id: id };
    if (organizationId) filter.organizationId = new Types.ObjectId(organizationId);
    const result = await this.model.deleteOne(filter).exec();
    return result.deletedCount > 0;
  }

  async duplicate(
    id: string,
    organizationId?: string,
    userId?: string,
  ): Promise<EmailTemplateDocumentV2 | null> {
    const source = await this.findById(id, organizationId);
    if (!source) return null;

    const rest = { ...(source as unknown as Record<string, unknown>) };
    delete rest._id;
    delete rest.createdAt;
    delete rest.updatedAt;
    delete rest.__v;
    const doc = new this.model({
      ...rest,
      name: `${String(rest.name)} (Copy)`,
      createdBy: userId ? new Types.ObjectId(userId) : undefined,
    });
    const saved = await doc.save();
    return saved.toObject();
  }
}
