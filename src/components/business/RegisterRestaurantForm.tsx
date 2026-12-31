import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/app/PasswordInput";
import { Label } from "@/components/ui/label";
import { BookingError, repo } from "@/lib/data";
import type { Session } from "@/lib/domain/types";
import { MIN_PASSWORD, registrationProblems, type RegistrationField, type RegistrationProblem } from "@/lib/domain/registration";
import { startSetupGuide } from "@/lib/setup-guide-store";
import { useI18n } from "@/lib/i18n";

const EMPTY = { restaurantName: "", ownerName: "", email: "", phone: "", password: "", password2: "" };
// Turn on once Supabase phone sign-in and the WhatsApp code hook are set up (WHATSAPP_TEMPLATES.md).
const PHONE_OTP = import.meta.env["VITE_PHONE_OTP"] === "true";

/** Basic details only (like Lumea); address, hours, tables and the rest come in the setup guide. */
export function RegisterRestaurantForm({ onSignIn }: { onSignIn: () => void }) {
  const { tr, lang } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [f, setF] = useState(EMPTY);
  const [errs, setErrs] = useState<Partial<Record<RegistrationField, RegistrationProblem>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null);
  const [verify, setVerify] = useState<{ session: Session; demoCode: string | null; sendFailed: boolean } | null>(null);
  const [code, setCode] = useState("");

  const finish = (session: Session) => {
    startSetupGuide(session.userId);
    qc.clear();
    qc.setQueryData(["session"], session);
    navigate({ to: "/settings", search: { tab: "restaurant" } });
  };

  const sendCode = async (session: Session) => {
    try {
      const { demoCode } = await repo().requestOwnerPhoneCode(f.phone, lang);
      setVerify({ session, demoCode, sendFailed: false });
    } catch {
      setVerify({ session, demoCode: null, sendFailed: true });
    }
  };

  const confirmCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verify) return;
    setBusy(true);
    setFormError(null);
    try {
      await repo().verifyOwnerPhoneCode(f.phone, code);
      finish(verify.session);
    } catch {
      setFormError(tr("The code is wrong or has expired.", "Կոդը սխալ է կամ ժամկետանց։", "Неверный или просроченный код."));
    } finally {
      setBusy(false);
    }
  };

  const message = (p: RegistrationProblem | undefined, field: RegistrationField) => {
    if (!p) return null;
    if (p === "required") return field === "restaurantName" ? tr("Enter your restaurant's name", "Մուտքագրեք ռեստորանի անունը", "Введите название ресторана") : tr("Enter your name", "Մուտքագրեք ձեր անունը", "Введите ваше имя");
    if (p === "too_long") return tr("Use up to 80 characters", "Առավելագույնը 80 նիշ", "Не более 80 символов");
    if (p === "invalid_email") return tr("Enter a valid email", "Մուտքագրեք ճիշտ էլ. հասցե", "Введите правильный email");
    if (p === "invalid_phone") return tr("Enter a valid phone number", "Մուտքագրեք ճիշտ հեռախոսահամար", "Введите правильный номер");
    if (p === "short_password") return tr(`At least ${MIN_PASSWORD} characters`, `Առնվազն ${MIN_PASSWORD} նիշ`, `Не менее ${MIN_PASSWORD} символов`);
    return tr("Passwords don't match", "Գաղտնաբառերը չեն համընկնում", "Пароли не совпадают");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = { ...f, lang };
    const problems = registrationProblems(input);
    setErrs(problems);
    setFormError(null);
    if (Object.keys(problems).length) return;
    setBusy(true);
    try {
      const result = await repo().registerRestaurant(input);
      if ("confirmEmail" in result) {
        setConfirmEmail(result.confirmEmail);
        return;
      }
      if (PHONE_OTP) await sendCode(result.session);
      else finish(result.session);
    } catch (err) {
      if (err instanceof BookingError && err.code === "email_rejected") {
        setErrs({ email: "invalid_email" });
      } else if (err instanceof BookingError && err.code === "email_taken") {
        setFormError(tr("An account with this email already exists. Sign in instead.", "Այս էլ. հասցեով հաշիվ արդեն կա։ Մուտք գործեք։", "Аккаунт с этим email уже есть. Войдите."));
      } else setFormError(tr("Could not register the restaurant. Please try again.", "Չհաջողվեց գրանցել ռեստորանը։ Փորձեք կրկին։", "Не удалось зарегистрировать ресторан. Попробуйте снова."));
    } finally {
      setBusy(false);
    }
  };

  if (confirmEmail)
    return (
      <div className="text-center" role="status">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-mint text-primary"><MailCheck className="size-6" /></span>
        <h2 className="mt-4 text-2xl">{tr("Check your email", "Ստուգեք ձեր էլ. փոստը", "Проверьте почту")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {tr(`We sent a confirmation link to ${confirmEmail}. Open it to finish registering — then the setup guide starts.`, `Հաստատման հղումն ուղարկվել է ${confirmEmail} հասցեին։ Բացեք այն գրանցումն ավարտելու համար, որից հետո կսկսվի կարգավորման ուղեցույցը։`, `Мы отправили ссылку на ${confirmEmail}. Откройте её, чтобы завершить регистрацию, — затем начнётся пошаговая настройка.`)}
        </p>
        <Button type="button" variant="outline" className="mt-5" onClick={onSignIn}>{tr("Go to sign in", "Անցնել մուտքին", "Перейти ко входу")}</Button>
      </div>
    );

  if (verify)
    return (
      <form onSubmit={confirmCode} className="space-y-4">
        <h2 className="text-2xl">{tr("Verify your phone", "Հաստատեք հեռախոսահամարը", "Подтвердите телефон")}</h2>
        <p className="text-sm text-muted-foreground">
          {verify.sendFailed
            ? tr("We couldn't send a WhatsApp code to this number. You can continue and verify later.", "Չհաջողվեց WhatsApp կոդ ուղարկել այս համարին։ Կարող եք շարունակել և հաստատել ավելի ուշ։", "Не удалось отправить код в WhatsApp. Можно продолжить и подтвердить позже.")
            : tr(`We sent a code to ${f.phone} by WhatsApp.`, `Կոդն ուղարկվեց ${f.phone} համարին WhatsApp-ով։`, `Код отправлен на ${f.phone} в WhatsApp.`)}
        </p>
        {verify.demoCode && <p className="rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning-foreground">{tr("Demo code", "Դեմո կոդ", "Демо-код")}: <strong className="font-mono">{verify.demoCode}</strong></p>}
        {!verify.sendFailed && (
          <div>
            <Label htmlFor="register-code">{tr("Code", "Կոդ", "Код")}</Label>
            <Input id="register-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="font-mono text-lg tracking-[0.3em]" />
          </div>
        )}
        {formError && <p className="text-sm font-semibold text-destructive" role="alert">{formError}</p>}
        {verify.sendFailed ? (
          <Button type="button" variant="solid" size="lg" className="w-full" onClick={() => finish(verify.session)}>{tr("Continue", "Շարունակել", "Продолжить")}</Button>
        ) : (
          <>
            <Button type="submit" variant="solid" size="lg" className="w-full" disabled={code.length < 4 || busy}>{tr("Verify", "Հաստատել", "Подтвердить")}</Button>
            <Button type="button" variant="ghost" className="w-full" onClick={() => void sendCode(verify.session)}>{tr("Send again", "Ուղարկել կրկին", "Отправить ещё раз")}</Button>
          </>
        )}
      </form>
    );

  const field = (key: RegistrationField, label: string, props: React.ComponentProps<typeof Input>) => {
    const msg = message(errs[key], key);
    const id = `register-${key}`;
    const FieldInput = props.type === "password" ? PasswordInput : Input;
    return (
      <div>
        <Label htmlFor={id}>{label}</Label>
        <FieldInput id={id} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} aria-invalid={msg ? true : undefined} aria-describedby={msg ? `${id}-error` : undefined} {...props} />
        {msg && <p id={`${id}-error`} className="mt-1 text-xs font-semibold text-destructive">{msg}</p>}
      </div>
    );
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {field("restaurantName", tr("Restaurant name", "Ռեստորանի անունը", "Название ресторана"), { autoComplete: "organization", maxLength: 80 })}
      {field("ownerName", tr("Your name", "Ձեր անունը", "Ваше имя"), { autoComplete: "name", maxLength: 80 })}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("email", tr("Email", "Էլ. փոստ", "Эл. почта"), { type: "email", autoComplete: "email" })}
        {field("phone", tr("Restaurant phone", "Ռեստորանի հեռախոսը", "Телефон ресторана"), { type: "tel", autoComplete: "tel", placeholder: "+374 …" })}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("password", tr("Password", "Գաղտնաբառ", "Пароль"), { type: "password", autoComplete: "new-password" })}
        {field("password2", tr("Repeat password", "Կրկնեք գաղտնաբառը", "Повторите пароль"), { type: "password", autoComplete: "new-password" })}
      </div>
      {formError && <p className="text-sm font-semibold text-destructive" role="alert">{formError}</p>}
      <Button type="submit" variant="solid" size="lg" className="w-full" disabled={busy}>
        {tr("Register restaurant", "Գրանցել ռեստորանը", "Зарегистрировать ресторан")}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {tr("Address, opening hours, tables and your booking link come next — a short guide walks you through them.", "Հասցեն, ժամերը, սեղաններն ու ամրագրման հղումը՝ հաջորդ քայլերում․ կարճ ուղեցույցը կօգնի։", "Адрес, часы работы, столы и ссылку для брони добавите дальше — короткий гид проведёт по шагам.")}
      </p>
    </form>
  );
}
