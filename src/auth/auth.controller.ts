import {
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
  Get,
} from "@nestjs/common";
import { AuthService } from "./auth.service";
import { LoginDto, RegisterDto } from "../common/dto/auth.dto";
import { LocalAuthGuard } from "./guards/local-auth.guard";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @UseGuards(LocalAuthGuard)
  @Post("login")
  async login(@Request() req) {
    return this.authService.login(req.user);
  }

  @Post("register")
  async register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @UseGuards(JwtAuthGuard)
  @Get("profile")
  getProfile(@Request() req) {
    return req.user;
  }

  @UseGuards(JwtAuthGuard)
  @Post("change-password")
  async changePassword(
    @Request() req,
    @Body() body: { currentPassword: string; newPassword: string },
  ) {
    return this.authService.changePassword(
      req.user.sub,
      body.currentPassword,
      body.newPassword,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post("reset-password")
  async resetPassword(@Request() req, @Body() body: { newPassword: string }) {
    return this.authService.resetPassword(req.user.sub, body.newPassword);
  }

  @UseGuards(JwtAuthGuard)
  @Post("mark-first-login-complete")
  async markFirstLoginComplete(@Request() req) {
    await this.authService.markFirstLoginComplete(req.user.sub);
    return { message: "First login marked as complete" };
  }

  @Get("debug/users")
  async getAllUsers() {
    return await this.authService.getAllUsers();
  }
}
