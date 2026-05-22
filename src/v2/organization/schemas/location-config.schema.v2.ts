import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/**
 * Per-org office location configuration.
 * When `enforceOfficeCheckin` is true, employees can only check in
 * within `allowedRadiusMeters` of the specified coordinates.
 */
@Schema({ _id: false })
export class LocationConfigV2 {
  @Prop({ type: Boolean, default: false })
  enforceOfficeCheckin!: boolean;

  @Prop({ type: Number, default: null })
  latitude?: number | null;

  @Prop({ type: Number, default: null })
  longitude?: number | null;

  @Prop({ type: Number, default: 100 })
  allowedRadiusMeters?: number;
}

export const LocationConfigSchemaV2 = SchemaFactory.createForClass(LocationConfigV2);
