/**
 * V2 User Schemas - Index Export
 */

// User - Core authentication and role data
export * from './user.schema.v2';

// UserProfile - Personal information
export * from './user-profile.schema.v2';

// UserAddress - Address information
export * from './user-address.schema.v2';

// EmergencyContact - Emergency contact info
export * from './emergency-contact.schema.v2';

// BankDetails - Bank account details
export * from './bank-details.schema.v2';

// EmploymentInfo - Employment details (references MasterConfig for employmentType & workMode)
export * from './employment-info.schema.v2';

// SalaryStructure - Salary and compensation
export * from './salary-structure.schema.v2';

// Education - Education history
export * from './education.schema.v2';

// PreviousEmployment - Previous work history
export * from './previous-employment.schema.v2';
