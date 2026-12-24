"use client";
import { useEffect, useRef, useState } from "react";

type Product = { id: string; name: string; sku: string | null; unitPrice: string | number; trackStock: boolean; stockQty: string | number | null };
type Line = { productId: string | null; description: string; quantity: number; unitPrice: number };
const METHODS = [["CASH", "Numerário"], ["CARD", "Cartão / TPA"], ["BANK_TRANSFER", "Transferência"], ["MOBILE_MONEY", "Pagamento móvel"], ["OTHER", "Outro"]] as const;
const newKey = () => crypto.randomUUID().replace(/-/g, "");
const input = "rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-sm";

export default function CashRegister({ currency }: { currency: string }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [method, setMethod] = useState<(typeof METHODS)[number][0]>("CASH");
  const [received, setReceived] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string; id?: string } | null>(null);
  const key = useRef(newKey()); // uma chave por venda: repetir o pedido nunca cria outra factura
  const lock = useRef(false);   // trava síncrona contra duplo clique antes do React re-renderizar

  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(async () => {
      const r = await fetch(`/api/products?q=${encodeURIComponent(q.trim())}`).then((x) => x.json()).catch(() => null);
      setResults(r?.products?.slice(0, 8) ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const total = lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const change = method === "CASH" && received ? Number(received) - total : null;
  const money = (v: number) => new Intl.NumberFormat("pt-PT", { style: "currency", currency }).format(v);
  const add = (p: Product) => { setLines((ls) => { const i = ls.findIndex((l) => l.productId === p.id); if (i >= 0) return ls.map((l, j) => j === i ? { ...l, quantity: l.quantity + 1 } : l); return [...ls, { productId: p.id, description: p.name, quantity: 1, unitPrice: Number(p.unitPrice) }]; }); setQ(""); setResults([]); };
  const addFree = () => setLines((ls) => [...ls, { productId: null, description: "", quantity: 1, unitPrice: 0 }]);
  const patch = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, j) => j === i ? { ...l, ...p } : l));

  async function sell() {
    if (lock.current || !lines.length) return;
    lock.current = true; setBusy(true); setMessage(null);
    try {
      const res = await fetch("/api/caixa/sale", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idempotencyKey: key.current, method, currency, lines: lines.map((l) => ({ productId: l.productId, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice })) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage({ ok: false, text: data.error || "Não foi possível emitir. Tenta de novo." }); return; } // a mesma chave mantém-se: tentar de novo continua seguro
      setMessage({ ok: true, id: data.invoice.id, text: `${data.duplicate ? "Esta venda já tinha sido emitida: " : "Emitida: "}${data.invoice.number}` });
      window.open(`/api/invoices/${data.invoice.id}/pdf`, "_blank");
      setLines([]); setReceived(""); key.current = newKey();
    } finally { setBusy(false); lock.current = false; }
  }

  return <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
    <section className="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar produto ou serviço…" className={`${input} w-full`} />
      {results.length > 0 && <ul className="mt-2 divide-y divide-white/5 rounded-lg border border-white/10">{results.map((p) => <li key={p.id}><button type="button" onClick={() => add(p)} className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-white/5"><span>{p.name}{p.sku ? ` · ${p.sku}` : ""}</span><span className="text-slate-400">{money(Number(p.unitPrice))}</span></button></li>)}</ul>}
      <div className="mt-4 space-y-2">{lines.map((l, i) => <div key={i} className="grid grid-cols-[1fr_70px_110px_auto] items-center gap-2">
        <input value={l.description} readOnly={!!l.productId} onChange={(e) => patch(i, { description: e.target.value })} placeholder="Descrição" className={input} />
        <input type="number" min={1} value={l.quantity} onChange={(e) => patch(i, { quantity: Math.max(1, Number(e.target.value) || 1) })} className={input} />
        <input type="number" min={0} step="0.01" value={l.unitPrice} readOnly={!!l.productId} onChange={(e) => patch(i, { unitPrice: Number(e.target.value) || 0 })} className={input} />
        <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="px-2 text-slate-400" aria-label="Remover linha">✕</button></div>)}
        {lines.length === 0 && <p className="text-sm text-slate-500">Sem artigos. Procura um produto acima.</p>}</div>
      <button type="button" onClick={addFree} className="mt-3 text-sm text-indigo-300">+ Linha livre</button>
    </section>
    <section className="h-fit rounded-2xl border border-white/10 bg-slate-900/60 p-5">
      <p className="text-sm text-slate-400">Total a pagar</p><p className="text-4xl font-semibold">{money(total)}</p>
      <label className="mt-4 block text-xs text-slate-400">Forma de pagamento<select value={method} onChange={(e) => setMethod(e.target.value as typeof method)} className={`${input} mt-1 w-full`}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      {method === "CASH" && <label className="mt-3 block text-xs text-slate-400">Valor recebido<input type="number" min={0} step="0.01" value={received} onChange={(e) => setReceived(e.target.value)} className={`${input} mt-1 w-full`} /></label>}
      {change !== null && <p className={`mt-2 text-sm ${change < 0 ? "text-rose-300" : "text-emerald-300"}`}>{change < 0 ? `Falta ${money(-change)}` : `Troco: ${money(change)}`}</p>}
      <button type="button" disabled={busy || !lines.length || total <= 0 || (change !== null && change < 0)} onClick={sell} className="mt-5 w-full rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold disabled:opacity-50">{busy ? "A emitir…" : "Emitir Factura-Recibo e imprimir"}</button>
      {message && <p role="status" className={`mt-3 text-sm ${message.ok ? "text-emerald-300" : "text-rose-300"}`}>{message.text}{message.id && <> · <a className="underline" href={`/api/invoices/${message.id}/pdf`} target="_blank" rel="noreferrer">Reimprimir</a></>}</p>}
    </section>
  </div>;
}
