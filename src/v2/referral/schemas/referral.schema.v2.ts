import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';

export interface ReferralDocumentV2 extends ReferralV2, Document {}

/**
 * Referral Schema V2
 *
 * Minimal storage: only external ID and user reference.
 * No PII or candidate data is stored in HRMS.
 */
@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'referrals_v2',
})
export class ReferralV2 {
  /** External system-generated referral ID (source of truth). Stored as externalId to avoid clash with Document id. */
  @Prop({ type: String, required: true, unique: true, index: true })
  externalId!: string;

  /** HRMS user who submitted the referral */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  userId!: Types.ObjectId;
}

export const ReferralSchemaV2 = SchemaFactory.createForClass(ReferralV2);
