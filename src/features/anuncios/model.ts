import { z } from "zod";
import { zonedParts, zonedTimeToUtc } from "@/lib/format/datetime";
import type { Tables } from "@/lib/supabase/database.types";

export type Announcement = Tables<"announcements">;

export function validDestination(value: string) {
  if (/[\\\s\u0000-\u001f\u007f]/u.test(value)) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  if (!value.startsWith("https://")) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function validExternalDestination(value: string) {
  return value.startsWith("https://") && validDestination(value);
}

export const displayAnnouncement = z.object({
  id: z.uuid(),
  title: z.string(),
  body: z.string(),
  image: z.string().nullable(),
  label: z.string(),
  destination: z.string().refine(validDestination).nullable(),
  price: z.number().nullable(),
  compareAt: z.number().nullable(),
  endsAt: z.string().nullable(),
});
export type DisplayAnnouncement = z.infer<typeof displayAnnouncement>;

export function wallTime(value: string | null, zone: string) {
  if (!value) return "";
  const p = zonedParts(new Date(value), zone);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

export function parseWallTime(value: string, zone: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1000) return null;
  const [year, month, day, hour, minute] = value.split(/[-T:]/).map(Number);
  const date = zonedTimeToUtc(year, month, day, hour, minute, zone).toISOString();
  return wallTime(date, zone) === value ? date : null;
}

export const statusLabels = {
  draft: "Borrador",
  scheduled: "Programado",
  active: "Activo",
  paused: "Pausado",
  expired: "Vencido",
  archived: "Archivado",
  unavailable: "Producto u oferta no disponible",
} as const;

export function announcementStatus(row: Announcement, now: number, available: boolean): keyof typeof statusLabels {
  if (row.status === "archived" || row.status === "draft") return row.status;
  if (row.ends_at && Date.parse(row.ends_at) <= now) return "expired";
  if (row.status === "paused") return "paused";
  if (row.starts_at && Date.parse(row.starts_at) > now) return "scheduled";
  return row.offer_linked && !available ? "unavailable" : "active";
}
