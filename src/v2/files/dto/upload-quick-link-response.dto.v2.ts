import { ApiProperty } from '@nestjs/swagger';

export class UploadQuickLinkResponseDtoV2 {
  @ApiProperty({
    example: 'File uploaded successfully. It will appear in Quick Links.',
    description: 'Status message',
  })
  message!: string;

  @ApiProperty({
    example: 'https://storage.googleapis.com/bucket/Documents/1234567890-policy.pdf',
    description: 'Public URL of the uploaded file',
  })
  fileUrl!: string;

  @ApiProperty({
    example: 'Documents/1234567890-policy.pdf',
    description: 'Storage key (use for download or list)',
  })
  key!: string;
}
