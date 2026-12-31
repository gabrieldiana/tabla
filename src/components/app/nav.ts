import { AlertTriangle, BarChart3, CalendarDays, Hourglass, LayoutGrid, MessageCircle, PencilRuler, Settings, Sparkles, Star, SunMedium, Users, type LucideIcon } from "lucide-react";
import type { Tri } from "@/lib/i18n";

export type NavItem = { to: "/events" | "/today" | "/reservations" | "/floor" | "/waitlist" | "/guests" | "/incidents" | "/reviews" | "/messages" | "/automations" | "/analytics" | "/floor-plan" | "/settings"; label: Tri; icon: LucideIcon; mobile?: boolean; managers?: boolean };

export const NAV: readonly NavItem[] = [
  { to: "/today", label: ["Today", "Այսօր", "Сегодня"], icon: SunMedium, mobile: true },
  { to: "/reservations", label: ["Reservations", "Ամրագրումներ", "Бронирования"], icon: CalendarDays, mobile: true },
  { to: "/waitlist", label: ["Waitlist", "Սպասման ցուցակ", "Лист ожидания"], icon: Hourglass },
  { to: "/events", label: ["Events", "Միջոցառումներ", "Мероприятия"], icon: CalendarDays },
  { to: "/floor", label: ["Floor", "Սրահ", "Зал"], icon: LayoutGrid, mobile: true },
  { to: "/guests", label: ["Guests", "Հյուրեր", "Гости"], icon: Users, mobile: true },
  { to: "/reviews", label: ["Reviews", "Կարծիքներ", "Отзывы"], icon: Star },
  { to: "/incidents", label: ["Incidents", "Միջադեպեր", "Инциденты"], icon: AlertTriangle },
  { to: "/messages", label: ["Messages", "Հաղորդագրություններ", "Сообщения"], icon: MessageCircle },
  { to: "/automations", label: ["Automations", "Ավտոմատացումներ", "Автоматизации"], icon: Sparkles, managers: true },
  { to: "/analytics", label: ["Analytics", "Վերլուծություն", "Аналитика"], icon: BarChart3, managers: true },
  { to: "/floor-plan", label: ["Seating setup", "Նստատեղերի կարգավորում", "Рассадка"], icon: PencilRuler, managers: true },
  { to: "/settings", label: ["Settings", "Կարգավորումներ", "Настройки"], icon: Settings, managers: true },
];
