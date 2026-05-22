import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BillingRecordSchemaV2, BillingRecordV2 } from './schemas/billing-record.schema.v2';
import {
  SubscriptionHistorySchemaV2,
  SubscriptionHistoryV2,
} from './schemas/subscription-history.schema.v2';
import { BillingControllerV2 } from './billing.controller.v2';
import { LicensesControllerV2 } from './licenses.controller.v2';
import { BillingServiceV2 } from './billing.service.v2';
import { LicensesServiceV2 } from './licenses.service.v2';
import { BillingRepositoryV2 } from './billing.repository.v2';
import { OrganizationModuleV2 } from '../organization/organization.module.v2';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';
// import { AuditLogModuleV2 } from '../audit-log/audit-log.module.v2';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SubscriptionHistoryV2.name, schema: SubscriptionHistorySchemaV2 },
      { name: BillingRecordV2.name, schema: BillingRecordSchemaV2 },
    ]),
    forwardRef(() => OrganizationModuleV2),
    forwardRef(() => RbacModuleV2),
    // AuditLogModuleV2,
  ],
  controllers: [BillingControllerV2, LicensesControllerV2],
  providers: [BillingServiceV2, LicensesServiceV2, BillingRepositoryV2],
  exports: [BillingServiceV2, LicensesServiceV2, BillingRepositoryV2],
})
export class BillingModuleV2 {}
