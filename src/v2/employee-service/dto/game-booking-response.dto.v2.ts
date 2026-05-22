import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class GameBookingListItemDtoV2 {
  @ApiProperty({ description: 'Booking ID' })
  id!: string;

  @ApiProperty({ description: 'Game ID' })
  gameId!: string;

  @ApiProperty({ description: 'Game name' })
  gameName!: string;

  @ApiProperty({ description: 'Created by user ID' })
  createdBy!: string;

  @ApiProperty({ description: 'Creator full name' })
  creatorName!: string;

  @ApiProperty({ description: 'Booking start time' })
  startTime!: Date;

  @ApiProperty({ description: 'Booking end time' })
  endTime!: Date;

  @ApiProperty({ description: 'Duration in minutes' })
  duration!: number;

  @ApiProperty({ description: 'Booking status' })
  status!: string;

  @ApiPropertyOptional({
    description: 'Human-readable status label (workflow)',
  })
  statusLabel?: string;

  @ApiPropertyOptional({
    description:
      'Name of the current approver group (e.g. L1 Managers), derived from the active workflow step',
  })
  currentActorName?: string;

  @ApiPropertyOptional({ description: 'Notes' })
  notes?: string;

  @ApiProperty({ description: 'Participant IDs', type: [String] })
  participants!: string[];

  @ApiPropertyOptional({ description: 'Participant names', type: [String] })
  participantNames?: string[];

  @ApiPropertyOptional({ description: 'Rejection reason' })
  rejectionReason?: string;

  @ApiPropertyOptional({ description: 'Approval instance ID' })
  approvalInstanceId?: string;

  @ApiProperty({ description: 'Created at' })
  createdAt!: Date;
}

export class GameBookingListResponseDtoV2 {
  @ApiProperty({
    type: [GameBookingListItemDtoV2],
    description: 'List of game bookings',
  })
  data!: GameBookingListItemDtoV2[];

  @ApiProperty({ description: 'Total count' })
  total!: number;

  @ApiProperty({ description: 'Current page' })
  page!: number;

  @ApiProperty({ description: 'Items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages!: number;
}

export class MyBookingsResponseDtoV2 {
  @ApiProperty({
    type: [GameBookingListItemDtoV2],
    description: 'Bookings created by the user',
  })
  createdByMe!: GameBookingListItemDtoV2[];

  @ApiProperty({
    type: [GameBookingListItemDtoV2],
    description: 'Bookings the user is participating in',
  })
  participatingIn!: GameBookingListItemDtoV2[];
}
