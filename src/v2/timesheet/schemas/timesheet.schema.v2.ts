import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';
import { TimesheetStatusCode } from '../../common/constants/timesheet.constants';

export interface TimesheetDocumentV2 extends TimesheetV2, Document {}

/**
 * Task sub-document for a single timesheet entry.
 * Each task gets its own _id (Mongoose default) for reference.
 */
export class TimesheetTaskV2 {
  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: Date, required: true })
  startTime!: Date;

  @Prop({ type: Date, required: true })
  endTime!: Date;

  @Prop({ type: Number, required: true })
  hours!: number;

  @Prop({ type: Number })
  breakMinutes?: number;

  @Prop({ type: String })
  description?: string;

  @Prop({ type: String })
  project?: string;
}

const TimesheetTaskSchemaV2 = SchemaFactory.createForClass(TimesheetTaskV2);

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'timesheets_v2',
  _id: true,
})
export class TimesheetV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  userId!: Types.ObjectId;

  @Prop({ type: Date, required: true, index: true })
  date!: Date;

  @Prop({ type: () => [TimesheetTaskSchemaV2], default: [] })
  tasks!: TimesheetTaskV2[];

  @Prop({ type: Number, required: true, default: 0 })
  totalHours!: number;

  @Prop({
    type: String,
    default: 'draft',
  })
  status!: TimesheetStatusCode;

  @Prop({ type: String })
  statusLabel?: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'ApprovalInstanceV2',
    index: true,
  })
  approvalInstanceId?: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    index: true,
  })
  actorId?: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
  })
  approvedById?: Types.ObjectId;

  @Prop({ type: Date })
  approvedAt?: Date;

  @Prop({ type: String })
  rejectedReason?: string;
}

export const TimesheetSchemaV2 = SchemaFactory.createForClass(TimesheetV2);

TimesheetSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId', 'approvalInstanceId', 'actorId', 'approvedById'],
});

TimesheetSchemaV2.index({ userId: 1, date: 1 });
TimesheetSchemaV2.index({ status: 1 });
TimesheetSchemaV2.index({ actorId: 1, status: 1 });
