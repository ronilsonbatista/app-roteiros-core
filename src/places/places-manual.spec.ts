import { Test } from '@nestjs/testing';
import { HttpException, HttpStatus } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FoursquarePlacesProvider } from './providers/foursquare-places.provider';
import { PlacesService } from './places.service';
import {
  decodeManualPlaceId,
  encodeManualPlaceId,
  placeProviderForId,
} from './place-provider.util';

describe('PlacesService manual local places', () => {
  const prisma = {
    itineraryItem: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    tripAccommodation: { findFirst: jest.fn() },
    baseAttraction: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    baseRestaurant: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    baseTrip: { findFirst: jest.fn(), findMany: jest.fn() },
    destinationTip: { findFirst: jest.fn() },
  };
  const provider = {
    searchPlaces: jest.fn(),
    getPlaceDetails: jest.fn(),
  };

  let service: PlacesService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        PlacesService,
        { provide: PrismaService, useValue: prisma },
        { provide: FoursquarePlacesProvider, useValue: provider },
      ],
    }).compile();
    service = module.get(PlacesService);
  });

  it('cria um lugar manual com nome, endereço e coordenadas sem chamar o provedor', async () => {
    const created = await service.createManualPlace({
      name: 'Coliseu',
      address: 'Piazza del Colosseo, Roma',
      latitude: 41.8902,
      longitude: 12.4922,
    });

    expect(created.providerPlaceId?.startsWith('manual:')).toBe(true);
    expect(created.providerPlaceId?.startsWith('ChIJ')).toBe(false);
    expect(placeProviderForId(created.providerPlaceId)).toBe('MANUAL');
    expect(created.name).toBe('Coliseu');
    expect(created.formattedAddress).toBe('Piazza del Colosseo, Roma');
    expect(created.latitude).toBe(41.8902);
    expect(created.longitude).toBe(12.4922);
    expect(provider.getPlaceDetails).not.toHaveBeenCalled();
    expect(provider.searchPlaces).not.toHaveBeenCalled();

    const details = await service.getPlaceDetails(created.providerPlaceId!);
    expect(details.name).toBe('Coliseu');
    expect(provider.getPlaceDetails).not.toHaveBeenCalled();
  });

  it('aceita lugar manual só com o nome', async () => {
    const created = await service.createManualPlace({ name: 'Mirante' });
    expect(decodeManualPlaceId(created.providerPlaceId)).toEqual({
      name: 'Mirante',
    });
    expect(created.latitude).toBeUndefined();
  });

  it('quando o lookup falha, o usuário salva o item com os dados manuais', async () => {
    prisma.itineraryItem.findUnique.mockResolvedValue({
      id: 'item-1',
      title: 'Ponto antigo',
      location: null,
      latitude: null,
      longitude: null,
      googleMapsLink: null,
      externalLink: null,
      tripDay: {
        dayNumber: 1,
        trip: {
          userId: 'user-1',
          createdFromGuestJourneys: [],
          purchases: [],
        },
      },
    });
    provider.getPlaceDetails.mockRejectedValue(
      new HttpException('Falha ao buscar lugares no provedor externo', 502),
    );
    prisma.itineraryItem.update.mockImplementation(({ data }) =>
      Promise.resolve({ id: 'item-1', ...data }),
    );

    const saved = await service.enrichItineraryItem('user-1', 'item-1', {
      providerPlaceId: 'fsq-missing',
      name: 'Trattoria Manual',
      address: 'Via dei Fori Imperiali, Roma',
      latitude: 41.89,
      longitude: 12.48,
    });

    expect(saved.placeProvider).toBe('MANUAL');
    expect(String(saved.providerPlaceId).startsWith('manual:')).toBe(true);
    expect(saved.title).toBe('Trattoria Manual');
    expect(saved.location).toBe('Via dei Fori Imperiali, Roma');
    expect(saved.latitude).toBe(41.89);
    expect(saved.longitude).toBe(12.48);
  });

  it('admin salva atração manual quando o id do provedor não resolve', async () => {
    prisma.baseAttraction.findUnique.mockResolvedValue({
      id: 'attr-1',
      address: null,
      latitude: null,
      longitude: null,
      googleMapsLink: null,
    });
    provider.getPlaceDetails.mockRejectedValue(
      new HttpException('Falha ao buscar lugares no provedor externo', HttpStatus.BAD_GATEWAY),
    );
    prisma.baseAttraction.update.mockImplementation(({ data }) =>
      Promise.resolve({ id: 'attr-1', ...data }),
    );

    const saved = await service.enrichBaseAttraction('attr-1', {
      providerPlaceId: 'fsq-missing',
      name: 'Fórum Romano',
      address: 'Via della Salara Vecchia, Roma',
      latitude: 41.8925,
      longitude: 12.4853,
    });

    expect(saved.placeProvider).toBe('MANUAL');
    expect(saved.address).toBe('Via della Salara Vecchia, Roma');
    expect(saved.latitude).toBe(41.8925);
  });

  it('id manual redondo preserva nome e endereço', () => {
    const id = encodeManualPlaceId({
      name: 'Hotel',
      address: 'Via Nazionale, 22',
    });
    expect(decodeManualPlaceId(id)).toEqual({
      name: 'Hotel',
      address: 'Via Nazionale, 22',
    });
  });
});
