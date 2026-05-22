import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { CompOffStatusCodeV2 } from '../../common/constants';
import { objectIdTransformPlugin } from '../../common/plugins';

export type CompOffDocumentV2 = CompOffV2 & Document;

/**
 * Comp-off request schema for V2 API.
 * Uses MongoDB collection "compoffs_v2".
 */
@Schema({ timestamps: true, collection: 'compoffs_v2', versionKey: false })
export class CompOffV2 {
  /** Organization is resolved via user.organizationId lookup, not stored here. */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId!: Types.ObjectId;

  /** Leave date (UTC); stored as Date like leave module startDate/endDate. */
  @Prop({ type: MongooseSchema.Types.Date, required: true, index: true })
  leaveDate!: Date;

  @Prop()
  isFirstHalf?: boolean;

  @Prop()
  isSecondHalf?: boolean;

  @Prop({ required: true })
  comment!: string;

  @Prop({
    required: true,
    enum: Object.values(CompOffStatusCodeV2),
    default: CompOffStatusCodeV2.PENDING,
    index: true,
  })
  status!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: false, index: true })
  actorId?: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.Date })
  approvedDate?: Date;

  @Prop()
  rejectionReason?: string;

  @Prop({ type: MongooseSchema.Types.Date })
  cancelledDate?: Date;
}

export const CompOffSchemaV2 = SchemaFactory.createForClass(CompOffV2);

CompOffSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId', 'actorId'],
});

// Indexes for list/filter and findExistingRequest (org resolved via users table)
CompOffSchemaV2.index({ userId: 1, leaveDate: 1 });
CompOffSchemaV2.index({ userId: 1, status: 1 });
