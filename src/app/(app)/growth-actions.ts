"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { canEdit, getContext } from "@/lib/data/context";
import { DEFAULT_SOURCES, cleanTitle, fetchFeed, looksLikeLead } from "@/lib/news";
import { firstContactDraft } from "@/lib/outbox";
import { weeklyData, weeklyText } from "@/lib/weekly";
import type { ActionResult } from "./actions";
import type { Json, NewsKind } from "@/lib/supabase/types";

async function editor() {
  const ctx = await getContext();
  if (!canEdit(ctx.role)) throw new Error("Tu rol es de solo lectura");
  return ctx;
}
const uuid = z.string().uuid();
const opt = (max: number) => z.string().trim().max(max).optional().or(z.literal("").transform(() => undefined));
const fail = (m: string): ActionResult => ({ ok: false, message: m });

// ───────────── Clientes y prospectos
const LeadSchema = z.object({
  name: z.string().trim().min(2, "Pon un nombre").max(120),
  company: opt(120), email: opt(160).pipe(z.string().email("Email no válido").optional()), phone: opt(40), city: opt(60),
  source: z.string().trim().max(60).default("manual"), notes: opt(2000), value_eur: z.coerce.number().min(0).max(1_000_000).optional().or(z.literal("").transform(() => undefined)),
});

export async function addLead(_: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const ctx = await editor();
  const p = LeadSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return fail(p.error.issues[0].message);
  const supabase = await createClient();
  const { error } = await supabase.from("leads").insert({ workspace_id: ctx.workspaceId, ...p.data });
  revalidatePath("/leads");
  return error ? fail(error.message) : { ok: true, message: "Prospecto añadido" };
}

export async function setLeadStatus(id: string, status: "nuevo" | "contactado" | "respondio" | "reunion" | "cliente" | "descartado"): Promise<ActionResult> {
  await editor();
  const supabase = await createClient();
  const { error } = await supabase.from("leads").update({ status }).eq("id", uuid.parse(id));
  revalidatePath("/leads"); revalidatePath("/weekly");
  return error ? fail(error.message) : { ok: true };
}

export async function deleteLead(id: string): Promise<ActionResult> {
  await editor();
  const supabase = await createClient();
  const { error } = await supabase.from("leads").delete().eq("id", uuid.parse(id));
  revalidatePath("/leads");
  return error ? fail(error.message) : { ok: true };
}

/** Prepara un borrador de primer contacto en la bandeja. NO envía nada. */
export async function draftForLead(leadId: string, channel: "email" | "whatsapp" | "telegram"): Promise<ActionResult> {
  const ctx = await editor();
  const supabase = await createClient();
  const { data: lead } = await supabase.from("leads").select("*").eq("id", uuid.parse(leadId)).single();
  if (!lead) return fail("Prospecto no encontrado");
  const to = channel === "email" ? lead.email : lead.phone;
  if (!to && channel !== "telegram") return fail(channel === "email" ? "Este prospecto no tiene email" : "Este prospecto no tiene teléfono");
  const d = firstContactDraft({ name: lead.name, city: lead.city, channel });
  const { error } = await supabase.from("outbox_messages").insert({
    workspace_id: ctx.workspaceId, lead_id: lead.id, channel, to_address: to, subject: channel === "email" ? d.subject : null, body: d.body, origin: "prospecto", created_by: ctx.userId,
  });
  revalidatePath("/outbox");
  return error ? fail(error.message) : { ok: true, message: "Borrador en «Aprobar mensajes». No se ha enviado nada." };
}

// ───────────── Bandeja de aprobación
const OutboxSchema = z.object({
  channel: z.enum(["email", "whatsapp", "telegram"]), to_address: opt(160), subject: opt(200), body: z.string().trim().min(2, "Escribe el mensaje").max(5000),
});

export async function addOutbox(_: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const ctx = await editor();
  const p = OutboxSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return fail(p.error.issues[0].message);
  const supabase = await createClient();
  const { error } = await supabase.from("outbox_messages").insert({ workspace_id: ctx.workspaceId, created_by: ctx.userId, ...p.data });
  revalidatePath("/outbox");
  return error ? fail(error.message) : { ok: true, message: "Mensaje en espera de tu aprobación" };
}

export async function updateOutbox(id: string, subject: string, body: string): Promise<ActionResult> {
  await editor();
  const b = z.string().trim().min(2).max(5000).safeParse(body);
  if (!b.success) return fail("El mensaje no puede estar vacío");
  const supabase = await createClient();
  const { error } = await supabase.from("outbox_messages").update({ subject: subject.slice(0, 200) || null, body: b.data }).eq("id", uuid.parse(id)).eq("status", "pendiente");
  revalidatePath("/outbox");
  return error ? fail(error.message) : { ok: true, message: "Texto guardado" };
}

export async function decideOutbox(id: string, status: "aprobado" | "rechazado" | "enviado" | "pendiente"): Promise<ActionResult> {
  await editor();
  const supabase = await createClient();
  const patch = { status, decided_at: new Date().toISOString(), ...(status === "enviado" ? { sent_at: new Date().toISOString() } : {}) };
  const { data, error } = await supabase.from("outbox_messages").update(patch).eq("id", uuid.parse(id)).select("lead_id").single();
  if (!error && status === "enviado" && data?.lead_id) await supabase.from("leads").update({ status: "contactado" }).eq("id", data.lead_id).eq("status", "nuevo");
  revalidatePath("/outbox"); revalidatePath("/leads");
  return error ? fail(error.message) : { ok: true };
}

export async function deleteOutbox(id: string): Promise<ActionResult> {
  await editor();
  const supabase = await createClient();
  const { error } = await supabase.from("outbox_messages").delete().eq("id", uuid.parse(id));
  revalidatePath("/outbox");
  return error ? fail(error.message) : { ok: true };
}

// ───────────── Notas y pizarra
export async function createNote(kind: "nota" | "pizarra"): Promise<{ ok: boolean; id?: string; message?: string }> {
  const ctx = await editor();
  const supabase = await createClient();
  const { data, error } = await supabase.from("notes").insert({ workspace_id: ctx.workspaceId, created_by: ctx.userId, kind, title: kind === "pizarra" ? "Pizarra nueva" : "Nota nueva" }).select("id").single();
  revalidatePath("/notes");
  return error ? { ok: false, message: error.message } : { ok: true, id: data.id };
}

export async function saveNote(id: string, patch: { title?: string; body?: string; drawing?: Json; pinned?: boolean }): Promise<ActionResult> {
  await editor();
  const clean = {
    ...(patch.title !== undefined ? { title: patch.title.trim().slice(0, 120) || "Sin título" } : {}),
    ...(patch.body !== undefined ? { body: patch.body.slice(0, 50_000) } : {}),
    ...(patch.drawing !== undefined ? { drawing: patch.drawing } : {}),
    ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}),
  };
  if (patch.drawing !== undefined && JSON.stringify(patch.drawing).length > 1_500_000) return fail("El dibujo es demasiado grande; borra algo o crea otra pizarra");
  const supabase = await createClient();
  const { error } = await supabase.from("notes").update(clean).eq("id", uuid.parse(id));
  revalidatePath("/notes");
  return error ? fail(error.message) : { ok: true, message: "Guardado" };
}

export async function deleteNote(id: string): Promise<ActionResult> {
  await editor();
  const supabase = await createClient();
  const { error } = await supabase.from("notes").delete().eq("id", uuid.parse(id));
  revalidatePath("/notes");
  return error ? fail(error.message) : { ok: true };
}

// ───────────── Noticias y oportunidades
export async function ensureNewsSources() {
  const ctx = await editor();
  const supabase = await createClient();
  const { count } = await supabase.from("news_sources").select("id", { count: "exact", head: true }).eq("workspace_id", ctx.workspaceId);
  if ((count ?? 0) > 0) return;
  await supabase.from("news_sources").insert(DEFAULT_SOURCES.map((s) => ({ workspace_id: ctx.workspaceId, ...s })));
}

/** Trae las noticias de todas las fuentes activas. Sin revalidatePath: se puede llamar al renderizar. */
export async function pullNews(): Promise<ActionResult> {
  const ctx = await editor();
  await ensureNewsSources();
  const supabase = await createClient();
  const { data: sources } = await supabase.from("news_sources").select("*").eq("workspace_id", ctx.workspaceId).eq("active", true);
  let added = 0; const failed: string[] = [];
  await Promise.all((sources ?? []).map(async (s) => {
    try {
      const items = await fetchFeed(s.url);
      if (!items.length) return;
      const { data } = await supabase.from("news_items").upsert(
        items.map((i) => ({ workspace_id: ctx.workspaceId, source_id: s.id, kind: s.kind as NewsKind, title: i.title, url: i.url, summary: i.summary || null, published_at: i.published_at })),
        { onConflict: "workspace_id,url", ignoreDuplicates: true },
      ).select("id");
      added += data?.length ?? 0;
    } catch { failed.push(s.name); }
  }));
  return { ok: true, message: `${added} noticias nuevas${failed.length ? ` · sin respuesta: ${failed.join(", ")}` : ""}` };
}

export async function refreshNews(): Promise<ActionResult> {
  const r = await pullNews();
  revalidatePath("/news");
  return r;
}

/** Convierte las oportunidades de noticias aún sin prospecto en prospectos «nuevos» (por contactar). */
export async function leadsFromOpportunities(): Promise<ActionResult> {
  const ctx = await editor();
  const supabase = await createClient();
  const [{ data: news }, { data: have }] = await Promise.all([
    supabase.from("news_items").select("title, url").eq("workspace_id", ctx.workspaceId).eq("kind", "oportunidad").order("published_at", { ascending: false }).limit(40),
    supabase.from("leads").select("source_url").eq("workspace_id", ctx.workspaceId),
  ]);
  const seen = new Set((have ?? []).map((l) => l.source_url));
  const fresh = (news ?? []).filter((n) => !seen.has(n.url) && looksLikeLead(n.title)).slice(0, 25);
  if (!fresh.length) return { ok: true, message: "No hay oportunidades nuevas que añadir" };
  const { error } = await supabase.from("leads").insert(fresh.map((n) => ({ workspace_id: ctx.workspaceId, name: cleanTitle(n.title).slice(0, 120), source: "noticia", source_url: n.url, notes: "Oportunidad detectada en noticias. Busca quién gestiona la limpieza y su contacto." })));
  revalidatePath("/leads");
  return error ? fail(error.message) : { ok: true, message: `${fresh.length} prospectos añadidos en «Por contactar»` };
}

export async function toggleSaveNews(id: string, saved: boolean): Promise<ActionResult> {
  await editor();
  const supabase = await createClient();
  const { error } = await supabase.from("news_items").update({ saved }).eq("id", uuid.parse(id));
  revalidatePath("/news");
  return error ? fail(error.message) : { ok: true };
}

export async function leadFromNews(id: string): Promise<ActionResult> {
  const ctx = await editor();
  const supabase = await createClient();
  const { data: n } = await supabase.from("news_items").select("title, url").eq("id", uuid.parse(id)).single();
  if (!n) return fail("Noticia no encontrada");
  const { error } = await supabase.from("leads").insert({ workspace_id: ctx.workspaceId, name: cleanTitle(n.title).slice(0, 120), source: "noticia", source_url: n.url, notes: "Oportunidad detectada en noticias. Busca quién gestiona la limpieza y su contacto." });
  revalidatePath("/leads");
  return error ? fail(error.message) : { ok: true, message: "Añadido a Clientes y prospectos" };
}

export async function addNewsSource(_: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const ctx = await editor();
  const p = z.object({ name: z.string().trim().min(2).max(80), url: z.string().trim().url("URL no válida"), kind: z.enum(["seo", "negocio", "oportunidad"]) }).safeParse(Object.fromEntries(form));
  if (!p.success) return fail(p.error.issues[0].message);
  const supabase = await createClient();
  const { error } = await supabase.from("news_sources").insert({ workspace_id: ctx.workspaceId, ...p.data });
  revalidatePath("/news");
  return error ? fail(error.code === "23505" ? "Esa fuente ya existe" : error.message) : { ok: true, message: "Fuente añadida" };
}

export async function deleteNewsSource(id: string): Promise<ActionResult> {
  await editor();
  const supabase = await createClient();
  const { error } = await supabase.from("news_sources").delete().eq("id", uuid.parse(id));
  revalidatePath("/news");
  return error ? fail(error.message) : { ok: true };
}

// ───────────── Herramientas
export async function addTool(_: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const ctx = await editor();
  const p = z.object({ name: z.string().trim().min(2).max(80), url: z.string().trim().url("URL no válida"), category: z.string().trim().max(40).default("General"), description: opt(300) }).safeParse(Object.fromEntries(form));
  if (!p.success) return fail(p.error.issues[0].message);
  const supabase = await createClient();
  const { error } = await supabase.from("tools").insert({ workspace_id: ctx.workspaceId, ...p.data });
  revalidatePath("/tools");
  return error ? fail(error.message) : { ok: true, message: "Herramienta añadida" };
}

export async function deleteTool(id: string): Promise<ActionResult> {
  await editor();
  const supabase = await createClient();
  const { error } = await supabase.from("tools").delete().eq("id", uuid.parse(id));
  revalidatePath("/tools");
  return error ? fail(error.message) : { ok: true };
}

export async function seedTools(): Promise<ActionResult> {
  const ctx = await editor();
  const supabase = await createClient();
  const { count } = await supabase.from("tools").select("id", { count: "exact", head: true }).eq("workspace_id", ctx.workspaceId);
  if ((count ?? 0) > 0) return { ok: true };
  const t = (name: string, url: string, category: string, description: string) => ({ workspace_id: ctx.workspaceId, name, url, category, description });
  await supabase.from("tools").insert([
    t("Google Search Console", "https://search.google.com/search-console", "Google", "Clics, impresiones y errores de indexación."),
    t("Google Business Profile", "https://business.google.com", "Google", "Ficha local: reseñas, fotos, publicaciones y horarios."),
    t("PageSpeed Insights", "https://pagespeed.web.dev", "Google", "Velocidad y Core Web Vitals de cualquier URL."),
    t("Prueba de resultados enriquecidos", "https://search.google.com/test/rich-results", "Google", "Comprueba el marcado LocalBusiness y FAQ."),
    t("Google Trends", "https://trends.google.es", "Ideas", "Estacionalidad de «limpieza de cristales» por zona."),
    t("AnswerThePublic", "https://answerthepublic.com", "Ideas", "Preguntas reales que escribe la gente."),
    t("Canva", "https://www.canva.com", "Diseño", "Presupuestos, flyers y publicaciones para redes."),
    t("Telegram Web", "https://web.telegram.org", "Mensajería", "Para enviar mensajes aprobados."),
    t("WhatsApp Web", "https://web.whatsapp.com", "Mensajería", "Para enviar mensajes aprobados."),
    t("Registro de empresas (Axesor)", "https://www.axesor.es", "Prospección", "Buscar administradores de hoteles y comunidades."),
  ]);
  return { ok: true };
}

// ───────────── Resumen semanal → borrador de email para ti (pendiente de aprobar)
export async function draftWeeklyEmail(): Promise<ActionResult> {
  const ctx = await editor();
  const body = weeklyText(ctx.site.domain, await weeklyData(ctx));
  const supabase = await createClient();
  const { error } = await supabase.from("outbox_messages").insert({
    workspace_id: ctx.workspaceId, channel: "email", to_address: ctx.email, subject: `Resumen semanal SEO · ${ctx.site.domain}`, body, origin: "semanal", created_by: ctx.userId,
  });
  revalidatePath("/outbox");
  return error ? fail(error.message) : { ok: true, message: "Resumen preparado en «Aprobar mensajes»; cambia el destinatario a Samuel si quieres." };
}
