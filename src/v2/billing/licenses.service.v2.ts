import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BillingRepositoryV2 } from './billing.repository.v2';
import { OrganizationRepositoryV2 } from '../organization/organization.repository.v2';
import { LicenseSummaryResponseDtoV2 } from './dto';
import { MIN_LICENSES_PER_PLAN, SubscriptionPlanType } from './enums';
// Audit log (v2) temporarily disabled — re-enable imports + constructor + createLog calls below
// import { AuditLogServiceV2 } from '../audit-log/audit-log.service.v2';
// import { AuditEntity } from '../audit-log/enums/audit-entity.enum';
// import { AuditAction } from '../audit-log/enums/audit-action.enum';

const NEAR_LIMIT_THRESHOLD = 0.1; // 10% of total

@Injectable()
export class LicensesServiceV2 {
  constructor(
    private readonly billingRepository: BillingRepositoryV2,
    private readonly organizationRepository: OrganizationRepositoryV2,
    // private readonly auditLogService: AuditLogServiceV2,
  ) {}

  async getLicenseSummary(organizationId: string): Promise<LicenseSummaryResponseDtoV2> {
    const org = await this.organizationRepository.findById(organizationId);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    const orgData = org as {
      userLimit?: number | null;
      subscriptionPlan?: SubscriptionPlanType;
    };
    const totalLicenses = orgData.userLimit ?? 0;
    const usedLicenses = await this.organizationRepository.countTotalUsersInOrg(organizationId);
    const availableLicenses = Math.max(0, totalLicenses - usedLicenses);
    const planType = orgData.subscriptionPlan ?? SubscriptionPlanType.STARTER;
    const isNearLimit =
      totalLicenses > 0 && availableLicenses / totalLicenses <= NEAR_LIMIT_THRESHOLD;

    return {
      totalLicenses,
      usedLicenses,
      availableLicenses,
      subscriptionPlan: planType,
      minLicensesPerPlan: MIN_LICENSES_PER_PLAN,
      isNearLimit,
    };
  }

  async addLicenses(
    organizationId: string,
    count: number,
    userId: string,
  ): Promise<LicenseSummaryResponseDtoV2> {
    const org = await this.organizationRepository.findById(organizationId);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    const orgData = org as {
      userLimit?: number | null;
      subscriptionPlan?: SubscriptionPlanType;
    };
    const currentLimit = orgData.userLimit ?? 0;
    const planType = orgData.subscriptionPlan ?? SubscriptionPlanType.STARTER;

    const newLimit = currentLimit + count;
    if (newLimit < MIN_LICENSES_PER_PLAN) {
      throw new BadRequestException(
        `Total licenses must be at least ${MIN_LICENSES_PER_PLAN} after this change. Current: ${currentLimit}, adding: ${count}.`,
      );
    }

    await this.billingRepository.closeCurrentSubscriptionAndCreate(
      organizationId,
      newLimit,
      planType,
      userId,
      'add_licenses',
    );

    await this.organizationRepository.update(organizationId, { userLimit: newLimit }, userId);

    // await this.auditLogService.createLog({
    //   organizationId,
    //   userId,
    //   entity: AuditEntity.LICENSE,
    //   action: AuditAction.CREATE,
    //   metadata: { count, previousLimit: currentLimit, newLimit },
    // });

    return this.getLicenseSummary(organizationId);
  }

  /**
   * Create initial subscription history record when organization is created.
   */
  async createInitialSubscriptionRecord(
    organizationId: string,
    planType: SubscriptionPlanType,
    userLimit: number,
    createdBy: string,
  ): Promise<void> {
    const now = new Date();
    await this.billingRepository.createSubscriptionHistory({
      organizationId,
      planType,
      userLimit,
      startDate: now,
      endDate: null,
      changedBy: createdBy,
      changeReason: 'initial',
    });

    // await this.auditLogService.createLog({
    //   organizationId,
    //   userId: createdBy,
    //   entity: AuditEntity.BILLING,
    //   action: AuditAction.CREATE,
    //   metadata: { billingMonth: 'Initial Subscription', amount: 0 },
    //   details: `Initial subscription created. Plan: ${planType}, Licenses: ${userLimit}`,
    // });
  }

  /**
   * Log audit when employee is deleted with retain (no subscription change).
   */
  async logEmployeeDeletedRetain(
    _organizationId: string,
    _userId: string,
    _targetUserId: string,
  ): Promise<void> {
    // await this.auditLogService.createLog({
    //   organizationId,
    //   userId,
    //   entity: AuditEntity.EMPLOYEE,
    //   action: AuditAction.DELETE,
    //   metadata: {
    //     licenseReleased: false,
    //     employeeId: targetUserId,
    //     employeeName: '',
    //   },
    // });
  }

  /**
   * Validate that one purchased seat can be released without going below {@link MIN_LICENSES_PER_PLAN}.
   * Call before deleting the employee when {@code retainLicense} is false.
   */
  async ensureCanReleaseOneLicense(organizationId: string): Promise<void> {
    const org = await this.organizationRepository.findById(organizationId);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }
    const currentLimit = (org as { userLimit?: number | null }).userLimit ?? 0;
    if (currentLimit - 1 < MIN_LICENSES_PER_PLAN) {
      throw new BadRequestException(
        `Cannot release a license: purchased seats would fall below the minimum (${MIN_LICENSES_PER_PLAN}). ` +
          'Keep the license (retain) or adjust purchased licenses another way.',
      );
    }
  }

  /**
   * After an employee is removed without retaining a license: decrement org userLimit,
   * append subscription history, and audit.
   */
  async releaseOneLicenseAfterEmployeeDelete(
    organizationId: string,
    actorUserId: string | null,
    deletedEmployeeId: string,
  ): Promise<void> {
    const org = await this.organizationRepository.findById(organizationId);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }
    const orgData = org as {
      userLimit?: number | null;
      subscriptionPlan?: SubscriptionPlanType;
    };
    const currentLimit = orgData.userLimit ?? 0;
    const newLimit = currentLimit - 1;
    if (newLimit < MIN_LICENSES_PER_PLAN) {
      throw new BadRequestException(
        `Cannot release a license: purchased seats would fall below the minimum (${MIN_LICENSES_PER_PLAN}).`,
      );
    }
    const planType = orgData.subscriptionPlan ?? SubscriptionPlanType.STARTER;

    const changedBy =
      actorUserId?.trim() && /^[0-9a-fA-F]{24}$/.test(actorUserId) ? actorUserId : null;

    await this.billingRepository.closeCurrentSubscriptionAndCreate(
      organizationId,
      newLimit,
      planType,
      changedBy,
      'employee_delete_release_license',
    );

    await this.organizationRepository.update(
      organizationId,
      { userLimit: newLimit },
      changedBy ?? deletedEmployeeId,
    );

    // const auditActor = changedBy ?? deletedEmployeeId;
    // await this.auditLogService.createLog({
    //   organizationId,
    //   userId: auditActor,
    //   entity: AuditEntity.LICENSE,
    //   action: AuditAction.DELETE,
    //   metadata: {
    //     count: 1,
    //     previousLimit: currentLimit,
    //     newLimit,
    //   },
    // });
    // await this.auditLogService.createLog({
    //   organizationId,
    //   userId: auditActor,
    //   entity: AuditEntity.EMPLOYEE,
    //   action: AuditAction.DELETE,
    //   metadata: {
    //     licenseReleased: true,
    //     employeeId: deletedEmployeeId,
    //     employeeName: '',
    //   },
    // });
  }
}
