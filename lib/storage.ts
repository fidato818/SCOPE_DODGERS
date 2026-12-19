export interface PlayerRecord {
  last: number;
  best: number;
}

export interface LeaderboardEntry {
  name: string;
  score: number;
  wave: number;
  mode: string;
}

export const RECORDS_KEY = "scope_dodger_player_records_v1";
export const LEADERBOARD_KEY = "scope_dodger_leaderboard_v1";

/**
 * Safely reads JSON from localStorage so SSR or restricted browsers never throw.
 */
export function readStorageJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Safely writes JSON to localStorage during buildathon/judge demos.
 */
export function writeStorageJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}
