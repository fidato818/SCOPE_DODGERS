"use client";

import React, { useState } from "react";
import type { LeaderboardEntry, PlayerRecord } from "@/lib/storage";

interface ScorecardModalProps {
  isOpen: boolean;
  isMidRun: boolean;
  playerName: string;
  currentScore: number;
  record: PlayerRecord;
  maxStreak: number;
  waveLabel: string;
  topTrapText: string;
  leaderboard: LeaderboardEntry[];
  shareText: string;
  onResumeMidRun: () => void;
  onPlayAgain: () => void;
  onChangePlayer: () => void;
}

/**
 * Dedicated Scorecard modal supporting both live mid-run (auto-paused) and end-of-run views.
 */
export default function ScorecardModal({
  isOpen,
  isMidRun,
  playerName,
  currentScore,
  record,
  maxStreak,
  waveLabel,
  topTrapText,
  leaderboard,
  shareText,
  onResumeMidRun,
  onPlayAgain,
  onChangePlayer,
}: ScorecardModalProps) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const displayBest = Math.max(record.best, currentScore);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
      <div className="w-full max-w-xl rounded-2xl border border-slate-700/80 bg-slate-900 p-6 text-center text-slate-50 shadow-2xl">
        <span className="inline-block rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
          {isMidRun ? "Live Run Scorecard" : "Named Scorecard"}
        </span>

        <h2 className="mt-2 text-2xl font-extrabold">{playerName}</h2>
        <p className="mt-1 text-xs text-slate-400">
          {isMidRun
            ? "Game paused while viewing scorecard."
            : "Run complete — personal record & leaderboard updated."}
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              Current / Final
            </div>
            <div className="mt-1 text-lg font-extrabold text-cyan-400">
              {currentScore.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Last Score</div>
            <div className="mt-1 text-lg font-extrabold text-amber-400">
              {record.last.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Best Score</div>
            <div className="mt-1 text-lg font-extrabold text-emerald-400">
              {displayBest.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Max Streak</div>
            <div className="mt-1 text-lg font-extrabold text-amber-300">{maxStreak}</div>
          </div>
          <div className="col-span-2 rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Wave & Mode</div>
            <div className="mt-1 text-lg font-extrabold text-slate-100">{waveLabel}</div>
          </div>
          <div className="col-span-3 rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Top Trap Blocked</div>
            <div className="mt-1 text-sm font-extrabold text-violet-300">{topTrapText}</div>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-left">
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Top 5 Local Leaderboard
          </div>
          {leaderboard.length === 0 ? (
            <div className="text-xs text-slate-500">No runs recorded yet. Be #1!</div>
          ) : (
            <div className="space-y-1.5 text-xs">
              {leaderboard.map((entry, idx) => (
                <div
                  key={`${entry.name}-${entry.score}-${idx}`}
                  className="flex items-center justify-between rounded-lg bg-slate-900/90 px-3 py-1.5"
                >
                  <span>
                    <strong className="text-cyan-300">#{idx + 1}</strong> {entry.name}
                  </span>
                  <span className="text-slate-400">
                    {entry.score.toLocaleString()} · W{entry.wave} · {entry.mode}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {isMidRun && (
            <button
              type="button"
              onClick={onResumeMidRun}
              className="rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-xs font-extrabold text-white"
            >
              Back to Game
            </button>
          )}
          <button
            type="button"
            onClick={onPlayAgain}
            className="rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-100 ring-1 ring-slate-600 hover:bg-slate-700"
          >
            Play Again
          </button>
          <button
            type="button"
            onClick={onChangePlayer}
            className="rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-100 ring-1 ring-slate-600 hover:bg-slate-700"
          >
            Change Player
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-slate-700"
          >
            {copied ? "Copied!" : "Copy Scorecard"}
          </button>
        </div>
      </div>
    </div>
  );
}
