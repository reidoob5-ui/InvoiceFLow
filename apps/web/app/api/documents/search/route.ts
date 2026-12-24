import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentSession } from "@/lib/auth/session";
import { assertCan, ForbiddenError } from "@/lib/permissions";
import { DOCUMENT_SELECT, PAGE_SIZE, documentWhere, parseSearch } from "@/lib/cash-sale";

export const runtime = "nodejs";

/** Pesquisa de documentos por tipo, número, cliente, estado, operador e intervalo de data/hora com segundos. */
export async function GET(request: NextRequest) {
  const current = await getCurrentSession();
  if (!current) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!current.membership) return NextResponse.json({ error: "Selecciona uma empresa." }, { status: 409 });
  try { assertCan(current.membership.role, "invoices:read"); } catch (error) {
    if (error instanceof ForbiddenError) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    throw error;
  }
  const search = parseSearch(request.nextUrl.searchParams);
  const where = documentWhere(current.membership.organizationId, search);
  const [documents, total] = await Promise.all([
    prisma.invoice.findMany({ where, orderBy: [{ createdAt: "desc" }], skip: (search.page - 1) * PAGE_SIZE, take: PAGE_SIZE, select: DOCUMENT_SELECT }),
    prisma.invoice.count({ where }),
  ]);
  return NextResponse.json({ documents, total, page: search.page, pageSize: PAGE_SIZE });
}
