import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export interface OrganizationPermissionDocumentV2 extends OrganizationPermissionV2, Document {}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'organization_permissions_v2',
})
export class OrganizationPermissionV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'PermissionV2',
    required: true,
    index: true,
  })
  permissionId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  createdBy!: Types.ObjectId;
}

export const OrganizationPermissionSchemaV2 =
  SchemaFactory.createForClass(OrganizationPermissionV2);

OrganizationPermissionSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['organizationId', 'permissionId', 'createdBy'],
});

OrganizationPermissionSchemaV2.index({ organizationId: 1, permissionId: 1 }, { unique: true });
