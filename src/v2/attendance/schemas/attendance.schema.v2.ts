import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';
import { AttendanceStatus } from '../../common/constants';

export interface AttendanceDocumentV2 extends AttendanceV2, Document {}

@Schema({ _id: false })
export class LocationV2 {
  @Prop({ type: Number, required: true })
  latitude!: number;

  @Prop({ type: Number, required: true })
  longitude!: number;
}

@Schema({ _id: false })
export class BreakV2 {
  @Prop({ type: Date, required: true })
  startTime!: Date;

  @Prop({ type: Date })
  endTime?: Date;

  @Prop({ type: String })
  type?: string;

  @Prop({ type: Number, default: 0 })
  duration?: number;
}

const LocationSchemaV2 = SchemaFactory.createForClass(LocationV2);
const BreakSchemaV2 = SchemaFactory.createForClass(BreakV2);

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'attendance_v2',
})
export class AttendanceV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  userId!: Types.ObjectId;

  @Prop({ type: Date, required: true, index: true })
  date!: Date;

  @Prop({ type: Date })
  checkInTime?: Date;

  @Prop({ type: Date })
  checkOutTime?: Date;

  @Prop({
    type: String,
    enum: Object.values(AttendanceStatus),
    default: AttendanceStatus.PRESENT,
  })
  status!: AttendanceStatus;

  @Prop({ type: LocationSchemaV2 })
  checkInLocation?: LocationV2;

  @Prop({ type: LocationSchemaV2 })
  checkOutLocation?: LocationV2;

  @Prop({ type: [BreakSchemaV2], default: [] })
  breaks!: BreakV2[];

  @Prop({ type: Number, default: 0 })
  totalWorkHours!: number;

  @Prop({ type: Number, default: 0 })
  netWorkHours!: number;

  @Prop({ type: Boolean, default: false })
  isRegularized!: boolean;

  @Prop({ type: String })
  notes?: string;
}

export const AttendanceSchemaV2 = SchemaFactory.createForClass(AttendanceV2);

AttendanceSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId'],
});

// Compound index for user + date (unique per day)
AttendanceSchemaV2.index({ userId: 1, date: 1 }, { unique: true });
AttendanceSchemaV2.index({ status: 1 });
AttendanceSchemaV2.index({ date: 1, status: 1 });
