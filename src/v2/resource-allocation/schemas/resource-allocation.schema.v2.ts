import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { V2_SCHEMA_OPTIONS } from '../../common/schemas';
import { objectIdTransformPlugin } from '../../common/plugins';

export interface ResourceAllocationDocumentV2 extends ResourceAllocationV2, Document {}

@Schema({
  ...V2_SCHEMA_OPTIONS,
  collection: 'resource_allocations_v2',
})
export class ResourceAllocationV2 {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Organization',
    required: true,
    index: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
    index: true,
  })
  userId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'ProjectV2',
    required: true,
    index: true,
  })
  projectId!: Types.ObjectId;

  @Prop({
    type: Number,
    required: true,
    min: 1,
    max: 100,
  })
  allocationPercentage!: number;

  @Prop({ type: Date, required: true })
  startDate!: Date;

  @Prop({ type: Date, required: true })
  endDate!: Date;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'UserV2',
    required: true,
  })
  assignedBy!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: true,
    index: true,
  })
  projectRole!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'MasterConfigV2',
    required: false,
    index: true,
  })
  grade?: Types.ObjectId;

  @Prop()
  createdAt!: Date;

  @Prop()
  updatedAt!: Date;
}

export const ResourceAllocationSchemaV2 = SchemaFactory.createForClass(ResourceAllocationV2);

ResourceAllocationSchemaV2.plugin(objectIdTransformPlugin, {
  fields: ['userId', 'projectId', 'assignedBy', 'projectRole', 'organizationId'],
});

ResourceAllocationSchemaV2.index({
  organizationId: 1,
  userId: 1,
  startDate: -1,
});
ResourceAllocationSchemaV2.index({
  organizationId: 1,
  projectId: 1,
  userId: 1,
});
ResourceAllocationSchemaV2.index({
  organizationId: 1,
  startDate: 1,
  endDate: 1,
});
