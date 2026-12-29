import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiResponse,
} from '@nestjs/swagger';
import { ParticipantsService } from './participants.service';
import { InviteParticipantDto } from './dto/invite-participant.dto';
import { AcceptInviteDto } from './dto/accept-invite.dto';
import { DeclineInviteDto } from './dto/decline-invite.dto';
import {
  AcceptInviteResponseDto,
  InviteParticipantResponseDto,
  MarkWelcomeSeenResponseDto,
  PendingWelcomesResponseDto,
  SharedTripResponseDto,
  TripParticipantDto,
} from './dto/participants-responses.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@ApiTags('Participants - App')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class ParticipantsController {
  constructor(private readonly participantsService: ParticipantsService) {}

  @Post('trips/:tripId/participants')
  @ApiOperation({ summary: 'Convidar um participante para a viagem' })
  @ApiCreatedResponse({
    description: 'Convite criado e enviado para o e-mail informado',
    type: InviteParticipantResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'E-mail já convidado para esta viagem',
  })
  @ApiResponse({
    status: 409,
    description:
      'O roteiro já tem 8 pessoas, contando o dono e os convidados (pendentes e aceitos).',
  })
  @ApiResponse({
    status: 403,
    description: 'Apenas o dono pode convidar participantes',
  })
  inviteParticipant(
    @CurrentUser() user: any,
    @Param('tripId') tripId: string,
    @Body() dto: InviteParticipantDto,
  ) {
    return this.participantsService.invite(user.userId, tripId, dto);
  }

  @Get('trips/:tripId/participants')
  @ApiOperation({ summary: 'Listar participantes de uma viagem' })
  @ApiOkResponse({
    description:
      'Lista de participantes com status de aceite e `welcomeSeenAt`',
    type: [TripParticipantDto],
  })
  findAllParticipants(
    @CurrentUser() user: any,
    @Param('tripId') tripId: string,
  ) {
    return this.participantsService.findAllByTrip(user.userId, tripId);
  }

  @Post('trips/:tripId/participants/:participantId/resend')
  @ApiOperation({
    summary: 'Reenviar um convite pendente',
    description:
      'Reenvia o convite já existente. Não cria outro participante. Convite já aceito responde 400. O roteiro aceita no máximo 8 pessoas, contando o dono e os convidados.',
  })
  @ApiResponse({ status: 400, description: 'Convite já aceito' })
  @ApiResponse({ status: 403, description: 'Apenas o dono pode reenviar' })
  @ApiResponse({ status: 404, description: 'Participante não encontrado' })
  resendInvite(
    @CurrentUser() user: any,
    @Param('tripId') tripId: string,
    @Param('participantId') participantId: string,
  ) {
    return this.participantsService.resend(user.userId, tripId, participantId);
  }

  @Delete('trips/:tripId/participants/:participantId')
  @ApiOperation({ summary: 'Remover participante de uma viagem' })
  @ApiOkResponse({
    description: 'Participante removido da viagem',
    type: TripParticipantDto,
  })
  removeParticipant(
    @CurrentUser() user: any,
    @Param('tripId') tripId: string,
    @Param('participantId') participantId: string,
  ) {
    return this.participantsService.remove(user.userId, tripId, participantId);
  }

  @Post('trip-invites/accept')
  @ApiOperation({ summary: 'Aceitar um convite de viagem' })
  @ApiCreatedResponse({
    description: 'Convite aceito com sucesso',
    type: AcceptInviteResponseDto,
  })
  acceptInvite(@CurrentUser() user: any, @Body() dto: AcceptInviteDto) {
    return this.participantsService.acceptInvite(user.userId, user.email, dto);
  }

  @Post('trip-invites/decline')
  @ApiOperation({ summary: 'Recusar um convite de viagem pendente' })
  declineInvite(@CurrentUser() user: any, @Body() dto: DeclineInviteDto) {
    return this.participantsService.declineInvite(user.userId, user.email, dto);
  }

  @Get('users/me/trip-invites/pending')
  @ApiOperation({
    summary: 'Listar convites pendentes do e-mail autenticado, sem aceitar',
  })
  listPendingInvites(@CurrentUser() user: any) {
    return this.participantsService.listPendingInvites(user.email);
  }

  @Get('users/me/shared-trips')
  @ApiOperation({ summary: 'Listar viagens compartilhadas com o usuário' })
  @ApiOkResponse({
    description:
      'Viagens em que o usuário é convidado aceito (`isGuest`, `role`, `participantId`, `welcomeSeenAt`)',
    type: [SharedTripResponseDto],
  })
  getSharedTrips(@CurrentUser() user: any) {
    return this.participantsService.getSharedTrips(user.userId);
  }

  @Get('users/me/trip-welcomes/pending')
  @ApiOperation({
    summary:
      'Listar viagens de convidado com modal de boas-vindas pendente (welcomeSeenAt null)',
  })
  @ApiOkResponse({
    description: 'Convites aceitos que ainda não viram o modal de boas-vindas',
    type: PendingWelcomesResponseDto,
  })
  listPendingWelcomes(@CurrentUser() user: any) {
    return this.participantsService.listPendingWelcomes(user.userId);
  }

  @Post('users/me/trip-welcomes/:tripId/seen')
  @ApiOperation({
    summary:
      'Marcar modal de boas-vindas como visto (mantém membership de convidado)',
  })
  @ApiCreatedResponse({
    description: 'Timestamp `welcomeSeenAt` registrado para a participação',
    type: MarkWelcomeSeenResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Participação de convidado não encontrada para esta viagem',
  })
  markWelcomeSeen(@CurrentUser() user: any, @Param('tripId') tripId: string) {
    return this.participantsService.markWelcomeSeen(user.userId, tripId);
  }
}
