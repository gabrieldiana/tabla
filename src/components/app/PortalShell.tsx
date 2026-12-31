import {BranchSwitcher} from "@/components/groups/BranchSwitcher";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  ExternalLink,
  Hourglass,
  KeyRound,
  LayoutGrid,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Wordmark, LogoMark } from "./Brand";
import { ChangePasswordDialog } from "./ChangePasswordDialog";
import { LanguageSwitch } from "./LanguageSwitch";
import { NAV } from "./nav";
import { useNewBooking } from "./NewBookingProvider";
import { isDemoRestaurant, repo } from "@/lib/data";
import { restaurantQuery, reviewActionsQuery, settingsQuery } from "@/lib/data/queries";
import type { Session } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { ROLE_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

export function PortalShell({ session, children }: { session: Session; children: ReactNode }) {
  const { tl, tr, pick } = useI18n();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const { data: restaurant } = useQuery(restaurantQuery());
  const { data: actions = [] } = useQuery(reviewActionsQuery());
  const { data: settings } = useQuery(settingsQuery());
  const unread = (settings?.reviewAlerts?.roles ?? ["owner", "manager", "host"]).includes(
    session.role,
  )
    ? actions.filter((a) => !a.read && a.status !== "resolved").length
    : 0;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const newBooking = useNewBooking();
  const items = NAV.filter((n) => !n.managers || session.role !== "host");

  useEffect(() => {
    setOpen(localStorage.getItem("tabla-sidebar") !== "closed");
  }, []);
  const toggle = () => {
    setOpen((o) => {
      localStorage.setItem("tabla-sidebar", o ? "closed" : "open");
      return !o;
    });
  };
  const signOut = async () => {
    await repo().signOut();
    qc.setQueryData(["session"], null);
    qc.clear();
    navigate({ to: "/" });
  };
  const isActive = (to: string) => pathname === to || pathname.startsWith(`${to}/`);

  return (
    <div className="min-h-dvh bg-background">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-2 px-3 sm:gap-3 sm:px-5">
          <Link to="/today" className="shrink-0" aria-label="Tabla">
            <Wordmark className="hidden sm:inline-flex" />
            <LogoMark className="size-8 sm:hidden" />
          </Link>
          <div className="hidden h-6 w-px bg-border sm:block" />
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <p className="min-w-0 truncate font-display text-base leading-tight text-foreground">
              {restaurant ? pick(restaurant.name) : ""}
            </p>
            {isDemoRestaurant(restaurant?.id) && (
              <span className="shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-warning-foreground">
                <span className="sm:hidden">{tr("Demo", "Դեմո", "Демо")}</span>
                <span className="hidden sm:inline">
                  {tr("Demo restaurant", "Դեմո ռեստորան", "Демо-ресторан")}
                </span>
              </span>
            )}
          </div>
          <div className="hidden lg:block"><BranchSwitcher/></div>
          <Button asChild variant="outline" size="icon" className="size-8 shrink-0 sm:size-10">
            <Link
              to="/floor"
              aria-label={tr("Floor", "Սրահ", "Зал")}
              title={tr("Floor", "Սրահ", "Зал")}
              aria-current={isActive("/floor") ? "page" : undefined}
            >
              <LayoutGrid />
            </Link>
          </Button>
          <Button asChild variant="outline" size="icon" className="size-8 shrink-0 sm:size-10">
            <Link
              to="/waitlist"
              aria-label={tr("Waitlist", "Սպասման ցուցակ", "Лист ожидания")}
              title={tr("Waitlist", "Սպասման ցուցակ", "Лист ожидания")}
              aria-current={isActive("/waitlist") ? "page" : undefined}
            >
              <Hourglass />
            </Link>
          </Button>
          <Button
            variant="solid"
            size="icon"
            onClick={() => newBooking.open()}
            className="size-8 shrink-0 sm:size-10"
            aria-label={tr("New booking", "Նոր ամրագրում", "Новая бронь")}
            title={tr("New booking", "Նոր ամրագրում", "Новая бронь")}
          >
            <Plus />
          </Button>
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="relative size-8 shrink-0 sm:size-10"
          >
            <Link
              to="/reviews"
              search={{ tab: "actions" }}
              aria-label={tr(
                `Review alerts (${unread})`,
                `Կարծիքների ծանուցումներ (${unread})`,
                `Уведомления об отзывах (${unread})`,
              )}
            >
              <Bell />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 rounded-full bg-destructive px-1.5 text-[10px] text-destructive-foreground">
                  {unread}
                </span>
              )}
            </Link>
          </Button>
          <LanguageSwitch compact />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={tr("Account", "Հաշիվ", "Аккаунт")}
                className="size-8 rounded-full bg-secondary text-primary sm:size-10"
              >
                <UserRound />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 rounded-2xl">
              <DropdownMenuLabel>
                <p className="truncate font-semibold">{session.name}</p>
                <p className="text-xs font-normal text-muted-foreground">
                  {tl(ROLE_LABEL[session.role])}
                </p>
              </DropdownMenuLabel>
              <div className="px-2 py-2 lg:hidden"><BranchSwitcher/></div>
              <DropdownMenuSeparator />
              {restaurant && (
                <DropdownMenuItem asChild className="rounded-xl">
                  <Link to="/b/$slug" params={{ slug: restaurant.slug }} target="_blank">
                    <ExternalLink className="size-4" />
                    {tr(
                      "Open guest booking page",
                      "Բացել հյուրերի ամրագրման էջը",
                      "Открыть страницу бронирования",
                    )}
                  </Link>
                </DropdownMenuItem>
              )}
              {session.platformAdmin && (
                <DropdownMenuItem asChild className="rounded-xl">
                  <Link to="/hq">
                    <ShieldCheck className="size-4" />
                    {tr("Platform console", "Հարթակի կառավարում", "Консоль платформы")}
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setPasswordOpen(true)} className="rounded-xl">
                <KeyRound className="size-4" />
                {tr("Change password", "Փոխել գաղտնաբառը", "Сменить пароль")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={signOut} className="rounded-xl">
                <LogOut className="size-4" />
                {tr("Sign out", "Ելք", "Выйти")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <ChangePasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />

      <div className="mx-auto flex max-w-[1600px] gap-5 px-3 pb-24 pt-4 sm:px-5 lg:pb-10">
        {/* Sidebar (desktop) — collapsible like Lumea's portal */}
        <nav
          aria-label={tr("Main menu", "Գլխավոր մենյու", "Главное меню")}
          className="hidden lg:block"
        >
          <div
            className={cn(
              "sticky top-20 rounded-3xl border bg-card p-2 shadow-soft transition-[width]",
              open ? "w-60" : "w-[60px]",
            )}
          >
            <button
              onClick={toggle}
              aria-label={
                open
                  ? tr("Collapse menu", "Փակել մենյուն", "Свернуть меню")
                  : tr("Expand menu", "Բացել մենյուն", "Развернуть меню")
              }
              className={cn(
                "mb-1 flex w-full items-center rounded-xl px-3 py-2.5 text-muted-foreground hover:bg-secondary hover:text-foreground",
                open ? "justify-end" : "justify-center",
              )}
            >
              {open ? (
                <PanelLeftClose className="size-[18px]" />
              ) : (
                <PanelLeftOpen className="size-[18px]" />
              )}
            </button>
            <ul className="space-y-0.5">
              {items.map(({ to, label, icon: Icon }) => {
                const link = (
                  <Link
                    to={to}
                    aria-current={isActive(to) ? "page" : undefined}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition-colors",
                      !open && "justify-center",
                      isActive(to)
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    <Icon className="size-[18px] shrink-0" />
                    {open && <span className="line-clamp-2 leading-tight">{tl(label)}</span>}
                  </Link>
                );
                return (
                  <li key={to}>
                    {open ? (
                      link
                    ) : (
                      <Tooltip>
                        <TooltipTrigger asChild>{link}</TooltipTrigger>
                        <TooltipContent side="right">{tl(label)}</TooltipContent>
                      </Tooltip>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>

        <main className="min-w-0 flex-1">{children}</main>
      </div>

      {/* Bottom bar (phones & tablets) */}
      <nav
        aria-label={tr("Main menu", "Գլխավոր մենյու", "Главное меню")}
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 backdrop-blur lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {items
            .filter((i) => i.mobile)
            .map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <Link
                  to={to}
                  className={cn(
                    "flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold",
                    isActive(to) ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  <Icon className="size-5" />
                  <span className="max-w-full truncate px-1">{tl(label)}</span>
                </Link>
              </li>
            ))}
          <li>
            <button
              onClick={() => setMoreOpen(true)}
              className="flex w-full flex-col items-center gap-1 py-2.5 text-[11px] font-semibold text-muted-foreground"
            >
              <Menu className="size-5" />
              {tr("More", "Ավելին", "Ещё")}
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl">
          <SheetHeader>
            <SheetTitle>{tr("Menu", "Մենյու", "Меню")}</SheetTitle>
          </SheetHeader>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {items
              .filter((i) => !i.mobile)
              .map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <Link
                    to={to}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold",
                      isActive(to) ? "border-primary bg-accent text-primary" : "text-foreground",
                    )}
                  >
                    <Icon className="size-5" />
                    {tl(label)}
                  </Link>
                </li>
              ))}
          </ul>
        </SheetContent>
      </Sheet>
    </div>
  );
}
