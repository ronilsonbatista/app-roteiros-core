import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { BillingService } from '../billing.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { PurchaseStatus, Role } from '@prisma/client';
import {
  CreateProductDto,
  UpdateProductDto,
  CreateCouponDto,
  UpdateCouponDto,
} from '../dto/billing.dto';
import {
  AdminCouponResponseDto,
  AdminPricingTiersResponseDto,
  AdminProductResponseDto,
  AdminPurchaseListResponseDto,
  AdminPurchaseResponseDto,
} from './dto/admin-billing.dto';

@ApiTags('Admin - Billing')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminBillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('billing/pricing-tiers')
  @ApiOperation({
    summary: 'Listar tabela canônica de preços por duração de viagem (Admin)',
  })
  @ApiResponse({
    status: 200,
    description:
      'Faixas de preço por duração para ITINERARY_FULL_ACCESS (BRL decimal)',
    type: AdminPricingTiersResponseDto,
  })
  getPricingTiers(): AdminPricingTiersResponseDto {
    return this.billingService.getAdminPricingTiers();
  }

  @Post('products')
  @ApiOperation({ summary: 'Criar um produto (Admin)' })
  @ApiResponse({
    status: 201,
    description: 'Produto criado',
    type: AdminProductResponseDto,
  })
  createProduct(@Body() dto: CreateProductDto) {
    return this.billingService.createProduct(dto);
  }

  @Get('products')
  @ApiOperation({ summary: 'Listar todos os produtos (Admin)' })
  @ApiResponse({
    status: 200,
    description:
      'Lista de produtos com sinalização de modo de precificação (DURATION_TIERS vs FIXED_PRODUCT_PRICE)',
    type: [AdminProductResponseDto],
  })
  getProducts() {
    return this.billingService.getAdminProducts();
  }

  @Patch('products/:id')
  @ApiOperation({ summary: 'Editar um produto (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Produto atualizado',
    type: AdminProductResponseDto,
  })
  updateProduct(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return this.billingService.updateProduct(id, dto);
  }

  @Patch('products/:id/deactivate')
  @ApiOperation({ summary: 'Desativar um produto (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Produto desativado',
    type: AdminProductResponseDto,
  })
  deactivateProduct(@Param('id') id: string) {
    return this.billingService.deactivateProduct(id);
  }

  @Post('coupons')
  @ApiOperation({ summary: 'Criar um cupom de desconto (Admin)' })
  @ApiResponse({
    status: 201,
    description: 'Cupom criado',
    type: AdminCouponResponseDto,
  })
  createCoupon(@Body() dto: CreateCouponDto) {
    return this.billingService.createCoupon(dto);
  }

  @Get('coupons')
  @ApiOperation({ summary: 'Listar todos os cupons de desconto (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Lista de cupons',
    type: [AdminCouponResponseDto],
  })
  getCoupons() {
    return this.billingService.getAdminCoupons();
  }

  @Get('coupons/:id')
  @ApiOperation({ summary: 'Detalhes de um cupom (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Detalhes do cupom e compras vinculadas',
    type: AdminCouponResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Cupom não encontrado' })
  getCouponDetails(@Param('id') id: string) {
    return this.billingService.getAdminCouponDetails(id);
  }

  @Patch('coupons/:id')
  @ApiOperation({ summary: 'Editar um cupom (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Cupom atualizado',
    type: AdminCouponResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Cupom não encontrado' })
  updateCoupon(@Param('id') id: string, @Body() dto: UpdateCouponDto) {
    return this.billingService.updateCoupon(id, dto);
  }

  @Patch('coupons/:id/deactivate')
  @ApiOperation({ summary: 'Desativar um cupom (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Cupom desativado',
    type: AdminCouponResponseDto,
  })
  deactivateCoupon(@Param('id') id: string) {
    return this.billingService.deactivateCoupon(id);
  }

  @Get('purchases')
  @ApiOperation({ summary: 'Listar todas as compras (Admin)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, enum: PurchaseStatus })
  @ApiQuery({ name: 'userId', required: false, type: String })
  @ApiQuery({ name: 'productId', required: false, type: String })
  @ApiQuery({ name: 'tripId', required: false, type: String })
  @ApiResponse({
    status: 200,
    description: 'Lista paginada de compras com days, tier e pricingMode',
    type: AdminPurchaseListResponseDto,
  })
  getPurchases(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('userId') userId?: string,
    @Query('productId') productId?: string,
    @Query('tripId') tripId?: string,
  ) {
    const pageNumber = page ? parseInt(page, 10) : 1;
    const limitNumber = limit ? parseInt(limit, 10) : 10;
    return this.billingService.getAdminPurchases(pageNumber, limitNumber, {
      status,
      userId,
      productId,
      tripId,
    });
  }

  @Get('purchases/:id')
  @ApiOperation({ summary: 'Detalhes de uma compra (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Detalhes da compra com days, tier e pricingMode',
    type: AdminPurchaseResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Compra não encontrada' })
  getPurchaseDetails(@Param('id') id: string) {
    return this.billingService.getAdminPurchaseDetails(id);
  }
}
