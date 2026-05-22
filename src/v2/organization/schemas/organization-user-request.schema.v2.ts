import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export interface OrganizationUserRequestDocumentV2 extends OrganizationUserRequestV2, Document {}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'organization_user_requests_v2',
})
export class OrganizationUserRequestV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  requestedCount!: number;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  requestedBy!: Types.ObjectId;

  @Prop({ type: String, default: 'pending', enum: ['pending', 'fulfilled'] })
  status!: string;

  @Prop({ type: Date, default: null })
  processedAt?: Date | null;
}

export const OrganizationUserRequestSchemaV2 =
  SchemaFactory.createForClass(OrganizationUserRequestV2);

OrganizationUserRequestSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['organizationId', 'requestedBy'],
});

OrganizationUserRequestSchemaV2.index({ organizationId: 1, createdAt: -1 });
