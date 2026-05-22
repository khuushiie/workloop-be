import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export interface LeaveRequestDocumentV2 extends LeaveRequestV2, Document {}

/**
 * Leave Request Schema V2
 *
 * Stores leave requests with workflow integration.
 * Status is synced with ApprovalInstance when workflow is enabled.
 */
@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'leave_requests_v2',
})
export class LeaveRequestV2 {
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

  @Prop({ type: Date, required: true })
  startDate!: Date;

  @Prop({ type: Date, required: true })
  endDate!: Date;

  @Prop({ type: Number, required: true, min: 0.5 })
  days!: number;

  @Prop({ type: String, required: true, maxlength: 1000 })
  reason!: string;

  @Prop({ type: Boolean, default: false })
  isHalfDay!: boolean;

  @Prop({
    type: String,
    enum: ['first_half', 'second_half'],
  })
  halfDayType?: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'ApprovalInstanceV2',
    index: true,
  })
  approvalInstanceId?: Types.ObjectId;

  @Prop({ type: String, maxlength: 500 })
  rejectionReason?: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
  })
  department?: Types.ObjectId;
}

export const LeaveRequestSchemaV2 = SchemaFactory.createForClass(LeaveRequestV2);

LeaveRequestSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId', 'leaveType', 'approvalInstanceId', 'department'],
});

// Indexes
LeaveRequestSchemaV2.index({ userId: 1, startDate: 1, endDate: 1 });
LeaveRequestSchemaV2.index({ approvalInstanceId: 1 });
LeaveRequestSchemaV2.index({ leaveType: 1 });
LeaveRequestSchemaV2.index({ startDate: 1, endDate: 1 });
