import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { User, UserDocument } from "../../users/schemas/user.schema";
import { Role, RoleDocument } from "../schemas/role.schema";
import { UserPermissionSetService } from "./user-permission-set.service";
import { PermissionService } from "./permission.service";
import { PermissionTreeService } from "./permission-tree.service";

@Injectable()
export class RoleSyncService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    private readonly upsService: UserPermissionSetService,
    private readonly permissionService: PermissionService,
    private readonly treeService: PermissionTreeService,
  ) {}

  async syncUsersForRole(roleId: string): Promise<{ updated: number }> {
    const role = await this.roleModel.findById(roleId).lean();
    if (!role) return { updated: 0 };
    const users = await this.userModel
      .find({ roleId: role._id })
      .select({ _id: 1 })
      .lean();
    let count = 0;
    for (const u of users) {
      const actionIds: string[] = role.permissionCodes?.length
        ? await this.treeService.resolveActionIdsByCodes(role.permissionCodes)
        : [];
      await this.upsService.upsertBasePermissions(String(u._id), actionIds);
      this.permissionService.invalidate(String(u._id));
      count++;
    }
    return { updated: count };
  }
}
