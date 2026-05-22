import {
  Injectable,
  UnauthorizedException,
  ConflictException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import * as bcrypt from "bcryptjs";
import { User, UserDocument } from "../users/schemas/user.schema";
import { LoginDto, RegisterDto } from "../common/dto/auth.dto";
import { IUserResponse, RoleValue } from "../common/interfaces/user.interface";
import { UserRole } from "../common/enum/user-role.enum";

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private jwtService: JwtService,
  ) {}

  async validateUser(username: string, password: string): Promise<any> {
    try {
      const normalizedUsername = username?.trim();
      // Find user by username or email
      const user = await this.userModel
        .findOne({
          $or: [
            { username: normalizedUsername },
            { workEmail: normalizedUsername },
            { email: normalizedUsername },
          ],
        })
        .exec();

      if (!user) {
        return null;
      }

      if (user.status === 'terminated' || user.status === 'inactive') {
        return null; 
      }

      // Check if password matches
      const isPasswordValid = await bcrypt.compare(password, user.password);

      if (!isPasswordValid) {
        return null;
      }

      await this.ensureRoleConsistency(user);
      return user;
    } catch (error) {
      console.error("Database error during user validation:", error);
      return null;
    }
  }

  private readonly validRoles: RoleValue[] = [
    "Admin",
    "HR",
    "Employee",
    "Manager",
  ];

  private normalizeRole(role: string | undefined): RoleValue {
    if (!role) return "Employee";
    if (this.validRoles.includes(role as RoleValue)) {
      return role as RoleValue;
    }
    switch (role) {
      case UserRole.SUPER_ADMIN:
      case "admin":
      case UserRole.ADMIN:
        return "Admin";
      case "user":
      case UserRole.EMPLOYEE:
        return "Employee";
      default:
        return "Employee";
    }
  }

  private async ensureRoleConsistency(
    user: UserDocument,
  ): Promise<{ role: RoleValue; isSuperAdmin: boolean }> {
    if (!user) {
      return { role: UserRole.EMPLOYEE, isSuperAdmin: false };
    }

    const rawRole = user.role as unknown as string | undefined;
    const normalizedRole = this.normalizeRole(rawRole);
    const shouldBeSuperAdmin =
      rawRole === UserRole.SUPER_ADMIN ? true : !!user.isSuperAdmin;

    const updates: Partial<User> = {};

    if (normalizedRole !== user.role) {
      updates.role = normalizedRole;
    }

    if (shouldBeSuperAdmin !== user.isSuperAdmin) {
      updates.isSuperAdmin = shouldBeSuperAdmin;
    }

    const needsUpdate = Object.keys(updates).length > 0;

    if (needsUpdate) {
      await this.userModel
        .updateOne(
          { _id: user._id },
          { $set: updates },
          { runValidators: false },
        )
        .exec();
      if (updates.role) {
        user.role = updates.role as any;
      }
      if (typeof updates.isSuperAdmin === "boolean") {
        user.isSuperAdmin = updates.isSuperAdmin;
      }
    }

    const finalRole = this.normalizeRole(user.role as unknown as string);
    const finalIsSuperAdmin =
      (user.role as unknown as string) === UserRole.SUPER_ADMIN
        ? true
        : !!user.isSuperAdmin;

    if (finalRole !== user.role) {
      user.role = finalRole as any;
    }
    if (finalIsSuperAdmin !== user.isSuperAdmin) {
      user.isSuperAdmin = finalIsSuperAdmin;
    }

    return { role: finalRole, isSuperAdmin: finalIsSuperAdmin };
  }

  async login(user: UserDocument) {
    const { role, isSuperAdmin } = await this.ensureRoleConsistency(user);
    const payload = {
      username: user.username,
      sub: user._id,
      role,
      isSuperAdmin,
      department: user.department,
    };
    const token = this.jwtService.sign(payload);

    return {
      access_token: token,
      user: {
        id: user?._id,
        username: user?.username,
        profilePic: user?.profilePic,
        firstName: user?.firstName,
        lastName: user?.lastName || null,
        email: user?.email,
        workEmail: user?.workEmail,
        role,
        isSuperAdmin,
        department: user?.department,
        joinDate: user?.joinDate,
        isFirstLogin: user?.isFirstLogin,
        employeeId: user?.employeeId,
      },
    };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new UnauthorizedException("User not found");
    }

    // Verify current password
    const isCurrentPasswordValid = await bcrypt.compare(
      currentPassword,
      user.password,
    );
    if (!isCurrentPasswordValid) {
      throw new UnauthorizedException("Current password is incorrect");
    }

    const hashedNewPassword = await bcrypt.hash(newPassword, 10);

    await this.userModel
      .updateOne(
        { _id: userId },
        { $set: { password: hashedNewPassword } },
        { runValidators: false },
      )
      .exec();

    return { message: "Password changed successfully" };
  }

  async resetPassword(userId: string, newPassword: string) {
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new UnauthorizedException("User not found");
    }

    // Hash new password
    const hashedNewPassword = await bcrypt.hash(newPassword, 10);

    await this.userModel
      .updateOne(
        { _id: userId },
        { $set: { password: hashedNewPassword } },
        { runValidators: false },
      )
      .exec();

    return { message: "Password reset successfully" };
  }

  async register(registerDto: RegisterDto) {
    // Check if user already exists
    const uniqueQueries: any[] = [
      { username: registerDto.username },
      { workEmail: registerDto.workEmail },
    ];
    if (registerDto.email) {
      uniqueQueries.push({ email: registerDto.email });
    }
    const existingUser = await this.userModel.findOne({
      $or: uniqueQueries,
    });

    if (existingUser) {
      if (existingUser.username === registerDto.username) {
        throw new ConflictException(
          `A user with the username "${registerDto.username}" already exists. Please choose a different username.`,
        );
      } else if (
        registerDto.email &&
        existingUser.email === registerDto.email
      ) {
        throw new ConflictException(
          `A user with the email address "${registerDto.email}" already exists. Please use a different email address.`,
        );
      } else if (existingUser.workEmail === registerDto.workEmail) {
        throw new ConflictException(
          `A user with the work email address "${registerDto.workEmail}" already exists. Please use a different work email address.`,
        );
      }
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(registerDto.password, 10);

    // Create new user
    const newUser = new this.userModel({
      ...registerDto,
      password: hashedPassword,
      joinDate: new Date().toISOString().split("T")[0],
    });

    const savedUser = await newUser.save();
    const consistency = await this.ensureRoleConsistency(savedUser);
    const { password, ...result } = savedUser.toObject();

    return {
      message: "User registered successfully",
      user: {
        id: result._id,
        username: result.username,
        firstName: result.firstName,
        lastName: result.lastName || null,
        email: result.email,
        workEmail: result.workEmail,
        role: consistency.role,
        isSuperAdmin: consistency.isSuperAdmin,
        department: result.department,
        joinDate: result.joinDate,
      },
    };
  }

  async getProfile(userId: string): Promise<IUserResponse> {
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new UnauthorizedException("User not found");
    }
    const { role, isSuperAdmin } = await this.ensureRoleConsistency(user);

    return {
      id: user._id.toString(),
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName || null,
      email: user.email,
      workEmail: user.workEmail,
      role,
      isSuperAdmin,
      department: user.department,
      joinDate: user.joinDate,
      employeeId: user.employeeId,
    };
  }

  async markFirstLoginComplete(userId: string): Promise<void> {
    await this.userModel
      .findByIdAndUpdate(userId, { isFirstLogin: false })
      .exec();
  }

  async getAllUsers(): Promise<any[]> {
    try {
      const users = await this.userModel.find({}).exec();
      return users;
    } catch (error) {
      console.error("Error fetching users:", error);
      return [];
    }
  }
}
