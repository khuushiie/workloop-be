import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas/schema.config';

export type UserDocumentStatus = 'active' | 'pending_update' | 'pending_new' | 'archived';

/**
 * UserDocumentV2 — stores metadata for a user's uploaded document (Aadhaar, PAN, etc.).
 * Actual file is stored in S3 under key `user_documents/{orgCode}/{userId}/{type}_{ts}.{ext}`.
 */
@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'user_documents_v2',
})
export class UserDocumentV2 {
  _id!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  userId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'OrganizationV2',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
  })
  documentTypeId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  fileName!: string;

  @Prop({ type: String, required: true, trim: true })
  fileKey!: string;

  @Prop({ type: String, required: true, trim: true })
  fileUrl!: string;

  @Prop({ type: Number, default: 0 })
  fileSize!: number;

  @Prop({ type: String, default: 'application/octet-stream' })
  mimeType!: string;

  @Prop({
    type: String,
    enum: ['active', 'pending_update', 'pending_new', 'archived'],
    default: 'active',
    index: true,
  })
  status!: UserDocumentStatus;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'ApprovalInstanceV2',
    default: null,
  })
  approvalInstanceId?: Types.ObjectId | null;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  uploadedBy!: Types.ObjectId;

  @Prop({ type: Boolean, default: false, index: true })
  isDeleted!: boolean;
}

export type UserDocumentDocumentV2 = HydratedDocument<UserDocumentV2>;
export const UserDocumentSchemaV2 = SchemaFactory.createForClass(UserDocumentV2);

UserDocumentSchemaV2.index(
  { userId: 1, organizationId: 1, documentTypeId: 1, isDeleted: 1 },
  { name: 'idx_user_org_doctype' },
);
UserDocumentSchemaV2.index(
  { organizationId: 1, status: 1, isDeleted: 1 },
  { name: 'idx_org_status' },
);

UserDocumentSchemaV2.index(
  { userId: 1, organizationId: 1, documentTypeId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'active' },
    name: 'idx_unique_active_doc',
  },
);
