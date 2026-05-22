export enum SubscriptionPlanType {
  STARTER = 'STARTER',
  GROWTH = 'GROWTH',
  ENTERPRISE = 'ENTERPRISE',
}

/** Minimum purchased licenses per organization; cannot be reduced below this. */
export const MIN_LICENSES_PER_PLAN = 20;

export interface SubscriptionPlanConfig {
  costPerDeveloperPerMonth: number;
}

export const SUBSCRIPTION_PLAN_CONFIG: Record<SubscriptionPlanType, SubscriptionPlanConfig> = {
  [SubscriptionPlanType.STARTER]: {
    costPerDeveloperPerMonth: 100,
  },
  [SubscriptionPlanType.GROWTH]: {
    costPerDeveloperPerMonth: 250,
  },
  [SubscriptionPlanType.ENTERPRISE]: {
    costPerDeveloperPerMonth: 400,
  },
};
