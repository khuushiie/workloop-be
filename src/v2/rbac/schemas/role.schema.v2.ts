import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { RoleType } from '../enums';
import { objectIdTransformPlugin } from '../../common/plugins';

export type RoleDocumentV2 = RoleV2 & Document;

@Schema({
  timestamps: true,
  collection: 'roles_v2',
})
export class RoleV2 {
  @Prop({ required: true })
  name!: string;

  @Prop({
    enum: Object.values(RoleType),
    type: String,
    required: false,
  })
  type?: RoleType;

  @Prop()
  description?: string;

  @Prop({
    type: [MongooseSchema.Types.ObjectId],
    ref: 'PermissionV2',
    default: [],
  })
  permissions!: Types.ObjectId[];

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: false,
  })
  createdBy?: Types.ObjectId;

  /**
   * Organization (multi-tenant). null = global/shared role.
   * Required field; value can be null.
   */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    default: null,
    index: true,
  })
  organizationId!: Types.ObjectId | null;
}

export const RoleSchemaV2 = SchemaFactory.createForClass(RoleV2);

RoleSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['permissions', 'createdBy', 'organizationId'],
});

RoleSchemaV2.index({ name: 1, organizationId: 1 }, { unique: true });
RoleSchemaV2.index({ type: 1 });
RoleSchemaV2.index({ isActive: 1 });
