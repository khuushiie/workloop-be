import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import { WorkflowRole } from "../../common/enum/workflow.enum";

export type WorkflowAssignmentDocument = WorkflowAssignment & Document;

@Schema({ timestamps: true })
export class WorkflowAssignment {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  employeeId: Types.ObjectId;

  @Prop({ required: true, enum: Object.values(WorkflowRole) })
  roleType: WorkflowRole;

  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  approverId: Types.ObjectId;

  @Prop({ required: false })
  approverName?: string;

  @Prop({ required: false })
  effectiveFrom?: Date;

  @Prop({ required: false })
  effectiveTo?: Date;
}

export const WorkflowAssignmentSchema =
  SchemaFactory.createForClass(WorkflowAssignment);
