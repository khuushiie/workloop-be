import { AuditAction } from '../enums/audit-action.enum';
import { AuditEntity } from '../enums/audit-entity.enum';

export interface AuditTemplateConfig {
  label: string;
  detailTemplate?: (metadata: Record<string, unknown>) => string;
}

type AuditTemplateMap = Record<AuditEntity, Record<AuditAction, AuditTemplateConfig>>;

export const AUDIT_ACTION_TEMPLATES: AuditTemplateMap = {
  [AuditEntity.LICENSE]: {
    [AuditAction.CREATE]: {
      label: 'Added Licenses',
      detailTemplate: (m) =>
        `Added ${m.count ?? 0} new licenses. Total licenses increased from ${m.previousLimit ?? 0} to ${m.newLimit ?? 0}`,
    },
    [AuditAction.UPDATE]: {
      label: 'License Update',
      detailTemplate: (m) =>
        m.blocked
          ? `Employee creation attempted with ${m.availableLicenses ?? 0} available licenses - action blocked`
          : `License configuration updated. ${m.summary ?? ''}`.trim(),
    },
    [AuditAction.DELETE]: {
      label: 'License Removed',
      detailTemplate: (m) =>
        `Removed ${m.count ?? 0} licenses. Total licenses decreased from ${m.previousLimit ?? 0} to ${m.newLimit ?? 0}`,
    },
  },

  [AuditEntity.EMPLOYEE]: {
    [AuditAction.CREATE]: {
      label: 'Employee Added',
      detailTemplate: (m) =>
        `Created new employee ${m.employeeId ?? ''} (${m.employeeName ?? 'Unknown'}). License consumed.`.trim(),
    },
    [AuditAction.UPDATE]: {
      label: 'Employee Updated',
      detailTemplate: (m) =>
        `Updated employee ${m.employeeId ?? ''} (${m.employeeName ?? 'Unknown'}). ${m.summary ?? ''}`.trim(),
    },
    [AuditAction.DELETE]: {
      label: 'Employee Deletion',
      detailTemplate: (m) =>
        `Deleted employee ${m.employeeId ?? ''} (${m.employeeName ?? 'Unknown'}) and ${m.licenseReleased ? 'released' : 'retained'} license`,
    },
  },

  [AuditEntity.BILLING]: {
    [AuditAction.CREATE]: {
      label: 'Billing Generated',
      detailTemplate: (m) =>
        `Monthly billing generated for ${m.billingMonth ?? 'N/A'}. Amount: ₹${m.amount ?? 0}`,
    },
    [AuditAction.UPDATE]: {
      label: 'Marked Payment',
      detailTemplate: (m) =>
        `Marked invoice ${m.invoiceId ?? 'N/A'} as paid${m.withProof ? ' with proof uploaded' : ''}`,
    },
    [AuditAction.DELETE]: {
      label: 'Billing Deleted',
      detailTemplate: (m) => `Billing record ${m.invoiceId ?? ''} was deleted`,
    },
  },
};

/**
 * Resolves the human-readable action label for a given entity + action combo.
 */
export function resolveActionLabel(entity: AuditEntity, action: AuditAction): string {
  return AUDIT_ACTION_TEMPLATES[entity]?.[action]?.label ?? `${entity} ${action}`;
}

/**
 * Generates the details string from a template. Falls back to the provided
 * `fallback` string when no template exists for the entity + action combo.
 */
export function resolveDetails(
  entity: AuditEntity,
  action: AuditAction,
  metadata: Record<string, unknown>,
  fallback?: string,
): string {
  const template = AUDIT_ACTION_TEMPLATES[entity]?.[action]?.detailTemplate;
  if (template) return template(metadata);
  return fallback ?? `${entity} ${action.toLowerCase()}d`;
}
