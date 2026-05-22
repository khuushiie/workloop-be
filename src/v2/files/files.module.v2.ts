import { forwardRef, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';
import { createStorageProvider } from './files-storage.factory';
import { FILES_STORAGE_PROVIDER } from './files.constants';
import { FilesControllerV2 } from './files.controller.v2';
import { FilesServiceV2 } from './files.service.v2';

@Module({
  imports: [ConfigModule, forwardRef(() => RbacModuleV2)],
  controllers: [FilesControllerV2],
  providers: [
    FilesServiceV2,
    {
      provide: FILES_STORAGE_PROVIDER,
      useFactory: (config: ConfigService) => createStorageProvider(config),
      inject: [ConfigService],
    },
  ],
  exports: [FilesServiceV2, FILES_STORAGE_PROVIDER],
})
export class FilesModuleV2 {}
