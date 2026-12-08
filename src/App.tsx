import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { configured, supabase } from "./lib/supabase";
import Login from "./components/Login";
import Dashboard from "./components/Dashboard";

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (!configured) {
    return (
      <main className="min-h-screen grid place-items-center p-6">
        <p className="max-w-md text-center">
          Faltan las variables <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>.
          Copia <code>.env.example</code> a <code>.env</code> y vuelve a arrancar.
        </p>
      </main>
    );
  }
  if (!ready) return <main className="min-h-screen grid place-items-center text-ink-2">Cargando…</main>;
  return session ? <Dashboard email={session.user.email ?? ""} /> : <Login />;
}
