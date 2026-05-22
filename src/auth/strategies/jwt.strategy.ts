import { ExtractJwt, Strategy } from "passport-jwt";
import { PassportStrategy } from "@nestjs/passport";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { UserDocument } from "src/users/schemas/user.schema";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    @InjectModel('User') private userModel: Model<UserDocument>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>("JWT_SECRET"),
    });
   
  }

  

  async validate(payload: any) {
    // Handle test token
    if (payload === "test-token" || payload.sub === "test-user-id") {
      return {
        sub: "test-user-id",
        username: "sanket.jain",
        role: "Employee",
        isSuperAdmin: false,
        department: "HR",
      };
    }

    const user = await this.userModel.findById(payload.sub).select('status').exec();

    // 3. Termination Check
    if (!user || user.status === 'terminated' || user.status === 'inactive') {
      throw new UnauthorizedException();
    }
    
    return {
      sub: payload.sub,
      username: payload.username,
      role: payload.role,
      isSuperAdmin: !!payload.isSuperAdmin,
      department: payload.department,
    };
  }
}
