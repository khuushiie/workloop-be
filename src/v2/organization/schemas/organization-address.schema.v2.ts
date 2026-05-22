import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { V2_SUBDOCUMENT_OPTIONS } from '../../common/schemas';

@Schema(V2_SUBDOCUMENT_OPTIONS)
export class OrganizationAddressV2 {
  @Prop({ type: String, trim: true })
  street!: string;

  @Prop({ type: String, trim: true })
  city!: string;

  @Prop({ type: String, trim: true })
  state!: string;

  @Prop({ type: String, trim: true })
  zipCode!: string;

  @Prop({ type: String, trim: true })
  country!: string;
}

export const OrganizationAddressSchemaV2 = SchemaFactory.createForClass(OrganizationAddressV2);
