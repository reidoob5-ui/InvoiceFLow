-- Fatura-Recibo (venda de caixa) e perfil de operador de caixa.
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'INVOICE_RECEIPT';
ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'CASHIER';

-- Anti-duplicação e rasto do operador.
ALTER TABLE "Invoice" ADD COLUMN "idempotencyKey" TEXT,
ADD COLUMN "fingerprint" TEXT,
ADD COLUMN "issuedAt" TIMESTAMP(3),
ADD COLUMN "issuedById" TEXT;

CREATE UNIQUE INDEX "Invoice_organizationId_idempotencyKey_key" ON "Invoice"("organizationId", "idempotencyKey");
CREATE INDEX "Invoice_organizationId_createdById_createdAt_idx" ON "Invoice"("organizationId", "createdById", "createdAt");
CREATE INDEX "Invoice_organizationId_type_number_idx" ON "Invoice"("organizationId", "type", "number");
CREATE INDEX "Invoice_organizationId_fingerprint_createdAt_idx" ON "Invoice"("organizationId", "fingerprint", "createdAt");
