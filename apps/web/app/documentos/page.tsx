import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentSession } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { DOCUMENT_SELECT, DOCUMENT_TYPES, PAGE_SIZE, TYPE_LABEL, documentWhere, parseSearch } from "@/lib/cash-sale";

const STATUS: Record<string, string> = { ISSUED: "Emitida", PARTIALLY_PAID: "Parcialmente paga", PAID: "Paga", OVERDUE: "Vencida", VOID: "Anulada" };
const input = "w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-sm";

export default async function DocumentosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const current = await getCurrentSession();
  if (!current) redirect("/login");
  if (!current.membership) redirect("/onboarding");
  if (!can(current.membership.role, "invoices:read")) redirect("/dashboard");
  const raw = await searchParams;
  const params = new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (v ? [[k, v]] : [])));
  const s = parseSearch(params);
  const organizationId = current.membership.organizationId;
  const where = documentWhere(organizationId, s);
  const [docs, total, members] = await Promise.all([
    prisma.invoice.findMany({ where, orderBy: [{ createdAt: "desc" }], skip: (s.page - 1) * PAGE_SIZE, take: PAGE_SIZE, select: DOCUMENT_SELECT }),
    prisma.invoice.count({ where }),
    prisma.membership.findMany({ where: { organizationId, status: "ACTIVE" }, select: { userId: true, role: true, user: { select: { name: true, email: true } } } }),
  ]);
  const nameOf = new Map(members.map((m) => [m.userId, m.user.name || m.user.email]));
  const fmt = new Intl.DateTimeFormat("pt-PT", { dateStyle: "short", timeStyle: "medium", timeZone: "Africa/Luanda" });
  const money = (v: unknown, c: string) => new Intl.NumberFormat("pt-PT", { style: "currency", currency: c }).format(Number(v));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (page: number) => { const p = new URLSearchParams(params); p.set("page", String(page)); return `/documentos?${p}`; };
  const canCaixa = can(current.membership.role, "payments:write");
  return <main className="min-h-screen px-5 py-8 sm:px-8"><div className="mx-auto max-w-7xl">
    <Link href="/dashboard" className="text-sm text-indigo-300">← Dashboard</Link>
    <header className="my-6 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-semibold">Documentos e operadores</h1><p className="mt-2 text-sm text-slate-400">Procura qualquer documento por tipo, número, data e hora (com segundos) ou operador. Os documentos emitidos não se apagam: anulam-se (com motivo) ou corrigem-se com nota de crédito.</p></div>{canCaixa && <Link href="/caixa" className="rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold">Ir para o caixa</Link>}</header>
    <form className="grid gap-3 rounded-2xl border border-white/10 bg-slate-900/60 p-5 sm:grid-cols-2 lg:grid-cols-4" method="get">
      <label className="text-xs text-slate-400">Tipo<select name="type" defaultValue={s.type ?? ""} className={input}><option value="">Todos</option>{DOCUMENT_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></label>
      <label className="text-xs text-slate-400">Número<input name="number" defaultValue={s.number} placeholder="FR 2026/12" className={input} /></label>
      <label className="text-xs text-slate-400">Cliente<input name="q" defaultValue={s.q} className={input} /></label>
      <label className="text-xs text-slate-400">Estado<select name="status" defaultValue={s.status ?? ""} className={input}><option value="">Todos (sem rascunhos)</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="text-xs text-slate-400">Operador<select name="operator" defaultValue={s.operatorId ?? ""} className={input}><option value="">Todos</option>{members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name || m.user.email}</option>)}</select></label>
      <label className="text-xs text-slate-400">De (data e hora)<input name="from" type="datetime-local" step="1" defaultValue={raw.from ?? ""} className={input} /></label>
      <label className="text-xs text-slate-400">Até (data e hora)<input name="to" type="datetime-local" step="1" defaultValue={raw.to ?? ""} className={input} /></label>
      <div className="flex items-end gap-2"><button className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold">Pesquisar</button><Link href="/documentos" className="px-3 py-2 text-sm text-slate-400">Limpar</Link></div>
    </form>
    <p className="mt-4 text-sm text-slate-400">{total} {total === 1 ? "documento" : "documentos"} · página {Math.min(s.page, pages)} de {pages} · horas de Luanda</p>
    <div className="mt-3 overflow-x-auto rounded-2xl border border-white/10 bg-slate-900/60"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-white/[.03] text-xs text-slate-500"><tr><th className="px-4 py-3">Data e hora</th><th className="px-4 py-3">Número</th><th className="px-4 py-3">Tipo</th><th className="px-4 py-3">Cliente</th><th className="px-4 py-3">Operador</th><th className="px-4 py-3">Total</th><th className="px-4 py-3">Estado</th><th className="px-4 py-3"></th></tr></thead><tbody>
      {docs.map((d) => <tr key={d.id} className="border-t border-white/[.06]"><td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-300">{fmt.format(d.issuedAt ?? d.createdAt)}</td><td className="px-4 py-3 font-semibold">{d.number || "—"}</td><td className="px-4 py-3 text-slate-300">{TYPE_LABEL[d.type as keyof typeof TYPE_LABEL] ?? d.type}</td><td className="px-4 py-3 text-slate-300">{d.client.name}</td><td className="px-4 py-3 text-slate-400">{nameOf.get(d.createdById ?? "") ?? "—"}</td><td className="px-4 py-3">{money(d.total, d.currency)}</td><td className="px-4 py-3">{STATUS[d.status] ?? d.status}</td><td className="px-4 py-3"><Link href={`/invoices/${d.id}`} className="text-indigo-300">Abrir / anular →</Link></td></tr>)}
    </tbody></table>{docs.length === 0 && <p className="p-10 text-center text-sm text-slate-500">Nenhum documento com estes filtros.</p>}</div>
    {pages > 1 && <nav className="mt-4 flex gap-4 text-sm">{s.page > 1 && <Link href={link(s.page - 1)} className="text-indigo-300">← Anterior</Link>}{s.page < pages && <Link href={link(s.page + 1)} className="text-indigo-300">Seguinte →</Link>}</nav>}
  </div></main>;
}
