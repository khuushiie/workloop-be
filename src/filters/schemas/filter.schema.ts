import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
@Schema({ timestamps: true })
export class Filters {
  @Prop({ required: true })
  categoryName: string;

  @Prop({ required: true })
  displayName: string;

  @Prop({ required: true })
  filterCode: string;

  @Prop({ required: true, default: true })
  isActive: boolean;

  @Prop({ required: true })
  categoryCode: string;
}

export const FiltersSchema = SchemaFactory.createForClass(Filters);

FiltersSchema.index({ displayName: 1, categoryCode: 1 }, { unique: true });
