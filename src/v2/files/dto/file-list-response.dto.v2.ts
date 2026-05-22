import { ApiProperty } from '@nestjs/swagger';

export class FileListResponseDtoV2 {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ example: 5, description: 'Number of file keys returned' })
  count!: number;

  @ApiProperty({
    example: ['Documents/doc1.pdf', 'Documents/doc2.pdf'],
    description: 'Array of file keys under the given prefix',
    type: [String],
  })
  data!: string[];
}
