import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UsersModuleV2 } from '../users/users.module.v2';
import { KpiControllerV2 } from './kpi.controller.v2';
import { KpiRepositoryV2 } from './kpi.repository.v2';
import { KpiSetRepositoryV2 } from './kpi-set.repository.v2';
import { KpiSetAssignmentRepositoryV2 } from './kpi-set-assignment.repository.v2';
import { KpiSetScoreRepositoryV2 } from './kpi-set-score.repository.v2';
import { KpiServiceV2 } from './kpi.service.v2';
import { KpiSetServiceV2 } from './kpi-set.service.v2';
import { KpiSetAssignmentServiceV2 } from './kpi-set-assignment.service.v2';
import { KpiSetScoreServiceV2 } from './kpi-set-score.service.v2';
import { KpiMyPerformanceServiceV2 } from './kpi-my-performance.service.v2';
import {
  KpiSchemaV2,
  KpiSetAssignmentSchemaV2,
  KpiSetAssignmentV2,
  KpiSetSchemaV2,
  KpiSetScoreSchemaV2,
  KpiSetScoreV2,
  KpiSetV2,
  KpiV2,
} from './schemas';

/**
 * KPI Module V2
 *
 * Handles KPI management, set creation, assignments, and scoring
 *
 * Full CRUD APIs:
 * - KPI Management (Create, Read, Update, Delete)
 * - KPI Set Management (Create, Read, Update, Delete)
 * - Assignment Management (Create, Read, Update, Delete, Bulk operations)
 * - Score Management (Create, Read, Update, Delete, Approval workflow)
 *
 * Features:
 * - Hard delete protection (prevents deletion if in use)
 * - KPI Set validation (1-20 KPIs per set)
 * - Score approval workflow (PENDING -> APPROVED/REJECTED)
 * - Comprehensive statistics and reporting
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: KpiV2.name, schema: KpiSchemaV2 },
      { name: KpiSetV2.name, schema: KpiSetSchemaV2 },
      { name: KpiSetAssignmentV2.name, schema: KpiSetAssignmentSchemaV2 },
      { name: KpiSetScoreV2.name, schema: KpiSetScoreSchemaV2 },
    ]),
    forwardRef(() => UsersModuleV2),
  ],
  controllers: [KpiControllerV2],
  providers: [
    // Repositories
    KpiRepositoryV2,
    KpiSetRepositoryV2,
    KpiSetAssignmentRepositoryV2,
    KpiSetScoreRepositoryV2,
    // Services
    KpiServiceV2,
    KpiSetServiceV2,
    KpiSetAssignmentServiceV2,
    KpiSetScoreServiceV2,
    KpiMyPerformanceServiceV2,
  ],
  exports: [
    // Export repositories and services for use in other modules
    KpiRepositoryV2,
    KpiSetRepositoryV2,
    KpiSetAssignmentRepositoryV2,
    KpiSetScoreRepositoryV2,
    KpiServiceV2,
    KpiSetServiceV2,
    KpiSetAssignmentServiceV2,
    KpiSetScoreServiceV2,
    KpiMyPerformanceServiceV2,
  ],
})
export class KpiModuleV2 {}
