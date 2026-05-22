/**
 * V2 User DTOs - Index Export
 */

// User DTOs (CreateUserDtoV2 with transaction support)
export * from './create-complete-user.dto.v2';

// User Response DTOs
export * from './user';

// User Query DTO
export * from './user-query.dto.v2';

// UserProfile DTOs
export * from './user-profile';

// Address DTOs
export * from './address.dto.v2';

// Emergency Contact DTOs
export * from './emergency-contact.dto.v2';

// Bank Details DTOs
export * from './bank-details.dto.v2';

// Employment Info DTOs (includes MasterConfigPopulatedDtoV2)
export * from './employment-info.dto.v2';

// Salary Structure DTOs
export * from './salary-structure.dto.v2';

// Education DTOs
export * from './education.dto.v2';

// Previous Employment DTOs
export * from './previous-employment.dto.v2';

// Composite Response DTOs
export * from './composite-response.dto.v2';

// Emp stats (counts only)
export * from './emp-stats.dto.v2';

// User stats (dashboard: total, active, departments, new by join date)
export * from './user-stats.dto.v2';

// Dashboard stats (active employees, pending leave, pending timesheet counts)
export * from './dashboard-stats.dto.v2';

// Dashboard query (organizationId filter for multitenant)
export * from './dashboard-query.dto.v2';

// User (me) dashboard stats (leave balance, timesheet hours, leave approved, pending timesheets)
export * from './user-dashboard-stats.dto.v2';
export * from './active-user-status.dto.v2';
export * from './celebrations-query.dto.v2';
export * from './celebrations-response.dto.v2';
export * from './send-wish.dto.v2';
