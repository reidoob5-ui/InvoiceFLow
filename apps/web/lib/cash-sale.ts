import { createHash } from "node:crypto";

/** Janela em que a mesma venda (mesmo operador, cliente, linhas e total) conta como duplo clique. */
export const DUPLICATE_WINDOW_MS = 15_000;

type FpLine = { description: string; quantity: string | number; unitPrice: string | number; discountPercent?: string | number; taxRateId?: string | null };

/** Impressão digital estável da venda: a ordem das linhas e os espaços não a alteram. */
export function saleFingerprint(input: { operatorId: string; clientId: string | null; currency: string; method: string; lines: FpLine[]; total: string }): string {
  const lines = input.lines
    .map((l) => [l.description.trim().toLowerCase().replace(/\s+/g, " "), Number(l.quantity), Number(l.unitPrice), Number(l.discountPercent ?? 0), l.taxRateId ?? ""].join("|"))
    .sort();
  return createHash("sha256").update(JSON.stringify([input.operatorId, input.clientId ?? "", input.currency, input.method, Number(input.total).toFixed(2), lines])).digest("hex");
}

export const isIdempotencyKey = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{16,80}$/.test(v);

export const DOCUMENT_TYPES = ["INVOICE", "INVOICE_RECEIPT", "CREDIT_NOTE"] as const;
export type SearchType = (typeof DOCUMENT_TYPES)[number];
export const TYPE_LABEL: Record<SearchType, string> = { INVOICE: "Factura", INVOICE_RECEIPT: "Factura-Recibo", CREDIT_NOTE: "Nota de Crédito" };

export type DocumentSearch = {
  type: SearchType | null; number: string; q: string; status: string | null; operatorId: string | null;
  from: Date | null; to: Date | null; page: number;
};
const STATUSES = ["DRAFT", "ISSUED", "PARTIALLY_PAID", "PAID", "OVERDUE", "VOID"];

/** Aceita "2026-12-22T14:35:07", "2026-12-22 14:35" e "2026-12-22" (dia inteiro). `to` sem hora vai até ao fim do dia. Hora de Luanda (UTC+1) por omissão. */
export function parseMoment(value: string | null | undefined, edge: "from" | "to", offsetMinutes = 60): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, hh, mm, ss] = m;
  const hasTime = hh !== undefined;
  const h = hasTime ? Number(hh) : edge === "from" ? 0 : 23;
  const mi = hasTime ? Number(mm) : edge === "from" ? 0 : 59;
  const s = hasTime ? Number(ss ?? (edge === "from" ? 0 : 59)) : edge === "from" ? 0 : 59;
  if (Number(mo) < 1 || Number(mo) > 12 || Number(d) < 1 || Number(d) > 31 || h > 23 || mi > 59 || s > 59) return null;
  const ms = Date.UTC(Number(y), Number(mo) - 1, Number(d), h, mi, s) - offsetMinutes * 60_000;
  const date = new Date(ms + (edge === "to" ? 999 : 0));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseSearch(params: URLSearchParams): DocumentSearch {
  const type = DOCUMENT_TYPES.find((t) => t === params.get("type")) ?? null;
  const status = STATUSES.includes(params.get("status") ?? "") ? params.get("status") : null;
  const page = Math.max(1, Math.min(1000, Math.floor(Number(params.get("page"))) || 1));
  return {
    type, status, page,
    number: (params.get("number") ?? "").trim().slice(0, 40),
    q: (params.get("q") ?? "").trim().slice(0, 100),
    operatorId: (params.get("operator") ?? "").trim().slice(0, 40) || null,
    from: parseMoment(params.get("from"), "from"), to: parseMoment(params.get("to"), "to"),
  };
}

export const PAGE_SIZE = 50;

/** Filtro Prisma comum à API e à página /documentos: cada tipo de documento pesquisa-se exactamente da mesma forma. */
export function documentWhere(organizationId: string, s: DocumentSearch) {
  const when = s.from || s.to ? { ...(s.from ? { gte: s.from } : {}), ...(s.to ? { lte: s.to } : {}) } : null;
  return {
    organizationId,
    status: s.status ? (s.status as "DRAFT" | "ISSUED" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "VOID") : { not: "DRAFT" as const },
    ...(s.type ? { type: s.type } : {}),
    ...(s.number ? { number: { contains: s.number, mode: "insensitive" as const } } : {}),
    ...(s.operatorId ? { createdById: s.operatorId } : {}),
    ...(s.q ? { client: { is: { name: { contains: s.q, mode: "insensitive" as const } } } } : {}),
    // Momento exacto (com segundos) em que o documento foi criado/emitido.
    ...(when ? { createdAt: when } : {}),
  };
}

export const DOCUMENT_SELECT = {
  id: true, number: true, type: true, status: true, currency: true, total: true, amountPaid: true,
  createdAt: true, issuedAt: true, createdById: true, client: { select: { name: true } },
} as const;
