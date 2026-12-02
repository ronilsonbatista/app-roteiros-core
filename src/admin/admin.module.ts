import { AiModule } from '../ai/ai.module';
import { ItineraryEditorController } from './itinerary-editor.controller';
import { ItineraryEditorService } from './itinerary-editor.service';
import { Module } from '@nestjs/common';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';
import { BaseTripsModule } from './base-trips/base-trips.module';
import { AdminTripsController } from './admin-trips.controller';
import { AdminTripsService } from './admin-trips.service';
import { AuditService } from './audit/audit.service';
import { CustomersService } from './customers/customers.service';
import {
  CustomersController,
  LeadsController,
} from './customers/customers.controller';
import { MarketingService } from './marketing/marketing.service';
import {
  MarketingSegmentsController,
  MarketingTemplatesController,
  MarketingCampaignsController,
} from './marketing/marketing.controller';
import { BlogService } from './blog/blog.service';
import { BlogController } from './blog/blog.controller';
import { BlogPublicController } from './blog/blog-public.controller';
import { AiIntelligenceService } from './ai-intelligence/ai-intelligence.service';
import { AiIntelligenceController } from './ai-intelligence/ai-intelligence.controller';
import { SystemService } from './system/system.service';
import { SystemController } from './system/system.controller';
import { CompanyExpensesService } from './company-expenses/company-expenses.service';
import { CompanyExpensesController } from './company-expenses/company-expenses.controller';
import { DestinationTipsService } from './destination-tips/destination-tips.service';
import { DestinationTipsController } from './destination-tips/destination-tips.controller';
import { EmailModule } from '../email/email.module';
import { PlacesModule } from '../places/places.module';

@Module({
  imports: [BaseTripsModule, EmailModule, AiModule, PlacesModule],
  providers: [
    ItineraryEditorService,
    AdminService,
    AdminTripsService,
    AuditService,
    CustomersService,
    MarketingService,
    BlogService,
    AiIntelligenceService,
    SystemService,
    CompanyExpensesService,
    DestinationTipsService,
  ],
  controllers: [
    ItineraryEditorController,
    AdminController,
    AdminTripsController,
    CustomersController,
    LeadsController,
    MarketingSegmentsController,
    MarketingTemplatesController,
    MarketingCampaignsController,
    BlogController,
    BlogPublicController,
    AiIntelligenceController,
    SystemController,
    CompanyExpensesController,
    DestinationTipsController,
  ],
  exports: [
    AuditService,
    CustomersService,
    MarketingService,
    BlogService,
    AiIntelligenceService,
    SystemService,
    CompanyExpensesService,
    DestinationTipsService,
  ],
})
export class AdminModule {}
