import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty } from 'class-validator';
import { AssignmentStatusV2 } from '../schemas';

export class UpdateAssignmentDtoV2 {
  @ApiProperty({
    description: 'Assignment status',
    example: AssignmentStatusV2.ACTIVE,
    enum: AssignmentStatusV2,
  })
  @IsNotEmpty()
  @IsEnum(AssignmentStatusV2)
  status!: AssignmentStatusV2;
}
