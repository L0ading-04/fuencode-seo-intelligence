
export type Issue = { severity: "error" | "warning" | "info"; code: string; message: string };

export type AuditRow = {
  id: string;
  run_id: string | null;
  url: string;
  status_code: number | null;
  title: string | null;
  meta_description: string | null;
  h1: string | null;
  word_count: number | null;
  issues: Issue[];
  score: number | null;
  audited_at: string;
};

export type Priority = "alta" | "media" | "baja";
export const PRIORITY_OF: Record<Issue["severity"], Priority> = { error: "alta", warning: "media", info: "baja" };
export const PRIORITY_ORDER: Priority[] = ["alta", "media", "baja"];

// Guía de solución por tipo de problema (texto fijo, no generado por IA).
export const FIX: Record<string, string> = {
  sin_acceso: "Comprueba que la página está en línea y que ningún cortafuegos o protección anti-bots bloquea las visitas automáticas. Si Google tampoco puede cargarla, no se posicionará.",
  estado_http: "Repara la página o redirígela con una 301 a la más parecida. Las páginas con error 404 o 500 no se posicionan.",
  sin_html: "La dirección no devuelve una página web. Comprueba que apunta a una página y no a un archivo.",
  noindex: "Si no es intencionado, quita la etiqueta meta robots con noindex, en el código de la página o en los ajustes del plugin SEO.",
  sin_titulo: "Añade un título único de 30 a 60 caracteres que incluya el servicio y la ciudad.",
  titulo_longitud: "Reescribe el título para que quede entre 30 y 60 caracteres: más corto desaprovecha espacio y más largo Google lo recorta.",
  sin_meta: "Escribe una meta descripción de 70 a 160 caracteres que resuma la página e invite a hacer clic.",
  meta_longitud: "Ajusta la meta descripción a 70-160 caracteres para que se vea completa en Google.",
  sin_h1: "Añade un único H1 que diga claramente de qué trata la página e incluya el servicio principal.",
  varios_h1: "Deja un solo H1 y usa H2 y H3 para el resto de apartados.",
  sin_canonical: "Añade la etiqueta canonical apuntando a la dirección preferida de la página, para evitar contenido duplicado.",
  sin_viewport: "Añade la etiqueta meta viewport. Sin ella la página puede verse mal en móvil, y la mayoría de búsquedas locales son desde el móvil.",
  sin_lang: "Declara el idioma en la etiqueta html, por ejemplo lang=\"es\".",
  imagenes_sin_alt: "Describe cada imagen importante con el atributo alt. Mejora la accesibilidad y ayuda a Google a entenderlas.",
  poco_texto: "Amplía el contenido con detalles del servicio, zonas donde trabajas, procesos y preguntas frecuentes.",
};

const NOT_EVALUABLE = ["sin_acceso", "estado_http", "sin_html"];
export const evaluated = (a: AuditRow) => !(a.issues ?? []).some((i) => NOT_EVALUABLE.includes(i.code));
export const hasIssue = (a: AuditRow, code: string) => (a.issues ?? []).some((i) => i.code === code);

export function countByPriority(a: { issues: Issue[] }) {
  const c: Record<Priority, number> = { alta: 0, media: 0, baja: 0 };
  for (const i of a.issues ?? []) c[PRIORITY_OF[i.severity]]++;
  return c;
}

export function h1Count(a: AuditRow): number | null {
  if (!evaluated(a)) return null;
  if (hasIssue(a, "sin_h1")) return 0;
  const m = (a.issues ?? []).find((i) => i.code === "varios_h1")?.message.match(/(\d+)/);
  return m ? Number(m[1]) : 1;
}

export function imagesWithoutAlt(a: AuditRow): { missing: number; total: number } | null {
  if (!evaluated(a)) return null;
  const m = (a.issues ?? []).find((i) => i.code === "imagenes_sin_alt")?.message.match(/(\d+) de (\d+)/);
  return m ? { missing: Number(m[1]), total: Number(m[2]) } : { missing: 0, total: 0 };
}

// Valoración basada solo en el número de palabras, no mide la calidad editorial.
export function contentLevel(words: number | null): string {
  if (words === null) return "No evaluable";
  if (words < 300) return "Escaso";
  if (words < 600) return "Aceptable";
  return "Amplio";
}

export function scoreLabel(score: number | null): string {
  if (score === null) return "Sin puntuación";
  if (score >= 80) return "Buena";
  if (score >= 50) return "Mejorable";
  return "Deficiente";
}
