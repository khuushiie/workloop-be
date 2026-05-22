import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { UserDocumentSchemaV2, UserDocumentV2 } from './schemas/user-document.schema.v2';
import { UserDocumentsControllerV2 } from './user-documents.controller.v2';
import { UserDocumentsServiceV2 } from './user-documents.service.v2';
import { UserDocumentsRepositoryV2 } from './user-documents.repository.v2';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';
import { WorkflowModuleV2 } from '../workflow/workflow.module.v2';
import { MasterConfigModuleV2 } from '../master-config/master-config.module.v2';
import { UsersModuleV2 } from '../users/users.module.v2';
import { OrganizationModuleV2 } from '../organization/organization.module.v2';
import { FILES_STORAGE_PROVIDER } from '../files/files.constants';
import { createStorageProvider } from '../files/files-storage.factory';

/**
 * User Documents Module V2
 *
 * Manages user documents (Aadhaar, PAN, Passport, etc.) with:
 * - Tenant-isolated S3 storage (user_documents/{orgCode}/{userId}/...)
 * - Admin upload (no workflow)
 * - Self-service upload/update with dynamic approval workflow
 * - Admin approval endpoints for document change requests
 */
@Module({
  imports: [
    MongooseModule.forFeature([{ name: UserDocumentV2.name, schema: UserDocumentSchemaV2 }]),
    ConfigModule,
    RbacModuleV2,
    WorkflowModuleV2,
    MasterConfigModuleV2,
    OrganizationModuleV2,
    forwardRef(() => UsersModuleV2),
  ],
  controllers: [UserDocumentsControllerV2],
  providers: [
    UserDocumentsServiceV2,
    UserDocumentsRepositoryV2,
    {
      provide: FILES_STORAGE_PROVIDER,
      useFactory: (config: ConfigService) => createStorageProvider(config),
      inject: [ConfigService],
    },
  ],
  exports: [UserDocumentsServiceV2, UserDocumentsRepositoryV2],
})
export class UserDocumentsModuleV2 {}
