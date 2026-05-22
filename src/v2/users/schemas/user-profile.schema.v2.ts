import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export type UserProfileDocumentV2 = UserProfileV2 & Document;

export enum Gender {
  MALE = 'Male',
  FEMALE = 'Female',
  OTHER = 'Other',
}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'user_profiles_v2',
})
export class UserProfileV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    // Note: unique index defined at schema level below
  })
  userId!: Types.ObjectId;

  @Prop({
    type: String,
    trim: true,
  })
  employeeId?: string;

  @Prop({ type: String, required: false, trim: true })
  firstName?: string;

  @Prop({ type: String, required: false, trim: true })
  lastName?: string;

  @Prop({ type: String, required: false })
  profilePic?: string;

  @Prop({ type: String, required: false, trim: true })
  phone?: string;

  @Prop({ type: String, required: false })
  Aadhaar?: string;

  @Prop({ type: String, required: false })
  PAN?: string;

  @Prop({ type: String, required: false })
  UAN?: string;

  /** Master config ID (categoryCode: gender). Use filterCode: male | female | other. */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: false,
  })
  gender?: Types.ObjectId;

  @Prop({ type: Date, required: false })
  dob?: Date;

  @Prop({ type: String, required: false })
  bloodGroup?: string;

  @Prop({ type: String, required: false, trim: true })
  motherName?: string;

  @Prop({ type: String, required: false, trim: true })
  fatherName?: string;
}

export const UserProfileSchemaV2 = SchemaFactory.createForClass(UserProfileV2);

// Virtual field: fullName (computed from firstName + lastName)
UserProfileSchemaV2.virtual('fullName').get(function (this: UserProfileDocumentV2) {
  const firstName = this.firstName || '';
  const lastName = this.lastName || '';
  return firstName + (lastName ? ' ' + lastName : '');
});

// Ensure virtuals are included in JSON and Object output
UserProfileSchemaV2.set('toJSON', { virtuals: true });
UserProfileSchemaV2.set('toObject', { virtuals: true });

// Apply plugin for automatic ObjectId/Date transformation
UserProfileSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId', 'gender'],
  dateFields: ['dob'],
});

UserProfileSchemaV2.index({ userId: 1 }, { unique: true });
UserProfileSchemaV2.index({ employeeId: 1 }, { sparse: true, unique: false });
