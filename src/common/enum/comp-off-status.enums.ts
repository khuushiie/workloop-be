export enum CompOffStatusCode {
  PENDING = "pending",
  APPROVED = "approved",
  REJECTED = "rejected",
  CANCELLED = "cancelled",
}

export const CompOffStatusLabel: Record<CompOffStatusCode, string> = {
  [CompOffStatusCode.PENDING]: "Pending",
  [CompOffStatusCode.APPROVED]: "Approved",
  [CompOffStatusCode.REJECTED]: "Rejected",
  [CompOffStatusCode.CANCELLED]: "Cancelled",
};
