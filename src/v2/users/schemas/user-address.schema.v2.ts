import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export enum AddressType {
  CURRENT = 'current',
  PERMANENT = 'permanent',
}

export type UserAddressDocumentV2 = UserAddressV2 & Document;

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'user_addresses_v2',
})
export class UserAddressV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  userId!: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(AddressType),
    default: AddressType.CURRENT,
  })
  addressType!: string;

  @Prop({ type: String, required: false })
  street?: string;

  @Prop({ type: String, required: false })
  city?: string;

  @Prop({ type: String, required: false })
  state?: string;

  @Prop({ type: String, required: false })
  zipCode?: string;

  @Prop({ type: String, required: false })
  country?: string;
}

export const UserAddressSchemaV2 = SchemaFactory.createForClass(UserAddressV2);

UserAddressSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId'],
});

UserAddressSchemaV2.index({ userId: 1, addressType: 1 }, { unique: true });
