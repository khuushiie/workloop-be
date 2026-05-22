import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Schema as MongooseSchema } from "mongoose";

export type RoleDocument = Role & Document;

@Schema({ timestamps: true })
export class Role {
  @Prop({ required: true })
  name!: string;

  @Prop({ enum: ["Admin", "HR", "Employee", "Manager"], required: false })
  type?: "Admin" | "HR" | "Employee" | "Manager";

  @Prop()
  description?: string;

  @Prop({ type: [String], default: [] })
  permissionCodes!: string[];

  @Prop({ type: Boolean, default: true })
  active!: boolean;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "User", required: false })
  createdBy?: string;
}

export const RoleSchema = SchemaFactory.createForClass(Role);

RoleSchema.index({ name: 1 });
RoleSchema.index({ type: 1 });
RoleSchema.index({ permissionCodes: 1 });
