import {
  Controller,
  Get,
  Param,
  UseGuards,
  Query,
  BadRequestException,
  Request,
} from "@nestjs/common";
import { UsersService } from "./users.service";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { Roles } from "../common/decorators/roles.decorator";
import { RolesGuard } from "../common/guards/roles.guard";
import { PaginationDto } from "../common/dto/pagination.dto";

@Controller("users")
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private usersService: UsersService) {}

  @Get()
  async findAll(@Query() paginationDto: PaginationDto, @Request() req) {
    try {
      const excludeAdmins = true;
      const onlyActive =
        paginationDto?.onlyActive === "true" ||
        paginationDto?.onlyActive === true;

      return await this.usersService.findAll(
        paginationDto,
        excludeAdmins,
        onlyActive
      );
    } catch (error) {
      if (error.message?.includes("Regular expression is invalid")) {
        throw new BadRequestException("Invalid search term provided");
      }
      throw error;
    }
  }

  
  @Get("managers-dropdown")
  async getManagersDropdown(@Query("type") type?: 'functional' | 'reporting') {
    return await this.usersService.getManagerDropdown(type);
  }

  @Get("stats")
  @Roles("admin")
  async getStats() {
    return this.usersService.getStats();
  }

  @Get("my-reportees")
  async getMyReportees(
    @Request() req,
    @Query("onlyActive") onlyActive?: string
  ) {
    const userId = req.user?.sub || req.user?.id || req.user?._id;
    const userRole = req.user?.role;
    const isSuperAdmin = req.user?.isSuperAdmin;

    const isAdmin =
      userRole?.toLowerCase() === "admin" ||
      isSuperAdmin === true;

    const onlyActiveBool =
      onlyActive === undefined ||
      onlyActive === "true" ||
      onlyActive.toLowerCase() === "true";

    // For admins, return all users (include admins)
    if (isAdmin) {
      return this.usersService.findAll(
        { onlyActive: onlyActiveBool },
        false, 
        onlyActiveBool
      );
    }

    if (!userId) {
      return [];
    }

    return this.usersService.getReporteesAsUsers(userId, onlyActiveBool, true);
  }

  @Get(":id")
  @Roles("admin")
  async findById(@Param("id") id: string) {
    return this.usersService.findById(id);
  }
}
