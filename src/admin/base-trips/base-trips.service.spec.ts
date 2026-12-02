import 'reflect-metadata';
import { ConflictException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BaseTripsService } from './base-trips.service';
import { CreateBaseTripDto } from './dto/create-base-trip.dto';
import { UpdateBaseTripDto } from './dto/update-base-trip.dto';

describe('BaseTripsService & Home Destination DTOs', () => {
  const prisma = {
    baseTrip: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
  const service = new BaseTripsService(prisma as never);

  beforeEach(() => jest.clearAllMocks());

  it('validates slug, cardImage, homeSortOrder and providerPlaceId in CreateBaseTripDto', async () => {
    const dto = plainToInstance(CreateBaseTripDto, {
      title: 'Destaque: Roma',
      destination: 'Roma',
      numberOfDays: 5,
      slug: 'roma',
      cardImage: 'https://cdn.example.com/roma-card.jpg',
      homeSortOrder: 0,
      providerPlaceId: 'ChIJu46S-ZZhLxMROG5lkwZ3D7k',
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors).toHaveLength(0);
  });

  it('allows null homeSortOrder and nullable Home fields in UpdateBaseTripDto', async () => {
    const dto = plainToInstance(UpdateBaseTripDto, {
      slug: null,
      cardImage: null,
      homeSortOrder: null,
      providerPlaceId: null,
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors).toHaveLength(0);
    expect(dto.homeSortOrder).toBeNull();
  });

  it('rejects negative homeSortOrder', async () => {
    const dto = plainToInstance(UpdateBaseTripDto, {
      homeSortOrder: -1,
    });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('normalizes Home fields on createBaseTrip and checks unique slug', async () => {
    prisma.baseTrip.findUnique.mockResolvedValue(null);
    prisma.baseTrip.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: 'bt-1', ...data }),
    );

    const created = await service.createBaseTrip('admin-1', {
      title: 'Destaque: Roma',
      destination: 'Roma',
      numberOfDays: 4,
      slug: '  ROMA  ',
      cardImage: '  https://cdn.example.com/roma.jpg  ',
      homeSortOrder: 2,
      providerPlaceId: '  ChIJ123  ',
    });

    expect(prisma.baseTrip.findUnique).toHaveBeenCalledWith({
      where: { slug: 'roma' },
      select: { id: true },
    });
    expect(created).toMatchObject({
      slug: 'roma',
      cardImage: 'https://cdn.example.com/roma.jpg',
      homeSortOrder: 2,
      providerPlaceId: 'ChIJ123',
      createdByAdminId: 'admin-1',
    });
  });

  it('throws ConflictException when slug is already in use by another BaseTrip', async () => {
    prisma.baseTrip.findUnique
      .mockResolvedValueOnce({ id: 'bt-1', days: [] }) // findOneBaseTrip
      .mockResolvedValueOnce({ id: 'bt-other' }); // assertUniqueSlug

    await expect(
      service.updateBaseTrip('bt-1', { slug: 'roma' }),
    ).rejects.toThrow(ConflictException);
  });
});
