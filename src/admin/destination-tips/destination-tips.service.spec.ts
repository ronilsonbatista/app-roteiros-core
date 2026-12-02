import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { DestinationTipSource } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DestinationTipsService } from './destination-tips.service';
import { QueryDestinationTipsDto } from './dto/destination-tips.dto';

describe('DestinationTipsService', () => {
  const txUpdate = jest.fn();
  const prisma = {
    destinationTip: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    $transaction: jest.fn((cb: any) =>
      cb({
        destinationTip: {
          update: txUpdate,
        },
      }),
    ),
  };

  const service = new DestinationTipsService(prisma as never);

  beforeEach(() => jest.clearAllMocks());

  describe('findAll', () => {
    it('normalizes destinationKey, applies filters, and orders by destinationKey and sortOrder', async () => {
      prisma.destinationTip.findMany.mockResolvedValue([]);
      prisma.destinationTip.count.mockResolvedValue(0);

      const query = plainToInstance(QueryDestinationTipsDto, {
        destinationKey: 'Tóquio',
        active: 'true',
        source: DestinationTipSource.PLACEHOLDER,
        search: 'suica',
        page: '1',
        limit: '20',
      });
      const errors = await validate(query);
      expect(errors).toHaveLength(0);
      expect(query.active).toBe(true);

      const res = await service.findAll(query);

      expect(prisma.destinationTip.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            destinationKey: 'toquio',
            active: true,
            source: DestinationTipSource.PLACEHOLDER,
            OR: expect.any(Array),
          }),
          orderBy: [
            { destinationKey: 'asc' },
            { sortOrder: 'asc' },
            { createdAt: 'asc' },
          ],
          skip: 0,
          take: 20,
        }),
      );
      expect(res.meta).toEqual({ total: 0, page: 1, limit: 20, totalPages: 0 });
    });
  });

  describe('create', () => {
    it('derives normalized destinationKey and assigns next sortOrder when omitted', async () => {
      prisma.destinationTip.findFirst.mockResolvedValue({ sortOrder: 1 });
      prisma.destinationTip.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'tip-3', ...data }),
      );

      const created = await service.create({
        destinationName: 'São Paulo',
        title: '  Metrô nos horários de pico  ',
        body: '  Prefira horários fora do rush.  ',
      });

      expect(created).toMatchObject({
        destinationKey: 'sao-paulo',
        destinationName: 'São Paulo',
        title: 'Metrô nos horários de pico',
        body: 'Prefira horários fora do rush.',
        sortOrder: 2,
        active: true,
        source: DestinationTipSource.PLACEHOLDER,
      });
    });

    it('throws ConflictException when explicit sortOrder already exists for destinationKey', async () => {
      prisma.destinationTip.findUnique.mockResolvedValue({ id: 'tip-existing' });

      await expect(
        service.create({
          destinationName: 'Roma',
          title: 'Dica',
          body: 'Corpo',
          sortOrder: 0,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('update & setActive', () => {
    it('checks unique constraint on destinationKey/sortOrder change', async () => {
      prisma.destinationTip.findUnique
        .mockResolvedValueOnce({
          id: 'tip-1',
          destinationKey: 'roma',
          destinationName: 'Roma',
          sortOrder: 0,
        })
        .mockResolvedValueOnce({ id: 'tip-2' });

      await expect(
        service.update('tip-1', { sortOrder: 1 }),
      ).rejects.toThrow(ConflictException);
    });

    it('activates and deactivates an existing tip', async () => {
      prisma.destinationTip.findUnique.mockResolvedValue({ id: 'tip-1' });
      prisma.destinationTip.update.mockResolvedValue({
        id: 'tip-1',
        active: false,
      });

      const res = await service.setActive('tip-1', false);
      expect(prisma.destinationTip.update).toHaveBeenCalledWith({
        where: { id: 'tip-1' },
        data: { active: false },
      });
      expect(res.active).toBe(false);
    });
  });

  describe('reorder', () => {
    it('reorders tips in a 2-pass transaction to avoid (destinationKey, sortOrder) collisions', async () => {
      prisma.destinationTip.findMany.mockResolvedValue([
        { id: 'tip-a', destinationKey: 'roma', sortOrder: 0 },
        { id: 'tip-b', destinationKey: 'roma', sortOrder: 1 },
        { id: 'tip-c', destinationKey: 'roma', sortOrder: 2 },
      ]);
      txUpdate.mockImplementation(({ where, data }) =>
        Promise.resolve({ id: where.id, sortOrder: data.sortOrder }),
      );

      const result = await service.reorder({
        destinationKey: 'Roma',
        orderedIds: ['tip-b', 'tip-a'],
      });

      // Pass 1: negative temporary sortOrders for all 3 tips (including remaining tip-c)
      expect(txUpdate).toHaveBeenNthCalledWith(1, {
        where: { id: 'tip-b' },
        data: { sortOrder: -1 },
      });
      expect(txUpdate).toHaveBeenNthCalledWith(2, {
        where: { id: 'tip-a' },
        data: { sortOrder: -2 },
      });
      expect(txUpdate).toHaveBeenNthCalledWith(3, {
        where: { id: 'tip-c' },
        data: { sortOrder: -3 },
      });
      // Pass 2: final 0..2 sortOrders
      expect(txUpdate).toHaveBeenNthCalledWith(4, {
        where: { id: 'tip-b' },
        data: { sortOrder: 0 },
      });
      expect(txUpdate).toHaveBeenNthCalledWith(5, {
        where: { id: 'tip-a' },
        data: { sortOrder: 1 },
      });
      expect(txUpdate).toHaveBeenNthCalledWith(6, {
        where: { id: 'tip-c' },
        data: { sortOrder: 2 },
      });
      expect(result).toEqual([
        { id: 'tip-b', sortOrder: 0 },
        { id: 'tip-a', sortOrder: 1 },
        { id: 'tip-c', sortOrder: 2 },
      ]);
    });

    it('rejects duplicate ids or tips from another destinationKey', async () => {
      await expect(
        service.reorder({
          destinationKey: 'roma',
          orderedIds: ['tip-a', 'tip-a'],
        }),
      ).rejects.toThrow(BadRequestException);

      prisma.destinationTip.findMany.mockResolvedValue([
        { id: 'tip-a', destinationKey: 'roma', sortOrder: 0 },
      ]);
      await expect(
        service.reorder({
          destinationKey: 'roma',
          orderedIds: ['tip-other'],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when destinationKey has no tips', async () => {
      prisma.destinationTip.findMany.mockResolvedValue([]);
      await expect(
        service.reorder({
          destinationKey: 'paris',
          orderedIds: ['tip-1'],
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('deletes an existing tip and throws 404 when missing', async () => {
      prisma.destinationTip.findUnique.mockResolvedValueOnce({ id: 'tip-1' });
      prisma.destinationTip.delete.mockResolvedValueOnce({ id: 'tip-1' });

      await expect(service.remove('tip-1')).resolves.toEqual({ id: 'tip-1' });

      prisma.destinationTip.findUnique.mockResolvedValueOnce(null);
      await expect(service.remove('missing')).rejects.toThrow(NotFoundException);
    });
  });
});
