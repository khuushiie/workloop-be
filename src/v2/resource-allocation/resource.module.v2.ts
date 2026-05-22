import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ResourceAllocationServiceV2 } from './resource-allocation.service.v2';
import { ResourceAllocationControllerV2 } from './resource-allocation.controller.v2';
import { ResourceRepositoryV2 } from './resource-allocation.repository.v2';
import {
  ResourceAllocationSchemaV2,
  ResourceAllocationV2,
} from './schemas/resource-allocation.schema.v2';
import { ProjectSchemaV2, ProjectV2 } from './schemas/project.schema.v2';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';
import { UserSchemaV2, UserV2 } from '../users/schemas/user.schema.v2';
import { MasterConfigModuleV2 } from '../master-config/master-config.module.v2';
import { MasterConfigSchemaV2, MasterConfigV2 } from '../master-config';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ProjectV2.name, schema: ProjectSchemaV2 },
      { name: ResourceAllocationV2.name, schema: ResourceAllocationSchemaV2 },
      { name: UserV2.name, schema: UserSchemaV2 },
      { name: MasterConfigV2.name, schema: MasterConfigSchemaV2 },
    ]),
    RbacModuleV2,
    MasterConfigModuleV2,
  ],
  controllers: [ResourceAllocationControllerV2],
  providers: [ResourceAllocationServiceV2, ResourceRepositoryV2],
  exports: [ResourceAllocationServiceV2, ResourceRepositoryV2],
})
export class ResourceModuleV2 {}
