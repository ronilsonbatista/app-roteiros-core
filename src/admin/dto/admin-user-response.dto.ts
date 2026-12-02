import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';

export class AdminUserListItemDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'viajante@email.com' })
  email: string;

  @ApiProperty({ example: 'Maria Silva' })
  fullName: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  phone?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'URL da foto de perfil do usuário',
  })
  photoUrl?: string | null;

  @ApiProperty({ enum: Role })
  role: Role;

  @ApiProperty()
  emailConfirmed: boolean;

  @ApiPropertyOptional({ nullable: true, type: Date })
  blockedAt?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  archivedAt?: Date | null;

  @ApiProperty()
  createdAt: Date;
}

export class AdminUsersPaginationMetaDto {
  @ApiProperty({ example: 50 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ example: 5 })
  totalPages: number;
}

export class AdminUsersListResponseDto {
  @ApiProperty({ type: [AdminUserListItemDto] })
  data: AdminUserListItemDto[];

  @ApiProperty({ type: AdminUsersPaginationMetaDto })
  meta: AdminUsersPaginationMetaDto;
}

export class AdminUserStatusResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiPropertyOptional({ nullable: true, type: Date })
  blockedAt?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  archivedAt?: Date | null;
}

export class AdminMessageResponseDto {
  @ApiProperty()
  message: string;
}
