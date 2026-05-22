import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class DownloadRequestDtoV2 {
  @ApiProperty({
    example: 'Documents/policy.pdf',
    description: 'Path/key of the file in storage',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^[^/].*$/, {
    message: 'fileName must not start with /',
  })
  @Matches(/^(?!.*\.\.).*$/, {
    message: 'fileName must not contain ..',
  })
  fileName!: string;
}
