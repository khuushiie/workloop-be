import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class AddLicensesDtoV2 {
  @ApiProperty({
    description: 'Number of licenses to add',
    example: 25,
    minimum: 1,
  })
  @IsInt()
  @Min(1)
  @Type(() => Number)
  count!: number;
}
