import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export type WeekdayLuxon = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type WeekOffPattern = 'EVERY' | 'NTH';

@Schema({ _id: false })
export class WeekOffRuleV2 {
  @Prop({ type: Number, required: true, min: 1, max: 7 })
  weekday!: WeekdayLuxon;

  @Prop({ type: String, required: true, enum: ['EVERY', 'NTH'] })
  pattern!: WeekOffPattern;

  /** Required when pattern is 'NTH'. Which occurrences of the weekday are off (1 = first, 2 = second, etc.) */
  @Prop({ type: [Number], default: undefined })
  occurrences?: number[];
}

export const WeekOffRuleSchemaV2 = SchemaFactory.createForClass(WeekOffRuleV2);

@Schema({ _id: false })
export class WeekOffConfigV2 {
  @Prop({ type: [WeekOffRuleSchemaV2], default: [] })
  rules!: WeekOffRuleV2[];

  @Prop({ type: String, trim: true, default: 'Week off' })
  label?: string;
}

export const WeekOffConfigSchemaV2 = SchemaFactory.createForClass(WeekOffConfigV2);
