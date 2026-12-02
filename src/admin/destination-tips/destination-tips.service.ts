import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DestinationTipSource, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizeDestinationKey } from '../../home/destination-key.util';
import {
  CreateDestinationTipDto,
  QueryDestinationTipsDto,
  ReorderDestinationTipsDto,
  UpdateDestinationTipDto,
} from './dto/destination-tips.dto';

@Injectable()
export class DestinationTipsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryDestinationTipsDto) {
    const page = Number.isFinite(query.page) ? Math.max(1, query.page!) : 1;
    const limit = Number.isFinite(query.limit)
      ? Math.min(200, Math.max(1, query.limit!))
      : 50;
    const skip = (page - 1) * limit;

    const where: Prisma.DestinationTipWhereInput = {};

    if (query.destinationKey?.trim()) {
      const normalized = normalizeDestinationKey(query.destinationKey);
      if (normalized) {
        where.destinationKey = normalized;
      }
    }

    if (query.active !== undefined) {
      where.active = query.active;
    }

    if (query.source) {
      where.source = query.source;
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { destinationName: { contains: term, mode: 'insensitive' } },
        { destinationKey: { contains: term, mode: 'insensitive' } },
        { title: { contains: term, mode: 'insensitive' } },
        { body: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.destinationTip.findMany({
        where,
        skip,
        take: limit,
        orderBy: [
          { destinationKey: 'asc' },
          { sortOrder: 'asc' },
          { createdAt: 'asc' },
        ],
      }),
      this.prisma.destinationTip.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const tip = await this.prisma.destinationTip.findUnique({
      where: { id },
    });
    if (!tip) {
      throw new NotFoundException('Dica de destino não encontrada');
    }
    return tip;
  }

  async create(dto: CreateDestinationTipDto) {
    const destinationName = dto.destinationName.trim();
    const destinationKey = normalizeDestinationKey(
      dto.destinationKey?.trim() || destinationName,
    );
    if (!destinationKey) {
      throw new BadRequestException(
        'Não foi possível derivar destinationKey válido.',
      );
    }

    let sortOrder = dto.sortOrder;
    if (sortOrder === undefined) {
      const last = await this.prisma.destinationTip.findFirst({
        where: { destinationKey },
        orderBy: { sortOrder: 'desc' },
        select: { sortOrder: true },
      });
      sortOrder = last ? last.sortOrder + 1 : 0;
    } else {
      const conflict = await this.prisma.destinationTip.findUnique({
        where: {
          destinationKey_sortOrder: { destinationKey, sortOrder },
        },
        select: { id: true },
      });
      if (conflict) {
        throw new ConflictException(
          `Já existe uma dica com sortOrder=${sortOrder} para destinationKey="${destinationKey}".`,
        );
      }
    }

    return this.prisma.destinationTip.create({
      data: {
        destinationKey,
        destinationName,
        providerPlaceId: dto.providerPlaceId?.trim() || null,
        title: dto.title.trim(),
        body: dto.body.trim(),
        sortOrder,
        active: dto.active ?? true,
        source: dto.source ?? DestinationTipSource.PLACEHOLDER,
      },
    });
  }

  async update(id: string, dto: UpdateDestinationTipDto) {
    const existing = await this.findOne(id);

    const nextDestinationName =
      dto.destinationName !== undefined
        ? dto.destinationName.trim()
        : existing.destinationName;

    let nextDestinationKey = existing.destinationKey;
    if (dto.destinationKey !== undefined) {
      const normalized = normalizeDestinationKey(dto.destinationKey);
      if (!normalized) {
        throw new BadRequestException('destinationKey inválido.');
      }
      nextDestinationKey = normalized;
    }

    const nextSortOrder =
      dto.sortOrder !== undefined ? dto.sortOrder : existing.sortOrder;

    if (
      nextDestinationKey !== existing.destinationKey ||
      nextSortOrder !== existing.sortOrder
    ) {
      const conflict = await this.prisma.destinationTip.findUnique({
        where: {
          destinationKey_sortOrder: {
            destinationKey: nextDestinationKey,
            sortOrder: nextSortOrder,
          },
        },
        select: { id: true },
      });
      if (conflict && conflict.id !== id) {
        throw new ConflictException(
          `Já existe uma dica com sortOrder=${nextSortOrder} para destinationKey="${nextDestinationKey}".`,
        );
      }
    }

    return this.prisma.destinationTip.update({
      where: { id },
      data: {
        destinationKey: nextDestinationKey,
        destinationName: nextDestinationName,
        ...(dto.providerPlaceId !== undefined
          ? { providerPlaceId: dto.providerPlaceId?.trim() || null }
          : {}),
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.body !== undefined ? { body: dto.body.trim() } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
        ...(dto.source !== undefined ? { source: dto.source } : {}),
      },
    });
  }

  async setActive(id: string, active: boolean) {
    await this.findOne(id);
    return this.prisma.destinationTip.update({
      where: { id },
      data: { active },
    });
  }

  async reorder(dto: ReorderDestinationTipsDto) {
    const destinationKey = normalizeDestinationKey(dto.destinationKey);
    if (!destinationKey) {
      throw new BadRequestException('destinationKey inválido.');
    }

    const uniqueIds = new Set(dto.orderedIds);
    if (uniqueIds.size !== dto.orderedIds.length) {
      throw new BadRequestException(
        'orderedIds contém identificadores duplicados.',
      );
    }

    const existingTips = await this.prisma.destinationTip.findMany({
      where: { destinationKey },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });

    if (existingTips.length === 0) {
      throw new NotFoundException(
        `Nenhuma dica encontrada para destinationKey="${destinationKey}".`,
      );
    }

    const existingById = new Map(existingTips.map((t) => [t.id, t]));
    for (const tipId of dto.orderedIds) {
      if (!existingById.has(tipId)) {
        throw new BadRequestException(
          `Dica "${tipId}" não pertence a destinationKey="${destinationKey}".`,
        );
      }
    }

    const remainingIds = existingTips
      .map((t) => t.id)
      .filter((id) => !uniqueIds.has(id));
    const finalOrder = [...dto.orderedIds, ...remainingIds];

    return this.prisma.$transaction(async (tx) => {
      // Pass 1: move to temporary negative sortOrder values to avoid unique constraint collisions
      for (const [index, tipId] of finalOrder.entries()) {
        await tx.destinationTip.update({
          where: { id: tipId },
          data: { sortOrder: -(index + 1) },
        });
      }

      // Pass 2: assign canonical 0..N-1 sortOrder values
      const updated = [];
      for (const [index, tipId] of finalOrder.entries()) {
        const row = await tx.destinationTip.update({
          where: { id: tipId },
          data: { sortOrder: index },
        });
        updated.push(row);
      }

      return updated;
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.destinationTip.delete({ where: { id } });
  }
}
