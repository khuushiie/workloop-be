import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LocationDtoV2 } from './check-in.dto.v2';
import { AttendanceStatus } from '../../common/constants';

export class BreakResponseDtoV2 {
  @ApiProperty()
  startTime!: Date;

  @ApiPropertyOptional()
  endTime?: Date;

  @ApiPropertyOptional()
  type?: string;

  @ApiPropertyOptional()
  duration?: number;
}

export class AttendanceResponseDtoV2 {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  userId!: string;

  @ApiProperty()
  date!: Date;

  @ApiPropertyOptional()
  checkInTime?: Date;

  @ApiPropertyOptional()
  checkOutTime?: Date;

  @ApiProperty({ enum: AttendanceStatus })
  status!: AttendanceStatus;

  @ApiPropertyOptional({ type: LocationDtoV2 })
  checkInLocation?: LocationDtoV2;

  @ApiPropertyOptional({ type: LocationDtoV2 })
  checkOutLocation?: LocationDtoV2;

  @ApiProperty({ type: [BreakResponseDtoV2] })
  breaks!: BreakResponseDtoV2[];

  @ApiProperty()
  totalWorkHours!: number;

  @ApiProperty()
  netWorkHours!: number;

  @ApiProperty()
  isRegularized!: boolean;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
