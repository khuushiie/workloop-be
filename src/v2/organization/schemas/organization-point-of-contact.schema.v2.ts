import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { V2_SUBDOCUMENT_OPTIONS } from '../../common/schemas';

@Schema({ ...V2_SUBDOCUMENT_OPTIONS, _id: true })
export class OrganizationPointOfContactV2 {
  @Prop({ type: String, trim: true })
  name!: string;

  @Prop({ type: String, trim: true })
  email!: string;

  @Prop({ type: String, trim: true })
  phone!: string;
}

export const OrganizationPointOfContactSchemaV2 = SchemaFactory.createForClass(
  OrganizationPointOfContactV2,
);
