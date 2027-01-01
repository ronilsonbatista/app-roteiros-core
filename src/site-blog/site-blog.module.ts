import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SiteBlogService } from './site-blog.service';
import { SiteBlogPublicController } from './site-blog-public.controller';
import { SiteBlogAdminController } from './site-blog-admin.controller';

@Module({
  imports: [PrismaModule],
  controllers: [SiteBlogPublicController, SiteBlogAdminController],
  providers: [SiteBlogService],
  exports: [SiteBlogService],
})
export class SiteBlogModule {}
