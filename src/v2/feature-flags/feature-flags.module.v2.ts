import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FeatureFlagSchemaV2, FeatureFlagV2 } from './schemas';
import { FeatureFlagsRepositoryV2 } from './feature-flags.repository.v2';
import { FeatureFlagsServiceV2 } from './feature-flags.service.v2';
import { FeatureFlagsControllerV2 } from './feature-flags.controller.v2';
// Note: RbacModule removed temporarily for testing
// import { RbacModule } from '../../rbac/rbac.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: FeatureFlagV2.name, schema: FeatureFlagSchemaV2 }]),
    // RbacModule, // Required for PermissionGuard
  ],
  controllers: [FeatureFlagsControllerV2],
  providers: [FeatureFlagsRepositoryV2, FeatureFlagsServiceV2],
  exports: [FeatureFlagsServiceV2],
})
export class FeatureFlagsModuleV2 {}
