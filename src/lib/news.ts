import type { NewsKind } from "@/lib/supabase/types";

export interface FeedItem { title: string; url: string; summary: string; published_at: string | null }

const gnews = (q: string) => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=es&gl=ES&ceid=ES:es`;

/** Fuentes gratuitas (RSS) que se crean la primera vez. Se pueden quitar o añadir en la pantalla de Noticias. */
export const DEFAULT_SOURCES: { name: string; url: string; kind: NewsKind }[] = [
  { name: "Search Engine Land", url: "https://searchengineland.com/feed", kind: "seo" },
  { name: "Search Engine Journal", url: "https://www.searchenginejournal.com/feed/", kind: "seo" },
  { name: "Ahrefs Blog", url: "https://ahrefs.com/blog/feed/", kind: "seo" },
  { name: "Google: cambios en el buscador", url: gnews("Google actualización algoritmo búsqueda SEO"), kind: "seo" },
  { name: "Limpieza profesional (Málaga)", url: gnews("limpieza profesional empresa Málaga Costa del Sol"), kind: "negocio" },
  { name: "Turismo Costa del Sol", url: gnews("alquiler vacacional apartamentos turísticos Costa del Sol"), kind: "negocio" },
  { name: "Nuevos hoteles (Costa del Sol)", url: gnews("apertura nuevo hotel Marbella Fuengirola Estepona Mijas"), kind: "oportunidad" },
  { name: "Obra nueva y promociones", url: gnews("promoción obra nueva viviendas Fuengirola Marbella Estepona Mijas"), kind: "oportunidad" },
  { name: "Villas y reformas de lujo", url: gnews("villas de lujo construcción reforma Marbella Benahavís"), kind: "oportunidad" },
];

const decode = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;|&#160;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");
const strip = (s: string) => decode(s).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const tag = (block: string, name: string) => {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1] : "";
};

/** Parser mínimo de RSS 2.0 y Atom (sin dependencias). */
export function parseFeed(xml: string): FeedItem[] {
  const blocks = [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map((m) => m[0]);
  const entries = blocks.length ? blocks : [...xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi)].map((m) => m[0]);
  const out: FeedItem[] = [];
  for (const b of entries) {
    const title = strip(tag(b, "title"));
    let url = strip(tag(b, "link"));
    if (!url) url = b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "";
    if (!title || !/^https?:\/\//.test(url)) continue;
    const date = strip(tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date"));
    const t = date ? new Date(date) : null;
    out.push({
      title: title.slice(0, 300),
      url,
      summary: strip(tag(b, "description") || tag(b, "summary") || tag(b, "content")).slice(0, 400),
      published_at: t && !Number.isNaN(t.getTime()) ? t.toISOString() : null,
    });
  }
  return out;
}

export async function fetchFeed(url: string): Promise<FeedItem[]> {
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; MisEstrellasSEO/1.0)", accept: "application/rss+xml, application/xml, text/xml, */*" }, signal: AbortSignal.timeout(12_000), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseFeed(await res.text()).slice(0, 25);
}

/** Quita entidades sueltas y el « - Medio» final que Google Noticias añade al título. */
export function cleanTitle(t: string): string {
  return decode(t).replace(/\s+/g, " ").replace(/\s[-–|]\s[^-–|]{2,60}$/, "").trim();
}

const NOT_A_LEAD = /\b(detenid|detienen|fallece|falleci|muere|muerte|incendio|evacu|accidente|asesin|robo|juicio|condena|sucesos|apuñal|herid|desahucio|okupa|ocupaci[oó]n|precio de la vivienda|precios? (sube|baja|del)|vpo|vivienda protegida|alquiler de temporada|hipoteca|inflaci[oó]n|elecciones|ayuntamiento aprueba|licencias?)\b/i;
const LEAD_SIGNAL = /\b(hotel|resort|apartahotel|aparthotel|villa|promoci[oó]n|promotora|obra nueva|inaugur|apertura|abre|abrir|reforma|rehabilita|complejo|residencial|urbanizaci[oó]n|club de playa|beach club|golf|marina|entrega .*viviendas|construcci[oó]n de)\b/i;

/** ¿Esta noticia apunta a una empresa que podría necesitar limpieza? Descarta sucesos y estadísticas de mercado. */
export function looksLikeLead(title: string): boolean {
  return LEAD_SIGNAL.test(title) && !NOT_A_LEAD.test(title);
}
