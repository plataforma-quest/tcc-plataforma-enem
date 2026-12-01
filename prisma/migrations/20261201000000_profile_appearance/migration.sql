CREATE TABLE "profile_appearances" (
    "userId" TEXT PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
    "frame" TEXT NOT NULL DEFAULT 'base' CHECK ("frame" IN ('base', 'orbita', 'constelacao')),
    "photo" BYTEA,
    "photoUpdatedAt" TIMESTAMP(3)
);
