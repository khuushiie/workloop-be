import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthRepositoryV2 } from './auth.repository.v2';
import {
  computeFullName,
  UserDocumentV2,
  UserResponseDtoV2,
  UserRole,
  UsersRepositoryV2,
  UserStatus,
} from '../users';
import { MasterConfigServiceV2 } from '../master-config/master-config.service.v2';
import { FilesServiceV2 } from '../files/files.service.v2';
import {
  ChangePasswordDtoV2,
  LoginDtoV2,
  LoginResponseDtoV2,
  MessageResponseDtoV2,
  ResetPasswordDtoV2,
} from './dto/auth.dto.v2';
import { TemplateMailerServiceV2 } from '../email';
import {
  OrganizationLeanV2,
  OrganizationRepositoryV2,
} from '../organization/organization.repository.v2';
import { Cache } from 'cache-manager';
import { CACHE_MANAGER } from '@nestjs/cache-manager';

/**
 * V2 Auth Service
 * Contains small, composable functions for authentication operations
 * Each function does one thing well and can be reused across different endpoints
 */
@Injectable()
export class AuthServiceV2 {
  private readonly logger = new Logger(AuthServiceV2.name);

  constructor(
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly authRepository: AuthRepositoryV2,
    private readonly jwtService: JwtService,
    private readonly usersRepository: UsersRepositoryV2,
    private readonly masterConfigService: MasterConfigServiceV2,
    private readonly filesService: FilesServiceV2,
    private readonly templateMailerService: TemplateMailerServiceV2,
    private readonly organizationRepository: OrganizationRepositoryV2,
  ) {}

  // ============================================
  // PASSWORD OPERATIONS
  // ============================================

  /**
   * Compare plain text password with hashed password
   * @param plainPassword - Plain text password
   * @param hashedPassword - Hashed password from database
   * @returns True if passwords match
   */
  async comparePasswords(plainPassword: string, hashedPassword: string): Promise<boolean> {
    if (!plainPassword || !hashedPassword) {
      return false;
    }
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  /**
   * Validate password strength
   * @param password - Password to validate
   * @returns True if password meets requirements
   */
  validatePasswordStrength(password: string): boolean {
    if (!password || password.length < 8) {
      return false;
    }
    // Check for at least one uppercase letter
    const hasUpperCase = /[A-Z]/.test(password);
    // Check for at least one lowercase letter
    const hasLowerCase = /[a-z]/.test(password);
    // Check for at least one number
    const hasNumber = /[0-9]/.test(password);
    // Check for at least one special character
    const hasSpecialChar = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password);

    return hasUpperCase && hasLowerCase && hasNumber && hasSpecialChar;
  }

  // ============================================
  // TOKEN OPERATIONS
  // ============================================

  /**
   * Generate JWT access token for user
   * @param user - User document
   * @returns JWT access token
   */
  generateAccessToken(user: UserDocumentV2 & { _id: string }): string {
    const payload = {
      sub: user._id,
      workEmail: user.workEmail,
      role: user.role,
    };
    return this.jwtService.sign(payload);
  }

  /**
   * Verify and decode JWT token
   * @param token - JWT token to verify
   * @returns Decoded token payload or null if invalid
   */
  verifyToken(token: string): Record<string, unknown> | null {
    try {
      return this.jwtService.verify(token) as Record<string, unknown>;
    } catch (error) {
      return null;
    }
  }

  // ============================================
  // USER VALIDATION OPERATIONS
  // ============================================

  /**
   * Validate user credentials (workEmail + password)
   * @param workEmail - Work email address
   * @param password - Plain text password
   * @returns User document if valid, null otherwise
   */
  async validateUserCredentials(
    workEmail: string,
    password: string,
  ): Promise<UserDocumentV2 | null> {
    if (!workEmail || !password) {
      return null;
    }

    // Find user by workEmail
    const user = await this.authRepository.findByWorkEmail(workEmail);
    if (!user) {
      return null;
    }

    if (!user.isFirstLogin && !this.validatePasswordStrength(password)) {
      throw new BadRequestException(
        'Password must be at least 8 characters with one uppercase letter and one special character.',
      );
    }

    // Compare passwords
    const isPasswordValid = await this.comparePasswords(password, user.password);
    if (!isPasswordValid) {
      return null;
    }

    return user;
  }

  /**
   * Resolve user status to filterCode from master config (employment_status).
   * user.status is an ObjectId ref; we fetch the config and return its filterCode (e.g. active, inactive, terminated).
   */
  private async getStatusFilterCode(user: UserDocumentV2): Promise<string | null> {
    if (!user?.status) return null;
    const config = await this.masterConfigService.findById(user.status);
    const code = (config as { filterCode?: string })?.filterCode;
    return code ? String(code).trim().toLowerCase() : null;
  }

  /**
   * Check if user account is active (status = employment_status filterCode 'active')
   * @param user - User document (status is ObjectId ref to master config)
   * @returns True if account is active
   */
  async isUserActive(user: UserDocumentV2): Promise<boolean> {
    const code = await this.getStatusFilterCode(user);
    return code === UserStatus.ACTIVE;
  }

  /**
   * Check if user account is locked (inactive, terminated, etc.)
   * @param user - User document (status is ObjectId ref to master config)
   * @returns True if account is locked
   */
  async isUserLocked(user: UserDocumentV2): Promise<boolean> {
    const code = await this.getStatusFilterCode(user);
    return code === UserStatus.INACTIVE || code === UserStatus.TERMINATED;
  }

  // ============================================
  // USER RESPONSE FORMATTING
  // ============================================

  /**
   * Format user document to response DTO
   * @param user - User document
   * @returns Formatted user response
   */
  async formatUserResponse(user: UserDocumentV2): Promise<UserResponseDtoV2> {
    if (!user) {
      throw new BadRequestException('User is required');
    }

    const userId = user._id as string;

    // Fetch profile, employment info, department, designation, and manager profiles in parallel
    const [
      profile,
      employmentInfo,
      departmentConfig,
      designationConfig,
      reportingManagerProfile,
      functionalManagerProfile,
    ] = await Promise.all([
      this.usersRepository.findProfileByUserId(userId),
      this.usersRepository.findEmploymentInfoByUserId(userId),
      user.department ? this.masterConfigService.findById(user.department) : Promise.resolve(null),
      user.designation
        ? this.masterConfigService.findById(user.designation)
        : Promise.resolve(null),
      user.reportingManagerId
        ? this.usersRepository.findProfileByUserId(user.reportingManagerId)
        : Promise.resolve(null),
      user.functionalManagerId
        ? this.usersRepository.findProfileByUserId(user.functionalManagerId)
        : Promise.resolve(null),
    ]);

    const joinDate =
      employmentInfo?.joinDate instanceof Date ? employmentInfo.joinDate.toISOString() : undefined;

    const statusCode = await this.getStatusFilterCode(user);
    const profilePicSigned =
      (await this.filesService.getSignedUrlForProfileUrl(profile?.profilePic)) ??
      profile?.profilePic;
    return {
      id: userId,
      fullName: computeFullName(profile),
      email: user.email,
      workEmail: user.workEmail,
      role: user.role,
      status: statusCode ?? UserStatus.ACTIVE,
      roleId: user.roleId?.toString(),
      isFirstLogin: user.isFirstLogin,
      employeeId: profile?.employeeId ?? '',
      department: departmentConfig?.displayName ?? '',
      designation: designationConfig?.displayName,
      phone: profile?.phone,
      profilePic: profilePicSigned,
      joinDate,
      reportingManagerId: user.reportingManagerId?.toString(),
      reportingManagerName: computeFullName(reportingManagerProfile),
      functionalManagerId: user.functionalManagerId?.toString(),
      functionalManagerName: computeFullName(functionalManagerProfile),
      organizationId: user.organizationId?.toString() ?? null,
    };
  }

  /**
   * Format login response with token and user data
   * @param user - User document
   * @param accessToken - Access token
   * @param orgDoc - Optional org lean document (for non-SuperAdmin users) to include settings
   * @returns Formatted login response
   */
  async formatLoginResponse(
    user: UserDocumentV2,
    accessToken: string,
    orgDoc?: OrganizationLeanV2 | null,
  ): Promise<LoginResponseDtoV2> {
    const response: LoginResponseDtoV2 = {
      access_token: accessToken,
      user: await this.formatUserResponse(user),
    };

    if (orgDoc) {
      response.organizationSettings = {
        weekOffConfig: orgDoc.weekOffConfig ?? null,
      };
    }

    return response;
  }

  // ============================================
  // MAIN AUTH OPERATIONS (Composed from above)
  // ============================================

  /**
   * Handle user login
   * @param loginDto - Login credentials (workEmail, password, orgCode). Only users of the given org can log in. SuperAdmin can log in without orgCode.
   * @returns Login response with token and user
   */
  async login(loginDto: LoginDtoV2): Promise<LoginResponseDtoV2> {
    const user = await this.validateUserCredentials(loginDto.workEmail, loginDto.password);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    let orgDoc: OrganizationLeanV2 | null = null;
    const isSuperAdmin = user.role === UserRole.SUPER_ADMIN;
    if (!isSuperAdmin) {
      const orgCodeTrimmed = loginDto.orgCode?.trim();
      if (!orgCodeTrimmed) {
        throw new BadRequestException('Organization code is required');
      }

      const org = await this.organizationRepository.findByCode(orgCodeTrimmed);
      if (!org) {
        throw new UnauthorizedException('Invalid credentials');
      }
      orgDoc = org;
      const orgIdStr = org._id.toString();
      const userOrgIdStr = user.organizationId?.toString?.() ?? null;
      if (userOrgIdStr !== orgIdStr) {
        throw new UnauthorizedException('Invalid credentials');
      }
    }

    if (!(await this.isUserActive(user))) {
      throw new UnauthorizedException('Account is not active');
    }

    if (await this.isUserLocked(user)) {
      throw new UnauthorizedException('Account is locked');
    }

    if (user.organizationId && !isSuperAdmin) {
      const orgActive = await this.organizationRepository.isOrgActive(user.organizationId);
      if (!orgActive) {
        throw new UnauthorizedException(
          'Your organization has been deactivated. Please contact support.',
        );
      }
    }

    const accessToken = this.generateAccessToken(user as UserDocumentV2 & { _id: string });

    if (accessToken) {
      return this.formatLoginResponse(user, accessToken, orgDoc);
    } else {
      throw new UnauthorizedException('Failed to generate access token');
    }
  }

  /**
   * Handle password change
   * @param userId - User ID
   * @param changePasswordDto - Password change data
   * @returns Success message
   */
  async changePassword(
    userId: string,
    changePasswordDto: ChangePasswordDtoV2,
  ): Promise<{ message: string }> {
    // 1. Find user by ID with password
    const user = await this.authRepository.findByIdWithPassword(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // 2. Verify current password
    const isCurrentPasswordValid = await this.comparePasswords(
      changePasswordDto.currentPassword,
      user.password,
    );
    if (!isCurrentPasswordValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    // 3. Validate new password strength
    if (!this.validatePasswordStrength(changePasswordDto.newPassword)) {
      throw new BadRequestException(
        'New password must be at least 8 characters long and contain uppercase, lowercase, number, and special character',
      );
    }

    // 4. Update password via repository (schema pre-save hook handles hashing)
    const updated = await this.authRepository.updatePassword(userId, changePasswordDto.newPassword);
    if (!updated) {
      throw new BadRequestException('Failed to update password');
    }

    return { message: 'Password changed successfully' };
  }

  /**
   * Handle password reset (admin or forgot password flow)
   * @param userId - User ID
   * @param resetPasswordDto - Reset password data
   * @returns Success message
   */
  async resetPassword(
    userId: string,
    resetPasswordDto: ResetPasswordDtoV2,
  ): Promise<{ message: string }> {
    // 1. Find user by ID
    const user = await this.authRepository.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // 2. Validate new password strength
    if (!this.validatePasswordStrength(resetPasswordDto.newPassword)) {
      throw new BadRequestException(
        'New password must be at least 8 characters long and contain uppercase, lowercase, number, and special character',
      );
    }

    // 3. Update password via repository
    const updated = await this.authRepository.updatePassword(userId, resetPasswordDto.newPassword);
    if (!updated) {
      throw new BadRequestException('Failed to reset password');
    }

    return { message: 'Password reset successfully' };
  }

  async resetNewPassword(
    workEmail: string,
    otp: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const user = await this.authRepository.findByWorkEmail(workEmail);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const cacheKey = `otp:reset:${workEmail}`;

    const storedOtp = await this.cacheManager.get<string>(cacheKey);

    if (!storedOtp) {
      this.logger.warn(`Verification failed: OTP expired or not found for ${workEmail}`);
      throw new BadRequestException('The verification code has expired or is invalid.');
    }

    if (storedOtp !== otp) {
      this.logger.warn(`Verification failed: Invalid OTP entered for ${workEmail}`);
      throw new BadRequestException('The verification code is incorrect.');
    }

    if (!this.validatePasswordStrength(newPassword)) {
      throw new BadRequestException(
        'New password must be at least 8 characters long and contain uppercase, lowercase, number, and special character',
      );
    }

    const updated = await this.authRepository.updatePassword(user.id, newPassword);
    if (!updated) {
      throw new BadRequestException('Failed to reset password');
    }

    await this.cacheManager.del(cacheKey);

    return { message: 'Password reset successfully' };
  }

  async forgotPassword(workEmail: string, orgCode: string): Promise<MessageResponseDtoV2> {
    const orgCodeTrimmed = orgCode?.trim();
    if (!orgCodeTrimmed) {
      throw new BadRequestException('Organization code is required');
    }

    const user = await this.authRepository.findByWorkEmail(workEmail);

    if (!user) {
      this.logger.warn(`Forgot password attempted for non-existent email: ${workEmail}`);
      throw new BadRequestException('User not found');
    }

    const isSuperAdmin = user.role === UserRole.SUPER_ADMIN;
    if (!isSuperAdmin) {
      const org = await this.organizationRepository.findByCode(orgCodeTrimmed);
      if (!org) {
        this.logger.warn(`Forgot password: org not found for code: ${orgCodeTrimmed}`);
        throw new BadRequestException('User not found');
      }
      const orgIdStr = (org._id as { toString(): string }).toString();
      const userOrgIdStr = user.organizationId?.toString?.() ?? null;
      if (userOrgIdStr !== orgIdStr) {
        this.logger.warn(
          `Forgot password: user ${workEmail} does not belong to org ${orgCodeTrimmed}`,
        );
        throw new BadRequestException('User not found');
      }
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    const cacheKey = `otp:reset:${workEmail}`;
    try {
      await this.cacheManager.set(cacheKey, otp, 600000);
    } catch (err) {
      this.logger.error('Failed to save OTP to Redis', err);
      throw new InternalServerErrorException('Could not process request at this time');
    }

    await this.templateMailerService.sendResetPasswordOTPEmail(workEmail, otp);

    return { message: 'A reset code has been sent.' };
  }

  async verifyOtp(workEmail: string, otp: string): Promise<{ message: string; data: string }> {
    const cacheKey = `otp:reset:${workEmail}`;

    const storedOtp = await this.cacheManager.get<string>(cacheKey);

    if (!storedOtp) {
      this.logger.warn(`Verification failed: OTP expired or not found for ${workEmail}`);
      throw new BadRequestException('The verification code has expired or is invalid.');
    }

    if (storedOtp !== otp) {
      this.logger.warn(`Verification failed: Invalid OTP entered for ${workEmail}`);
      throw new BadRequestException('The verification code is incorrect.');
    }

    this.logger.log(`OTP successfully verified for ${workEmail}`);

    return {
      data: otp,
      message: 'OTP verified successfully. You may now reset your password.',
    };
  }

  /**
   * Mark first login as complete
   * @param userId - User ID
   */
  async markFirstLoginComplete(userId: string): Promise<void> {
    const updated = await this.authRepository.markFirstLoginComplete(userId);
    if (!updated) {
      throw new BadRequestException('Failed to mark first login as complete');
    }
  }
}
