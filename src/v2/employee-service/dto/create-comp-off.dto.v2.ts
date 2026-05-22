import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDate, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { Types } from 'mongoose';
import { ToDateOnly } from '../../common/decorators/to-date.decorator';

/**
 * Create comp-off request DTO.
 * leaveDate is a calendar day only; @ToDateOnly() normalizes to start-of-day UTC at DTO level.
 */
export class CreateCompOffDtoV2 {
  @ApiProperty({
    description: 'Array of user IDs to create comp-off requests for',
    type: [String],
    example: ['653a4c0c1234567890abcdef'],
  })
  @IsArray()
  @IsNotEmpty({ each: true })
  @Type(() => Types.ObjectId)
  userIds!: Types.ObjectId[];

  /** Leave date (UTC) */
  @ApiProperty({
    description: 'Leave date (must be Sunday or 2nd Saturday, UTC)',
    example: '2023-11-12T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDateOnly()
  @IsDate()
  leaveDate!: Date;

  @ApiProperty({
    description: 'Comment or reason for the comp-off',
    example: 'Worked on weekend deployment',
  })
  @IsNotEmpty()
  @IsString()
  comment!: string;

  @ApiProperty({
    description: 'If taking comp-off for the first half of the day',
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isFirstHalf?: boolean;

  @ApiProperty({
    description: 'If taking comp-off for the second half of the day',
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isSecondHalf?: boolean;
}
