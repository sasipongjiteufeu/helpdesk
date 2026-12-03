import { API_BASE, cachedJsonFetch } from "./api";

// Types and fetch helpers for the admin statistics dashboard (mirror the backend AdminService responses).

/** Tickets created in one month (month = 1-12). */
export interface MonthlyItem {
  month: number;
  count: number;
}

/** Monthly ticket counts for a whole year. */
export interface YearStats {
  year: number;
  monthly: MonthlyItem[];
}

/** Number of tickets in each status. */
export interface StatusStats {
  OPEN: number;
  IN_PROGRESS: number;
  RESOLVED: number;
}

/** Summary numbers for a date range (see AdminRangeStats in the backend for what each field means). */
export interface RangeStats {
  range: { from: string; to: string };
  totalTickets: number;
  openTickets: number;
  inProgressTickets: number;
  resolvedTickets: number;
  avgTimeToFirstActionSeconds: number | null;
  avgTimeToResolveSeconds: number | null;
  resolvedWithinTargetCount: number;
  resolvedWithinTargetPercent: number;
  ratedTickets: number;
  unratedResolvedTickets: number;
  avgRating: number | null;
}

/** Rating chart data: average, total and how many ratings each star value (1-5) got. */
export interface RatingDistributionStats {
  averageRating: number | null;
  totalRated: number;
  distribution: Array<{ rating: number; count: number }>;
}

/** One agent's row in the performance table. */
export interface AgentRow {
  agentId: string;
  email: string;
  name?: string | null;
  inProgress: number;
  resolved: number;
  avgResolveSeconds: number | null;
  avgRating: number | null;
}

/** Response of the agent performance endpoint. */
export interface AgentStatsResponse {
  agents: AgentRow[];
}

/**
 * Formats a number of seconds as Thai text such as "2 วัน 3 ชม. 5 นาที". Returns "-" for null/undefined.
 * Seconds are shown only when the duration is under one day.
 */
export function formatDuration(seconds?: number | null): string {
  if (seconds == null) return "-";
  // Absolute value of the duration in seconds.
  const s = Math.abs(seconds);
  if (s === 0) return "0 วินาที";

  // Split into days / hours / minutes / seconds.
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);

  // Text pieces that are joined with spaces (zero-valued units are skipped).
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} วัน`);
  if (hours > 0) parts.push(`${hours} ชม.`);
  if (minutes > 0) parts.push(`${minutes} นาที`);
  if (secs > 0 && days === 0) parts.push(`${secs} วินาที`);

  return parts.length ? parts.join(" ") : "0 วินาที";
}

/**
 * Loads everything the admin dashboard needs in parallel (each response is cached in the browser for 60 s):
 * monthly counts for `year`, plus summary / status / rating / per-agent stats for the range `from`..`to`
 * (dates as YYYY-MM-DD). Returns { yearStats, rangeStats, statusStats, ratingStats, agentStats }.
 */
export async function fetchAdminDashboardData(params: {
  from: string;
  to: string;
  year: number;
}) {
  // Query string with the date range, URL-encoded.
  const qs = `from=${encodeURIComponent(params.from)}&to=${encodeURIComponent(params.to)}`;

  const [yearResult, rangeResult, statusResult, ratingResult, agentResult] =
    await Promise.all([
      cachedJsonFetch<YearStats>(`${API_BASE}/admin/stats/year?year=${params.year}`, {
        credentials: "include",
      }, 60),
      cachedJsonFetch<RangeStats>(`${API_BASE}/admin/stats-range?${qs}`, {
        credentials: "include",
      }, 60),
      cachedJsonFetch<StatusStats>(`${API_BASE}/admin/stats/status-range?${qs}`, {
        credentials: "include",
      }, 60),
      cachedJsonFetch<RatingDistributionStats>(`${API_BASE}/admin/stats/ratings?${qs}`, {
        credentials: "include",
      }, 60),
      cachedJsonFetch<AgentStatsResponse>(`${API_BASE}/admin/stats/agents-range?${qs}`, {
        credentials: "include",
      }, 60),
    ]);

  return {
    yearStats: yearResult.data,
    rangeStats: rangeResult.data,
    statusStats: statusResult.data,
    ratingStats: ratingResult.data,
    agentStats: agentResult.data.agents ?? [],
  };
}
