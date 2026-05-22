import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';
import {
  OrganizationPointOfContactSchemaV2,
  OrganizationPointOfContactV2,
} from './organization-point-of-contact.schema.v2';
import {
  OrganizationAddressSchemaV2,
  OrganizationAddressV2,
} from './organization-address.schema.v2';
import { SubscriptionPlanType } from '../../common/constants/subscription-plan.constants';
import { WeekOffConfigSchemaV2, WeekOffConfigV2 } from './week-off-config.schema.v2';
import { LocationConfigSchemaV2, LocationConfigV2 } from './location-config.schema.v2';

export interface OrganizationDocumentV2 extends OrganizationV2, Document {}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'organizations_v2',
})
export class OrganizationV2 {
  @Prop({ type: String, required: true, trim: true, index: true })
  name!: string;

  /** Unique 3–9 character code for the organization (used in URL subdomain and lookups). */
  @Prop({ type: String, required: true, unique: true, trim: true, index: true })
  code!: string;

  /** Optional tagline displayed on auth/login pages. */
  @Prop({ type: String, trim: true, default: null })
  tagline?: string | null;

  @Prop({ type: String, required: true, unique: true, trim: true, index: true })
  email!: string;

  @Prop({ type: String, trim: true })
  website?: string;

  /** Organization logo/image URL (e.g. from upload). */
  @Prop({ type: String, trim: true, default: null })
  logo?: string | null;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    index: true,
  })
  status!: Types.ObjectId;

  @Prop({ type: OrganizationPointOfContactSchemaV2 })
  poc?: OrganizationPointOfContactV2;

  @Prop({ type: OrganizationAddressSchemaV2 })
  address?: OrganizationAddressV2;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  createdBy!: Types.ObjectId;

  @Prop({ type: Number, default: null })
  userLimit?: number | null;

  @Prop({
    type: String,
    enum: Object.values(SubscriptionPlanType),
    default: SubscriptionPlanType.STARTER,
    index: true,
  })
  subscriptionPlan!: SubscriptionPlanType;

  /** Format prefix for auto-generated employee IDs (e.g. "EMP" yields EMP001, EMP002). Stored in organization. */
  @Prop({ type: String, trim: true, default: null })
  employeeIdFormat?: string | null;

  /** Per-org recurring week-off rules (e.g. all Saturdays, 1st & 2nd Saturday, every Sunday). */
  @Prop({ type: WeekOffConfigSchemaV2, default: undefined })
  weekOffConfig?: WeekOffConfigV2;

  /** Per-org office location geofence for check-in enforcement. */
  @Prop({ type: LocationConfigSchemaV2, default: undefined })
  locationConfig?: LocationConfigV2;

  @Prop({ type: Date, default: null })
  deletedAt?: Date | null;
}

export const OrganizationSchemaV2 = SchemaFactory.createForClass(OrganizationV2);

OrganizationSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['createdBy', 'status'],
});

OrganizationSchemaV2.index({ name: 'text', email: 'text', code: 'text' });
OrganizationSchemaV2.index({ status: 1 });
OrganizationSchemaV2.index({ deletedAt: 1 });
OrganizationSchemaV2.index({ createdAt: -1 });
