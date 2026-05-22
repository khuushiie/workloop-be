import { Body, Controller, HttpCode, HttpStatus, Post, Request, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthServiceV2 } from './auth.service.v2';
import {
  BadRequestResponseDtoV2,
  ChangePasswordDtoV2,
  LoginDtoV2,
  LoginResponseDtoV2,
  MessageResponseDtoV2,
  ResetNewPasswordDtoV2,
  ResetPasswordDtoV2,
  UnauthorizedResponseDtoV2,
} from './dto/auth.dto.v2';
import { JwtAuthGuardV2 } from '../common';
import { IAuthenticatedRequest } from '../common/interfaces';

/**
 * V2 Auth Controller
 * Handles authentication endpoints with Swagger documentation
 * All endpoints are prefixed with /api/v2/auth
 *
 * Note: User registration is handled by UsersController (POST /api/v2/users)
 */
@ApiTags('Auth V2')
@Controller('v2/auth')
export class AuthControllerV2 {
  constructor(private readonly authService: AuthServiceV2) {}

  // ============================================
  // AUTHENTICATION ENDPOINTS
  // ============================================

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'User login',
    description:
      'Authenticate with work email, password, and organization name. Only users belonging to the given organization can log in. Returns JWT token and user info.',
  })
  @ApiBody({ type: LoginDtoV2 })
  @ApiResponse({
    status: 200,
    description: 'Login successful',
    type: LoginResponseDtoV2,
  })
  @ApiUnauthorizedResponse({
    description: 'Invalid credentials',
    type: UnauthorizedResponseDtoV2,
  })
  @ApiBadRequestResponse({
    description: 'Validation error',
    type: BadRequestResponseDtoV2,
  })
  async login(@Body() loginDto: LoginDtoV2): Promise<LoginResponseDtoV2> {
    return this.authService.login(loginDto);
  }

  // ============================================
  // PASSWORD MANAGEMENT ENDPOINTS
  // ============================================

  @Post('change-password')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Change password',
    description: 'Change the current user password. Requires current password verification.',
  })
  @ApiBody({ type: ChangePasswordDtoV2 })
  @ApiResponse({
    status: 200,
    description: 'Password changed successfully',
    type: MessageResponseDtoV2,
  })
  @ApiUnauthorizedResponse({
    description: 'Current password is incorrect',
    type: UnauthorizedResponseDtoV2,
  })
  @ApiBadRequestResponse({
    description: 'Validation error',
    type: BadRequestResponseDtoV2,
  })
  async changePassword(
    @Request() req: IAuthenticatedRequest,
    @Body() changePasswordDto: ChangePasswordDtoV2,
  ): Promise<MessageResponseDtoV2> {
    return this.authService.changePassword(req.user.sub, changePasswordDto);
  }

  @Post('reset-password')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reset password',
    description: 'Reset user password (for admin or forgot password flow).',
  })
  @ApiBody({ type: ResetPasswordDtoV2 })
  @ApiResponse({
    status: 200,
    description: 'Password reset successfully',
    type: MessageResponseDtoV2,
  })
  @ApiUnauthorizedResponse({
    description: 'Not authenticated',
    type: UnauthorizedResponseDtoV2,
  })
  @ApiBadRequestResponse({
    description: 'Validation error',
    type: BadRequestResponseDtoV2,
  })
  async resetPassword(
    @Request() req: IAuthenticatedRequest,
    @Body() resetPasswordDto: ResetPasswordDtoV2,
  ): Promise<MessageResponseDtoV2> {
    return this.authService.resetPassword(req.user.sub, resetPasswordDto);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Forgot password',
    description:
      "Sends a reset OTP to the user's work email if they exist and belong to the given organization.",
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        workEmail: { type: 'string', example: 'user@company.com' },
        orgCode: { type: 'string', example: 'ACME' },
      },
      required: ['workEmail', 'orgCode'],
    },
  })
  @ApiResponse({
    status: 200,
    description: 'If the user exists and belongs to the org, an OTP has been sent.',
    type: MessageResponseDtoV2,
  })
  @ApiBadRequestResponse({
    description: 'User not found or organization code required',
    type: BadRequestResponseDtoV2,
  })
  async forgotPassword(
    @Body('workEmail') workEmail: string,
    @Body('orgCode') orgCode: string,
  ): Promise<MessageResponseDtoV2> {
    return this.authService.forgotPassword(workEmail, orgCode);
  }

  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify Reset OTP',
    description: 'Verifies the 6-digit code sent to the user email.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        workEmail: { type: 'string', example: 'user@company.com' },
        otp: { type: 'string', example: '123456' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'OTP verified successfully.',
    type: MessageResponseDtoV2,
  })
  async verifyOtp(
    @Body('workEmail') workEmail: string,
    @Body('otp') otp: string,
  ): Promise<MessageResponseDtoV2> {
    return this.authService.verifyOtp(workEmail, otp);
  }

  @Post('reset-new-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reset new password',
    description: 'Resets the password using an OTP sent to the work email (public flow).',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        workEmail: { type: 'string', example: 'user@company.com' },
        otp: { type: 'string', example: '123456' },
        newPassword: { type: 'string', example: 'NewStrongPassword123!' },
      },
      required: ['workEmail', 'otp', 'newPassword'],
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Password has been reset successfully.',
    type: MessageResponseDtoV2,
  })
  @ApiBadRequestResponse({
    description: 'Invalid OTP or validation error',
    type: BadRequestResponseDtoV2,
  })
  async resetNewPassword(@Body() body: ResetNewPasswordDtoV2): Promise<MessageResponseDtoV2> {
    const { workEmail, otp, newPassword } = body;
    return this.authService.resetNewPassword(workEmail, otp, newPassword);
  }

  // ============================================
  // FIRST LOGIN ENDPOINTS
  // ============================================

  @Post('mark-first-login')
  @UseGuards(JwtAuthGuardV2)
  @ApiBearerAuth('access-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mark first login as complete',
    description: 'Mark the first login flag as complete for the current user.',
  })
  @ApiResponse({
    status: 200,
    description: 'First login marked as complete',
    type: MessageResponseDtoV2,
  })
  @ApiUnauthorizedResponse({
    description: 'Not authenticated',
    type: UnauthorizedResponseDtoV2,
  })
  async markFirstLoginComplete(
    @Request() req: IAuthenticatedRequest,
  ): Promise<MessageResponseDtoV2> {
    await this.authService.markFirstLoginComplete(req.user.sub);
    return { message: 'First login marked as complete' };
  }
}
