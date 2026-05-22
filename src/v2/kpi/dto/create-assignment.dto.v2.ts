import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty } from 'class-validator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

export class CreateAssignmentDtoV2 {
  @ApiProperty({
    description: 'User ObjectId to assign the KPI set to',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  userId!: string;

  @ApiProperty({
    description: 'KPI Set ObjectId to assign',
    example: '507f1f77bcf86cd799439012',
  })
  @IsNotEmpty()
  @IsObjectId()
  setId!: string;
}
