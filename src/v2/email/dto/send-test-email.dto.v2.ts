import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsObject, IsOptional } from 'class-validator';

export class SendTestEmailDtoV2 {
  @ApiProperty({
    description: 'Recipient email address',
    example: 'test@example.com',
  })
  @IsEmail()
  @IsNotEmpty()
  testEmail!: string;

  @ApiPropertyOptional({
    description: 'Variable key-value pairs for Handlebars rendering',
  })
  @IsObject()
  @IsOptional()
  variables?: Record<string, string>;
}
