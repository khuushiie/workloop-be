import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';

export type MasterConfigDocumentV2 = MasterConfigV2 & Document;

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'master_configs_v2',
})
export class MasterConfigV2 {
  _id!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  categoryName!: string;

  @Prop({ type: String, required: true, trim: true })
  categoryCode!: string;

  @Prop({ type: String, required: true, trim: true })
  displayName!: string;

  @Prop({ type: String, required: true, trim: true })
  filterCode!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}

export const MasterConfigSchemaV2 = SchemaFactory.createForClass(MasterConfigV2);

// Indexes
MasterConfigSchemaV2.index({ organizationId: 1, categoryCode: 1 });
MasterConfigSchemaV2.index({
  organizationId: 1,
  categoryCode: 1,
  filterCode: 1,
});
MasterConfigSchemaV2.index({ organizationId: 1, categoryCode: 1, isActive: 1 });
MasterConfigSchemaV2.index({ filterCode: 1 });
MasterConfigSchemaV2.index(
  { displayName: 1, categoryCode: 1, organizationId: 1 },
  { unique: true },
);
