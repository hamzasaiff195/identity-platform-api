CREATE EXTENSION IF NOT EXISTS vector;

-- CreateTable
CREATE TABLE "ai_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_document_chunks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "document_id" UUID NOT NULL,
    "chunk_index" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "metadata" JSONB,
    "searchVector" tsvector,
    "embedding" vector,
    "token_count" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_document_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_documents_tenant_id_idx" ON "ai_documents"("tenant_id");

-- CreateIndex
CREATE INDEX "ai_documents_tenant_id_source_type_idx" ON "ai_documents"("tenant_id", "source_type");

-- CreateIndex
CREATE UNIQUE INDEX "ai_documents_tenant_id_source_type_source_id_key" ON "ai_documents"("tenant_id", "source_type", "source_id");

-- CreateIndex
CREATE INDEX "ai_document_chunks_document_id_idx" ON "ai_document_chunks"("document_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_document_chunks_document_id_chunk_index_key" ON "ai_document_chunks"("document_id", "chunk_index");

-- AddForeignKey
ALTER TABLE "ai_documents" ADD CONSTRAINT "ai_documents_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_document_chunks" ADD CONSTRAINT "ai_document_chunks_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "ai_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
