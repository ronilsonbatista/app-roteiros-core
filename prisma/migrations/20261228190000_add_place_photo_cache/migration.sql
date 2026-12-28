-- CreateTable
CREATE TABLE "place_photo_cache" (
    "id" TEXT NOT NULL,
    "cacheKey" TEXT NOT NULL,
    "providerPlaceId" TEXT,
    "status" TEXT NOT NULL,
    "photoUri" TEXT,
    "storageKey" TEXT,
    "fileName" TEXT,
    "widthPx" INTEGER,
    "heightPx" INTEGER,
    "authorName" TEXT,
    "licenseName" TEXT,
    "licenseUrl" TEXT,
    "sourcePageUrl" TEXT,
    "wikidataId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "place_photo_cache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "place_photo_cache_cacheKey_key" ON "place_photo_cache"("cacheKey");

-- CreateIndex
CREATE INDEX "place_photo_cache_providerPlaceId_idx" ON "place_photo_cache"("providerPlaceId");

-- CreateIndex
CREATE INDEX "place_photo_cache_expiresAt_idx" ON "place_photo_cache"("expiresAt");
