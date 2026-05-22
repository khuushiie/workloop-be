import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type ProjectDocument = Project & Document;

@Schema({ timestamps: true, collection: 'projects_v2' })
export class Project extends Document {
  @Prop({ required: true, unique: true, trim: true })
  name!: string;

  @Prop({ required: true })
  description!: string;

  @Prop({ required: true })
  clientName!: string;

  @Prop({ required: true })
  capacity!: number;

  @Prop({ required: true })
  startDate!: Date;

  @Prop({ required: true })
  endDate!: Date;

  @Prop({ required: true })
  domain!: string;

  @Prop({ required: true, default: 'active' })
  status!: string;

  @Prop({ type: Types.ObjectId, ref: "UserV2", required: true })
  poc!: Types.ObjectId;

  @Prop({ required: true })
  priority!: string;

  @Prop({ required: true, default: false })
  billable!: boolean;

  @Prop({ required: true })
  category!: string;

  @Prop()
  inActiveReason?: string;

  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  createdBy!: Types.ObjectId;
}
export const ProjectSchema = SchemaFactory.createForClass(Project);
