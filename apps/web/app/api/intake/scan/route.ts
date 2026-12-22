import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentSession, audit } from "@/lib/auth/session";
import { assertCan, ForbiddenError } from "@/lib/permissions";
import { checkAiQuota } from "@/lib/plan-access";
import { askAnthropicVisionTool, AiUnavailableError, type VisionImage } from "@/lib/ai/anthropic";
import { ALLOWED_MEDIA, DOC_KINDS, INTAKE_SYSTEM, INTAKE_TOOL, normalizeName, sanitizeIntake, type DocKind, type RawIntake } from "@/lib/intake/extract";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGES = 4;
/** O corpo de uma função na Vercel tem limite de ~4,5 MB: o ecrã reduz as fotos antes de enviar. */
const MAX_TOTAL_CHARS = 4_000_000;

const QUOTA_TEXT = {
  NO_AI_IN_PLAN: "O teu plano não inclui o InvoiceFlow AI. Faz upgrade para o activar.",
  LIMIT_REACHED: "Atingiste o limite mensal de IA do teu plano.",
  SUBSCRIPTION_INACTIVE: "A subscrição não está activa. Consulta a área de facturação.",
} as const;

const KIND_LABEL: Record<DocKind, string> = { bi: "BI", insurance: "cartão de seguro", guide: "guia médica" };

/**
 * Lê as fotografias (BI, cartão de seguro, guia médica) e DEVOLVE uma proposta para a pessoa conferir.
 * Não cria nada, não emite nada e não guarda as imagens nem o texto lido (só o registo de uso e de auditoria, sem dados pessoais).
 */
export async function POST(request: NextRequest) {
  const current = await getCurrentSession();
  if (!current) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!current.membership) return NextResponse.json({ error: "Selecciona uma empresa." }, { status: 409 });
  try {
    assertCan(current.membership.role, "ai:write");
    assertCan(current.membership.role, "invoices:write");
  } catch (error) {
    if (error instanceof ForbiddenError) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    throw error;
  }

  const body = await request.json().catch(() => null) as { images?: { kind?: unknown; mediaType?: unknown; data?: unknown }[] } | null;
  const list = Array.isArray(body?.images) ? body!.images! : [];
  if (list.length < 1 || list.length > MAX_IMAGES) return NextResponse.json({ error: `Envia entre 1 e ${MAX_IMAGES} fotografias.` }, { status: 400 });
  const images: VisionImage[] = [];
  const kinds: DocKind[] = [];
  let total = 0;
  for (const item of list) {
    const kind = DOC_KINDS.find((k) => k === item?.kind);
    const mediaType = ALLOWED_MEDIA.find((m) => m === item?.mediaType);
    const data = typeof item?.data === "string" ? item.data : "";
    if (!kind || !mediaType || !/^[A-Za-z0-9+/=]+$/.test(data) || data.length < 100) return NextResponse.json({ error: "Fotografia inválida. Usa JPG, PNG ou WebP." }, { status: 400 });
    total += data.length;
    images.push({ mediaType, data });
    kinds.push(kind);
  }
  if (total > MAX_TOTAL_CHARS) return NextResponse.json({ error: "As fotografias são demasiado grandes. Tenta de novo." }, { status: 413 });

  const { organizationId } = current.membership;
  const quota = await checkAiQuota(organizationId);
  if (!quota.allowed) return NextResponse.json({ error: QUOTA_TEXT[quota.reason!], code: quota.reason, limit: quota.limit, used: quota.used }, { status: 402 });

  let result;
  try {
    const order = kinds.map((k, i) => `Imagem ${i + 1}: ${KIND_LABEL[k]}.`).join(" ");
    const raw = await askAnthropicVisionTool<RawIntake>(INTAKE_SYSTEM, `${order} Lê os campos e devolve-os pela ferramenta.`, images, INTAKE_TOOL);
    result = sanitizeIntake(raw);
  } catch (error) {
    if (error instanceof AiUnavailableError) return NextResponse.json({ error: "A leitura de documentos não está disponível neste momento. Tenta mais tarde ou preenche à mão." }, { status: 503 });
    console.error("[intake/scan] falhou");
    return NextResponse.json({ error: "Não foi possível ler os documentos." }, { status: 500 });
  }

  // Conta como uma mensagem de IA no plano (sem guardar o conteúdo lido).
  const conversation = await prisma.aiConversation.create({ data: { organizationId, userId: current.user.id, title: "Leitura de documentos" }, select: { id: true } });
  await prisma.aiMessage.create({ data: { conversationId: conversation.id, role: "user", content: `[leitura de ${images.length} documento(s)]` } });
  await audit({ organizationId, userId: current.user.id, action: "intake.scan", entityType: "AiConversation", entityId: conversation.id }).catch(() => {});

  // Cliente sugerido: a seguradora, se já existir (comparação sem acentos).
  const insurer = result.insurerName ? normalizeName(result.insurerName) : "";
  const clients = insurer
    ? await prisma.client.findMany({ where: { organizationId, archivedAt: null }, take: 500, select: { id: true, name: true, currency: true } })
    : [];
  const match = insurer ? clients.find((c) => { const n = normalizeName(c.name); return n === insurer || n.includes(insurer) || insurer.includes(n); }) ?? null : null;

  return NextResponse.json({ result, suggestedClient: match ? { id: match.id, name: match.name } : null, used: quota.used + 1, limit: quota.limit });
}
