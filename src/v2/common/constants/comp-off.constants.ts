/**
 * Comp-off V2 Constants
 *
 * Enums and labels for comp-off request status. Used by employee-service v2.
 */

export enum CompOffStatusCodeV2 {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  CANCELLED = 'cancelled',
}

export const CompOffStatusLabelV2: Record<CompOffStatusCodeV2, string> = {
  [CompOffStatusCodeV2.PENDING]: 'Pending',
  [CompOffStatusCodeV2.APPROVED]: 'Approved',
  [CompOffStatusCodeV2.REJECTED]: 'Rejected',
  [CompOffStatusCodeV2.CANCELLED]: 'Cancelled',
};
