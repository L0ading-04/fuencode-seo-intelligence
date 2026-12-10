import { useState } from "react";
import { supabase } from "../lib/supabase";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    setBusy(false);
    if (error) {
      setError(
        error.message === "Invalid login credentials"
          ? "El correo o la contraseña no coinciden. Revísalos e inténtalo de nuevo."
          : error.message === "Email not confirmed"
            ? "Este correo aún no está confirmado. Pide que lo confirmen en Supabase."
            : "No se pudo iniciar sesión: " + error.message,
      );
    }
  }

  return (
    <main className="min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
      <section className="bg-ink text-white p-10 lg:p-16 flex flex-col justify-between">
        <p className="text-sm text-white/70">FuenCode</p>
        <div>
          <h1 className="font-display text-4xl lg:text-5xl leading-tight max-w-md">
            Tu posicionamiento en Google, explicado con claridad.
          </h1>
          <p className="mt-5 text-white/70 max-w-sm">
            Consulta cómo te encuentran tus clientes, qué páginas funcionan y qué conviene mejorar primero.
          </p>
        </div>
        <p className="text-xs text-white/50">SEO Intelligence</p>
      </section>
      <section className="p-8 lg:p-16 grid place-items-center">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <h2 className="font-display text-2xl">Accede a tu panel</h2>
          <label className="block text-sm">
            Correo electrónico
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nombre@empresa.com"
              className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2.5"
            />
          </label>
          <label className="block text-sm">
            Contraseña
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2.5"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-bad">
              {error}
            </p>
          )}
          <button
            disabled={busy}
            className="w-full rounded-lg bg-ink text-white py-2.5 font-medium hover:bg-ink-2 disabled:opacity-60"
          >
            {busy ? "Entrando…" : "Entrar"}
          </button>
        </form>
      </section>
    </main>
  );
}
