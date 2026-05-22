import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

export class SendWishDtoV2 {
  @ApiProperty({
    description: 'User ID of the employee to wish',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  targetUserId!: string;

  @ApiProperty({
    description: 'Type of wish',
    enum: ['birthday', 'anniversary'],
    example: 'birthday',
  })
  @IsNotEmpty()
  @IsIn(['birthday', 'anniversary'])
  type!: 'birthday' | 'anniversary';

  @ApiProperty({
    description: 'Custom wish message',
    example: 'Wishing you a wonderful birthday! Have a great year ahead.',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(1000)
  message!: string;
}
