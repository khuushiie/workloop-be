import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ResourceAllocationService } from "./resource-allocation.service";
import { ResourceAllocationController } from "./resource-allocation.controller";
import { Project, ProjectSchema } from "./schemas/project.schema";
import { RbacModule } from "../rbac/rbac.module";
import { ResourceAllocation, ResourceAllocationSchema } from "./schemas/resource-allocation.schema";
import { ResourceRepository } from "./repository/resource-allocation.repository";
import { UsersModule } from "src/users/users.module";
import { EmployeesModule } from "src/employees/employees.module";
import { User, UserSchema } from "src/users/schemas/user.schema";
import { FiltersModule } from "src/filters/filters.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Project.name, schema: ProjectSchema },
      { name: ResourceAllocation.name, schema: ResourceAllocationSchema },
      { name: User.name, schema: UserSchema },
    ]),
    RbacModule,
    FiltersModule,
  ],
  controllers: [ResourceAllocationController],
  providers: [ResourceAllocationService, ResourceRepository],
  exports: [ResourceAllocationService, ResourceRepository],
})
export class ResourceModule {}
