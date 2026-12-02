import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { Prisma, ProductType, PurchaseStatus } from '@prisma/client';
import { BillingService } from '../billing.service';
import { AdminBillingController } from './admin-billing.controller';
import { PrismaService } from '../../prisma/prisma.service';
import { MockPaymentProvider } from '../providers/mock-payment.provider';
import { MercadoPagoPaymentProvider } from '../providers/mercadopago-payment.provider';
import { TripPricingTier } from '../trip-pricing';

describe('AdminBillingController & BillingService (Admin pricing-tiers & purchase audit)', () => {
  let controller: AdminBillingController;
  let service: BillingService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      product: {
        findMany: jest.fn(),
      },
      purchase: {
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AdminBillingController],
      providers: [
        BillingService,
        MockPaymentProvider,
        MercadoPagoPaymentProvider,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    controller = module.get(AdminBillingController);
    service = module.get(BillingService);
  });

  describe('GET /admin/billing/pricing-tiers', () => {
    it('returns the canonical 3 duration tiers in BRL', () => {
      const res = controller.getPricingTiers();

      expect(res.productType).toBe(ProductType.ITINERARY_FULL_ACCESS);
      expect(res.pricingMode).toBe('DURATION_TIERS');
      expect(res.currency).toBe('BRL');
      expect(res.editable).toBe(false);
      expect(res.tiers).toEqual([
        expect.objectContaining({
          tier: TripPricingTier.UP_TO_7,
          minDays: 1,
          maxDays: 7,
          amount: 99.9,
          amountDecimal: '99.90',
          currency: 'BRL',
        }),
        expect.objectContaining({
          tier: TripPricingTier.FROM_8_TO_12,
          minDays: 8,
          maxDays: 12,
          amount: 119.9,
          amountDecimal: '119.90',
          currency: 'BRL',
        }),
        expect.objectContaining({
          tier: TripPricingTier.FROM_13,
          minDays: 13,
          maxDays: null,
          amount: 139.9,
          amountDecimal: '139.90',
          currency: 'BRL',
        }),
      ]);
    });
  });

  describe('getAdminProducts', () => {
    it('flags ITINERARY_FULL_ACCESS with DURATION_TIERS and other products with FIXED_PRODUCT_PRICE', async () => {
      prisma.product.findMany.mockResolvedValue([
        {
          id: 'p1',
          name: 'Acesso Completo',
          type: ProductType.ITINERARY_FULL_ACCESS,
          price: new Prisma.Decimal('99.90'),
          currency: 'BRL',
          active: true,
        },
        {
          id: 'p2',
          name: 'Créditos IA',
          type: ProductType.AI_CREDITS,
          price: new Prisma.Decimal('29.90'),
          currency: 'BRL',
          active: true,
        },
      ]);

      const products = await service.getAdminProducts();
      expect(products[0]).toMatchObject({
        id: 'p1',
        pricingMode: 'DURATION_TIERS',
        usesDurationTiers: true,
      });
      expect(products[1]).toMatchObject({
        id: 'p2',
        pricingMode: 'FIXED_PRODUCT_PRICE',
        usesDurationTiers: false,
      });
    });
  });

  describe('getAdminPurchases', () => {
    it('computes days, tier and pricingMode for each purchase', async () => {
      prisma.purchase.findMany.mockResolvedValue([
        {
          id: 'pur-1',
          status: PurchaseStatus.PAID,
          product: { id: 'p1', name: 'Full', type: ProductType.ITINERARY_FULL_ACCESS },
          trip: {
            id: 't1',
            title: 'Europa 10 dias',
            destination: 'Roma',
            startDate: new Date('2026-07-01T00:00:00.000Z'),
            endDate: new Date('2026-07-10T00:00:00.000Z'),
            _count: { days: 10 },
          },
        },
        {
          id: 'pur-2',
          status: PurchaseStatus.PAID,
          product: { id: 'p1', name: 'Full', type: ProductType.ITINERARY_FULL_ACCESS },
          trip: {
            id: 't2',
            title: 'Japão 15 dias',
            destination: 'Tóquio',
            startDate: new Date('2026-08-01T00:00:00.000Z'),
            endDate: new Date('2026-08-15T00:00:00.000Z'),
            _count: { days: 0 },
          },
        },
        {
          id: 'pur-3',
          status: PurchaseStatus.PENDING,
          product: { id: 'p2', name: 'Créditos', type: ProductType.AI_CREDITS },
          trip: null,
        },
      ]);
      prisma.purchase.count.mockResolvedValue(3);

      const result = await service.getAdminPurchases(1, 10, {});

      expect(result.meta).toEqual({
        total: 3,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
      expect(result.data[0]).toMatchObject({
        id: 'pur-1',
        days: 10,
        tier: TripPricingTier.FROM_8_TO_12,
        pricingMode: 'DURATION_TIERS',
      });
      expect(result.data[1]).toMatchObject({
        id: 'pur-2',
        days: 15,
        tier: TripPricingTier.FROM_13,
        pricingMode: 'DURATION_TIERS',
      });
      expect(result.data[2]).toMatchObject({
        id: 'pur-3',
        days: null,
        tier: null,
        pricingMode: 'FIXED_PRODUCT_PRICE',
      });
    });
  });

  describe('getAdminPurchaseDetails', () => {
    it('returns days, tier, pricingMode and strips user.passwordHash', async () => {
      prisma.purchase.findUnique.mockResolvedValue({
        id: 'pur-9',
        status: PurchaseStatus.PAID,
        user: {
          id: 'u1',
          email: 'user@test.com',
          fullName: 'Test User',
          passwordHash: 'secret-hash',
        },
        product: {
          id: 'p1',
          name: 'Full',
          type: ProductType.ITINERARY_FULL_ACCESS,
        },
        coupon: null,
        trip: {
          id: 't1',
          title: 'Paris 5 dias',
          startDate: new Date('2026-06-01T00:00:00.000Z'),
          endDate: new Date('2026-06-05T00:00:00.000Z'),
          _count: { days: 5 },
        },
      });

      const detail = await service.getAdminPurchaseDetails('pur-9');

      expect(detail.days).toBe(5);
      expect(detail.tier).toBe(TripPricingTier.UP_TO_7);
      expect(detail.pricingMode).toBe('DURATION_TIERS');
      expect((detail.user as any).passwordHash).toBeUndefined();
      expect(detail.user.email).toBe('user@test.com');
    });

    it('throws NotFoundException when purchase does not exist', async () => {
      prisma.purchase.findUnique.mockResolvedValue(null);
      await expect(service.getAdminPurchaseDetails('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
