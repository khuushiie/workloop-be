import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export interface ProjectDocumentV2 extends ProjectV2, Document {}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'projects_v2',
})
export class ProjectV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true })
  description!: string;

  @Prop({ type: String, required: true, trim: true, index: true })
  clientName!: string;

  @Prop({ type: Number, required: true, min: 0 })
  capacity!: number;

  @Prop({ type: Date, required: true })
  startDate!: Date;

  @Prop({ type: Date, required: true })
  endDate!: Date;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    index: true,
  })
  domain!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    index: true,
  })
  status!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  poc!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    index: true,
  })
  priority!: Types.ObjectId;

  @Prop({ type: Boolean, required: true, default: false })
  billable!: boolean;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    index: true,
  })
  category!: Types.ObjectId;

  @Prop({ type: String, maxlength: 500 })
  inActiveReason?: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  createdBy!: Types.ObjectId;
}

export const ProjectSchemaV2 = SchemaFactory.createForClass(ProjectV2);

ProjectSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['poc', 'createdBy', 'category', 'priority', 'domain', 'organizationId'],
});

ProjectSchemaV2.index({ organizationId: 1, name: 'text', clientName: 'text' });
ProjectSchemaV2.index({ organizationId: 1, status: 1, startDate: -1 });
ProjectSchemaV2.index({ organizationId: 1, startDate: 1, endDate: 1 });
ProjectSchemaV2.index({ organizationId: 1, domain: 1, category: 1 });
