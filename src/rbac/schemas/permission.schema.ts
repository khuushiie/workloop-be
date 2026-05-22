import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Schema as MongooseSchema } from "mongoose";

export type PermissionDocument = Permission & Document;

export type PermissionType = "MODULE" | "SUBMODULE" | "ACTION";

@Schema({ timestamps: true })
export class Permission {
  @Prop({ required: true, unique: true })
  code: string;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true, enum: ["MODULE", "SUBMODULE", "ACTION"] })
  type: PermissionType;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: "Permission",
    default: null,
  })
  parentId: string | null;

  @Prop({ default: 0 })
  order: number;
}

export const PermissionSchema = SchemaFactory.createForClass(Permission);

PermissionSchema.index({ code: 1 }, { unique: true });
PermissionSchema.index({ parentId: 1, order: 1 });
PermissionSchema.index({ type: 1 });
