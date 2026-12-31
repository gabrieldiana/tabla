import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/app/PasswordInput";
import { Label } from "@/components/ui/label";
import { repo } from "@/lib/data";
import { useI18n } from "@/lib/i18n";

/** Restaurant team sign-in, shared by the home page and the business page. */
export function StaffSignInForm({ autoRedirect = false, idPrefix = "signin" }: { autoRedirect?: boolean; idPrefix?: string }) {
  const { tr } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const demo = repo().mode === "demo";
  const [email, setEmail] = useState(demo ? "lilit@arenihouse.am" : "");
  const [password, setPassword] = useState(demo ? "demo" : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(!autoRedirect);

  useEffect(() => {
    if (!autoRedirect) return;
    repo().getSession().then((s) => {
      if (s) navigate({ to: s.platformAdmin ? "/hq" : "/today" });
      else setReady(true);
    }).catch(() => setReady(true));
  }, [autoRedirect, navigate]);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await repo().signIn(email, password);
      qc.clear();
      qc.setQueryData(["session"], session);
      navigate({ to: session.platformAdmin ? "/hq" : "/today" });
    } catch {
      setError(tr("Wrong email or password.", "Սխալ էլ. փոստ կամ գաղտնաբառ։", "Неверная почта или пароль."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="w-full">
      <div className="space-y-4">
        <div>
          <Label htmlFor={`${idPrefix}-email`}>{tr("Email", "Էլ. փոստ", "Эл. почта")}</Label>
          <Input id={`${idPrefix}-email`} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-password`}>{tr("Password", "Գաղտնաբառ", "Пароль")}</Label>
          <PasswordInput id={`${idPrefix}-password`} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {error && <p className="text-sm font-semibold text-destructive" role="alert">{error}</p>}
        <Button type="submit" variant="solid" size="lg" className="w-full" disabled={busy || !ready}>
          {tr("Sign in", "Մուտք գործել", "Войти")}
        </Button>
      </div>
    </form>
  );
}
