-- AlterTable
ALTER TABLE "blog_posts" ADD COLUMN "excerpt" TEXT,
ADD COLUMN "image" TEXT,
ADD COLUMN "readTime" TEXT,
ADD COLUMN "displayDate" TEXT;

-- CreateTable
CREATE TABLE "site_blog_guides" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED',
    "visible" BOOLEAN NOT NULL DEFAULT false,
    "payload" JSONB NOT NULL,
    "thirtySeconds" JSONB,
    "attractionPins" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_blog_guides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_blog_destinations" (
    "id" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "slug" TEXT,
    "status" TEXT NOT NULL,
    "visible" BOOLEAN NOT NULL DEFAULT false,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_blog_destinations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_blog_cms_destinations" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_blog_cms_destinations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_blog_itineraries" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "destinationSlug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED',
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_blog_itineraries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_blog_catalog_meta" (
    "id" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_blog_catalog_meta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "site_blog_guides_slug_key" ON "site_blog_guides"("slug");

-- CreateIndex
CREATE INDEX "site_blog_guides_city_idx" ON "site_blog_guides"("city");

-- CreateIndex
CREATE INDEX "site_blog_guides_country_idx" ON "site_blog_guides"("country");

-- CreateIndex
CREATE INDEX "site_blog_guides_status_idx" ON "site_blog_guides"("status");

-- CreateIndex
CREATE INDEX "site_blog_destinations_city_idx" ON "site_blog_destinations"("city");

-- CreateIndex
CREATE INDEX "site_blog_destinations_slug_idx" ON "site_blog_destinations"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "site_blog_cms_destinations_slug_key" ON "site_blog_cms_destinations"("slug");

-- CreateIndex
CREATE INDEX "site_blog_cms_destinations_name_idx" ON "site_blog_cms_destinations"("name");

-- CreateIndex
CREATE UNIQUE INDEX "site_blog_itineraries_slug_key" ON "site_blog_itineraries"("slug");

-- CreateIndex
CREATE INDEX "site_blog_itineraries_destinationSlug_idx" ON "site_blog_itineraries"("destinationSlug");
