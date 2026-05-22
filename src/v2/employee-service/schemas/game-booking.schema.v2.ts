import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';
import { pendingStatusForSequence } from '../../common/constants/workflow.constants';

export type GameBookingDocumentV2 = GameBookingV2 & Document;

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'game_bookings_v2',
})
export class GameBookingV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    index: true,
  })
  gameId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  createdBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  startTime!: Date;

  @Prop({ type: Date, required: true })
  endTime!: Date;

  /** Duration in minutes */
  @Prop({ type: Number, required: true, min: 1 })
  duration!: number;

  @Prop({
    type: String,
    default: () => pendingStatusForSequence(1),
    index: true,
  })
  status!: string;

  @Prop({ type: String, maxlength: 500 })
  notes?: string;

  @Prop({
    type: [{ type: MongooseSchema.Types.ObjectId, ref: 'UserV2' }],
    default: [],
  })
  participants!: Types.ObjectId[];

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'ApprovalInstanceV2',
    index: true,
  })
  approvalInstanceId?: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, index: true })
  organizationId?: Types.ObjectId;

  @Prop({ type: String, maxlength: 500 })
  rejectionReason?: string;
}

export const GameBookingSchemaV2 = SchemaFactory.createForClass(GameBookingV2);

GameBookingSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['gameId', 'createdBy', 'participants', 'approvalInstanceId', 'organizationId'],
});

GameBookingSchemaV2.index({ gameId: 1, startTime: 1, endTime: 1 });
GameBookingSchemaV2.index({ createdBy: 1, status: 1 });
GameBookingSchemaV2.index({ participants: 1 });
GameBookingSchemaV2.index({ approvalInstanceId: 1 });
