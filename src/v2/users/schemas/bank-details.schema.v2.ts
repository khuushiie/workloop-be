import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export type BankDetailsDocumentV2 = BankDetailsV2 & Document;

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'bank_details_v2',
})
export class BankDetailsV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  userId!: Types.ObjectId;

  @Prop({ type: String, required: false, trim: true })
  accountHolderName?: string;

  @Prop({ type: String, required: false })
  accountNumber?: string;

  @Prop({ type: String, required: false })
  ifscCode?: string;

  @Prop({ type: String, required: false, trim: true })
  bankName?: string;

  @Prop({ type: String, required: false, trim: true })
  branchName?: string;
}

export const BankDetailsSchemaV2 = SchemaFactory.createForClass(BankDetailsV2);

BankDetailsSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId'],
});

// Indexes - userId is unique (only one bank account per user)
BankDetailsSchemaV2.index({ userId: 1 }, { unique: true });
