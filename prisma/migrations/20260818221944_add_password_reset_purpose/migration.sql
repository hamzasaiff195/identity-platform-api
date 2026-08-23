/*
  Warnings:

  - A unique constraint covering the columns `[secret_hash]` on the table `verification_challenges` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "VerificationPurpose" ADD VALUE 'PASSWORD_RESET';

-- CreateIndex
CREATE UNIQUE INDEX "verification_challenges_secret_hash_key" ON "verification_challenges"("secret_hash");
