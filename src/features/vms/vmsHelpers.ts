import { format, parseISO } from "date-fns";
import { useEffect, useState } from "react";

/** A calendar day (yyyy-MM-dd), read as-is so it never shifts with the browser's time zone. */
export const formatVmsDay = (value: string | null | undefined): string => {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return "—";
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return format(new Date(y, m - 1, d), "d MMM yyyy");
};

export const formatVmsDateTime = (value: string | null | undefined): string => {
  if (!value) return "—";
  try {
    return format(parseISO(value), "d MMM yyyy, HH:mm");
  } catch {
    return value;
  }
};

export const formatVmsTime = (value: string | null | undefined): string => {
  if (!value) return "—";
  try {
    return format(parseISO(value), "HH:mm");
  } catch {
    return value;
  }
};

export const formatMinutes = (minutes: number | null | undefined): string => {
  if (minutes === null || minutes === undefined) return "—";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};

export const visitDurationMinutes = (checkIn: string | null, checkOut: string | null): number | null => {
  if (!checkIn || !checkOut) return null;
  const diff = (parseISO(checkOut).getTime() - parseISO(checkIn).getTime()) / 60000;
  return diff >= 0 ? Math.round(diff) : null;
};

/** "10 Dec 2026, 09:00 – 13:00", or both dates when the window runs past midnight. */
export const formatVmsWindow = (start: string | null | undefined, end: string | null | undefined): string => {
  if (!start) return "—";
  if (!end) return formatVmsDateTime(start);
  const sameDay = format(parseISO(start), "yyyy-MM-dd") === format(parseISO(end), "yyyy-MM-dd");
  return `${formatVmsDateTime(start)} – ${sameDay ? formatVmsTime(end) : formatVmsDateTime(end)}`;
};

/** A VMS code as words: "PRE_REGISTERED" → "Pre registered". */
export const vmsLabel = (code: string | null | undefined): string => {
  if (!code) return "—";
  const words = code.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Delays a fast-changing value (search boxes) so each keystroke doesn't call the VMS. */
export const useDebouncedValue = <T,>(value: T, delay = 400): T => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
};
