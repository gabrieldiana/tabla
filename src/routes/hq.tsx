import { ConfirmHost } from "@/components/app/ConfirmHost";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { ShieldCheck, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/app/PasswordInput";
import { Label } from "@/components/ui/label";
import { Wordmark } from "@/components/app/Brand";
import { LanguageSwitch } from "@/components/app/LanguageSwitch";
import { HqConsole } from "@/components/hq/HqConsole";
import { repo } from "@/lib/data";
import { restaurantsQuery, sessionQuery } from "@/lib/data/queries";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/hq")({
  ssr: false,
  validateSearch: z.object({ tab: z.string().optional(), q: z.string().optional(), status: z.string().optional() }),
  beforeLoad: async ({ context }) => ({ hqSession: await context.queryClient.ensureQueryData(sessionQuery()) }),
  loader: ({ context }) => context.hqSession?.platformAdmin ? context.queryClient.ensureQueryData(restaurantsQuery()) : null,
  head: () => ({ meta: [{ title: "Tabla HQ — platform administration" }, { name: "description", content: "Private administration for Tabla platform admins, not restaurant staff." }, { property: "og:title", content: "Tabla HQ" }, { property: "og:description", content: "Private Tabla platform administration." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: Hq,
});
function Hq() {
  const {tr}=useI18n();const {hqSession}=Route.useRouteContext();const search=Route.useSearch();const navigate=Route.useNavigate();const qc=useQueryClient();
  const signOut=async()=>{await repo().signOut();qc.clear();await navigate({to:"/hq"});};
  if(!hqSession?.platformAdmin) return <HqLogin denied={!!hqSession} onSignedIn={async()=>{qc.clear();await navigate({to:"/hq"});}} onSignOut={signOut}/>;
  const tabs=[{id:"groups",label:tr("Restaurant groups","Ռեստորանների խմբեր","Группы ресторанов")},{id:"overview",label:tr("Overview", "Ամփոփում", "Обзор")},{id:"restaurants",label:tr("Restaurants", "Ռեստորաններ", "Рестораны")},{id:"plans",label:tr("Pricing plans", "Գնային փաթեթներ", "Тарифные планы")},{id:"revenue",label:tr("Revenue", "Եկամուտ", "Выручка")},{id:"users",label:tr("Staff directory", "Աշխատակիցներ", "Сотрудники")},{id:"activity",label:tr("Activity log", "Գործողություններ", "Журнал действий")},{id:"settings",label:tr("Platform settings", "Հարթակի կարգավորումներ", "Настройки платформы")}];
  const tab=tabs.some((t)=>t.id===search.tab)?search.tab??"overview":"overview";
  return <div className="min-h-dvh"><ConfirmHost/><header className="border-b bg-card"><div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center gap-3 px-4 py-3"><Wordmark/><span className="rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-foreground"><ShieldCheck className="mr-1 inline size-3"/>HQ · {tr("Tabla admin", "Tabla ադմին", "администратор Tabla")}</span><span className="flex-1"/><LanguageSwitch/><Button variant="ghost" size="sm" onClick={signOut}><LogOut/>{tr("Sign out", "Ելք", "Выйти")}</Button></div></header><main className="mx-auto max-w-6xl px-4 py-6"><nav className="mb-6 flex flex-wrap gap-2" aria-label={tr("HQ navigation", "HQ-ի նավարկում", "Навигация HQ")}>{tabs.map((t)=><Button key={t.id} variant={tab===t.id?"solid":"outline"} asChild><Link to="/hq" search={{tab:t.id}} aria-current={tab===t.id?"page":undefined}>{t.label}</Link></Button>)}</nav><HqConsole tab={tab} q={search.q??""} status={["all","active","suspended"].includes(search.status??"")?search.status??"all":"all"} onTab={(tab)=>navigate({to:"/hq",search:{tab}})} onFilter={(q,status)=>navigate({to:"/hq",search:{tab,q,status},replace:true})}/></main></div>;
}
function HqLogin({denied,onSignedIn,onSignOut}:{denied:boolean;onSignedIn:()=>Promise<void>;onSignOut:()=>Promise<void>}) {
  const {tr}=useI18n();const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  const login=async(demo=false)=>{setBusy(true);setError("");try { const session=demo&&repo().openDemoHq?await repo().openDemoHq!():await repo().signIn(email,password);if(!session.platformAdmin)setError(tr("This account is not a Tabla admin.", "Այս հաշիվը Tabla-ի ադմին չէ։", "Этот аккаунт не является администратором Tabla."));await onSignedIn(); }catch{setError(tr("Unable to sign in. Check your details.", "Մուտքը չհաջողվեց։ Ստուգեք տվյալները։", "Не удалось войти. Проверьте данные."));}finally{setBusy(false);}};
  return <main className="mx-auto max-w-md px-5 py-12"><div className="mb-8 flex items-center justify-between"><Wordmark/><LanguageSwitch/></div><p className="eyebrow">Tabla HQ</p><h1 className="mt-2 text-3xl">{tr("Tabla admin sign in", "Tabla-ի ադմինի մուտք", "Вход администратора Tabla")}</h1><p className="my-4 text-sm text-muted-foreground">{tr("Only Tabla platform admins can access HQ. Restaurant owner and manager roles do not grant access.", "HQ կարող են մուտք գործել միայն Tabla-ի ադմինները։ Ռեստորանի սեփականատերերի և մենեջերների դերերը մուտք չեն տալիս։", "В HQ могут войти только администраторы Tabla. Владельцы и менеджеры ресторанов доступа не имеют.")}</p>{denied?<div className="surface space-y-4 p-5"><p role="alert">{tr("Your restaurant account has no access to Tabla HQ.", "Ձեր ռեստորանի հաշիվը Tabla HQ-ի մուտք չունի։", "Ваш аккаунт ресторана не имеет доступа к Tabla HQ.")}</p><Button asChild><Link to="/today">{tr("Back to restaurant", "Վերադառնալ ռեստորան", "Назад в ресторан")}</Link></Button><Button variant="ghost" onClick={onSignOut}>{tr("Sign out", "Ելք", "Выйти")}</Button></div>:<form className="surface space-y-4 p-5" onSubmit={(e)=>{e.preventDefault();void login();}}><div><Label htmlFor="hq-login-email">{tr("Email", "Էլ. փոստ", "Почта")}</Label><Input id="hq-login-email" type="email" autoComplete="username" required value={email} onChange={(e)=>setEmail(e.target.value)}/></div><div><Label htmlFor="hq-login-password">{tr("Password", "Գաղտնաբառ", "Пароль")}</Label><PasswordInput id="hq-login-password" autoComplete="current-password" required value={password} onChange={(e)=>setPassword(e.target.value)}/></div>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<Button variant="solid" type="submit" disabled={busy}>{tr("Sign in", "Մուտք", "Войти")}</Button>{repo().mode==="demo"&&<div className="rounded-2xl border border-dashed p-4 text-sm"><p className="mb-3 text-muted-foreground">{tr("Demo only: a separate Tabla-admin preview, using sample data. Real access needs a platform-admin role in your own setup.", "Միայն դեմո՝ Tabla-ի ադմինի առանձին նախադիտում օրինակ տվյալներով։ Իրական մուտքի համար ձեր համակարգում անհրաժեշտ է հարթակի ադմինի դեր։", "Только демо: отдельный просмотр администратора Tabla с тестовыми данными. Для реального доступа нужна роль администратора платформы в вашей системе.")}</p><Button type="button" disabled={busy} onClick={()=>login(true)}>{tr("Open Tabla HQ demo", "Բացել Tabla HQ դեմոն", "Открыть демо Tabla HQ")}</Button></div>}</form>}</main>;
}
