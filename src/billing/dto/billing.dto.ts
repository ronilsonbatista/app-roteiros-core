import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsDateString,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProductType, DiscountType } from '@prisma/client';

export enum PaymentMethodType {
  PIX = 'PIX',
  CARD = 'CARD',
  /** Wallet prep — rejected at checkout until Ronilson configures Apple Pay + MP. */
  APPLE_PAY = 'APPLE_PAY',
  /** Wallet prep — rejected at checkout until Ronilson configures Google Pay + MP. */
  GOOGLE_PAY = 'GOOGLE_PAY',
}

export enum PaymentMethodAvailabilityStatus {
  AVAILABLE = 'AVAILABLE',
  COMING_SOON = 'COMING_SOON',
  REQUIRES_CONFIG = 'REQUIRES_CONFIG',
}

export class PaymentMethodAvailabilityDto {
  @ApiProperty({ enum: PaymentMethodType })
  method: PaymentMethodType;

  @ApiProperty()
  available: boolean;

  @ApiProperty({ enum: PaymentMethodAvailabilityStatus })
  status: PaymentMethodAvailabilityStatus;

  @ApiPropertyOptional()
  reason?: string;
}

export class CreateProductDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ enum: ProductType })
  @IsEnum(ProductType)
  type: ProductType;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  price: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  currency?: string;
}

export class UpdateProductDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ enum: ProductType })
  @IsEnum(ProductType)
  @IsOptional()
  type?: ProductType;

  @ApiPropertyOptional()
  @IsNumber()
  @Min(0)
  @IsOptional()
  price?: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  currency?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

export class CreateCouponDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty({ enum: DiscountType })
  @IsEnum(DiscountType)
  discountType: DiscountType;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  discountValue: number;

  @ApiPropertyOptional({
    enum: ProductType,
    default: ProductType.ITINERARY_FULL_ACCESS,
  })
  @IsEnum(ProductType)
  @IsOptional()
  productType?: ProductType;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  startsAt?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  expiresAt?: string;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

export class UpdateCouponDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  code?: string;

  @ApiPropertyOptional({ enum: DiscountType })
  @IsEnum(DiscountType)
  @IsOptional()
  discountType?: DiscountType;

  @ApiPropertyOptional()
  @IsNumber()
  @Min(0.01)
  @IsOptional()
  discountValue?: number;

  @ApiPropertyOptional({ enum: ProductType })
  @IsEnum(ProductType)
  @IsOptional()
  productType?: ProductType;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  startsAt?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  expiresAt?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

export class CreateMockPurchaseDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  productId: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  tripId?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  idempotencyKey?: string;
}

export class CheckoutQuoteDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  couponCode?: string;
}

export class ValidateCouponDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  couponCode: string;
}

export class CheckoutPurchaseDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  tripId: string;

  @ApiProperty({ enum: PaymentMethodType })
  @IsEnum(PaymentMethodType)
  paymentMethod: PaymentMethodType;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  couponCode?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  cardToken?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsNumber()
  @IsOptional()
  installments?: number;
}

export class CreateCardIntentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  tripId: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  couponCode?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsNumber()
  @IsOptional()
  installments?: number;
}

export class ExpirePurchaseResponseDto {
  @ApiProperty()
  purchaseId: string;

  @ApiProperty()
  status: string;

  @ApiPropertyOptional()
  expiredAt?: Date;

  @ApiPropertyOptional()
  message?: string;
}

export class CheckoutPricingDto {
  @ApiProperty({
    description: 'List price before coupon (duration-based BRL)',
    example: 99.9,
  })
  originalAmount: number;

  @ApiProperty({ example: 0 })
  discountAmount: number;

  @ApiProperty({
    description: 'Amount to charge after coupon',
    example: 99.9,
  })
  finalAmount: number;

  @ApiProperty({ example: 'BRL' })
  currency: string;

  /** Alias of list price (same as originalAmount) for clear client mapping. */
  @ApiProperty({ example: 99.9 })
  amount: number;

  @ApiProperty({
    description: 'Trip length used for the duration pricing tier',
    example: 7,
  })
  days: number;

  @ApiProperty({
    description: 'Duration pricing tier',
    enum: ['UP_TO_7', 'FROM_8_TO_12', 'FROM_13'],
    example: 'UP_TO_7',
  })
  tier: 'UP_TO_7' | 'FROM_8_TO_12' | 'FROM_13';
}

export class CheckoutProductDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  type: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional()
  description?: string;
}

export class CheckoutCouponDto {
  @ApiProperty()
  code: string;

  @ApiProperty()
  applied: boolean;

  @ApiProperty()
  discountType: string;

  @ApiProperty()
  discountValue: number;

  @ApiPropertyOptional()
  description?: string;
}

export class ValidateCouponResponseDto {
  @ApiProperty()
  valid: boolean;

  @ApiPropertyOptional()
  code?: string;

  @ApiPropertyOptional()
  reason?: string;

  @ApiPropertyOptional({ type: () => CheckoutPricingDto })
  pricing?: CheckoutPricingDto;

  @ApiPropertyOptional({ type: () => CheckoutCouponDto })
  coupon?: CheckoutCouponDto;
}

export class CardIntentResponseDto {
  @ApiProperty()
  intentId: string;

  @ApiProperty()
  tripId: string;

  @ApiProperty({ enum: ['REQUIRES_CONFIRMATION', 'READY', 'UNSUPPORTED'] })
  status: 'REQUIRES_CONFIRMATION' | 'READY' | 'UNSUPPORTED';

  @ApiPropertyOptional()
  publicKey?: string;

  @ApiProperty()
  amount: number;

  @ApiProperty()
  currency: string;

  @ApiPropertyOptional()
  clientSecret?: string;

  @ApiPropertyOptional()
  expiresAt?: string;

  @ApiPropertyOptional()
  message?: string;

  @ApiPropertyOptional({ type: () => CheckoutPricingDto })
  pricing?: CheckoutPricingDto;
}

export class CheckoutSummaryDto {
  @ApiProperty()
  tripId: string;

  @ApiProperty()
  alreadyUnlocked: boolean;

  @ApiProperty()
  product: CheckoutProductDto;

  @ApiProperty()
  pricing: CheckoutPricingDto;

  @ApiPropertyOptional({ type: CheckoutCouponDto })
  coupon?: CheckoutCouponDto;

  @ApiPropertyOptional()
  existingPurchaseId?: string;

  @ApiPropertyOptional()
  existingPurchaseStatus?: string;

  /** Methods accepted by POST /purchases/checkout today (PIX, CARD). */
  @ApiProperty({ type: [String] })
  supportedPaymentMethods: string[];

  /** Full Carrinho matrix including wallet prep (Apple/Google Pay). */
  @ApiProperty({ type: [PaymentMethodAvailabilityDto] })
  paymentMethodAvailability: PaymentMethodAvailabilityDto[];
}

export class CheckoutQuoteResponseDto {
  @ApiProperty()
  tripId: string;

  @ApiProperty()
  alreadyUnlocked: boolean;

  @ApiProperty()
  product: CheckoutProductDto;

  @ApiProperty()
  pricing: CheckoutPricingDto;

  @ApiPropertyOptional({ type: CheckoutCouponDto })
  coupon?: CheckoutCouponDto;

  @ApiProperty({ type: [String] })
  supportedPaymentMethods: string[];

  @ApiProperty({ type: [PaymentMethodAvailabilityDto] })
  paymentMethodAvailability: PaymentMethodAvailabilityDto[];

  @ApiPropertyOptional()
  existingPurchaseId?: string;

  @ApiPropertyOptional()
  existingPurchaseStatus?: string;
}

export class PixDetailsDto {
  @ApiPropertyOptional()
  copyPaste?: string;

  @ApiPropertyOptional()
  qrCodeBase64?: string;

  @ApiPropertyOptional()
  expiresAt?: string;

  @ApiPropertyOptional()
  ticketUrl?: string;
}

export class CheckoutResponseDto {
  @ApiProperty()
  purchaseId: string;

  @ApiProperty()
  status: string;

  @ApiProperty()
  amount: number;

  @ApiProperty()
  currency: string;

  @ApiProperty()
  paymentMethod: string;

  @ApiPropertyOptional({ type: PixDetailsDto })
  pixDetails?: PixDetailsDto;

  @ApiPropertyOptional({ type: CheckoutPricingDto })
  pricing?: CheckoutPricingDto;
}

export class PurchaseStatusResponseDto {
  @ApiProperty()
  purchaseId: string;

  @ApiProperty()
  status: string;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  paidAt?: Date | null;

  @ApiProperty()
  premiumUnlocked: boolean;

  @ApiPropertyOptional({ type: PixDetailsDto })
  pixDetails?: PixDetailsDto;
}

export class BillingProductDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;

  @ApiProperty({ enum: ProductType })
  type: ProductType;

  @ApiProperty({ example: 99.9 })
  price: number;

  @ApiProperty({ example: 'BRL' })
  currency: string;

  @ApiProperty({ example: true })
  active: boolean;
}

export class BillingPurchaseTripRefDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;
}

export class BillingPurchaseSummaryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  userId: string;

  @ApiProperty()
  productId: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  tripId?: string | null;

  @ApiProperty({ example: 'PAID' })
  status: string;

  @ApiProperty({ example: 99.9 })
  amount: number;

  @ApiPropertyOptional({ nullable: true, type: Number })
  originalAmount?: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  discountAmount?: number | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  finalAmount?: number | null;

  @ApiProperty({ example: 'BRL' })
  currency: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  paymentMethod?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  paidAt?: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiPropertyOptional({ type: BillingProductDto })
  product?: BillingProductDto;

  @ApiPropertyOptional({ type: BillingPurchaseTripRefDto, nullable: true })
  trip?: BillingPurchaseTripRefDto | null;
}
