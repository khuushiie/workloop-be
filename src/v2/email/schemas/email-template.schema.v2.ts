import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';

export type EmailTemplateDocumentV2 = EmailTemplateV2 & Document;

@Schema({
  timestamps: true,
  collection: 'email_templates',
})
export class EmailTemplateV2 {
  @Prop({ required: true })
  name!: string;

  @Prop({ default: '' })
  subject!: string;

  @Prop({ required: true })
  htmlContent!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  designJson!: Record<string, unknown>;

  @Prop()
  category?: string;

  @Prop()
  thumbnail?: string;

  @Prop({ default: 'hrms' })
  applicationId!: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'UserV2' })
  createdBy?: Types.ObjectId;
}

export const EmailTemplateSchemaV2 = SchemaFactory.createForClass(EmailTemplateV2);

EmailTemplateSchemaV2.index({
  organizationId: 1,
  applicationId: 1,
  createdAt: -1,
});
