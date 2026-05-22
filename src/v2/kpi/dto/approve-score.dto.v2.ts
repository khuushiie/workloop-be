import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApprovalStatusV2 } from '../schemas';

export class ApproveScoreDtoV2 {
  @ApiProperty({
    description: 'Approval status',
    example: ApprovalStatusV2.APPROVED,
    enum: [ApprovalStatusV2.APPROVED, ApprovalStatusV2.REJECTED],
  })
  @IsNotEmpty()
  @IsEnum(ApprovalStatusV2)
  approvalStatus!: ApprovalStatusV2;

  @ApiPropertyOptional({
    description: 'Approval/rejection comment',
    example: 'Well done! Keep up the good work.',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}
