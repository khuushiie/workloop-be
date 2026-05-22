import {
  BankDetailsDocumentV2,
  EducationDocumentV2,
  EmergencyContactDocumentV2,
  EmploymentInfoDocumentV2,
  PreviousEmploymentDocumentV2,
  UserAddressDocumentV2,
  UserDocumentV2,
  UserProfileDocumentV2,
} from '../schemas';
import {
  AddressDtoV2,
  BankDetailsDtoV2,
  EducationDetailDtoV2,
  EmergencyContactDtoV2,
  PreviousEmploymentDtoV2,
  UserDetailDtoV2,
  UserListItemDtoV2,
  UserResponseDtoV2,
} from '../dto';
import { MasterConfigDocumentV2 } from 'src/v2/master-config';

/**
 * Options for mapping user to response
 */
export interface MapUserOptions {
  profile?: UserProfileDocumentV2 | null;
  employmentInfo?: EmploymentInfoDocumentV2 | null;
  department?: MasterConfigDocumentV2 | null;
  designation?: MasterConfigDocumentV2 | null;
  reportingManagerProfile?: UserProfileDocumentV2 | null;
  functionalManagerProfile?: UserProfileDocumentV2 | null;
}

/**
 * Options for mapping user to list item response
 */
export interface MapUserListItemOptions {
  profile?: UserProfileDocumentV2 | null;
  bankDetails?: BankDetailsDocumentV2 | null;
  employmentInfo?: EmploymentInfoDocumentV2 | null;
  departmentId?: string;
  departmentName?: string;
  designationId?: string;
  designationName?: string;
  employmentTypeId?: string;
  employmentTypeName?: string;
  reportingManagerId?: string;
  reportingManagerName?: string;
  functionalManagerId?: string;
  functionalManagerName?: string;
}

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Resolve user.status to master config ID string (for API).
 * status may be ObjectId (unpopulated) or populated { _id, filterCode, displayName, ... }.
 */
export function getStatusId(user: { status?: unknown }): string | undefined {
  if (!user?.status) return undefined;
  const s = user.status as Record<string, unknown>;
  if (typeof s === 'object' && s != null) {
    const id = s._id ?? (s as { id?: unknown }).id;
    if (id != null) return String(id);
    if (OBJECT_ID_REGEX.test(String(s))) return String(s);
  }
  if (typeof user.status === 'string' && OBJECT_ID_REGEX.test(user.status)) return user.status;
  return undefined;
}

/**
 * Resolve user.status to display string (active | inactive | terminated | trainee | intern).
 * status may be ObjectId (unpopulated) or populated { filterCode, displayName, ... }.
 */
export function getStatusString(user: { status?: unknown }): string {
  if (!user?.status) return 'active';
  const s = user.status as Record<string, unknown>;
  if (typeof s === 'object' && s && typeof s.filterCode === 'string') {
    return String(s.filterCode).toLowerCase();
  }
  if (typeof s === 'object' && s && typeof s.displayName === 'string') {
    return String(s.displayName).toLowerCase().replace(/\s+/g, '_');
  }
  return 'active';
}

/**
 * Resolve a master config ref (ObjectId or populated object) to ID string (for API).
 * Use for employmentType, workMode, or any similar ref.
 */
function getMasterConfigId(value: unknown): string | undefined {
  if (value == null) return undefined;
  const v = value as Record<string, unknown>;
  if (typeof v === 'object' && v != null) {
    const id = v._id ?? (v as { id?: unknown }).id;
    if (id != null) return String(id);
    if (OBJECT_ID_REGEX.test(String(v))) return String(v);
  }
  if (typeof value === 'string' && OBJECT_ID_REGEX.test(value)) return value;
  return undefined;
}

/**
 * Computes fullName from profile data
 */
export function computeFullName(profile?: UserProfileDocumentV2 | null): string {
  if (!profile) return '';
  const firstName = profile.firstName || '';
  const lastName = profile.lastName || '';
  return firstName + (lastName ? ' ' + lastName : '');
}

/**
 * Maps a User document to a UserResponseDto
 * Ensures consistent response format
 * @param user - The user document
 * @param options - Optional parameters including profile data
 */
export function mapUserToResponse(
  user: UserDocumentV2,
  options?: MapUserOptions,
): UserResponseDtoV2 {
  return {
    id: user._id?.toString() ?? user.id?.toString(),
    fullName: computeFullName(options?.profile),
    email: user.email,
    workEmail: user.workEmail,
    role: user.role,
    status: getStatusString(user),
    roleId: user.roleId?.toString(),
    employeeId: options?.profile?.employeeId ?? '',
    department: options?.department?.displayName ?? '',
    designation: options?.designation?.displayName,
    phone: options?.profile?.phone,
    profilePic: options?.profile?.profilePic,
    joinDate:
      options?.employmentInfo?.joinDate instanceof Date
        ? options.employmentInfo.joinDate.toISOString()
        : undefined,
    reportingManagerName: computeFullName(options?.reportingManagerProfile),
    functionalManagerName: computeFullName(options?.functionalManagerProfile),
    reportingManagerId: user.reportingManagerId?.toString(),
    functionalManagerId: user.functionalManagerId?.toString(),
  };
}

/**
 * Maps an array of User documents to UserResponseDtos
 * @param users - Array of user documents
 * @param profileMap - Optional map of userId to profile for fullName lookup
 */
export function mapUsersToResponse(
  users: UserDocumentV2[],
  profileMap?: Map<string, UserProfileDocumentV2>,
): UserResponseDtoV2[] {
  return users.map((user) => {
    const userId = user._id?.toString() ?? user.id?.toString();
    const profile = profileMap?.get(userId);
    return mapUserToResponse(user, { profile });
  });
}

/**
 * Maps bank details document to DTO
 */
function mapBankDetails(bankDetails?: BankDetailsDocumentV2 | null): BankDetailsDtoV2 | undefined {
  if (!bankDetails) return undefined;
  return {
    accountHolderName: bankDetails.accountHolderName,
    accountNumber: bankDetails.accountNumber,
    ifscCode: bankDetails.ifscCode,
    bankName: bankDetails.bankName,
    branchName: bankDetails.branchName,
  };
}

/**
 * Maps a User document to UserListItemDtoV2 with all related data
 * @param user - The user document
 * @param options - Related data options
 */
export function mapUserToListItem(
  user: UserDocumentV2,
  options: MapUserListItemOptions,
): UserListItemDtoV2 {
  const joiningDate = options.employmentInfo?.joinDate;
  const bankDetails = mapBankDetails(options.bankDetails);
  const organizationId = (user as { organizationId?: unknown }).organizationId;
  const organizationIdStr =
    organizationId != null
      ? typeof organizationId === 'string'
        ? organizationId
        : String(organizationId)
      : null;

  return {
    id: user._id?.toString() ?? user.id?.toString() ?? '',
    organizationId: organizationIdStr,
    fullName: computeFullName(options.profile) || '',
    employeeId: options.profile?.employeeId ?? '',
    email: user.email,
    workEmail: user.workEmail ?? '',
    department: options.departmentId ?? '',
    departmentName: options.departmentName ?? '',
    designation: options.designationId ?? '',
    designationName: options.designationName ?? '',
    employmentType: options.employmentTypeId ?? '',
    employmentTypeName: options.employmentTypeName ?? '',
    joiningDate: joiningDate instanceof Date ? joiningDate.toISOString().split('T')[0] : undefined,
    aadhaarNumber: options.profile?.Aadhaar,
    panNumber: options.profile?.PAN,
    bankName: options.bankDetails?.bankName,
    bankDetails,
    reportingManagerId: options.reportingManagerId,
    reportingManagerName: options.reportingManagerName,
    functionalManagerId: options.functionalManagerId,
    functionalManagerName: options.functionalManagerName,
    status: getStatusString(user),
  };
}

/**
 * Data maps for bulk user list mapping
 */
export interface UserListDataMaps {
  profiles: Map<string, UserProfileDocumentV2>;
  bankDetails: Map<string, BankDetailsDocumentV2>;
  employmentInfos: Map<string, EmploymentInfoDocumentV2>;
  managerNames: Map<string, string>;
  departmentNames: Map<string, string>;
  designationNames: Map<string, string>;
  employmentTypeNames: Map<string, string>;
}

/**
 * Maps an array of User documents to UserListItemDtoV2
 * @param users - Array of user documents
 * @param dataMaps - Maps containing related data
 */
export function mapUsersToListItems(
  users: UserDocumentV2[],
  dataMaps: UserListDataMaps,
): UserListItemDtoV2[] {
  return users.map((user) => {
    const userId = user._id?.toString() ?? user.id?.toString();
    const departmentId = user.department?.toString();
    const designationId = user.designation?.toString();
    const reportingManagerId = user.reportingManagerId?.toString();
    const functionalManagerId = user.functionalManagerId?.toString();

    const empInfo = dataMaps.employmentInfos.get(userId);
    const employmentTypeId = getMasterConfigId(empInfo?.employmentType);

    return mapUserToListItem(user, {
      profile: dataMaps.profiles.get(userId),
      bankDetails: dataMaps.bankDetails.get(userId),
      employmentInfo: empInfo,
      departmentId,
      departmentName: departmentId ? dataMaps.departmentNames.get(departmentId) : undefined,
      designationId,
      designationName: designationId ? dataMaps.designationNames.get(designationId) : undefined,
      employmentTypeId,
      employmentTypeName: employmentTypeId
        ? dataMaps.employmentTypeNames.get(employmentTypeId)
        : undefined,
      reportingManagerId,
      reportingManagerName: reportingManagerId
        ? dataMaps.managerNames.get(reportingManagerId)
        : undefined,
      functionalManagerId,
      functionalManagerName: functionalManagerId
        ? dataMaps.managerNames.get(functionalManagerId)
        : undefined,
    });
  });
}

/**
 * Options for mapping user to detailed response
 */
export interface MapUserDetailOptions {
  profile?: UserProfileDocumentV2 | null;
  address?: UserAddressDocumentV2 | null;
  permanentAddress?: UserAddressDocumentV2 | null;
  emergencyContact?: EmergencyContactDocumentV2 | null;
  bankDetails?: BankDetailsDocumentV2 | null;
  employmentInfo?: EmploymentInfoDocumentV2 | null;
  educations?: EducationDocumentV2[];
  previousEmployments?: PreviousEmploymentDocumentV2[];
  departmentName?: string;
  designationName?: string;
  reportingManagerName?: string;
  functionalManagerName?: string;
  relationshipName?: string;
  statusName?: string;
  genderName?: string;
  employmentTypeName?: string;
  workModeName?: string;
  organizationName?: string | null;
  roleName?: string | null;
}

/**
 * Helper to format date as YYYY-MM-DD string
 */
function formatDate(date?: Date | string | null): string | undefined {
  if (!date) return undefined;
  if (date instanceof Date) {
    return date.toISOString().split('T')[0];
  }
  // If it's already a string, return as is
  return typeof date === 'string' ? date : undefined;
}

/**
 * Maps address document to DTO
 */
function mapAddress(address?: UserAddressDocumentV2 | null): AddressDtoV2 | undefined {
  if (!address) return undefined;
  return {
    street: address.street,
    city: address.city,
    state: address.state,
    zipCode: address.zipCode,
    country: address.country,
  };
}

/**
 * Maps emergency contact document to DTO
 */
function mapEmergencyContact(
  contact?: EmergencyContactDocumentV2 | null,
  relationshipName?: string,
): EmergencyContactDtoV2 | undefined {
  if (!contact) return undefined;
  return {
    name: contact.name,
    relationshipId: contact.relationshipId?.toString(),
    relationshipName: relationshipName ?? undefined,
    phone: contact.phone,
  };
}

/**
 * Maps education documents to DTOs
 */
function mapEducations(educations?: EducationDocumentV2[]): EducationDetailDtoV2[] | undefined {
  if (!educations || educations.length === 0) return undefined;
  return educations.map((edu) => ({
    institutionName: edu.institutionName,
    discipline: edu.discipline,
    startDate: formatDate(edu.startDate),
    endDate: formatDate(edu.endDate),
    grade: edu.grade,
    percentage: edu.percentage,
    explainBreaks: edu.explainBreaks,
  }));
}

/**
 * Maps previous employment documents to DTOs
 */
function mapPreviousEmployments(
  employments?: PreviousEmploymentDocumentV2[],
): PreviousEmploymentDtoV2[] | undefined {
  if (!employments || employments.length === 0) return undefined;
  return employments.map((emp) => ({
    employerName: emp.employerName,
    designation: emp.designation,
    startDate: formatDate(emp.startDate),
    endDate: formatDate(emp.endDate),
    annualCTC: emp.annualCTC,
    breakReason: emp.reasonForLeaving,
  }));
}

/**
 * Maps a User document to UserDetailDtoV2 with all related data
 * @param user - The user document
 * @param options - Related data options
 */
export function mapUserToDetail(
  user: UserDocumentV2,
  options: MapUserDetailOptions,
): UserDetailDtoV2 {
  const {
    profile,
    address,
    permanentAddress,
    emergencyContact,
    bankDetails,
    employmentInfo,
    educations,
    previousEmployments,
    departmentName,
    designationName,
    reportingManagerName,
    functionalManagerName,
    relationshipName,
    statusName,
    genderName,
    employmentTypeName,
    workModeName,
    organizationName,
    roleName,
  } = options;

  const organizationId = (user as { organizationId?: unknown }).organizationId;
  const organizationIdStr =
    organizationId != null
      ? typeof organizationId === 'string'
        ? organizationId
        : String(organizationId)
      : null;

  return {
    id: user._id?.toString() ?? user.id?.toString(),
    organizationId: organizationIdStr ?? null,
    organizationName: organizationName ?? null,

    // User basic info
    email: user.email,
    workEmail: user.workEmail,
    role: user.role,
    roleId: user.roleId?.toString(),
    roleName: roleName ?? null,
    status: getStatusId(user),
    statusName: statusName ?? getStatusString(user),

    // Profile info
    employeeId: profile?.employeeId,
    firstName: profile?.firstName,
    lastName: profile?.lastName,
    phone: profile?.phone,
    gender: getMasterConfigId(profile?.gender),
    genderName: genderName ?? undefined,
    bloodGroup: profile?.bloodGroup,
    uanNumber: profile?.UAN,
    aadharCardNo: profile?.Aadhaar,
    panCardNo: profile?.PAN,
    dob: formatDate(profile?.dob),
    profilePic: profile?.profilePic,
    motherName: profile?.motherName,
    fatherName: profile?.fatherName,

    // Department and Designation (IDs + names)
    department: user.department?.toString(),
    departmentName,
    designation: user.designation?.toString(),
    designationName,
    reportingManagerId: user.reportingManagerId?.toString(),
    reportingManagerName,
    functionalManagerId: user.functionalManagerId?.toString(),
    functionalManagerName,

    // Employment info (IDs + names; never send populated object)
    joinDate: formatDate(employmentInfo?.joinDate),
    employmentType: getMasterConfigId(employmentInfo?.employmentType),
    employmentTypeName: employmentTypeName ?? undefined,
    workLocation: employmentInfo?.workLocation,
    workMode: getMasterConfigId(employmentInfo?.workMode),
    workModeName: workModeName ?? undefined,

    // Related data
    address: mapAddress(address),
    permanentAddress: mapAddress(permanentAddress),
    emergencyContact: mapEmergencyContact(emergencyContact, relationshipName),
    bankDetails: mapBankDetails(bankDetails),
    educationDetails: mapEducations(educations),
    previousEmployments: mapPreviousEmployments(previousEmployments),
  };
}
