import { useCallback, useEffect, useState } from "react";
import { callOverview, supabase } from "../lib/supabase";
import AuditDetail from "./AuditDetail";
import PasswordForm from "./PasswordForm";
import { countByPriority, scoreLabel } from "../lib/audit";
import type { Issue } from "../lib/audit";

type Totals = { clicks: number; impressions: number; ctr: number; position: number };
type Row = { query?: string; page?: string; clicks: number; impressions: number; ctr: number; position: number };
type Rec = { id: string; title: string; description: string; priority: "high" | "medium" | "low"; category: string | null };
type Overview = {
  client: { name: string; site_url: string };
  has_data: boolean;
  period: { from: string; to: string };
  totals: Totals;
  previous_totals: Totals;
  clicks_by_day: { date: string; clicks: number }[];
  top_queries: Row[];
  top_pages: Row[];
  last_run: { status: string; summary: string | null; error: string | null; finished_at: string | null } | null;
  recommendations: Rec[];
  page_audits: { url: string; score: number | null; issues: Issue[]; audited_at: string }[];
  note: string;
};

const n0 = new Intl.NumberFormat("es-ES");
const n1 = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });
const pct = new Intl.NumberFormat("es-ES", { style: "percent", maximumFractionDigits: 1 });
const dateFmt = (d: string) => new Date(d).toLocaleDateString("es-ES", { day: "numeric", month: "short" });

function change(cur: number, prev: number, invert = false) {
  if (!prev) return null;
  const d = (cur - prev) / prev;
  return { text: (d > 0 ? "+" : "") + n1.format(d * 100) + " %", good: invert ? d < 0 : d > 0 };
}

function Kpi({ label, value, delta }: { label: string; value: string; delta: { text: string; good: boolean } | null }) {
  return (
    <div className="rounded-xl bg-white border border-line p-5">
      <p className="text-sm text-ink-2/70">{label}</p>
      <p className="num font-display text-3xl mt-1">{value}</p>
      <p className={"text-xs mt-1 " + (delta ? (delta.good ? "text-good" : "text-bad") : "text-ink-2/50")}>
        {delta ? delta.text + " frente al periodo anterior" : "Sin periodo anterior para comparar"}
      </p>
    </div>
  );
}

function Chart({ data }: { data: { date: string; clicks: number }[] }) {
  if (data.length < 2) return <p className="text-sm text-ink-2/60">Hacen falta al menos dos días de datos para dibujar la evolución.</p>;
  const W = 640, H = 170, P = 8;
  const max = Math.max(...data.map((d) => d.clicks), 1);
  const x = (i: number) => P + (i * (W - 2 * P)) / (data.length - 1);
  const y = (v: number) => H - P - (v / max) * (H - 2 * P);
  const pts = data.map((d, i) => `${x(i)},${y(d.clicks)}`).join(" ");
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-44" role="img" aria-label={`Clics diarios, máximo ${max}`}>
        <line x1={P} x2={W - P} y1={H - P} y2={H - P} stroke="var(--color-line)" />
        <polygon points={`${P},${H - P} ${pts} ${W - P},${H - P}`} fill="var(--color-gold-soft)" opacity="0.6" />
        <polyline points={pts} fill="none" stroke="var(--color-gold)" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <figcaption className="flex justify-between text-xs text-ink-2/60 mt-1">
        <span>{dateFmt(data[0].date)}</span>
        <span className="num">Máximo: {n0.format(max)} clics en un día</span>
        <span>{dateFmt(data[data.length - 1].date)}</span>
      </figcaption>
    </figure>
  );
}

function Table({ title, rows, field }: { title: string; rows: Row[]; field: "query" | "page" }) {
  return (
    <div className="rounded-xl bg-white border border-line p-5 overflow-x-auto">
      <h3 className="font-medium mb-3">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-2/60">Todavía no hay datos.</p>
      ) : (
        <table className="w-full text-sm num">
          <thead>
            <tr className="text-left text-ink-2/60">
              <th className="pb-2 font-normal">{field === "query" ? "Búsqueda" : "Página"}</th>
              <th className="pb-2 font-normal text-right">Clics</th>
              <th className="pb-2 font-normal text-right">Impr.</th>
              <th className="pb-2 font-normal text-right">Pos.</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[field]} className="border-t border-line">
                <td className="py-2 pr-3 max-w-[16rem] truncate" title={r[field]}>
                  {field === "page" ? (r[field] ?? "").replace(/^https?:\/\/[^/]+/, "") || "/" : r[field]}
                </td>
                <td className="py-2 text-right">{n0.format(r.clicks)}</td>
                <td className="py-2 text-right">{n0.format(r.impressions)}</td>
                <td className="py-2 text-right">{n1.format(r.position)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const prioLabel = { high: "Alta", medium: "Media", low: "Baja" } as const;

export default function Dashboard({ email }: { email: string }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [auditUrl, setAuditUrl] = useState<string | null>(null);
  const [showPwd, setShowPwd] = useState(false);

  const load = useCallback(async (sync = false) => {
    setError("");
    sync ? setSyncing(true) : setLoading(true);
    try {
      setData(await callOverview(sync ? { action: "sync" } : undefined));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="min-h-screen">
      {showPwd && <PasswordForm onClose={() => setShowPwd(false)} />}
      <header className="bg-ink text-white">
        <div className="max-w-6xl mx-auto px-5 py-4 flex items-center justify-between gap-4">
          <div>
            <p className="font-display text-lg">{data?.client.name ?? "SEO Intelligence"}</p>
            {data && <p className="text-xs text-white/60">{data.client.site_url}</p>}
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden sm:inline text-white/60">{email}</span>
            <button onClick={() => setShowPwd(true)} className="rounded-lg border border-white/30 px-3 py-1.5 hover:bg-white/10">
              Cambiar contraseña
            </button>
            <button onClick={() => supabase.auth.signOut()} className="rounded-lg border border-white/30 px-3 py-1.5 hover:bg-white/10">
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5 py-8 space-y-6">
        {auditUrl ? (
          <AuditDetail url={auditUrl} onBack={() => setAuditUrl(null)} />
        ) : (
        <>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl">Resumen SEO</h1>
            {data?.has_data && (
              <p className="text-sm text-ink-2/70">Del {dateFmt(data.period.from)} al {dateFmt(data.period.to)}. Datos de Google Search Console.</p>
            )}
          </div>
          <button
            onClick={() => load(true)}
            disabled={syncing || loading}
            className="rounded-lg bg-ink text-white px-4 py-2 text-sm font-medium hover:bg-ink-2 disabled:opacity-60"
          >
            {syncing ? "Sincronizando…" : "Sincronizar con Google"}
          </button>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-bad/40 bg-white p-4 text-sm text-bad">
            {error}
          </p>
        )}
        {loading && !data && <p className="text-ink-2/70">Cargando datos…</p>}

        {data && !data.has_data && (
          <div className="rounded-xl bg-white border border-line p-8">
            <h2 className="font-display text-xl">Aún no hay datos de Search Console</h2>
            <p className="mt-2 text-ink-2/70 max-w-xl">
              Pulsa «Sincronizar con Google» para traer los clics, impresiones y posiciones reales de tu web.
              Hasta entonces el panel no muestra cifras.
            </p>
            {data.last_run?.error && <p className="mt-3 text-sm text-bad">Último intento: {data.last_run.error}</p>}
          </div>
        )}

        {data?.has_data && (
          <>
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi label="Clics" value={n0.format(data.totals.clicks)} delta={change(data.totals.clicks, data.previous_totals.clicks)} />
              <Kpi label="Impresiones" value={n0.format(data.totals.impressions)} delta={change(data.totals.impressions, data.previous_totals.impressions)} />
              <Kpi label="CTR" value={pct.format(data.totals.ctr)} delta={change(data.totals.ctr, data.previous_totals.ctr)} />
              <Kpi label="Posición media" value={n1.format(data.totals.position)} delta={change(data.totals.position, data.previous_totals.position, true)} />
            </section>

            <section className="rounded-xl bg-white border border-line p-5">
              <h3 className="font-medium mb-3">Clics por día</h3>
              <Chart data={data.clicks_by_day} />
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <Table title="Búsquedas con más clics" rows={data.top_queries} field="query" />
              <Table title="Páginas con más clics" rows={data.top_pages} field="page" />
            </section>
          </>
        )}

        {data && (
          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl bg-white border border-line p-5">
              <h3 className="font-medium mb-3">Recomendaciones</h3>
              {data.recommendations.length === 0 ? (
                <p className="text-sm text-ink-2/60">Aún no hay recomendaciones. Se generarán a partir de datos reales en la primera auditoría.</p>
              ) : (
                <ul className="space-y-3">
                  {data.recommendations.map((r) => (
                    <li key={r.id} className="border-t border-line pt-3 first:border-0 first:pt-0">
                      <p className="text-sm font-medium">
                        {r.title} <span className="text-xs font-normal text-gold">Prioridad {prioLabel[r.priority]}</span>
                      </p>
                      <p className="text-sm text-ink-2/70">{r.description}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl bg-white border border-line p-5">
              <h3 className="font-medium mb-3">Auditoría de páginas</h3>
              {data.page_audits.length === 0 ? (
                <p className="text-sm text-ink-2/60">Aún no se ha auditado ninguna página.</p>
              ) : (
                <ul className="text-sm divide-y divide-line">
                  {data.page_audits.map((a) => {
                    const c = countByPriority(a);
                    return (
                      <li key={a.url}>
                        <button
                          onClick={() => { setAuditUrl(a.url); window.scrollTo(0, 0); }}
                          className="w-full flex items-center justify-between gap-3 py-2.5 text-left hover:bg-mist rounded-lg px-2"
                          aria-label={`Abrir análisis de ${a.url}`}
                        >
                          <span className="min-w-0">
                            <span className="block truncate">{a.url.replace(/^https?:\/\/[^/]+/, "") || "/"}</span>
                            <span className="block text-xs text-ink-2/60 num">
                              Alta {c.alta} · Media {c.media} · Baja {c.baja}
                            </span>
                          </span>
                          <span className="num shrink-0 text-right">
                            {a.score ?? "–"}/100
                            <span className="block text-xs text-ink-2/60">{scoreLabel(a.score)}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        )}

        {data && <p className="text-xs text-ink-2/50">{data.note}</p>}
        </>
        )}
      </main>
    </div>
  );
}
