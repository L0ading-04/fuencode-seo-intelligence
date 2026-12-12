import type { Metadata } from "next";
import { Suspense } from "react";
import { Newspaper } from "lucide-react";
import { PageHeader } from "@/components/modules/page-header";
import { EmptyState } from "@/components/modules/empty-state";
import { AllOpportunitiesButton, DeleteSourceButton, NewsItemActions, NewsSourceForm, RefreshNewsButton } from "@/components/modules/growth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GridSkeleton } from "../loading-blocks";
import { cleanTitle, looksLikeLead } from "@/lib/news";
import { canEdit, getContext } from "@/lib/data/context";
import { createClient } from "@/lib/supabase/server";
import { pullNews } from "../growth-actions";
import { formatDate } from "@/lib/utils";
import type { NewsItemRow, NewsSourceRow } from "@/lib/supabase/types";

export const metadata: Metadata = { title: "Noticias y oportunidades" };

function Feed({ items, sources, editable, empty }: { items: NewsItemRow[]; sources: Map<string, string>; editable: boolean; empty: string }) {
  if (!items.length) return <EmptyState icon={Newspaper} title="Nada por aquí todavía">{empty}</EmptyState>;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((n) => (
        <li key={n.id} className="flex items-start gap-3 rounded-xl border border-border/70 bg-card p-4">
          <div className="min-w-0 flex-1">
            <a href={n.url} target="_blank" rel="noreferrer" className="font-medium leading-snug hover:text-violet-300">{cleanTitle(n.title)}</a>
            {n.summary && !n.summary.startsWith(n.title.slice(0, 30)) && <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{n.summary}</p>}
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
              {n.source_id && <Badge variant="secondary">{sources.get(n.source_id) ?? "Fuente"}</Badge>}
              {n.published_at && <span>{formatDate(n.published_at)}</span>}
            </div>
          </div>
          {editable && <NewsItemActions id={n.id} saved={n.saved} kind={n.kind} />}
        </li>
      ))}
    </ul>
  );
}

async function Content() {
  const ctx = await getContext();
  const supabase = await createClient();
  if (canEdit(ctx.role)) {
    const { count } = await supabase.from("news_items").select("id", { count: "exact", head: true }).eq("workspace_id", ctx.workspaceId);
    if (!count) await pullNews().catch(() => undefined); // primera visita: trae las noticias solo
  }
  const [{ data: its }, { data: srcs }] = await Promise.all([
    supabase.from("news_items").select("*").eq("workspace_id", ctx.workspaceId).order("published_at", { ascending: false, nullsFirst: false }).limit(300),
    supabase.from("news_sources").select("*").eq("workspace_id", ctx.workspaceId).order("name"),
  ]);
  const items = (its ?? []) as NewsItemRow[];
  const sources = (srcs ?? []) as NewsSourceRow[];
  const names = new Map(sources.map((s) => [s.id, s.name]));
  const edit = canEdit(ctx.role);
  const by = (k: string) => items.filter((i) => i.kind === k && (k !== "oportunidad" || looksLikeLead(i.title))).slice(0, 40);
  const hint = "Pulsa «Buscar noticias nuevas» para traer lo último.";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">{edit && <RefreshNewsButton />}<span className="text-sm text-ink-muted">Fuentes gratuitas (RSS y Google Noticias). {items.length} noticias guardadas.</span></div>
      <Tabs defaultValue="oportunidad">
        <TabsList>
          <TabsTrigger value="oportunidad">Oportunidades de clientes</TabsTrigger>
          <TabsTrigger value="seo">SEO y Google</TabsTrigger>
          <TabsTrigger value="negocio">Sector y turismo</TabsTrigger>
          <TabsTrigger value="guardadas">Guardadas</TabsTrigger>
          <TabsTrigger value="fuentes">Fuentes</TabsTrigger>
        </TabsList>
        <TabsContent value="oportunidad" className="mt-4"><div className="mb-3 flex flex-wrap items-center gap-3"><p className="text-sm text-ink-muted">Hoteles que abren, promociones y obras nuevas en la Costa del Sol: posibles clientes de limpieza. «Crear prospecto» los lleva a Clientes y prospectos.</p>{edit && <AllOpportunitiesButton />}</div><Feed items={by("oportunidad")} sources={names} editable={edit} empty={hint} /></TabsContent>
        <TabsContent value="seo" className="mt-4"><Feed items={by("seo")} sources={names} editable={edit} empty={hint} /></TabsContent>
        <TabsContent value="negocio" className="mt-4"><Feed items={by("negocio")} sources={names} editable={edit} empty={hint} /></TabsContent>
        <TabsContent value="guardadas" className="mt-4"><Feed items={items.filter((i) => i.saved)} sources={names} editable={edit} empty="Marca con la estrella las noticias que quieras conservar." /></TabsContent>
        <TabsContent value="fuentes" className="mt-4 flex flex-col gap-4">
          {edit && <Card><CardHeader><CardTitle>Añadir fuente</CardTitle><CardDescription>Cualquier blog o periódico con RSS. En Google Noticias puedes crear una búsqueda y usar su RSS.</CardDescription></CardHeader><CardContent><NewsSourceForm /></CardContent></Card>}
          <Card><CardContent className="py-4">
            {sources.length === 0 ? <p className="text-sm text-ink-muted">Se crean las fuentes por defecto la primera vez que busques noticias.</p> : (
              <ul className="flex flex-col divide-y divide-border/60">{sources.map((s) => <li key={s.id} className="flex items-center gap-3 py-2 text-sm"><Badge variant={s.kind === "oportunidad" ? "star" : "secondary"}>{s.kind}</Badge><span className="font-medium">{s.name}</span><span className="min-w-0 flex-1 truncate text-ink-faint">{s.url}</span>{edit && <DeleteSourceButton id={s.id} />}</li>)}</ul>
            )}
          </CardContent></Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function NewsPage() {
  return (
    <>
      <PageHeader title="Noticias y oportunidades" description="Qué pasa en Google y en el sector, y dónde pueden estar los próximos clientes." />
      <Suspense fallback={<GridSkeleton />}><Content /></Suspense>
    </>
  );
}
