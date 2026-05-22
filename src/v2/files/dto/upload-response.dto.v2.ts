import { ApiProperty } from '@nestjs/swagger';

export class UploadResponseDtoV2 {
  @ApiProperty({
    example: 'File uploaded successfully',
    description: 'Status message',
  })
  message!: string;

  @ApiProperty({
    example: 'https://storage.googleapis.com/bucket/profile_images/123456-image.png',
    description:
      'Permanent storage URL (store in DB). Not directly accessible for private buckets.',
  })
  fileUrl!: string;

  @ApiProperty({
    example: 'https://storage.googleapis.com/bucket/profile_images/123456-image.png',
    description:
      'Unsigned/permanent storage URL. Same as fileUrl. Use for storing in DB. Not directly accessible for private buckets.',
  })
  unsignedUrl!: string;

  @ApiProperty({
    example:
      'https://storage.googleapis.com/bucket/profile_images/123456-image.png?X-Goog-Signature=...',
    description: 'Temporary pre-signed URL for immediate display (expires in 1 hour)',
  })
  signedUrl!: string;
}
