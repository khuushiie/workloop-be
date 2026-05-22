import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';

export type EmailConfigDocumentV2 = EmailConfigV2 & Document;

@Schema({
  timestamps: true,
  collection: 'email_configs',
})
export class EmailConfigV2 {
  /** One of the EmailTemplateType enum values, e.g. "LEAVE_APPLY". */
  @Prop({ required: true })
  templateType!: string;

  /**
   * Reference to the visual-builder template.
   * When null the system falls back to the static .hbs file.
   */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'EmailTemplateV2',
    default: null,
  })
  templateId?: Types.ObjectId | null;

  @Prop({ default: true })
  isActive!: boolean;

  @Prop({ default: 'hrms' })
  applicationId!: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  /** Optional subject override; when empty the builder template's own subject is used. */
  @Prop()
  subjectOverride?: string;
}

export const EmailConfigSchemaV2 = SchemaFactory.createForClass(EmailConfigV2);

EmailConfigSchemaV2.index(
  { templateType: 1, applicationId: 1, organizationId: 1 },
  { unique: true },
);
