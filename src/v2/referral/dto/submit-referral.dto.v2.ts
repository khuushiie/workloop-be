import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class SubmitReferralDtoV2 {
  @ApiProperty({
    example: '1',
    description: 'Job ID from Right1 openings (required)',
  })
  @IsNotEmpty({
    message: 'Job ID is required. Please select a job from the openings.',
  })
  @IsString()
  @MaxLength(100)
  jobId!: string;
}
