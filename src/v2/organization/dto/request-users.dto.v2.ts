import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class RequestUsersDtoV2 {
  @ApiProperty({
    description: 'Number of additional users requested',
    example: 10,
    minimum: 1,
  })
  @IsInt()
  @Min(1)
  @Type(() => Number)
  requestedCount!: number;
}
