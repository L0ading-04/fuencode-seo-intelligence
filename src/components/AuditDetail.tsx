import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { supabase } from "../lib/supabase";
import {
  FIX, PRIORITY_OF, PRIORITY_ORDER, contentLevel, countByPriority, evaluated, h1Count,
  hasIssue, imagesWithoutAlt, scoreLabel,
} from "../lib/audit";
import type { AuditRow, Issue, Priority } from "../lib/audit";

const fmtDate = (d: string) =>
  new Date(d).toLocaleString("es-ES", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const pathOf = (u: string) => u.replace(/^https?:\/\/[^/]+/, "") || "/";
const prioStyle: Record<Priority, string> = {
  alta: "text-bad border-bad/40",
  media: "text-gold border-gold/50",
  baja: "text-ink-2 border-line",
};

function Field({ label, children, note }: { label: string; children: ReactNode; note?: string }) {
  return (
    <div className="rounded-lg border border-line p-4">
      <p className="text-xs text-ink-2/60">{label}</p>
      <div className="mt-1 text-sm break-words">{children}</div>
      {note && <p className="mt-1 text-xs text-ink-2/60">{note}</p>}
    </div>
  );
}

function lengthVerdict(len: number, min: number, max: number) {
  const ok = len >= min && len <= max;
  return (
    <span className={ok ? "text-good" : "text-gold"}>
      {len} caracteres · {ok ? "longitud correcta" : `fuera del rango recomendado (${min}-${max})`}
    </span>
  );
}

function Analysis({ a, isLatest }: { a: AuditRow; isLatest: boolean }) {
  const ok = evaluated(a);
  const counts = countByPriority(a);
  const imgs = imagesWithoutAlt(a);
  const h1n = h1Count(a);
  const groups = PRIORITY_ORDER.map((p) => ({
    p,
    items: (a.issues ?? []).filter((i) => PRIORITY_OF[i.severity] === p),
  }));

  return (
    <div className="space-y-6">
      {!isLatest && (
        <p className="rounded-lg bg-gold-soft px-4 py-2 text-sm">Estás viendo una auditoría anterior, del {fmtDate(a.audited_at)}.</p>
      )}
      <section className="flex flex-wrap items-center gap-6 rounded-xl bg-white border border-line p-5">
        <div>
          <p className="num font-display text-5xl">{a.score ?? "–"}<span className="text-xl text-ink-2/50">/100</span></p>
          <p className="text-sm text-ink-2/70">Puntuación {scoreLabel(a.score).toLowerCase()}</p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          {PRIORITY_ORDER.map((p) => (
            <span key={p} className={"rounded-lg border px-3 py-1 " + prioStyle[p]}>
              Prioridad {p}: <span className="num font-medium">{counts[p]}</span>
            </span>
          ))}
        </div>
        <p className="text-xs text-ink-2/60 ml-auto">Auditoría del {fmtDate(a.audited_at)}</p>
      </section>

      <section className="rounded-xl bg-white border border-line p-5">
        <h3 className="font-medium mb-3">Problemas detectados</h3>
        {(a.issues ?? []).length === 0 ? (
          <p className="text-sm text-good">No se detectaron problemas en esta auditoría.</p>
        ) : (
          <div className="space-y-5">
            {groups.filter((g) => g.items.length).map((g) => (
              <div key={g.p}>
                <p className={"text-sm font-medium mb-2 capitalize " + prioStyle[g.p].split(" ")[0]}>Prioridad {g.p} ({g.items.length})</p>
                <ul className="space-y-3">
                  {g.items.map((i: Issue) => (
                    <li key={i.code} className="border-l-2 border-line pl-3">
                      <p className="text-sm">{i.message}</p>
                      {FIX[i.code] && <p className="text-sm text-ink-2/70 mt-1"><span className="font-medium text-ink">Cómo solucionarlo:</span> {FIX[i.code]}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 className="font-medium mb-3">Ficha técnica</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Estado HTTP">
            {a.status_code === null ? <span className="text-bad">Sin respuesta</span>
              : <span className={a.status_code < 400 ? "text-good" : "text-bad"}>{a.status_code}{a.status_code < 400 ? " · responde correctamente" : " · error"}</span>}
          </Field>
          <Field label="Indexación" note="Solo se comprueba la etiqueta meta robots; el archivo robots.txt aún no se revisa.">
            {!ok ? "No evaluable" : hasIssue(a, "noindex") ? <span className="text-bad">Bloqueada para Google (noindex)</span> : <span className="text-good">Sin bloqueo detectado</span>}
          </Field>
          <Field label="Título SEO">
            {a.title ? (<><p>{a.title}</p><p className="mt-1">{lengthVerdict(a.title.length, 30, 60)}</p></>) : <span className="text-bad">{ok ? "Sin título" : "No evaluable"}</span>}
          </Field>
          <Field label="Meta descripción">
            {a.meta_description ? (<><p>{a.meta_description}</p><p className="mt-1">{lengthVerdict(a.meta_description.length, 70, 160)}</p></>) : <span className="text-bad">{ok ? "Sin meta descripción" : "No evaluable"}</span>}
          </Field>
          <Field label="H1 y encabezados" note="Solo se guarda el primer H1; los H2 a H6 todavía no se registran.">
            {h1n === null ? "No evaluable" : h1n === 0 ? <span className="text-bad">Sin H1</span> : (<><p>{a.h1}</p><p className="mt-1 text-ink-2/70">{h1n} H1 en la página</p></>)}
          </Field>
          <Field label="Canonical" note="Se comprueba si existe; la dirección concreta no se guarda.">
            {!ok ? "No evaluable" : hasIssue(a, "sin_canonical") ? <span className="text-gold">No definido</span> : <span className="text-good">Definido</span>}
          </Field>
          <Field label="Imágenes sin texto ALT">
            {imgs === null ? "No evaluable" : imgs.missing === 0 ? <span className="text-good">Ninguna detectada</span> : <span className="text-gold">{imgs.missing} de {imgs.total}</span>}
          </Field>
          <Field label="Contenido" note="La valoración se basa solo en el número de palabras, no en la calidad del texto.">
            {a.word_count === null ? "No evaluable" : <span>{a.word_count} palabras · {contentLevel(a.word_count)}</span>}
          </Field>
        </div>
      </section>
    </div>
  );
}

function Delta({ cur, prev, higherIsBetter = true, unit = "" }: { cur: number | null; prev: number | null; higherIsBetter?: boolean; unit?: string }) {
  if (cur === null || prev === null) return <span className="text-ink-2/50">–</span>;
  const d = cur - prev;
  if (d === 0) return <span className="text-ink-2/60">Sin cambios</span>;
  const good = higherIsBetter ? d > 0 : d < 0;
  return <span className={good ? "text-good" : "text-bad"}>{d > 0 ? "+" : ""}{d}{unit} · {good ? "mejora" : "empeora"}</span>;
}

function Compare({ a, b }: { a: AuditRow; b: AuditRow }) {
  const ca = countByPriority(a), cb = countByPriority(b);
  const codesA = new Set((a.issues ?? []).map((i) => i.code));
  const codesB = new Set((b.issues ?? []).map((i) => i.code));
  const resolved = (b.issues ?? []).filter((i) => !codesA.has(i.code));
  const added = (a.issues ?? []).filter((i) => !codesB.has(i.code));
  const rows: [string, ReactNode, ReactNode, ReactNode][] = [
    ["Puntuación", a.score ?? "–", b.score ?? "–", <Delta cur={a.score} prev={b.score} />],
    ["Estado HTTP", a.status_code ?? "–", b.status_code ?? "–", ""],
    ["Longitud del título", a.title?.length ?? 0, b.title?.length ?? 0, ""],
    ["Longitud de la meta descripción", a.meta_description?.length ?? 0, b.meta_description?.length ?? 0, ""],
    ["Palabras", a.word_count ?? "–", b.word_count ?? "–", <Delta cur={a.word_count} prev={b.word_count} />],
    ["Problemas de prioridad alta", ca.alta, cb.alta, <Delta cur={ca.alta} prev={cb.alta} higherIsBetter={false} />],
    ["Problemas de prioridad media", ca.media, cb.media, <Delta cur={ca.media} prev={cb.media} higherIsBetter={false} />],
    ["Problemas de prioridad baja", ca.baja, cb.baja, <Delta cur={ca.baja} prev={cb.baja} higherIsBetter={false} />],
  ];
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <table className="w-full text-sm num">
          <thead>
            <tr className="text-left text-ink-2/60">
              <th className="pb-2 font-normal">Dato</th>
              <th className="pb-2 font-normal">{fmtDate(a.audited_at)}</th>
              <th className="pb-2 font-normal">{fmtDate(b.audited_at)}</th>
              <th className="pb-2 font-normal">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([l, x, y, d]) => (
              <tr key={l} className="border-t border-line">
                <td className="py-2 pr-3">{l}</td><td className="py-2 pr-3">{x}</td><td className="py-2 pr-3">{y}</td><td className="py-2">{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 text-sm">
        <div>
          <p className="font-medium text-good mb-1">Problemas resueltos ({resolved.length})</p>
          {resolved.length ? <ul className="list-disc pl-5 space-y-1">{resolved.map((i) => <li key={i.code}>{i.message}</li>)}</ul> : <p className="text-ink-2/60">Ninguno.</p>}
        </div>
        <div>
          <p className="font-medium text-bad mb-1">Problemas nuevos ({added.length})</p>
          {added.length ? <ul className="list-disc pl-5 space-y-1">{added.map((i) => <li key={i.code}>{i.message}</li>)}</ul> : <p className="text-ink-2/60">Ninguno.</p>}
        </div>
      </div>
    </div>
  );
}

export default function AuditDetail({ url, onBack }: { url: string; onBack: () => void }) {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"analisis" | "historial">("analisis");
  const [selId, setSelId] = useState<string | null>(null);
  const [cmpId, setCmpId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    supabase
      .from("page_audits")
      .select("id,run_id,url,status_code,title,meta_description,h1,word_count,issues,score,audited_at")
      .eq("url", url)
      .order("audited_at", { ascending: false })
      .limit(50)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setError(error.message);
        else setRows((data ?? []) as AuditRow[]);
        setLoading(false);
      });
    return () => { alive = false; };
  }, [url]);

  const sel = useMemo(() => rows.find((r) => r.id === selId) ?? rows[0], [rows, selId]);
  const selIndex = sel ? rows.indexOf(sel) : -1;
  const cmp = useMemo(
    () => rows.find((r) => r.id === cmpId && r.id !== sel?.id) ?? rows[selIndex + 1],
    [rows, cmpId, sel, selIndex],
  );

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="text-sm underline underline-offset-4">← Volver al resumen</button>
      <div>
        <h1 className="font-display text-2xl break-all">{pathOf(url)}</h1>
        <a href={url} target="_blank" rel="noreferrer" className="text-sm text-ink-2/70 underline underline-offset-4 break-all">{url}</a>
      </div>

      {error && <p role="alert" className="rounded-lg border border-bad/40 bg-white p-4 text-sm text-bad">{error}</p>}
      {loading && <p className="text-ink-2/70">Cargando auditorías…</p>}
      {!loading && !error && rows.length === 0 && <p className="text-ink-2/70">No hay auditorías guardadas para esta página.</p>}

      {sel && (
        <>
          <div className="flex gap-2 text-sm" role="tablist">
            {([["analisis", "Análisis"], ["historial", `Historial y comparación (${rows.length})`]] as const).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={"rounded-lg px-4 py-2 border " + (tab === k ? "bg-ink text-white border-ink" : "bg-white border-line")}>
                {l}
              </button>
            ))}
          </div>

          {tab === "analisis" && <Analysis a={sel} isLatest={sel.id === rows[0].id} />}

          {tab === "historial" && (
            <div className="space-y-6">
              <section className="rounded-xl bg-white border border-line p-5 overflow-x-auto">
                <h3 className="font-medium mb-3">Auditorías guardadas</h3>
                <table className="w-full text-sm num">
                  <thead>
                    <tr className="text-left text-ink-2/60">
                      <th className="pb-2 font-normal">Fecha</th><th className="pb-2 font-normal">Puntuación</th>
                      <th className="pb-2 font-normal">Alta / Media / Baja</th><th className="pb-2 font-normal"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const c = countByPriority(r);
                      return (
                        <tr key={r.id} className="border-t border-line">
                          <td className="py-2 pr-3">{fmtDate(r.audited_at)}</td>
                          <td className="py-2 pr-3">{r.score ?? "–"}/100</td>
                          <td className="py-2 pr-3">{c.alta} / {c.media} / {c.baja}</td>
                          <td className="py-2 text-right">
                            <button onClick={() => { setSelId(r.id); setTab("analisis"); }} className="underline underline-offset-4">Ver análisis</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>

              <section className="rounded-xl bg-white border border-line p-5">
                <h3 className="font-medium mb-3">Comparar resultados</h3>
                {rows.length < 2 ? (
                  <p className="text-sm text-ink-2/60">Solo hay una auditoría guardada. Podrás comparar cuando haya al menos dos; se guarda una nueva cada vez que sincronizas.</p>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-4 text-sm">
                      <label>Auditoría
                        <select value={sel.id} onChange={(e) => setSelId(e.target.value)} className="ml-2 rounded-lg border border-line bg-white px-2 py-1">
                          {rows.map((r) => <option key={r.id} value={r.id}>{fmtDate(r.audited_at)}</option>)}
                        </select>
                      </label>
                      <label>Comparar con
                        <select value={cmp?.id} onChange={(e) => setCmpId(e.target.value)} className="ml-2 rounded-lg border border-line bg-white px-2 py-1">
                          {rows.filter((r) => r.id !== sel.id).map((r) => <option key={r.id} value={r.id}>{fmtDate(r.audited_at)}</option>)}
                        </select>
                      </label>
                    </div>
                    {cmp && <Compare a={sel} b={cmp} />}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
