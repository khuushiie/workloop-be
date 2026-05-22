import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { objectIdTransformPlugin } from '../../common/plugins';

export type UserPermissionDocumentV2 = UserPermissionV2 & Document;

/**
 * Links user to role with optional additional permissions.
 */
@Schema({
  timestamps: true,
  collection: 'user_permissions_v2',
})
export class UserPermissionV2 {
  // One record per user
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  userId!: Types.ObjectId;

  // Assigned role
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'RoleV2',
    required: true,
    index: true,
  })
  roleId!: Types.ObjectId;

  // Extra permissions beyond role
  @Prop({
    type: [MongooseSchema.Types.ObjectId],
    ref: 'PermissionV2',
    default: [],
  })
  additionalPermissions!: Types.ObjectId[];
}

export const UserPermissionSchemaV2 = SchemaFactory.createForClass(UserPermissionV2);

UserPermissionSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId', 'roleId', 'additionalPermissions'],
});

UserPermissionSchemaV2.index({ userId: 1 }, { unique: true });
UserPermissionSchemaV2.index({ roleId: 1 });
