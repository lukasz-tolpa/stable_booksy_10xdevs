// PROTOTYP — do wyrzucenia. Ikony zakładek po kluczu z `_data.ts`; `null` — głowa konia (`HorseHead`), bo lucide
// nie ma nic końskiego.
import {
  BarChart3,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  Hourglass,
  House,
  LayoutDashboard,
  LayoutGrid,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { IconKey } from "./_data";

export const TAB_ICONS: Record<IconKey, LucideIcon | null> = {
  home: House,
  bookings: CalendarCheck,
  horse: null,
  places: LayoutGrid,
  month: ChartColumn,
  slots: CalendarClock,
  pending: Hourglass,
  schedule: CalendarDays,
  panel: LayoutDashboard,
  "stable-bookings": ClipboardList,
  instructors: Users,
  stats: BarChart3,
};
