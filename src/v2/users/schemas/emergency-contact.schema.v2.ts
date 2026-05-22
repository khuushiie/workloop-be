import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export type EmergencyContactDocumentV2 = EmergencyContactV2 & Document;

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'emergency_contacts_v2',
})
export class EmergencyContactV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  userId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  /** Master config ID (categoryCode: relationship). */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: false,
  })
  relationshipId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  phone!: string;
}

export const EmergencyContactSchemaV2 = SchemaFactory.createForClass(EmergencyContactV2);

// Apply plugin for automatic ObjectId transformation
EmergencyContactSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId', 'relationshipId'],
});

// Indexes - userId is unique (only one emergency contact per user)
EmergencyContactSchemaV2.index({ userId: 1 }, { unique: true });
