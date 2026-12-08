# FuenCode SEO Intelligence

Panel SEO privado para clientes (primer cliente: MisEstrellas). React + Vite + TypeScript + Tailwind + Supabase.

## Arrancar en local
1. `npm install`
2. Copia `.env.example` a `.env` (solo claves públicas).
3. `npm run dev`

## Desplegar en GitHub Pages
1. Crea un repositorio en GitHub y sube este proyecto a la rama `main`.
2. En el repositorio: *Settings → Secrets and variables → Actions → New repository secret*. Crea:
   - `VITE_SUPABASE_URL` = `https://ncacbgulxssxrjtbuifc.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = la clave `sb_publishable_...` de `.env.example`
3. *Settings → Pages → Source: GitHub Actions*.
4. Haz un push a `main`; el workflow publica la web.

## Seguridad
- El navegador solo usa la clave pública. La `service_role` y el JSON de Google **nunca** van en este repositorio.
- Los datos de Search Console se leen en la Edge Function `seo-overview` con secretos de Supabase.
- RLS en Supabase: cada usuario solo ve los datos de su cliente.

## Primer uso
Inicia sesión y pulsa «Sincronizar con Google» para traer los datos reales de Search Console.
