import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString } from 'class-validator';

export class MarkPaidDtoV2 {
  @ApiPropertyOptional({
    description: 'URLs of payment proof documents (from file upload)',
    example: ['https://bucket.s3.region.amazonaws.com/payment_proofs/xxx.pdf'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  paymentProofUrls?: string[];
}
