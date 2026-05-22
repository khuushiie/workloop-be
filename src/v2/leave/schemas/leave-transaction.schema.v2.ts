import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export interface LeaveTransactionDocumentV2 extends LeaveTransactionV2, Document {}

/**
 * Leave Transaction Type
 */
export enum LeaveTransactionType {
  CREDIT = 'credit',
  DEBIT = 'debit',
}

/**
 * Leave Transaction Schema V2
 *
 * Unified schema for recording leave credits and debits.
 * Type field determines if it's a credit (addition) or debit (deduction).
 */
@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'leave_transactions_v2',
})
export class LeaveTransactionV2 {
  @Prop({
    type: String,
    required: true,
    enum: Object.values(LeaveTransactionType),
    index: true,
  })
  type!: LeaveTransactionType;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  userId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    index: true,
  })
  leaveType!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 0 })
  days!: number;

  @Prop({ type: String, maxlength: 500 })
  reason?: string;

  @Prop({ type: Number, min: 1, max: 12 })
  month?: number;

  @Prop({ type: Number })
  year?: number;

  @Prop({ type: Date })
  creditedOn?: Date;

  @Prop({ type: Date })
  debitedOn?: Date;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
  })
  createdBy?: Types.ObjectId;
}

export const LeaveTransactionSchemaV2 = SchemaFactory.createForClass(LeaveTransactionV2);

LeaveTransactionSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId', 'leaveType', 'createdBy'],
});

LeaveTransactionSchemaV2.index({ createdAt: 1 });
