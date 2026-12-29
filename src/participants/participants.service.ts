import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InviteParticipantDto } from './dto/invite-participant.dto';
import { AcceptInviteDto } from './dto/accept-invite.dto';
import { randomUUID } from 'crypto';
import { HttpException, HttpStatus } from '@nestjs/common';
import { TRIP_MAX_PEOPLE, tripIsAtCapacity } from './trip-capacity';

@Injectable()
export class ParticipantsService {
  private readonly logger = new Logger(ParticipantsService.name);

  constructor(private prisma: PrismaService) {}

  private normalizeEmail(email: string) {
    return email.toLowerCase().trim();
  }

  async invite(userId: string, tripId: string, dto: InviteParticipantDto) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) throw new NotFoundException('Trip não encontrada');
    if (trip.userId !== userId)
      throw new ForbiddenException(
        'Apenas o dono da viagem pode convidar participantes',
      );

    const email = this.normalizeEmail(dto.email);
    const owner = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    if (owner && this.normalizeEmail(owner.email) === email) {
      throw new BadRequestException('Não é possível convidar o próprio e-mail');
    }

    const existing = await this.prisma.tripParticipant.findUnique({
      where: { tripId_email: { tripId, email } },
    });
    if (existing)
      throw new BadRequestException('E-mail já convidado para esta viagem');

    await this.assertTripHasSeat(tripId, 'invite');

    const inviteToken = randomUUID();

    const participant = await this.prisma.tripParticipant.create({
      data: {
        tripId,
        email,
        invitedById: userId,
        inviteToken,
      },
    });

    this.logger.log(`[MOCK EMAIL] Convite registrado para ${email}.`);

    return {
      message: 'Convite enviado com sucesso',
      participantId: participant.id,
    };
  }

  private toPublicParticipant(participant: {
    id: string;
    tripId: string;
    email: string;
    role: string;
    accepted: boolean;
    acceptedById: string | null;
    invitedById: string | null;
    welcomeSeenAt: Date | null;
    createdAt: Date;
  }) {
    return {
      id: participant.id,
      tripId: participant.tripId,
      email: participant.email,
      role: participant.role,
      accepted: participant.accepted,
      acceptedById: participant.acceptedById,
      invitedById: participant.invitedById,
      welcomeSeenAt: participant.welcomeSeenAt,
      createdAt: participant.createdAt,
    };
  }

  /**
   * Reenvia um convite pendente. Não cria outro participante e não aceita o convite.
   */
  async resend(userId: string, tripId: string, participantId: string) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) throw new NotFoundException('Trip não encontrada');
    if (trip.userId !== userId)
      throw new ForbiddenException(
        'Apenas o dono da viagem pode reenviar o convite',
      );

    const participant = await this.prisma.tripParticipant.findUnique({
      where: { id: participantId },
    });
    if (!participant || participant.tripId !== tripId) {
      throw new NotFoundException('Participante não encontrado');
    }
    if (participant.accepted) {
      throw new BadRequestException('Este convite já foi aceito');
    }

    this.logger.log(
      `[MOCK EMAIL] Convite reenviado para ${participant.email}.`,
    );

    return {
      message: 'Convite reenviado com sucesso',
      participantId: participant.id,
    };
  }

  private async assertTripHasSeat(
    tripId: string,
    mode: 'invite' | 'accept',
  ) {
    const guestCount = await this.prisma.tripParticipant.count({
      where:
        mode === 'accept'
          ? { tripId, accepted: true }
          : { tripId },
    });
    if (!tripIsAtCapacity(guestCount)) return;

    throw new HttpException(
      {
        statusCode: HttpStatus.CONFLICT,
        code: 'TRIP_CAPACITY_EXCEEDED',
        message: `O roteiro aceita no máximo ${TRIP_MAX_PEOPLE} pessoas, contando o dono e os convidados.`,
      },
      HttpStatus.CONFLICT,
    );
  }

  async findAllByTrip(userId: string, tripId: string) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) throw new NotFoundException('Trip não encontrada');
    if (trip.userId !== userId)
      throw new ForbiddenException(
        'Apenas o dono da viagem pode listar participantes',
      );

    const participants = await this.prisma.tripParticipant.findMany({
      where: { tripId },
      orderBy: { createdAt: 'asc' },
    });
    return participants.map((participant) => this.toPublicParticipant(participant));
  }

  async remove(userId: string, tripId: string, participantId: string) {
    const trip = await this.prisma.trip.findUnique({ where: { id: tripId } });
    if (!trip) throw new NotFoundException('Trip não encontrada');
    if (trip.userId !== userId)
      throw new ForbiddenException(
        'Apenas o dono da viagem pode remover participantes',
      );

    const participant = await this.prisma.tripParticipant.findUnique({
      where: { id: participantId },
    });
    if (!participant || participant.tripId !== tripId) {
      throw new NotFoundException('Participante não encontrado');
    }

    return this.prisma.tripParticipant.delete({ where: { id: participantId } });
  }

  private async findInviteForUser(
    userEmail: string,
    dto: { inviteToken?: string; tripId?: string; participantId?: string },
  ) {
    const email = this.normalizeEmail(userEmail);
    let participant = null;
    if (dto.inviteToken) {
      participant = await this.prisma.tripParticipant.findUnique({
        where: { inviteToken: dto.inviteToken },
        include: { trip: true },
      });
    } else if (dto.participantId) {
      participant = await this.prisma.tripParticipant.findUnique({
        where: { id: dto.participantId },
        include: { trip: true },
      });
    } else if (dto.tripId) {
      participant = await this.prisma.tripParticipant.findUnique({
        where: { tripId_email: { tripId: dto.tripId, email } },
        include: { trip: true },
      });
    }

    if (!participant)
      throw new NotFoundException('Convite inválido ou não encontrado');
    if (this.normalizeEmail(participant.email) !== email)
      throw new ForbiddenException('Este convite não pertence a este e-mail');
    return participant;
  }

  async acceptInvite(userId: string, userEmail: string, dto: AcceptInviteDto) {
    const participant = await this.findInviteForUser(userEmail, dto);
    if (participant.accepted) {
      if (participant.acceptedById === userId) {
        return {
          message: 'Convite aceito com sucesso',
          tripId: participant.tripId,
        };
      }
      throw new BadRequestException('Este convite já foi aceito');
    }

    await this.assertTripHasSeat(participant.tripId, 'accept');

    await this.prisma.tripParticipant.update({
      where: { id: participant.id },
      data: {
        accepted: true,
        acceptedById: userId,
      },
    });

    return {
      message: 'Convite aceito com sucesso',
      tripId: participant.tripId,
    };
  }

  async declineInvite(userId: string, userEmail: string, dto: AcceptInviteDto) {
    const participant = await this.findInviteForUser(userEmail, dto);
    if (participant.accepted) {
      throw new BadRequestException('Este convite já foi aceito');
    }

    await this.prisma.tripParticipant.delete({ where: { id: participant.id } });
    this.logger.log(`Convite recusado pelo usuário ${userId}`);

    return {
      message: 'Convite recusado',
      tripId: participant.tripId,
    };
  }

  async listPendingInvites(userEmail: string) {
    const email = this.normalizeEmail(userEmail);
    const invites = await this.prisma.tripParticipant.findMany({
      where: {
        email: { equals: email, mode: 'insensitive' },
        accepted: false,
      },
      include: {
        trip: {
          select: {
            id: true,
            title: true,
            destination: true,
            coverImage: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return {
      items: invites.map((invite) => ({
        tripId: invite.tripId,
        participantId: invite.id,
        role: invite.role,
        isGuest: true as const,
        welcomeSeenAt: invite.welcomeSeenAt,
        trip: invite.trip,
      })),
    };
  }

  /**
   * Mantido para compatibilidade. Login não aceita mais convites sozinho:
   * o convidado precisa aceitar ou recusar no modal da Home.
   */
  async claimPendingInvites(_userId: string, _email: string) {
    return 0;
  }

  async getSharedTrips(userId: string) {
    const participations = await this.prisma.tripParticipant.findMany({
      where: {
        acceptedById: userId,
        accepted: true,
      },
      include: {
        trip: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return participations.map((p) => ({
      ...p.trip,
      participantId: p.id,
      role: p.role,
      isGuest: true,
      welcomeSeenAt: p.welcomeSeenAt,
    }));
  }

  async listPendingWelcomes(userId: string) {
    const participations = await this.prisma.tripParticipant.findMany({
      where: {
        acceptedById: userId,
        accepted: true,
        welcomeSeenAt: null,
      },
      include: {
        trip: {
          select: {
            id: true,
            title: true,
            destination: true,
            coverImage: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return {
      items: participations.map((p) => ({
        tripId: p.tripId,
        participantId: p.id,
        role: p.role,
        isGuest: true as const,
        welcomeSeenAt: p.welcomeSeenAt,
        trip: p.trip,
      })),
    };
  }

  async markWelcomeSeen(userId: string, tripId: string) {
    const participant = await this.prisma.tripParticipant.findFirst({
      where: {
        tripId,
        acceptedById: userId,
        accepted: true,
      },
    });

    if (!participant) {
      throw new NotFoundException(
        'Participação de convidado não encontrada para esta viagem',
      );
    }

    const welcomeSeenAt = participant.welcomeSeenAt ?? new Date();
    const updated =
      participant.welcomeSeenAt != null
        ? participant
        : await this.prisma.tripParticipant.update({
            where: { id: participant.id },
            data: { welcomeSeenAt },
          });

    return {
      tripId: updated.tripId,
      participantId: updated.id,
      isGuest: true as const,
      welcomeSeenAt: updated.welcomeSeenAt,
    };
  }
}
