const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Returns a Date shifted so its UTC getters represent Indian Standard Time (Asia/Kolkata).
 * Do NOT serialize this shifted date to DB — use it strictly for extracting IST date/time parts.
 */
export function getShiftedISTDate(date: Date = new Date()): Date {
  return new Date(date.getTime() + IST_OFFSET_MS);
}

/**
 * Current date key in IST formatted as YYYY-MM-DD.
 */
export function getTodayISTKey(date: Date = new Date()): string {
  const ist = getShiftedISTDate(date);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Current month key in IST formatted as YYYY-MM.
 */
export function getCurrentMonthIST(date: Date = new Date()): string {
  return getTodayISTKey(date).slice(0, 7);
}

/**
 * Current IST time formatted as HH:mm (24-hour).
 */
export function getCurrentTimeIST(date: Date = new Date()): string {
  const ist = getShiftedISTDate(date);
  const h = String(ist.getUTCHours()).padStart(2, "0");
  const m = String(ist.getUTCMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

/**
 * Converts a YYYY-MM-DD key to day of week (0 = Sunday ... 6 = Saturday) independent of server TZ.
 */
export function getDayOfWeekFromKey(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Formats YYYY-MM-DD as readable date e.g. "30 Dec 2026".
 */
export function formatDateKey(dateKey: string | null | undefined, options?: { weekday?: boolean; year?: boolean }): string {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return "-";
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: options?.year === false ? undefined : "numeric",
    weekday: options?.weekday ? "short" : undefined,
    timeZone: "UTC",
  }).format(dt);
}

/**
 * Formats an actual UTC Date timestamp in IST e.g. "09:34 AM".
 */
export function formatTimeIST(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(d);
}

/**
 * Formats an actual UTC Date timestamp as full IST date & time.
 */
export function formatDateTimeIST(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(d);
}

/**
 * Shifts a YYYY-MM-DD date key by a number of days.
 */
export function addDaysToKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Computes signed day difference: targetKey - baseKey (in whole calendar days).
 */
export function diffDaysKey(baseKey: string, targetKey: string): number {
  const [by, bm, bd] = baseKey.split("-").map(Number);
  const [ty, tm, td] = targetKey.split("-").map(Number);
  const baseMs = Date.UTC(by, bm - 1, bd);
  const targetMs = Date.UTC(ty, tm - 1, td);
  return Math.round((targetMs - baseMs) / (24 * 60 * 60 * 1000));
}

/**
 * Enumerates every YYYY-MM-DD between fromKey and toKey inclusive (capped at 120 days for safety).
 */
export function enumerateDateKeys(fromKey: string, toKey: string): string[] {
  const diff = diffDaysKey(fromKey, toKey);
  if (diff < 0 || diff > 120) return [];
  const list: string[] = [];
  for (let i = 0; i <= diff; i++) {
    list.push(addDaysToKey(fromKey, i));
  }
  return list;
}

/**
 * Enumerates all YYYY-MM-DD keys for a given YYYY-MM month.
 */
export function getMonthDateKeys(monthKey: string): string[] {
  const [y, m] = monthKey.split("-").map(Number);
  const totalDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const keys: string[] = [];
  for (let d = 1; d <= totalDays; d++) {
    keys.push(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  }
  return keys;
}

/**
 * Parses weeklyOffDaysJson safely, defaulting to Sundays [0].
 */
export function parseWeeklyOffDays(json?: string | null): number[] {
  if (!json) return [0];
  try {
    const parsed = JSON.parse(json);
    if (Array.isArray(parsed)) {
      return parsed.filter((n): n is number => typeof n === "number" && n >= 0 && n <= 6);
    }
  } catch {
    // ignore
  }
  return [0];
}

/**
 * Determines whether a date is a company weekly off (e.g. Sunday, or 2nd/4th Saturday if enabled).
 */
export function isWeeklyOffDate(
  dateKey: string,
  weeklyOffDays: number[],
  alternateSaturdayOff: boolean
): boolean {
  const dow = getDayOfWeekFromKey(dateKey);
  if (weeklyOffDays.includes(dow)) return true;
  if (alternateSaturdayOff && dow === 6) {
    const dayOfMonth = Number(dateKey.split("-")[2]);
    const occurrence = Math.ceil(dayOfMonth / 7);
    if (occurrence === 2 || occurrence === 4) return true;
  }
  return false;
}

/**
 * Computes net leave working days automatically excluding Sundays/weekly offs and official holidays.
 */
export function computeLeaveWorkingDays(params: {
  fromDate: string;
  toDate: string;
  dayType: "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF";
  weeklyOffDays: number[];
  alternateSaturdayOff: boolean;
  holidayMap: Map<string, string>;
}): {
  totalDays: number;
  workingDates: string[];
  excludedWeekOffs: string[];
  excludedHolidays: { dateKey: string; name: string }[];
} {
  const { fromDate, toDate, dayType, weeklyOffDays, alternateSaturdayOff, holidayMap } = params;
  const allDates = enumerateDateKeys(fromDate, toDate);
  const workingDates: string[] = [];
  const excludedWeekOffs: string[] = [];
  const excludedHolidays: { dateKey: string; name: string }[] = [];

  for (const key of allDates) {
    if (isWeeklyOffDate(key, weeklyOffDays, alternateSaturdayOff)) {
      excludedWeekOffs.push(key);
      continue;
    }
    const holidayName = holidayMap.get(key);
    if (holidayName) {
      excludedHolidays.push({ dateKey: key, name: holidayName });
      continue;
    }
    workingDates.push(key);
  }

  let totalDays = workingDates.length;
  if (dayType !== "FULL_DAY" && fromDate === toDate && workingDates.length === 1) {
    totalDays = 0.5;
  }

  return { totalDays, workingDates, excludedWeekOffs, excludedHolidays };
}

/**
 * Evaluates whether a check-in timestamp is late against IST office start time + grace period.
 */
export function evaluateLateStatus(
  checkInUtc: Date,
  officeStartTime: string,
  gracePeriodMins: number
): { isLate: boolean; lateByMinutes: number } {
  const [sh, sm] = officeStartTime.split(":").map(Number);
  const ist = getShiftedISTDate(checkInUtc);
  const checkInMins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const startMins = sh * 60 + sm;
  const thresholdMins = startMins + gracePeriodMins;

  if (checkInMins > thresholdMins) {
    return { isLate: true, lateByMinutes: checkInMins - startMins };
  }
  return { isLate: false, lateByMinutes: 0 };
}

/**
 * Parses a HH:mm time string + YYYY-MM-DD key (IST) into a UTC Date.
 */
export function istDateTimeToUtc(dateKey: string, timeHHmm: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  const [hh, mm] = timeHHmm.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm, 0) - IST_OFFSET_MS);
}

/**
 * Formats minutes into concise duration e.g. "8h 42m".
 */
export function formatDuration(minutes: number): string {
  if (!minutes || minutes <= 0) return "0m";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/**
 * Formats Indian Rupee amounts with Indian comma grouping e.g. "₹1,24,500".
 */
export function formatINR(amount: number | null | undefined, decimals = 0): string {
  const val = typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

/**
 * Current IST year integer e.g. 2026.
 */
export function getCurrentYearIST(): number {
  return Number(getTodayISTKey().slice(0, 4));
}

/**
 * Validates YYYY-MM-DD format strictly.
 */
export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
