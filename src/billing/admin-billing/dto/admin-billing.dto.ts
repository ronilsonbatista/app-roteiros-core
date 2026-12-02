import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DiscountType, ProductType, PurchaseStatus } from '@prisma/client';
import { TripPricingTier } from '../../trip-pricing';

export type AdminPricingMode = 'DURATION_TIERS' | 'FIXED_PRODUCT_PRICE';

export class AdminPricingTierDto {
  @ApiProperty({ enum: TripPricingTier, example: TripPricingTier.UP_TO_7 })
  tier: TripPricingTier;

  @ApiProperty({ example: 'Até 7 dias' })
  label: string;

  @ApiProperty({ example: 1 })
  minDays: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 7,
    description: 'Limite máximo de dias da faixa (null = sem limite superior)',
  })
  maxDays: number | null;

  @ApiProperty({ example: 99.9, description: 'Preço de tabela em BRL' })
  amount: number;

  @ApiProperty({ example: '99.90' })
  amountDecimal: string;

  @ApiProperty({ example: 'BRL' })
  currency: string;
}

export class AdminPricingTiersResponseDto {
  @ApiProperty({
    enum: ProductType,
    example: ProductType.ITINERARY_FULL_ACCESS,
  })
  productType: ProductType;

  @ApiProperty({
    enum: ['DURATION_TIERS', 'FIXED_PRODUCT_PRICE'],
    example: 'DURATION_TIERS',
  })
  pricingMode: AdminPricingMode;

  @ApiProperty({ example: 'BRL' })
  currency: string;

  @ApiProperty({
    example: false,
    description: 'Indica se as faixas podem ser editadas em runtime via banco',
  })
  editable: boolean;

  @ApiProperty({
    example:
      'ITINERARY_FULL_ACCESS usa preço canônico por duração da viagem definido no Core; Product.price não altera o valor cobrado no checkout.',
  })
  note: string;

  @ApiProperty({ type: [AdminPricingTierDto] })
  tiers: AdminPricingTierDto[];
}

export class AdminProductResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;

  @ApiProperty({ enum: ProductType })
  type: ProductType;

  @ApiProperty({
    example: 99.9,
    description:
      'Valor cadastrado em BRL decimal (ignorado no checkout para ITINERARY_FULL_ACCESS, que usa faixas por duração)',
  })
  price: number;

  @ApiProperty({ example: 'BRL' })
  currency: string;

  @ApiProperty()
  active: boolean;

  @ApiProperty({
    enum: ['DURATION_TIERS', 'FIXED_PRODUCT_PRICE'],
    example: 'DURATION_TIERS',
  })
  pricingMode: AdminPricingMode;

  @ApiProperty({
    example: true,
    description: 'True quando o checkout usa tabela canônica por dias da viagem',
  })
  usesDurationTiers: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class AdminCouponResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'WELCOME10' })
  code: string;

  @ApiProperty({ enum: DiscountType })
  discountType: DiscountType;

  @ApiProperty({ example: 10 })
  discountValue: number;

  @ApiProperty()
  active: boolean;

  @ApiPropertyOptional({ enum: ProductType, nullable: true })
  productType?: ProductType | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  startsAt?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  expiresAt?: Date | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class AdminPurchaseUserSummaryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  fullName: string;
}

export class AdminPurchaseProductSummaryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: ProductType })
  type: ProductType;
}

export class AdminPurchaseCouponSummaryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty({ enum: DiscountType })
  discountType: DiscountType;

  @ApiProperty()
  discountValue: number;
}

export class AdminPurchaseTripCountDto {
  @ApiProperty({ example: 7 })
  days: number;
}

export class AdminPurchaseTripSummaryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiPropertyOptional()
  destination?: string;

  @ApiPropertyOptional({ nullable: true, type: Date })
  startDate?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  endDate?: Date | null;

  @ApiPropertyOptional({ type: AdminPurchaseTripCountDto })
  _count?: AdminPurchaseTripCountDto;
}

export class AdminPurchaseResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  userId: string;

  @ApiProperty()
  productId: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  couponId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  tripId?: string | null;

  @ApiProperty({ enum: PurchaseStatus })
  status: PurchaseStatus;

  @ApiProperty({ example: 99.9, description: 'Valor em BRL decimal' })
  amount: number;

  @ApiProperty({ example: 99.9, description: 'Valor de tabela em BRL decimal' })
  originalAmount: number;

  @ApiProperty({ example: 0, description: 'Desconto em BRL decimal' })
  discountAmount: number;

  @ApiProperty({ example: 99.9, description: 'Valor final em BRL decimal' })
  finalAmount: number;

  @ApiProperty({ example: 'BRL' })
  currency: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  provider?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  providerPaymentId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  paymentMethod?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  mockPaymentId?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    example: 7,
    description: 'Quantidade de dias da viagem usada para auditar a faixa de preço',
  })
  days: number | null;

  @ApiPropertyOptional({
    enum: TripPricingTier,
    nullable: true,
    example: TripPricingTier.UP_TO_7,
    description: 'Faixa de duração aplicada para ITINERARY_FULL_ACCESS',
  })
  tier: TripPricingTier | null;

  @ApiProperty({
    enum: ['DURATION_TIERS', 'FIXED_PRODUCT_PRICE'],
    example: 'DURATION_TIERS',
  })
  pricingMode: AdminPricingMode;

  @ApiPropertyOptional({ nullable: true, type: Date })
  paidAt?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  cancelledAt?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  expiredAt?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  refundedAt?: Date | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  chargebackAt?: Date | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiPropertyOptional({ type: AdminPurchaseUserSummaryDto })
  user?: AdminPurchaseUserSummaryDto;

  @ApiPropertyOptional({ type: AdminPurchaseProductSummaryDto })
  product?: AdminPurchaseProductSummaryDto;

  @ApiPropertyOptional({
    type: AdminPurchaseCouponSummaryDto,
    nullable: true,
  })
  coupon?: AdminPurchaseCouponSummaryDto | null;

  @ApiPropertyOptional({
    type: AdminPurchaseTripSummaryDto,
    nullable: true,
  })
  trip?: AdminPurchaseTripSummaryDto | null;
}

export class AdminBillingPaginationMetaDto {
  @ApiProperty({ example: 42 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ example: 5 })
  totalPages: number;
}

export class AdminPurchaseListResponseDto {
  @ApiProperty({ type: [AdminPurchaseResponseDto] })
  data: AdminPurchaseResponseDto[];

  @ApiProperty({ type: AdminBillingPaginationMetaDto })
  meta: AdminBillingPaginationMetaDto;
}
