import {Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type ResourceAllocationDocument = ResourceAllocation & Document;

@Schema({ timestamps: true })
export class ResourceAllocation {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Project', required: true })
  projectId: Types.ObjectId;

  @Prop({ required: true })
  allocationPercentage: number;

  @Prop({ required: true })
  startDate: Date; 

  @Prop({ required: true })
  endDate: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  assignedBy: Types.ObjectId;

  @Prop({ required: true })
  projectRole: string;

  @Prop()
  grade?: string;
}

export const ResourceAllocationSchema = SchemaFactory.createForClass(ResourceAllocation);