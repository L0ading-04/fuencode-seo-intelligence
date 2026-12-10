import { useState } from "react";
import { supabase } from "../lib/supabase";

export default function PasswordForm({ onClose }: { onClose: () => void }) {
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (pwd.length < 10) return setMsg({ ok: false, text: "Usa al menos 10 caracteres." });
    if (pwd !== pwd2) return setMsg({ ok: false, text: "Las dos contraseñas no coinciden." });
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pwd });
    setBusy(false);
    if (error) {
      setMsg({ ok: false, text: "No se pudo cambiar la contraseña: " + error.message });
    } else {
      setMsg({ ok: true, text: "Contraseña actualizada. Úsala la próxima vez que inicies sesión." });
      setPwd("");
      setPwd2("");
    }
  }

  return (
    <div className="fixed inset-0 z-10 grid place-items-center bg-ink/60 p-4" role="dialog" aria-modal="true" aria-label="Cambiar contraseña">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl bg-white p-6 text-ink">
        <h2 className="font-display text-xl">Cambiar contraseña</h2>
        <label className="block text-sm">
          Nueva contraseña
          <input type="password" required autoComplete="new-password" value={pwd} onChange={(e) => setPwd(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line px-3 py-2" />
        </label>
        <label className="block text-sm">
          Repite la contraseña
          <input type="password" required autoComplete="new-password" value={pwd2} onChange={(e) => setPwd2(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line px-3 py-2" />
        </label>
        {msg && <p role="alert" className={"text-sm " + (msg.ok ? "text-good" : "text-bad")}>{msg.text}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm">Cerrar</button>
          <button disabled={busy} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
            {busy ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </div>
  );
}
