import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { PermissionType } from '../enums';
import { objectIdTransformPlugin } from '../../common/plugins';

export type PermissionDocumentV2 = PermissionV2 & Document;

/**
 * Hierarchical permission structure: MODULE -> SUBMODULE -> ACTION
 */
@Schema({
  timestamps: true,
  collection: 'permissions_v2',
})
export class PermissionV2 {
  // Unique code (e.g., "USERS_VIEW")
  @Prop({ required: true, unique: true, index: true })
  code!: string;

  // Display name
  @Prop({ required: true })
  name!: string;

  // Hierarchy level
  @Prop({
    required: true,
    enum: Object.values(PermissionType),
    type: String,
    index: true,
  })
  type!: PermissionType;

  // Parent for hierarchy
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'PermissionV2',
    default: null,
    index: true,
  })
  parentId?: Types.ObjectId | null;

  // Sort order within parent
  @Prop({ default: 0 })
  order!: number;
}

export const PermissionSchemaV2 = SchemaFactory.createForClass(PermissionV2);

PermissionSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['parentId'],
});

PermissionSchemaV2.index({ parentId: 1, order: 1 });
