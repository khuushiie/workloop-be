import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins/object-id-transform.plugin';

export interface HolidayDocumentV2 extends HolidayV2, Document {}

/**
 * Holiday Schema V2
 *
 * Stores holiday information including name, date, year, mandatory status,
 * and the organization it belongs to.
 */
@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'holidays_v2',
})
export class HolidayV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({ type: String, required: true, maxlength: 200 })
  name!: string;

  @Prop({ type: Date, required: true, index: true })
  date!: Date;

  @Prop({ type: Number, required: true, index: true })
  year!: number;

  @Prop({ type: Boolean, required: true, default: true })
  isMandatory!: boolean;

  @Prop({ type: String, maxlength: 500 })
  description?: string;
}

export const HolidaySchemaV2 = SchemaFactory.createForClass(HolidayV2);

// Apply ObjectId transform plugin
HolidaySchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['organizationId'],
});

// Indexes for efficient querying (scoped by organization)
HolidaySchemaV2.index({ organizationId: 1, year: 1, date: 1 });
HolidaySchemaV2.index({ organizationId: 1, year: 1, isMandatory: 1 });
