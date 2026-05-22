import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Schema as MongooseSchema } from "mongoose";

export type UserPermissionSetDocument = UserPermissionSet & Document;

@Schema({ timestamps: true })
export class UserPermissionSet {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: "User",
    unique: true,
    required: true,
  })
  userId: string;

  @Prop({
    type: [MongooseSchema.Types.ObjectId],
    ref: "Permission",
    default: [],
  })
  basePermissionIds: string[];

  @Prop({
    type: [MongooseSchema.Types.ObjectId],
    ref: "Permission",
    default: [],
  })
  extraPermissionIds: string[];

  @Prop({ default: Date.now })
  computedAt: Date;
}

export const UserPermissionSetSchema =
  SchemaFactory.createForClass(UserPermissionSet);

UserPermissionSetSchema.index({ userId: 1 }, { unique: true });
