import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

const SALT_ROUNDS = 10;

export interface UserDocumentV2 extends UserV2, Document {
  comparePassword(candidatePassword: string): Promise<boolean>;
}

export enum UserRole {
  SUPER_ADMIN = 'SuperAdmin',
  ADMIN = 'Admin',
  HR = 'HR',
  EMPLOYEE = 'Employee',
  MANAGER = 'Manager',
}

/** Legacy string status for API compatibility; stored value is statusId (MasterConfig ref). */
export enum UserStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  TERMINATED = 'terminated',
}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'users_v2',
})
export class UserV2 {
  @Prop({
    type: String,
    required: false,
    unique: false,
    lowercase: true,
    trim: true,
  })
  email!: string;

  @Prop({
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  })
  workEmail!: string;

  @Prop({
    type: String,
    required: true,
    select: false,
  })
  password!: string;

  @Prop({
    type: String,
    required: true,
    default: UserRole.EMPLOYEE,
  })
  role!: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Role',
    required: false,
  })
  roleId?: Types.ObjectId;

  /** Master config ID (categoryCode: employment_status). Use filterCode: active | inactive | terminated. */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    autopopulate: {
      select: 'categoryName categoryCode displayName filterCode',
    },
  })
  status!: Types.ObjectId;

  @Prop({ type: Boolean, default: true })
  isFirstLogin!: boolean;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: false,
  })
  reportingManagerId?: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: false,
  })
  functionalManagerId?: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    autopopulate: {
      select: 'categoryName categoryCode displayName filterCode',
    },
  })
  department!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    autopopulate: {
      select: 'categoryName categoryCode displayName filterCode',
    },
  })
  designation!: Types.ObjectId;

  /**
   * Organization (multi-tenant). null = SuperAdmin / platform user.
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

export const UserSchemaV2 = SchemaFactory.createForClass(UserV2);

// Pre-save hook: Hash password before saving
UserSchemaV2.pre('save', async function (next) {
  // Only hash if password is modified (or new)
  if (!this.isModified('password')) {
    return next();
  }

  try {
    this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
    next();
  } catch (error) {
    next(error as Error);
  }
});

// Instance method: Compare password for authentication
UserSchemaV2.methods.comparePassword = async function (
  candidatePassword: string,
): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.password);
};

UserSchemaV2.plugin(objectIdTransformPlugin, {
  fields: [
    'roleId',
    'reportingManagerId',
    'functionalManagerId',
    'department',
    'designation',
    'status',
    'organizationId',
  ],
});

// Indexes
UserSchemaV2.index({ organizationId: 1 });
UserSchemaV2.index({ role: 1, status: 1 });
UserSchemaV2.index({ reportingManagerId: 1, status: 1 });
UserSchemaV2.index({ functionalManagerId: 1, status: 1 });
UserSchemaV2.index({ department: 1 });
UserSchemaV2.index({ designation: 1 });
