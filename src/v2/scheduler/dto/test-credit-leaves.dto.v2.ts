import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsMongoId } from 'class-validator';

export class TestCreditLeavesDto {
  @ApiProperty({
    description: 'Array of user IDs to credit leaves for',
    example: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'],
    type: [String],
  })
  @ArrayNotEmpty()
  @IsArray()
  @IsMongoId({ each: true })
  userIds!: string[];
}
