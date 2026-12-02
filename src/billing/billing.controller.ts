import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Headers,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiHeader,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiResponse,
} from '@nestjs/swagger';
import { BillingService } from './billing.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  CreateMockPurchaseDto,
  CheckoutQuoteDto,
  CheckoutPurchaseDto,
  CheckoutSummaryDto,
  CheckoutQuoteResponseDto,
  CheckoutResponseDto,
  ValidateCouponDto,
  ValidateCouponResponseDto,
  CreateCardIntentDto,
  CardIntentResponseDto,
  ExpirePurchaseResponseDto,
  PurchaseStatusResponseDto,
  BillingProductDto,
  BillingPurchaseSummaryDto,
} from './dto/billing.dto';

@ApiTags('Billing - App')
@Controller()
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('products')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Listar produtos ativos para compra' })
  @ApiOkResponse({
    description: 'Lista de produtos ativos',
    type: [BillingProductDto],
  })
  getProducts() {
    return this.billingService.getActiveProducts();
  }

  @Get('users/me/purchases')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Listar as compras do usuário logado' })
  @ApiOkResponse({
    description: 'Histórico de compras do usuário autenticado',
    type: [BillingPurchaseSummaryDto],
  })
  getMyPurchases(@CurrentUser() user: any) {
    return this.billingService.getUserPurchases(user.userId);
  }

  @Get('purchases/:id/status')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Obter status de pagamento de uma compra' })
  @ApiOkResponse({
    description: 'Status atual da compra e desbloqueio da viagem',
    type: PurchaseStatusResponseDto,
  })
  @ApiResponse({ status: 403, description: 'Compra não pertence ao usuário' })
  @ApiResponse({ status: 404, description: 'Compra não encontrada' })
  getPurchaseStatus(
    @CurrentUser() user: any,
    @Param('id') purchaseId: string,
  ): Promise<PurchaseStatusResponseDto> {
    return this.billingService.getPurchaseStatus(user.userId, purchaseId);
  }

  @Get('trips/:tripId/checkout-summary')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary:
      'Obter resumo de checkout para uma viagem (preço do backend por duração)',
  })
  @ApiOkResponse({
    description:
      'Resumo do checkout com produto, tabela de preço por duração (`days`, `tier`, `amount`) e disponibilidade dos meios de pagamento (PIX, CARD, APPLE_PAY, GOOGLE_PAY)',
    type: CheckoutSummaryDto,
  })
  @ApiResponse({ status: 404, description: 'Viagem ou produto não encontrado' })
  getCheckoutSummary(
    @CurrentUser() user: any,
    @Param('tripId') tripId: string,
  ): Promise<CheckoutSummaryDto> {
    return this.billingService.getCheckoutSummary(user.userId, tripId);
  }

  @Post('trips/:tripId/checkout-quote')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Simular quote de checkout com cupom (opcional)' })
  @ApiCreatedResponse({
    description: 'Cotação de checkout calculada no backend',
    type: CheckoutQuoteResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Cupom inválido ou expirado' })
  @ApiResponse({ status: 404, description: 'Viagem não encontrada' })
  getCheckoutQuote(
    @CurrentUser() user: any,
    @Param('tripId') tripId: string,
    @Body() dto: CheckoutQuoteDto,
  ): Promise<CheckoutQuoteResponseDto> {
    return this.billingService.getCheckoutQuote(user.userId, tripId, dto);
  }

  @Post('trips/:tripId/coupons/validate')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Validar cupom no Carrinho (soft: valid=false sem 400; preço sempre do backend)',
  })
  @ApiOkResponse({
    description: 'Resultado da validação do cupom e pricing atualizado',
    type: ValidateCouponResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Viagem não encontrada' })
  validateCoupon(
    @CurrentUser() user: any,
    @Param('tripId') tripId: string,
    @Body() dto: ValidateCouponDto,
  ): Promise<ValidateCouponResponseDto> {
    return this.billingService.validateCouponForTrip(user.userId, tripId, dto);
  }

  @Post('purchases/checkout')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary:
      'Criar cobrança e iniciar pagamento (PIX ou CARD; wallets rejeitados até config)',
  })
  @ApiHeader({ name: 'idempotency-key', required: false })
  @ApiCreatedResponse({
    description:
      'Cobrança iniciada com dados de pagamento (PIX ou confirmação)',
    type: CheckoutResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Método indisponível, cupom inválido ou dados incorretos',
  })
  @ApiResponse({ status: 404, description: 'Viagem não encontrada' })
  processCheckout(
    @CurrentUser() user: any,
    @Body() dto: CheckoutPurchaseDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<CheckoutResponseDto> {
    return this.billingService.processCheckoutPurchase(
      user.userId,
      dto,
      idempotencyKey,
      user.email,
    );
  }

  @Post('purchases/card-intent')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Stub de intent de cartão (sem cobrar). Confirme depois com POST /purchases/checkout + cardToken',
  })
  @ApiOkResponse({
    description: 'Intent de cartão preparada com chave pública e pricing',
    type: CardIntentResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Viagem não encontrada' })
  createCardIntent(
    @CurrentUser() user: any,
    @Body() dto: CreateCardIntentDto,
  ): Promise<CardIntentResponseDto> {
    return this.billingService.createCardIntent(user.userId, dto);
  }

  @Post('purchases/:id/expire')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Expirar cobrança PENDING (Pix abandon / TTL) e liberar novo checkout',
  })
  @ApiOkResponse({
    description: 'Cobrança expirada com sucesso',
    type: ExpirePurchaseResponseDto,
  })
  @ApiResponse({ status: 403, description: 'Compra não pertence ao usuário' })
  @ApiResponse({ status: 404, description: 'Compra não encontrada' })
  expirePurchase(
    @CurrentUser() user: any,
    @Param('id') purchaseId: string,
  ): Promise<ExpirePurchaseResponseDto> {
    return this.billingService.expirePurchase(user.userId, purchaseId);
  }

  @Post('webhooks/mercadopago')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Endpoint público para notificações Webhook do Mercado Pago',
  })
  @ApiHeader({ name: 'x-signature', required: false })
  @ApiHeader({ name: 'x-request-id', required: false })
  @ApiOkResponse({ description: 'Webhook recebido e processado' })
  handleMercadoPagoWebhook(
    @Headers() headers: Record<string, string>,
    @Body() body: any,
  ) {
    return this.billingService.handleMercadoPagoWebhook(headers, body);
  }

  @Post('purchases/mock')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Criar uma compra mockada (status PENDING)' })
  @ApiCreatedResponse({
    description: 'Compra mock criada',
    type: BillingPurchaseSummaryDto,
  })
  createPurchase(@CurrentUser() user: any, @Body() dto: CreateMockPurchaseDto) {
    return this.billingService.createMockPurchase(user.userId, dto);
  }

  @Post('purchases/:id/confirm-mock-payment')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Confirmar pagamento mock (muda status para PAID)' })
  @ApiCreatedResponse({
    description: 'Pagamento mock confirmado e viagem desbloqueada',
    type: BillingPurchaseSummaryDto,
  })
  confirmPayment(@CurrentUser() user: any, @Param('id') purchaseId: string) {
    return this.billingService.confirmMockPayment(user.userId, purchaseId);
  }
}
