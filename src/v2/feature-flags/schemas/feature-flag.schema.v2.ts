import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { FeatureFlagCategory } from '../../common/constants';

export type FeatureFlagDocumentV2 = FeatureFlagV2 & Document;

/**
 * Feature Flag Schema V2
 *
 * Simple feature flag schema with category support for grouping.
 */
@Schema({
  collection: 'feature_flags_v2',
  timestamps: true,
})
export class FeatureFlagV2 {
  @Prop({ required: true })
  key!: string; // Note: unique index defined at schema level below

  @Prop({ required: true })
  name!: string;

  @Prop({ required: true, default: false })
  enabled!: boolean;

  @Prop()
  description?: string;

  @Prop({
    type: String,
    enum: Object.values(FeatureFlagCategory),
    default: FeatureFlagCategory.UI_VISIBILITY,
  })
  category!: FeatureFlagCategory;

  // Timestamps added automatically
  createdAt?: Date;
  updatedAt?: Date;
}

export const FeatureFlagSchemaV2 = SchemaFactory.createForClass(FeatureFlagV2);

// Indexes for efficient queries
FeatureFlagSchemaV2.index({ key: 1 }, { unique: true });
FeatureFlagSchemaV2.index({ category: 1 });
FeatureFlagSchemaV2.index({ enabled: 1 });
