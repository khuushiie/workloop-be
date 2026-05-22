import { ApiProperty } from '@nestjs/swagger';

export class SurveyStatsResponseDto {
  @ApiProperty({
    example: 25,
    description: 'Total surveys in the system (excluding deleted)',
  })
  totalSurveys!: number;

  @ApiProperty({
    example: 10,
    description: 'Active surveys currently visible to employees',
  })
  published!: number;

  @ApiProperty({ example: 8, description: 'Reusable survey templates' })
  templates!: number;

  @ApiProperty({ example: 7, description: 'Surveys currently being drafted' })
  drafts!: number;
}
