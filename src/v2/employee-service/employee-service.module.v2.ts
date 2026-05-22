import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CompOffSchemaV2, CompOffV2 } from './schemas/comp-off-request.schema.v2';
import { GameBookingSchemaV2, GameBookingV2 } from './schemas/game-booking.schema.v2';
import {
  UserDocumentSchemaV2,
  UserDocumentV2,
} from '../user-documents/schemas/user-document.schema.v2';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';
import { LeaveModuleV2 } from '../leave/leave.module.v2';
import { UsersModuleV2 } from '../users/users.module.v2';
import { MasterConfigModuleV2 } from '../master-config/master-config.module.v2';
import { WorkflowModuleV2 } from '../workflow/workflow.module.v2';
import { FeatureFlagsModuleV2 } from '../feature-flags/feature-flags.module.v2';
import { OrganizationModuleV2 } from '../organization/organization.module.v2';
import { FilesModuleV2 } from '../files/files.module.v2';
import { EmployeeServiceRepositoryV2 } from './employee-service..repository.v2';
import { EmployeeServiceServiceV2 } from './employee-service.service.v2';
import { CompOffControllerV2 } from './employee-service.controller.v2';
import { GameBookingRepositoryV2 } from './game-booking.repository.v2';
import { GameBookingServiceV2 } from './game-booking.service.v2';
import { GameBookingControllerV2 } from './game-booking.controller.v2';
import { UserDocumentsRepositoryV2 } from '../user-documents/user-documents.repository.v2';
import { UserDocumentsServiceV2 } from '../user-documents/user-documents.service.v2';
import { UserDocumentsControllerV2 } from '../user-documents/user-documents.controller.v2';

/**
 * Employee Service Module V2
 *
 * Employee-related services:
 * - Comp-off: add compensatory leave to user balance
 * - Game Booking: reserve recreational facilities with optional approval workflow
 * - User Documents (ESS): Secure document upload and management (Aadhaar, PAN, etc.)
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CompOffV2.name, schema: CompOffSchemaV2 },
      { name: GameBookingV2.name, schema: GameBookingSchemaV2 },
      { name: UserDocumentV2.name, schema: UserDocumentSchemaV2 },
    ]),
    RbacModuleV2,
    FilesModuleV2,
    forwardRef(() => LeaveModuleV2),
    UsersModuleV2,
    MasterConfigModuleV2,
    WorkflowModuleV2,
    FeatureFlagsModuleV2,
    forwardRef(() => OrganizationModuleV2),
  ],
  controllers: [CompOffControllerV2, GameBookingControllerV2, UserDocumentsControllerV2],
  providers: [
    EmployeeServiceRepositoryV2,
    EmployeeServiceServiceV2,
    GameBookingRepositoryV2,
    GameBookingServiceV2,
    UserDocumentsRepositoryV2,
    UserDocumentsServiceV2,
  ],
  exports: [
    EmployeeServiceRepositoryV2,
    EmployeeServiceServiceV2,
    GameBookingRepositoryV2,
    GameBookingServiceV2,
    UserDocumentsRepositoryV2,
    UserDocumentsServiceV2,
  ],
})
export class EmployeeServiceModuleV2 {}
