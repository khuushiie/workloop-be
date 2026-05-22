import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export interface AttendanceRegularizationDocumentV2 extends AttendanceRegularizationV2, Document {}

/**
 * Master Config Category Codes for Regularization Types
 */
export const REGULARIZATION_TYPE_CATEGORY = 'attendance_regularization_reason';

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'attendance_regularization_v2',
})
export class AttendanceRegularizationV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  userId!: Types.ObjectId;

  @Prop({ type: Date, required: true, index: true })
  date!: Date;

  /**
   * Reference to master config for regularization type.
   * This defines the type of regularization (e.g., forgot_checkin, forgot_checkout).
   * The type is selected from master config with category 'attendance_regularization_reason'.
   */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    index: true,
  })
  regularizationType!: Types.ObjectId;

  @Prop({ type: Date })
  requestedCheckInTime?: Date;

  @Prop({ type: Date })
  requestedCheckOutTime?: Date;

  /**
   * Actual check-in time from the attendance record at the time of regularization request creation.
   * This preserves the original check-in time before any updates are applied.
   * Example: If user checked in at 11 AM and requests AR for 2-5 PM, this stores 11 AM.
   */
  @Prop({ type: Date })
  actualCheckInTime?: Date;

  /**
   * Actual check-out time from the attendance record at the time of regularization request creation.
   * This preserves the original check-out time before any updates are applied.
   * Example: If user checked out at 3 PM and requests AR for 2-5 PM, this stores 3 PM.
   */
  @Prop({ type: Date })
  actualCheckOutTime?: Date;

  /**
   * Additional notes/remarks for regularization from frontend.
   * This is a free-text field where users can provide context or explanation
   * for their regularization request (e.g., "Had an urgent client meeting").
   */
  @Prop({ type: String, maxlength: 1000 })
  reason?: string;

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
    ref: 'UserV2',
  })
  cancelledBy?: Types.ObjectId;

  @Prop({ type: Date })
  cancelledDate?: Date;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'AttendanceV2',
  })
  originalAttendanceId?: Types.ObjectId;

  @Prop({ type: Boolean, default: false })
  attendanceUpdated!: boolean;
}

export const AttendanceRegularizationSchemaV2 = SchemaFactory.createForClass(
  AttendanceRegularizationV2,
);

AttendanceRegularizationSchemaV2.plugin(objectIdTransformPlugin, {
  fields: [
    'userId',
    'approvalInstanceId',
    'cancelledBy',
    'originalAttendanceId',
    'regularizationType',
  ],
});

// Indexes
AttendanceRegularizationSchemaV2.index({ userId: 1, date: 1 });
AttendanceRegularizationSchemaV2.index({ approvalInstanceId: 1 });
