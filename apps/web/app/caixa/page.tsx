import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import CashRegister from "./cash-register";

export default async function CaixaPage() {
  const current = await getCurrentSession();
  if (!current) redirect("/login");
  if (!current.membership) redirect("/onboarding");
  const role = current.membership.role;
  if (!can(role, "invoices:write") || !can(role, "payments:write")) redirect("/dashboard");
  return <main className="min-h-screen px-5 py-8 sm:px-8"><div className="mx-auto max-w-5xl">
    <Link href="/dashboard" className="text-sm text-indigo-300">← Dashboard</Link>
    <header className="my-6"><h1 className="text-3xl font-semibold">Caixa</h1><p className="mt-2 text-sm text-slate-400">Venda de balcão sem seguradora: emite uma Factura-Recibo já paga. Se clicares duas vezes, só é emitida uma.</p></header>
    <CashRegister currency={current.membership.organization.currency} />
  </div></main>;
}
