"use client";

import { useState } from "react";

type Kind = "bi" | "insurance" | "guide";
type Item = { description: string; quantity: string; unitPrice: string };
type Scan = { patientName: string; insurerName: string; policyNumber: string; items: Item[]; warnings: string[]; suggestedClient: { id: string; name: string } | null };
export type IntakeApply = { client: { id: string; name: string }; notes: string; lines: { description: string; quantity: string; unitPrice: string }[] };

const LABEL: Record<Kind, string> = { bi: "BI", insurance: "Cartão de seguro", guide: "Guia médica" };

/** Reduz a fotografia no próprio aparelho (o servidor aceita corpos pequenos e a leitura não precisa de mais). */
async function shrink(file: File): Promise<{ mediaType: "image/jpeg"; data: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/jpeg", 0.8);
  return { mediaType: "image/jpeg", data: url.slice(url.indexOf(",") + 1) };
}

export default function IntakePanel({ onApply }: { onApply: (apply: IntakeApply) => void }) {
  const [files, setFiles] = useState<Partial<Record<Kind, File>>>({});
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [scan, setScan] = useState<Scan | null>(null);

  async function read() {
    setBusy(true); setError(""); setScan(null);
    try {
      const images = [];
      for (const kind of ["bi", "insurance", "guide"] as Kind[]) {
        const file = files[kind];
        if (file) images.push({ kind, ...(await shrink(file)) });
      }
      if (!images.length) throw new Error("Escolhe pelo menos uma fotografia.");
      const response = await fetch("/api/intake/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ images }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível ler os documentos.");
      const r = data.result;
      setScan({
        patientName: r.patientName ?? "", insurerName: r.insurerName ?? "", policyNumber: r.policyNumber ?? "",
        items: r.items.map((i: { description: string; quantity: number; unitPrice: number }) => ({ description: i.description, quantity: String(i.quantity), unitPrice: String(i.unitPrice) })),
        warnings: r.warnings, suggestedClient: data.suggestedClient,
      });
      setFiles({}); // as fotografias deixam de estar na memória da página
    } catch (e) { setError(e instanceof Error ? e.message : "Erro inesperado."); } finally { setBusy(false); }
  }

  async function apply() {
    if (!scan) return;
    setBusy(true); setError("");
    try {
      let client = scan.suggestedClient;
      if (!client) {
        if (scan.insurerName.trim().length < 2) throw new Error("Indica a seguradora (será o cliente da factura).");
        const response = await fetch("/api/clients", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: scan.insurerName.trim(), type: "COMPANY", currency: "AOA", country: "AO" }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Não foi possível criar o cliente.");
        client = { id: data.client.id, name: data.client.name };
      }
      const notes = [scan.patientName.trim() ? `Doente: ${scan.patientName.trim()}` : "", scan.policyNumber.trim() ? `Apólice/cartão: ${scan.policyNumber.trim()}` : ""].filter(Boolean).join(" · ");
      onApply({ client, notes, lines: scan.items.filter((i) => i.description.trim()).map((i) => ({ description: i.description.trim(), quantity: i.quantity, unitPrice: i.unitPrice })) });
      setScan(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Erro inesperado."); } finally { setBusy(false); }
  }

  const setItem = (index: number, patch: Partial<Item>) => setScan((s) => s && { ...s, items: s.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) });
  const input = "mt-1.5 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm";

  return (
    <section className="rounded-2xl border border-indigo-400/30 bg-indigo-500/5 p-5 sm:p-6">
      <h2 className="font-semibold">Preencher por documentos</h2>
      <p className="mt-1 text-xs text-slate-400">Fotografa o BI, o cartão de seguro e a guia médica. A IA lê, tu confirmas cada campo e o rascunho fica preenchido. As fotografias são lidas e esquecidas: não ficam guardadas, e o número do BI não é guardado.</p>
      {!scan && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {(["bi", "insurance", "guide"] as Kind[]).map((kind) => (
              <label key={kind} className="text-xs text-slate-400">{LABEL[kind]}
                <input type="file" accept="image/*" capture="environment" onChange={(e) => setFiles((f) => ({ ...f, [kind]: e.target.files?.[0] }))} className="mt-1.5 block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-2 file:text-slate-200" />
                {files[kind] && <span className="mt-1 block text-[11px] text-emerald-300">✓ {files[kind]!.name}</span>}
              </label>
            ))}
          </div>
          <button type="button" disabled={busy || !Object.values(files).some(Boolean)} onClick={read} className="mt-4 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold disabled:opacity-50">{busy ? "A ler…" : "Ler documentos"}</button>
        </>
      )}
      {scan && (
        <div className="mt-4 space-y-4">
          {scan.warnings.map((w) => <p key={w} role="alert" className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-200">⚠ {w}</p>)}
          <p className="text-xs text-slate-400">Confere tudo antes de aplicar. Os campos podem ser corrigidos.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-slate-400">Doente<input value={scan.patientName} onChange={(e) => setScan({ ...scan, patientName: e.target.value })} className={input} /></label>
            <label className="text-xs text-slate-400">Seguradora (cliente){scan.suggestedClient ? <span className="ml-1 text-emerald-300">· já existe</span> : <span className="ml-1 text-amber-300">· será criado</span>}<input value={scan.suggestedClient?.name ?? scan.insurerName} disabled={!!scan.suggestedClient} onChange={(e) => setScan({ ...scan, insurerName: e.target.value })} className={`${input} disabled:opacity-60`} /></label>
            <label className="text-xs text-slate-400">Apólice / cartão<input value={scan.policyNumber} onChange={(e) => setScan({ ...scan, policyNumber: e.target.value })} className={input} /></label>
          </div>
          <div className="space-y-2">
            {scan.items.map((item, index) => (
              <div key={index} className="grid gap-2 rounded-xl border border-white/10 bg-slate-950/50 p-3 sm:grid-cols-[1fr_90px_130px_auto]">
                <input aria-label="Descrição" value={item.description} onChange={(e) => setItem(index, { description: e.target.value })} className={input} />
                <input aria-label="Quantidade" type="number" min="0.001" step="0.001" value={item.quantity} onChange={(e) => setItem(index, { quantity: e.target.value })} className={input} />
                <input aria-label="Preço unitário" type="number" min="0" step="0.01" value={item.unitPrice} onChange={(e) => setItem(index, { unitPrice: e.target.value })} className={`${input} ${Number(item.unitPrice) === 0 ? "border-amber-400/60" : ""}`} />
                <button type="button" onClick={() => setScan({ ...scan, items: scan.items.filter((_, i) => i !== index) })} className="text-xs text-rose-300">Remover</button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={busy || !scan.items.length} onClick={apply} className="rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold disabled:opacity-50">{busy ? "A aplicar…" : "Aplicar ao rascunho"}</button>
            <button type="button" onClick={() => setScan(null)} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300">Descartar leitura</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">{error}</p>}
    </section>
  );
}
