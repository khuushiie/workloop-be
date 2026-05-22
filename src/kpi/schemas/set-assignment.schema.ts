import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Types } from "mongoose";

export type SetAssignmentDocument = SetAssignment & Document;

export enum AssignmentStatus {
  ACTIVE = "ACTIVE",
  INACTIVE = "INACTIVE",
}

@Schema({ timestamps: true })
export class SetAssignment {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "KpiSet", required: true })
  setId: Types.ObjectId;

  @Prop({
    required: true,
    enum: AssignmentStatus,
    default: AssignmentStatus.ACTIVE,
  })
  status: AssignmentStatus;

  @Prop({ required: true })
  assignedDate: Date;
}

export const SetAssignmentSchema = SchemaFactory.createForClass(SetAssignment);
SetAssignmentSchema.index({ userId: 1, setId: 1, status: 1 });
