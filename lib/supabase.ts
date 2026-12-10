import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const configured = Boolean(url && key);

// Solo claves públicas en el navegador. La seguridad la aplican RLS y la Edge Function.
export const supabase = createClient(url ?? "http://localhost", key ?? "missing");

export async function callOverview(body?: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("seo-overview", { body: body ?? {} });
  if (error) {
    let msg = error.message;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try {
        const j = await ctx.json();
        if (j?.error) msg = j.error;
      } catch { /* se usa el mensaje genérico */ }
    }
    throw new Error(msg);
  }
  return data;
}
