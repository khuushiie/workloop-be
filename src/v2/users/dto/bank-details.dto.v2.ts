import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

// ============================================
// BANK DETAILS DTOs
// ============================================

export class CreateBankDetailsDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  @IsObjectId()
  userId!: string;

  @ApiPropertyOptional({ example: 'John Doe' })
  @IsOptional()
  @IsString()
  accountHolderName?: string;

  @ApiPropertyOptional({ example: '1234567890123456' })
  @IsOptional()
  @IsString()
  accountNumber?: string;

  @ApiPropertyOptional({ example: 'HDFC0001234' })
  @IsOptional()
  @IsString()
  ifscCode?: string;

  @ApiPropertyOptional({ example: 'HDFC Bank' })
  @IsOptional()
  @IsString()
  bankName?: string;

  @ApiPropertyOptional({ example: 'Andheri Branch' })
  @IsOptional()
  @IsString()
  branchName?: string;
}

export class UpdateBankDetailsDtoV2 {
  @ApiPropertyOptional({ example: 'John Doe' })
  @IsOptional()
  @IsString()
  accountHolderName?: string;

  @ApiPropertyOptional({ example: '1234567890123456' })
  @IsOptional()
  @IsString()
  accountNumber?: string;

  @ApiPropertyOptional({ example: 'HDFC0001234' })
  @IsOptional()
  @IsString()
  ifscCode?: string;

  @ApiPropertyOptional({ example: 'HDFC Bank' })
  @IsOptional()
  @IsString()
  bankName?: string;

  @ApiPropertyOptional({ example: 'Andheri Branch' })
  @IsOptional()
  @IsString()
  branchName?: string;
}

export class BankDetailsResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439050' })
  id!: string;

  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  userId!: string;

  @ApiPropertyOptional({ example: 'John Doe' })
  accountHolderName?: string;

  @ApiPropertyOptional({ example: '1234567890123456' })
  accountNumber?: string;

  @ApiPropertyOptional({ example: 'HDFC0001234' })
  ifscCode?: string;

  @ApiPropertyOptional({ example: 'HDFC Bank' })
  bankName?: string;

  @ApiPropertyOptional({ example: 'Andheri Branch' })
  branchName?: string;
}
