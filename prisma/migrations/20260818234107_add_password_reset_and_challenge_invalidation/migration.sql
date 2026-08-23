-- AlterTable
ALTER TABLE "verification_challenges" ADD COLUMN     "invalidated_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "verification_challenges_user_id_purpose_channel_used_at_inv_idx" ON "verification_challenges"("user_id", "purpose", "channel", "used_at", "invalidated_at");
