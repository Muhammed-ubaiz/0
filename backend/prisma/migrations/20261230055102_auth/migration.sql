-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('customer', 'wholesale');

-- DropForeignKey
ALTER TABLE "CartItem" DROP CONSTRAINT "CartItem_customerUid_fkey";

-- DropForeignKey
ALTER TABLE "CustomerAddress" DROP CONSTRAINT "CustomerAddress_customerUid_fkey";

-- DropForeignKey
ALTER TABLE "Order" DROP CONSTRAINT "Order_customerUid_fkey";

-- DropForeignKey
ALTER TABLE "WholesaleSession" DROP CONSTRAINT "WholesaleSession_accountId_fkey";

-- DropForeignKey
ALTER TABLE "WholesaleToken" DROP CONSTRAINT "WholesaleToken_accountId_fkey";

-- DropIndex
DROP INDEX "WholesaleAccount_email_key";

-- DropIndex
DROP INDEX "WholesaleAccount_legacyFirebaseUid_key";

-- AlterTable
ALTER TABLE "Customer" DROP CONSTRAINT "Customer_pkey",
DROP COLUMN "firebaseUid",
ADD COLUMN     "accountType" "AccountType" NOT NULL DEFAULT 'customer',
ADD COLUMN     "emailVerifiedAt" TIMESTAMPTZ,
ADD COLUMN     "failedLogins" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "id" TEXT NOT NULL,
ADD COLUMN     "lastLoginAt" TIMESTAMPTZ,
ADD COLUMN     "lockedUntil" TIMESTAMPTZ,
ADD COLUMN     "passwordHash" TEXT NOT NULL,
ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0,
ADD CONSTRAINT "Customer_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "StaffMember" DROP CONSTRAINT "StaffMember_pkey",
DROP COLUMN "firebaseUid",
ADD COLUMN     "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "failedLogins" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "id" TEXT NOT NULL,
ADD COLUMN     "lastLoginAt" TIMESTAMPTZ,
ADD COLUMN     "lockedUntil" TIMESTAMPTZ,
ADD COLUMN     "name" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "passwordHash" TEXT NOT NULL,
ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0,
ADD CONSTRAINT "StaffMember_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "WholesaleAccount" DROP COLUMN "blocked",
DROP COLUMN "email",
DROP COLUMN "emailVerifiedAt",
DROP COLUMN "failedLogins",
DROP COLUMN "lastLoginAt",
DROP COLUMN "legacyFirebaseUid",
DROP COLUMN "lockedUntil",
DROP COLUMN "name",
DROP COLUMN "passwordHash",
DROP COLUMN "phone",
ADD COLUMN     "customerId" TEXT NOT NULL;

-- DropTable
DROP TABLE "WholesaleSession";

-- DropTable
DROP TABLE "WholesaleToken";

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "customerId" TEXT,
    "staffId" TEXT,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "revokedAt" TIMESTAMPTZ,
    "replacedById" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountToken" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "purpose" "TokenPurpose" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "usedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");

-- CreateIndex
CREATE INDEX "RefreshToken_customerId_idx" ON "RefreshToken"("customerId");

-- CreateIndex
CREATE INDEX "RefreshToken_staffId_idx" ON "RefreshToken"("staffId");

-- CreateIndex
CREATE INDEX "RefreshToken_expiresAt_idx" ON "RefreshToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AccountToken_tokenHash_key" ON "AccountToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AccountToken_customerId_purpose_idx" ON "AccountToken"("customerId", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "StaffMember_email_key" ON "StaffMember"("email");

-- CreateIndex
CREATE UNIQUE INDEX "WholesaleAccount_customerId_key" ON "WholesaleAccount"("customerId");

-- AddForeignKey
ALTER TABLE "CustomerAddress" ADD CONSTRAINT "CustomerAddress_customerUid_fkey" FOREIGN KEY ("customerUid") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WholesaleAccount" ADD CONSTRAINT "WholesaleAccount_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountToken" ADD CONSTRAINT "AccountToken_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_customerUid_fkey" FOREIGN KEY ("customerUid") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_customerUid_fkey" FOREIGN KEY ("customerUid") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

