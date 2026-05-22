import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';
import { AuditEntity } from '../enums/audit-entity.enum';
import { AuditAction } from '../enums/audit-action.enum';

export interface AuditLogDocumentV2 extends AuditLogV2, Document {}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'audit_logs_v2',
})
export class AuditLogV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  userId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  fullName!: string;

  @Prop({ type: String, default: null, trim: true })
  userEmployeeId?: string | null;

  @Prop({
    type: String,
    enum: Object.values(AuditEntity),
    required: true,
  })
  entity!: AuditEntity;

  @Prop({
    type: String,
    enum: Object.values(AuditAction),
    required: true,
  })
  action!: AuditAction;

  @Prop({ type: String, required: true, trim: true })
  actionLabel!: string;

  @Prop({ type: String, required: true })
  details!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  metadata?: Record<string, unknown> | null;
}

export const AuditLogSchemaV2 = SchemaFactory.createForClass(AuditLogV2);

AuditLogSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['organizationId', 'userId'],
});

AuditLogSchemaV2.index({ organizationId: 1, createdAt: -1 });
AuditLogSchemaV2.index({ entity: 1, createdAt: -1 });
AuditLogSchemaV2.index({ organizationId: 1, entity: 1, createdAt: -1 });
AuditLogSchemaV2.index(
  { actionLabel: 'text', details: 'text', fullName: 'text' },
  { name: 'audit_log_text_search' },
);
