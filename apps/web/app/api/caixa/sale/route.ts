import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit, getCurrentSession } from "@/lib/auth/session";
import { assertCan, ForbiddenError } from "@/lib/permissions";
import { calculatePreparedLines, InvoiceInputError, prepareInvoiceLines } from "@/lib/invoices";
import { issueCashSale, WorkflowError } from "@/lib/document-workflow";
import { workflowErrorResponse } from "@/lib/workflow-http";
import { withOrganizationPlanLimit, planLimitResponse } from "@/lib/plan-access";
import { DUPLICATE_WINDOW_MS, isIdempotencyKey, saleFingerprint } from "@/lib/cash-sale";

export const runtime = "nodejs";
const METHODS = ["CASH", "BANK_TRANSFER", "CARD", "MOBILE_MONEY", "CHECK", "OTHER"] as const;

/**
 * Venda de balcão: cria e emite uma Factura-Recibo já paga. Repetir o pedido (duplo clique, rede lenta, F5)
 * devolve a MESMA factura com `duplicate: true`: não cria outra nem gasta número.
 */
export async function POST(request: NextRequest) {
  const current = await getCurrentSession();
  if (!current) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!current.membership) return NextResponse.json({ error: "Selecciona uma empresa." }, { status: 409 });
  try { assertCan(current.membership.role, "invoices:write"); assertCan(current.membership.role, "payments:write"); } catch (error) {
    if (error instanceof ForbiddenError) return NextResponse.json({ error: "Sem permissão para vender no caixa." }, { status: 403 });
    throw error;
  }
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const key = isIdempotencyKey(body.idempotencyKey) ? body.idempotencyKey : null;
  if (!key) return NextResponse.json({ error: "Falta a chave de segurança da venda. Recarrega o ecrã de caixa." }, { status: 400 });
  const method = METHODS.find((m) => m === body.method) ?? "CASH";
  const { organizationId } = current.membership;
  const currency = typeof body.currency === "string" && /^[A-Z]{3}$/.test(body.currency.toUpperCase()) ? body.currency.toUpperCase() : current.membership.organization.currency;
  const clientId = typeof body.clientId === "string" && body.clientId ? body.clientId : null;
  const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 500) || null : null;

  let prepared, calculated;
  try {
    prepared = await prepareInvoiceLines(body.lines, organizationId, currency);
    calculated = calculatePreparedLines(prepared, 0);
  } catch (error) {
    if (error instanceof InvoiceInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
  const fingerprint = saleFingerprint({
    operatorId: current.user.id, clientId, currency, method, total: calculated.total,
    lines: prepared.map((l) => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, discountPercent: l.discountPercent, taxRateId: l.taxRateId })),
  });

  try {
    const execution = await withOrganizationPlanLimit(organizationId, "maxInvoicesPerMonth", 1, async (tx) => {
      const result = await issueCashSale(tx, {
        organizationId, operatorId: current.user.id, clientId, currency, method, notes, idempotencyKey: key, fingerprint, duplicateWindowMs: DUPLICATE_WINDOW_MS,
        lines: calculated.lines, totals: { subtotal: calculated.subtotal, discountTotal: calculated.discountTotal, taxTotal: calculated.taxTotal, total: calculated.total },
      });
      return result;
    });
    if (!execution.allowed) {
      // O limite do plano só conta vendas novas: um duplicado nunca deve ser bloqueado por ele.
      const existing = await prisma.invoice.findFirst({ where: { organizationId, OR: [{ idempotencyKey: key }, { createdById: current.user.id, fingerprint, type: "INVOICE_RECEIPT", status: { not: "VOID" }, createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } }] }, select: { id: true, number: true, status: true, total: true, currency: true, issuedAt: true } });
      if (existing) return NextResponse.json({ duplicate: true, invoice: existing });
      return NextResponse.json(planLimitResponse(execution.result), { status: 402 });
    }
    const result = execution.value;
    if (!result.duplicate) await audit({ action: "invoice.cash_sale", userId: current.user.id, organizationId, entityType: "Invoice", entityId: result.invoice.id, metadata: { number: result.invoice.number, method } });
    return NextResponse.json({ duplicate: result.duplicate, invoice: result.invoice }, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    // Dois pedidos com a mesma chave ao mesmo tempo: o segundo bate na restrição única; devolve o que ganhou.
    if ((error as { code?: string })?.code === "P2002") {
      const winner = await prisma.invoice.findFirst({ where: { organizationId, idempotencyKey: key }, select: { id: true, number: true, status: true, total: true, currency: true, issuedAt: true } });
      if (winner) return NextResponse.json({ duplicate: true, invoice: winner });
    }
    if (error instanceof WorkflowError) return workflowErrorResponse(error);
    throw error;
  }
}
