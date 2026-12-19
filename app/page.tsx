"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import ScorecardModal from "@/components/ScorecardModal";
import {
  LEADERBOARD_KEY,
  RECORDS_KEY,
  readStorageJson,
  writeStorageJson,
  type LeaderboardEntry,
  type PlayerRecord,
} from "@/lib/storage";

type Difficulty = "easy" | "medium" | "hard";
type PowerupKind = "heal" | "wide" | "freeze";
type ScreenState = "landing" | "menu" | "playing" | "paused" | "ended";

const DIFF_CONFIG: Record<
  Difficulty,
  {
    label: string;
    speedMult: number;
    spawnMult: number;
    dmgMult: number;
    scoreMult: number;
  }
> = {
  easy: {
    label: "EASY",
    speedMult: 0.78,
    spawnMult: 1.22,
    dmgMult: 0.75,
    scoreMult: 0.85,
  },
  medium: {
    label: "MED",
    speedMult: 1.0,
    spawnMult: 1.0,
    dmgMult: 1.0,
    scoreMult: 1.0,
  },
  hard: {
    label: "HARD",
    speedMult: 1.28,
    spawnMult: 0.78,
    dmgMult: 1.3,
    scoreMult: 1.35,
  },
};

const CHAOS_TYPES = [
  {
    label: "SCOPE CREEP",
    code: "SCP-01",
    color: "#fb7185",
    damage: 22,
    points: 120,
    hpMax: 1,
    heavy: false,
  },
  {
    label: "UNPAID REVISION",
    code: "REV-02",
    color: "#c084fc",
    damage: 18,
    points: 100,
    hpMax: 1,
    heavy: false,
  },
  {
    label: "TIGHT DEADLINE",
    code: "SLA-03",
    color: "#fb923c",
    damage: 15,
    points: 90,
    hpMax: 1,
    heavy: false,
  },
  {
    label: "EXTRA REQUEST",
    code: "REQ-04",
    color: "#f472b6",
    damage: 16,
    points: 100,
    hpMax: 1,
    heavy: false,
  },
  {
    label: "VAGUE FEEDBACK",
    code: "FBK-05",
    color: "#38bdf8",
    damage: 12,
    points: 80,
    hpMax: 1,
    heavy: false,
  },
  {
    label: "REBUILD SCRATCH",
    code: "RBD-2X",
    color: "#f43f5e",
    damage: 28,
    points: 220,
    hpMax: 2,
    heavy: true,
  },
  {
    label: "UNLIMITED SCOPE",
    code: "INF-2X",
    color: "#e879f9",
    damage: 25,
    points: 200,
    hpMax: 2,
    heavy: true,
  },
  {
    label: "SCOPE CREEP+",
    code: "CRIT-3X",
    color: "#facc15",
    damage: 32,
    points: 260,
    hpMax: 3,
    heavy: true,
  },
];

const POWERUP_TYPES: Array<{
  kind: PowerupKind;
  code: string;
  label: string;
  color: string;
  points: number;
}> = [
  {
    kind: "heal",
    code: "SYS-HEAL",
    label: "+14% BOUNDARY",
    color: "#34d399",
    points: 70,
  },
  {
    kind: "wide",
    code: "ARC-WIDE",
    label: "WIDE SHIELD (6s)",
    color: "#22d3ee",
    points: 70,
  },
  {
    kind: "freeze",
    code: "CLK-LOCK",
    label: "SCOPE FREEZE (5s)",
    color: "#60a5fa",
    points: 70,
  },
];

interface ShieldEntity {
  id: number;
  label: string;
  color: string;
  angle: number;
  targetAngle: number;
  baseArc: number;
  pulseCooldown: number;
  pulseMax: number;
  pulseRadius: number;
  pulseAlpha: number;
}

interface GameCard {
  isPowerup: boolean;
  kind?: PowerupKind;
  code: string;
  label: string;
  color: string;
  points: number;
  damage: number;
  hp: number;
  hpMax: number;
  heavy: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  angle: number;
  spin: number;
  deflected: boolean;
}

interface ShockwavePulse {
  radius: number;
  maxRadius: number;
  alpha: number;
  flashAlpha: number;
  secondaryOffset: number;
}

interface WaveSweep {
  radius: number;
  maxRadius: number;
  alpha: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface TrailPoint {
  x: number;
  y: number;
  color: string;
  life: number;
}

interface StarDot {
  nx: number;
  ny: number;
  size: number;
  speed: number;
}

function shortestAngleDelta(from: number, to: number): number {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export default function ScopeDodgerPage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const [p1Name, setP1Name] = useState("");
  const [p2Name, setP2Name] = useState("");
  const [selectedPlayers, setSelectedPlayers] = useState<1 | 2>(1);
  const [selectedDiff, setSelectedDiff] = useState<Difficulty>("medium");

  const [screen, setScreen] = useState<ScreenState>("landing");
  const [sceneKey, setSceneKey] = useState(0);
  const [scorecardOpen, setScorecardOpen] = useState(false);
  const [midRunScorecard, setMidRunScorecard] = useState(false);
  const [pausedBeforeScorecard, setPausedBeforeScorecard] = useState(false);

  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [waveBanner, setWaveBanner] = useState<string | null>(null);
  const [launchFlash, setLaunchFlash] = useState(false);
  const [rebuildFlash, setRebuildFlash] = useState(false);
  const [edgeFlash, setEdgeFlash] = useState<{
    angle: number;
    color: string;
    key: number;
  } | null>(null);

  const [hud, setHud] = useState({
    label: "Player 1",
    score: 0,
    streak: 0,
    mult: 1,
    wave: 1,
    diffLabel: "MED",
    hp: 100,
    pulse: 100,
    maxStreak: 0,
    wide: 0,
    freeze: 0,
    rush: 0,
  });
  const [blockedCounts, setBlockedCounts] = useState<Record<string, number>>(
    {},
  );
  const [records, setRecords] = useState<Record<string, PlayerRecord>>({});
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const alertsRef = useRef(false);
  alertsRef.current = alertsEnabled;
  const sfxRef = useRef(true);
  sfxRef.current = sfxEnabled;

  const transitionTo = useCallback((next: ScreenState) => {
    setScreen(next);
    setSceneKey((k) => k + 1);
  }, []);

  const stateRef = useRef({
    running: false,
    paused: false,
    teamKey: "Player 1",
    displayName: "Player 1",
    score: 0,
    streak: 0,
    maxStreak: 0,
    wave: 1,
    hp: 100,
    pulseCharge: 100,
    diff: "medium" as Difficulty,
    playersCount: 1 as 1 | 2,
    shields: [] as ShieldEntity[],
    wideTimer: 0,
    freezeTimer: 0,
    rushTimer: 0,
    spawnTimer: 0.25,
    waveTimer: 0,
    shakeTimer: 0,
    coreFlash: 0,
    shieldFlash: 0,
    hitStopTimer: 0,
    radarAngle: 0,
    lowHpNotified: false,
    edgeFlash: null as { angle: number; color: string; alpha: number } | null,
    blockedCounts: {} as Record<string, number>,
    cards: [] as GameCard[],
    pulses: [] as ShockwavePulse[],
    sweeps: [] as WaveSweep[],
    particles: [] as Particle[],
    popups: [] as Popup[],
    trails: [] as TrailPoint[],
    stars: Array.from({ length: 76 }, (_, i) => ({
      nx: ((i * 73) % 100) / 100,
      ny: ((i * 41) % 100) / 100,
      size: i % 6 === 0 ? 2.2 : i % 3 === 0 ? 1.5 : 0.95,
      speed: 0.008 + (i % 5) * 0.005,
    })) as StarDot[],
    keys: { a: false, d: false, left: false, right: false },
    width: 800,
    height: 500,
  });

  const pushToast = useCallback((message: string, browserTitle?: string) => {
    setToastMsg(message);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === message ? null : prev));
    }, 2100);
    if (
      alertsRef.current &&
      browserTitle &&
      typeof window !== "undefined" &&
      "Notification" in window
    ) {
      if (Notification.permission === "granted") {
        try {
          new Notification(browserTitle, { body: message, silent: true });
        } catch {
          // Ignore notification errors
        }
      }
    }
  }, []);

  const playTone = useCallback(
    (
      freq: number,
      duration = 0.08,
      type: OscillatorType = "triangle",
      gainVal = 0.055,
    ) => {
      if (!sfxRef.current || typeof window === "undefined") return;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") void ctx.resume();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(gainVal, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(
          0.0001,
          ctx.currentTime + duration,
        );
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + duration);
      } catch {
        // Ignore audio blocks
      }
    },
    [],
  );

  useEffect(() => {
    setRecords(readStorageJson<Record<string, PlayerRecord>>(RECORDS_KEY, {}));
    setLeaderboard(readStorageJson<LeaderboardEntry[]>(LEADERBOARD_KEY, []));
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement)
        await containerRef.current?.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // Ignore fullscreen errors
    }
  };

  const getNames = useCallback(() => {
    const p1 = p1Name.trim() || "Player 1";
    const p2 = p2Name.trim() || "Player 2";
    return { p1, p2 };
  }, [p1Name, p2Name]);

  const getTeamKey = useCallback(() => {
    const { p1, p2 } = getNames();
    return selectedPlayers === 2 ? `${p1} & ${p2}` : p1;
  }, [getNames, selectedPlayers]);

  const initShields = useCallback(
    (count: 1 | 2): ShieldEntity[] => {
      const { p1, p2 } = getNames();
      if (count === 1) {
        return [
          {
            id: 1,
            label: p1,
            color: "#22d3ee",
            angle: -Math.PI / 2,
            targetAngle: -Math.PI / 2,
            baseArc: 0.66,
            pulseCooldown: 0,
            pulseMax: 2.0,
            pulseRadius: 0,
            pulseAlpha: 0,
          },
        ];
      }
      return [
        {
          id: 1,
          label: p1,
          color: "#22d3ee",
          angle: Math.PI,
          targetAngle: Math.PI,
          baseArc: 0.55,
          pulseCooldown: 0,
          pulseMax: 2.2,
          pulseRadius: 0,
          pulseAlpha: 0,
        },
        {
          id: 2,
          label: p2,
          color: "#a78bfa",
          angle: 0,
          targetAngle: 0,
          baseArc: 0.55,
          pulseCooldown: 0,
          pulseMax: 2.2,
          pulseRadius: 0,
          pulseAlpha: 0,
        },
      ];
    },
    [getNames],
  );

  const syncHudFromState = useCallback(() => {
    const s = stateRef.current;
    const mult = Number(
      (
        Math.min(5, 1 + Math.floor(s.streak / 4)) *
        DIFF_CONFIG[s.diff].scoreMult
      ).toFixed(2),
    );
    setHud({
      label: s.displayName,
      score: Math.floor(s.score),
      streak: s.streak,
      mult,
      wave: s.wave,
      diffLabel: DIFF_CONFIG[s.diff].label,
      hp: Math.max(0, Math.round(s.hp)),
      pulse: Math.floor(s.pulseCharge),
      maxStreak: s.maxStreak,
      wide: s.wideTimer,
      freeze: s.freezeTimer,
      rush: s.rushTimer,
    });
  }, []);

  const triggerWaveSweep = useCallback((waveNum: number) => {
    const s = stateRef.current;
    const cx = s.width * 0.5;
    const cy = s.height * 0.5;
    s.sweeps.push({
      radius: 24,
      maxRadius: Math.hypot(cx, cy) * 1.15,
      alpha: 0.85,
    });
    setWaveBanner(
      `WAVE ${waveNum} · ${waveNum % 2 === 0 ? "DEADLINE RUSH" : "ACCELERATING"}`,
    );
    window.setTimeout(() => setWaveBanner(null), 1600);
  }, []);

  const resetGame = useCallback(() => {
    const teamKey = getTeamKey();
    const s = stateRef.current;
    s.running = true;
    s.paused = false;
    s.teamKey = teamKey;
    s.displayName = teamKey;
    s.score = 0;
    s.streak = 0;
    s.maxStreak = 0;
    s.wave = 1;
    s.hp = 100;
    s.pulseCharge = 100;
    s.diff = selectedDiff;
    s.playersCount = selectedPlayers;
    s.shields = initShields(selectedPlayers);
    s.wideTimer = 0;
    s.freezeTimer = 0;
    s.rushTimer = 0;
    s.spawnTimer = 0.25;
    s.waveTimer = 0;
    s.shakeTimer = 0;
    s.coreFlash = 0;
    s.shieldFlash = 0;
    s.hitStopTimer = 0;
    s.lowHpNotified = false;
    s.edgeFlash = null;
    s.blockedCounts = {};
    s.cards = [];
    s.pulses = [];
    s.sweeps = [];
    s.particles = [];
    s.popups = [];
    s.trails = [];

    setBlockedCounts({});
    setScorecardOpen(false);
    setMidRunScorecard(false);
    transitionTo("playing");
    setLaunchFlash(true);
    window.setTimeout(() => setLaunchFlash(false), 420);
    triggerWaveSweep(1);
    syncHudFromState();
    pushToast(`${teamKey} — Wave 1 (${DIFF_CONFIG[selectedDiff].label})`);
  }, [
    getTeamKey,
    initShields,
    pushToast,
    selectedDiff,
    selectedPlayers,
    syncHudFromState,
    transitionTo,
    triggerWaveSweep,
  ]);

  const finishGame = useCallback(() => {
    const s = stateRef.current;
    s.running = false;
    s.paused = false;

    const finalPts = Math.floor(s.score);
    const prevRec = records[s.teamKey];
    const newBest = Math.max(prevRec ? prevRec.best : 0, finalPts);
    const nextRecords: Record<string, PlayerRecord> = {
      ...records,
      [s.teamKey]: { last: finalPts, best: newBest },
    };

    const nextBoard = [
      ...leaderboard,
      {
        name: s.displayName,
        score: finalPts,
        wave: s.wave,
        mode: `${DIFF_CONFIG[s.diff].label}·${s.playersCount}P`,
      },
    ]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    setRecords(nextRecords);
    setLeaderboard(nextBoard);
    writeStorageJson(RECORDS_KEY, nextRecords);
    writeStorageJson(LEADERBOARD_KEY, nextBoard);

    playTone(155, 0.25, "sawtooth", 0.07);
    pushToast(
      `${s.displayName}: Score ${finalPts.toLocaleString()}`,
      "Scope Dodger — Run Complete",
    );

    setMidRunScorecard(false);
    setScorecardOpen(true);
    transitionTo("ended");
    syncHudFromState();
  }, [
    leaderboard,
    playTone,
    pushToast,
    records,
    syncHudFromState,
    transitionTo,
  ]);

  const triggerPulse = useCallback(
    (playerIndex = 0) => {
      const s = stateRef.current;
      const sh = s.shields[playerIndex];
      if (!s.running || s.paused || !sh || sh.pulseCooldown > 0) return;

      const cx = s.width * 0.5;
      const cy = s.height * 0.5;
      const sRadius = Math.min(s.width, s.height) * 0.19;
      const mult = Number(
        (
          Math.min(5, 1 + Math.floor(s.streak / 4)) *
          DIFF_CONFIG[s.diff].scoreMult
        ).toFixed(2),
      );

      sh.pulseCooldown = sh.pulseMax;
      sh.pulseRadius = sRadius * 0.72;
      sh.pulseAlpha = 0.95;
      s.pulses.push({
        radius: sRadius * 0.85,
        maxRadius: Math.max(s.width, s.height) * 0.62,
        alpha: 1,
        flashAlpha: 0.35,
        secondaryOffset: 44,
      });
      s.shakeTimer = Math.max(s.shakeTimer, 0.18);
      s.shieldFlash = 1.3;
      playTone(330 + playerIndex * 75, 0.12, "sawtooth", 0.05);

      const blastRange = sRadius * 2.55;
      for (const card of s.cards) {
        if (card.deflected) continue;
        if (Math.hypot(card.x - cx, card.y - cy) <= blastRange) {
          if (card.isPowerup && card.kind) {
            card.deflected = true;
            if (card.kind === "heal") {
              s.hp = Math.min(100, s.hp + 14);
              pushToast("Boundary Repaired (+14%)");
            }
            if (card.kind === "wide") {
              s.wideTimer = 6;
              pushToast("Wide Shield Active (6s)");
            }
            if (card.kind === "freeze") {
              s.freezeTimer = 5;
              pushToast("Scope Freeze Active (5s)");
            }
            s.score += Math.round(card.points * mult);
            continue;
          }
          card.hp -= 2;
          if (card.hp <= 0) {
            card.deflected = true;
            const pushAngle = Math.atan2(card.y - cy, card.x - cx);
            card.vx = Math.cos(pushAngle) * 380;
            card.vy = Math.sin(pushAngle) * 380;
            card.spin = (Math.random() > 0.5 ? 1 : -1) * 9;
            s.streak += 1;
            s.maxStreak = Math.max(s.maxStreak, s.streak);
            s.blockedCounts[card.label] =
              (s.blockedCounts[card.label] || 0) + 1;
            const pts = Math.round(card.points * mult);
            s.score += pts;
            s.popups.push({
              x: card.x,
              y: card.y - 10,
              text: `PULSE +${pts}`,
              color: sh.color,
              life: 0.85,
            });
          } else {
            s.popups.push({
              x: card.x,
              y: card.y - 10,
              text: "1 HIT LEFT",
              color: "#fbbf24",
              life: 0.85,
            });
          }
        }
      }
      setBlockedCounts({ ...s.blockedCounts });
      syncHudFromState();
    },
    [playTone, pushToast, syncHudFromState],
  );

  const triggerCoreRebuild = useCallback(() => {
    const s = stateRef.current;
    if (!s.running || s.paused || s.pulseCharge < 100 || s.hp >= 100) return;

    const cx = s.width * 0.5;
    const cy = s.height * 0.5;
    s.pulseCharge = 0;
    s.hp = Math.min(100, s.hp + 25);
    s.lowHpNotified = false;
    s.shieldFlash = 1.4;
    s.sweeps.push({
      radius: 28,
      maxRadius: Math.hypot(cx, cy) * 0.9,
      alpha: 0.95,
    });
    s.popups.push({
      x: cx,
      y: cy - 48,
      text: "CORE REBUILT +25%",
      color: "#34d399",
      life: 0.95,
    });
    playTone(520, 0.12, "triangle", 0.06);
    window.setTimeout(() => playTone(780, 0.16, "sine", 0.06), 70);

    setRebuildFlash(true);
    window.setTimeout(() => setRebuildFlash(false), 380);
    pushToast("Core Rebuilt (+25% Boundaries)");
    syncHudFromState();
  }, [playTone, pushToast, syncHudFromState]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement && document.activeElement.tagName === "INPUT")
        return;
      const s = stateRef.current;
      if (e.key === "p" || e.key === "P" || e.key === "Escape") {
        if (!s.running) return;
        s.paused = !s.paused;
        transitionTo(s.paused ? "paused" : "playing");
        return;
      }
      if (e.code === "KeyR") {
        e.preventDefault();
        triggerCoreRebuild();
        return;
      }
      if (e.key === "a" || e.key === "A") s.keys.a = true;
      if (e.key === "d" || e.key === "D") s.keys.d = true;
      if (e.key === "ArrowLeft") s.keys.left = true;
      if (e.key === "ArrowRight") s.keys.right = true;
      if (e.key === "w" || e.key === "W") triggerPulse(0);
      if (e.key === "ArrowUp") {
        e.preventDefault();
        triggerPulse(s.playersCount === 2 ? 1 : 0);
      }
      if (e.code === "Space") {
        e.preventDefault();
        triggerPulse(0);
        if (s.playersCount === 2) triggerPulse(1);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const s = stateRef.current;
      if (e.key === "a" || e.key === "A") s.keys.a = false;
      if (e.key === "d" || e.key === "D") s.keys.d = false;
      if (e.key === "ArrowLeft") s.keys.left = false;
      if (e.key === "ArrowRight") s.keys.right = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [transitionTo, triggerCoreRebuild, triggerPulse]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const s = stateRef.current;
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(300, rect.width || window.innerWidth);
      const cssH = Math.max(320, rect.height || window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (
        canvas.width !== Math.round(cssW * dpr) ||
        canvas.height !== Math.round(cssH * dpr)
      ) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      s.width = cssW;
      s.height = cssH;

      const cx = cssW * 0.5;
      const cy = cssH * 0.5;
      const sRadius = Math.min(cssW, cssH) * 0.19;
      const cfg = DIFF_CONFIG[s.diff];
      const mult = Number(
        (Math.min(5, 1 + Math.floor(s.streak / 4)) * cfg.scoreMult).toFixed(2),
      );

      s.radarAngle += dt * (1.05 + Math.min(s.wave, 8) * 0.1);

      if (s.running && !s.paused) {
        if (s.edgeFlash) {
          s.edgeFlash.alpha -= dt * 3.8;
          if (s.edgeFlash.alpha <= 0) s.edgeFlash = null;
        }

        if (s.hitStopTimer > 0) {
          s.hitStopTimer = Math.max(0, s.hitStopTimer - dt);
        } else {
          s.pulseCharge = Math.min(100, s.pulseCharge + dt * 13);
          if (s.wideTimer > 0) s.wideTimer = Math.max(0, s.wideTimer - dt);
          if (s.freezeTimer > 0)
            s.freezeTimer = Math.max(0, s.freezeTimer - dt);
          if (s.rushTimer > 0) s.rushTimer = Math.max(0, s.rushTimer - dt);

          s.waveTimer += dt;
          if (s.waveTimer >= 13) {
            s.waveTimer = 0;
            s.wave += 1;
            if (s.wave % 2 === 0) s.rushTimer = 5.5;
            triggerWaveSweep(s.wave);
            playTone(540, 0.13, "triangle", 0.06);
          }

          if (s.shakeTimer > 0) s.shakeTimer = Math.max(0, s.shakeTimer - dt);
          if (s.coreFlash > 0)
            s.coreFlash = Math.max(0, s.coreFlash - dt * 2.5);
          if (s.shieldFlash > 0)
            s.shieldFlash = Math.max(0, s.shieldFlash - dt * 4.2);

          const turnRate = 4.6;
          if (s.keys.a) s.shields[0].targetAngle -= turnRate * dt;
          if (s.keys.d) s.shields[0].targetAngle += turnRate * dt;
          if (s.playersCount === 2 && s.shields[1]) {
            if (s.keys.left) s.shields[1].targetAngle -= turnRate * dt;
            if (s.keys.right) s.shields[1].targetAngle += turnRate * dt;
          } else if (s.shields[0]) {
            if (s.keys.left) s.shields[0].targetAngle -= turnRate * dt;
            if (s.keys.right) s.shields[0].targetAngle += turnRate * dt;
          }

          for (const sh of s.shields) {
            sh.angle +=
              shortestAngleDelta(sh.angle, sh.targetAngle) *
              Math.min(1, dt * 18);
            if (sh.pulseCooldown > 0)
              sh.pulseCooldown = Math.max(0, sh.pulseCooldown - dt);
            if (sh.pulseAlpha > 0) {
              sh.pulseRadius += dt * 430;
              sh.pulseAlpha = Math.max(0, sh.pulseAlpha - dt * 1.9);
            }
          }

          s.spawnTimer -= dt;
          if (s.spawnTimer <= 0) {
            const pad = 44;
            const side = Math.floor(Math.random() * 4);
            const sx =
              side === 1
                ? cssW + pad
                : side === 3
                  ? -pad
                  : Math.random() * cssW;
            const sy =
              side === 0
                ? -pad
                : side === 2
                  ? cssH + pad
                  : Math.random() * cssH;
            const dx = cx - sx;
            const dy = cy - sy;
            const dist = Math.hypot(dx, dy) || 1;
            const freezeFactor = s.freezeTimer > 0 ? 0.55 : 1;
            const rushFactor = s.rushTimer > 0 ? 1.25 : 1;

            if (Math.random() < 0.14) {
              const p =
                POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
              const spd = (86 + s.wave * 9) * cfg.speedMult * freezeFactor;
              s.cards.push({
                isPowerup: true,
                kind: p.kind,
                code: p.code,
                label: p.label,
                color: p.color,
                points: p.points,
                damage: 0,
                hp: 1,
                hpMax: 1,
                heavy: false,
                x: sx,
                y: sy,
                vx: (dx / dist) * spd,
                vy: (dy / dist) * spd,
                w: cssW < 500 ? 124 : 144,
                h: 42,
                angle: 0,
                spin: 0,
                deflected: false,
              });
            } else {
              const pool =
                s.rushTimer > 0
                  ? CHAOS_TYPES.filter((t) => !t.heavy)
                  : CHAOS_TYPES;
              const tpl = pool[Math.floor(Math.random() * pool.length)];
              const spd =
                (88 + s.wave * 13 + Math.random() * 32) *
                cfg.speedMult *
                freezeFactor *
                rushFactor;
              s.cards.push({
                isPowerup: false,
                code: tpl.code,
                label: tpl.label,
                color: tpl.color,
                points: tpl.points,
                damage: Math.round(tpl.damage * cfg.dmgMult),
                hp: tpl.hpMax,
                hpMax: tpl.hpMax,
                heavy: tpl.heavy,
                x: sx,
                y: sy,
                vx: (dx / dist) * spd,
                vy: (dy / dist) * spd,
                w: cssW < 500 ? (tpl.heavy ? 128 : 114) : tpl.heavy ? 148 : 132,
                h: tpl.heavy ? 46 : 42,
                angle: Math.atan2(dy, dx) * 0.1,
                spin: 0,
                deflected: false,
              });
            }
            const rushMult = s.rushTimer > 0 ? 0.65 : 1;
            s.spawnTimer =
              Math.max(0.35, 1.15 - s.wave * 0.085) *
              cfg.spawnMult *
              rushMult *
              (0.82 + Math.random() * 0.36);
          }

          for (let i = s.cards.length - 1; i >= 0; i--) {
            const card = s.cards[i];
            card.x += card.vx * dt;
            card.y += card.vy * dt;
            card.angle += card.spin * dt;
            if (card.deflected)
              s.trails.push({
                x: card.x,
                y: card.y,
                color: card.color,
                life: 0.24,
              });

            const dist = Math.hypot(card.x - cx, card.y - cy);
            if (!card.deflected && Math.abs(dist - sRadius) < 18) {
              const angleToCard = Math.atan2(card.y - cy, card.x - cx);
              const hitShield = s.shields.find((sh) => {
                const arc = s.wideTimer > 0 ? sh.baseArc * 1.38 : sh.baseArc;
                return (
                  Math.abs(shortestAngleDelta(angleToCard, sh.angle)) <= arc
                );
              });
              if (hitShield) {
                if (card.isPowerup && card.kind) {
                  card.deflected = true;
                  if (card.kind === "heal") {
                    s.hp = Math.min(100, s.hp + 14);
                    pushToast("Boundary Repaired (+14%)");
                  }
                  if (card.kind === "wide") {
                    s.wideTimer = 6;
                    pushToast("Wide Shield Active (6s)");
                  }
                  if (card.kind === "freeze") {
                    s.freezeTimer = 5;
                    pushToast("Scope Freeze Active (5s)");
                  }
                  const pts = Math.round(card.points * mult);
                  s.score += pts;
                  playTone(760, 0.11, "sine", 0.06);
                  s.popups.push({
                    x: card.x,
                    y: card.y - 12,
                    text: `${card.label} +${pts}`,
                    color: card.color,
                    life: 0.85,
                  });
                  continue;
                }
                card.hp -= 1;
                if (card.hp <= 0) {
                  card.deflected = true;
                  card.vx = Math.cos(angleToCard) * 340;
                  card.vy = Math.sin(angleToCard) * 340;
                  card.spin = (Math.random() > 0.5 ? 1 : -1) * 9;
                  s.streak += 1;
                  s.maxStreak = Math.max(s.maxStreak, s.streak);
                  s.blockedCounts[card.label] =
                    (s.blockedCounts[card.label] || 0) + 1;
                  if (card.heavy) {
                    s.hp = Math.min(100, s.hp + 8);
                    if (s.hp > 30) s.lowHpNotified = false;
                    s.popups.push({
                      x: cx,
                      y: cy - 28,
                      text: "CORE +8% REBUILT",
                      color: "#34d399",
                      life: 0.9,
                    });
                  }
                  if (s.streak > 0 && s.streak % 10 === 0) {
                    s.hp = Math.min(100, s.hp + 12);
                    if (s.hp > 30) s.lowHpNotified = false;
                    s.popups.push({
                      x: cx,
                      y: cy - 60,
                      text: "STREAK REBUILD +12%",
                      color: "#34d399",
                      life: 0.95,
                    });
                  }
                  const pts = Math.round(card.points * mult);
                  s.score += pts;
                  s.shieldFlash = 1;
                  playTone(
                    620 + Math.min(360, s.streak * 18),
                    0.07,
                    "sine",
                    0.055,
                  );
                  for (let k = 0; k < (card.heavy ? 18 : 9); k++) {
                    const a = (Math.PI * 2 * k) / 9;
                    s.particles.push({
                      x: card.x,
                      y: card.y,
                      vx: Math.cos(a) * 165,
                      vy: Math.sin(a) * 165,
                      life: 0.5,
                      maxLife: 0.6,
                      color: hitShield.color,
                    });
                  }
                  s.popups.push({
                    x: card.x,
                    y: card.y - 12,
                    text: `+${pts}`,
                    color: "#34d399",
                    life: 0.85,
                  });
                  if (card.heavy) {
                    s.hitStopTimer = 0.045;
                    s.shakeTimer = Math.max(s.shakeTimer, 0.22);
                    s.edgeFlash = {
                      angle: angleToCard,
                      color: card.color,
                      alpha: 0.9,
                    };
                    setEdgeFlash({
                      angle: angleToCard,
                      color: card.color,
                      key: Date.now(),
                    });
                    window.setTimeout(() => setEdgeFlash(null), 220);
                  }
                  setBlockedCounts({ ...s.blockedCounts });
                } else {
                  card.vx *= -0.45;
                  card.vy *= -0.45;
                  s.popups.push({
                    x: card.x,
                    y: card.y - 12,
                    text: "HIT 1/2",
                    color: "#fbbf24",
                    life: 0.85,
                  });
                }
                continue;
              }
            }

            if (!card.deflected && dist <= 27) {
              if (card.isPowerup && card.kind) {
                if (card.kind === "heal") s.hp = Math.min(100, s.hp + 14);
                if (card.kind === "wide") s.wideTimer = 6;
                if (card.kind === "freeze") s.freezeTimer = 5;
                s.cards.splice(i, 1);
                continue;
              }
              s.hp -= card.damage;
              s.streak = 0;
              s.shakeTimer = 0.24;
              s.coreFlash = 1;
              playTone(175, 0.15, "square", 0.05);
              s.popups.push({
                x: cx,
                y: cy - 34,
                text: `-${card.damage}% ${card.label}`,
                color: "#fb7185",
                life: 0.85,
              });
              if (s.hp > 0 && s.hp <= 30 && !s.lowHpNotified) {
                s.lowHpNotified = true;
                pushToast(
                  "CORE CRITICAL — Press R or rebuild!",
                  "Scope Dodger — Low HP",
                );
              }
              s.cards.splice(i, 1);
              if (s.hp <= 0) {
                finishGame();
                break;
              }
              continue;
            }

            if (
              card.x < -190 ||
              card.x > cssW + 190 ||
              card.y < -190 ||
              card.y > cssH + 190
            ) {
              s.cards.splice(i, 1);
            }
          }

          for (let i = s.pulses.length - 1; i >= 0; i--) {
            const p = s.pulses[i];
            p.radius +=
              (p.maxRadius - p.radius) * Math.min(1, dt * 6.5) + 260 * dt;
            p.alpha -= dt * 1.45;
            p.flashAlpha = Math.max(0, p.flashAlpha - dt * 1.8);
            if (p.alpha <= 0) s.pulses.splice(i, 1);
          }

          for (let i = s.sweeps.length - 1; i >= 0; i--) {
            const sw = s.sweeps[i];
            sw.radius += (sw.maxRadius - sw.radius) * Math.min(1, dt * 4.5);
            sw.alpha -= dt * 1.15;
            if (sw.alpha <= 0) s.sweeps.splice(i, 1);
          }

          for (let i = s.particles.length - 1; i >= 0; i--) {
            const p = s.particles[i];
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.life -= dt;
            if (p.life <= 0) s.particles.splice(i, 1);
          }

          for (let i = s.popups.length - 1; i >= 0; i--) {
            const pop = s.popups[i];
            pop.y -= 28 * dt;
            pop.life -= dt;
            if (pop.life <= 0) s.popups.splice(i, 1);
          }

          for (let i = s.trails.length - 1; i >= 0; i--) {
            s.trails[i].life -= dt;
            if (s.trails[i].life <= 0) s.trails.splice(i, 1);
          }

          syncHudFromState();
        }
      }

      // Render 2D Canvas (no square grid; deep radial telemetry arena)
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const bgGrad = ctx.createRadialGradient(
        cx,
        cy,
        12,
        cx,
        cy,
        Math.hypot(cx, cy) * 1.1,
      );
      if (s.freezeTimer > 0) {
        bgGrad.addColorStop(0, "rgba(30, 64, 175, 0.24)");
        bgGrad.addColorStop(0.55, "rgba(9, 18, 38, 0.92)");
        bgGrad.addColorStop(1, "rgba(4, 8, 18, 1)");
      } else {
        bgGrad.addColorStop(0, "rgba(22, 48, 86, 0.34)");
        bgGrad.addColorStop(0.52, "rgba(8, 16, 33, 0.92)");
        bgGrad.addColorStop(1, "rgba(4, 8, 18, 1)");
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cssW, cssH);

      if (s.shakeTimer > 0) {
        const mag = s.shakeTimer * 28;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Parallax starfield
      for (const st of s.stars) {
        const drift =
          (now * 0.001 * st.speed * (1 + Math.min(s.streak, 12) * 0.08)) % 1;
        const sx = ((st.nx + drift) % 1) * cssW;
        const sy = ((st.ny + drift * 0.5) % 1) * cssH;
        ctx.fillStyle = "rgba(186, 230, 253, 0.26)";
        ctx.beginPath();
        ctx.arc(sx, sy, st.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Radar rings + crosshairs (replacing square grid)
      ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
      ctx.lineWidth = 1;
      // for (const ratio of [0.62, 1, 1.55, 2.15]) {
      for (const ratio of [0.0, 0, 0, 0]) {
        ctx.beginPath();
        ctx.arc(cx, cy, sRadius * ratio, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(34, 211, 238, 0.07)";
      ctx.beginPath();
      ctx.moveTo(cx - sRadius * 2.3, cy);
      ctx.lineTo(cx + sRadius * 2.3, cy);
      ctx.moveTo(cx, cy - sRadius * 2.3);
      ctx.lineTo(cx, cy + sRadius * 2.3);
      ctx.stroke();

      // Rotating radar sweep
      const radarGrad = ctx.createConicGradient(s.radarAngle - 0.65, cx, cy);
      radarGrad.addColorStop(0, "rgba(34, 211, 238, 0)");
      radarGrad.addColorStop(0.84, "rgba(34, 211, 238, 0.08)");
      radarGrad.addColorStop(1, "rgba(34, 211, 238, 0)");
      ctx.fillStyle = radarGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(cssW, cssH) * 0.65, 0, Math.PI * 2);
      ctx.fill();

      // Wave sweep transitions
      for (const sw of s.sweeps) {
        ctx.save();
        ctx.strokeStyle = `rgba(52, 211, 153, ${Math.max(0, sw.alpha)})`;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(cx, cy, sw.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Multi-ring chromatic shockwave Pulse
      for (const p of s.pulses) {
        const alpha = Math.max(0, p.alpha);
        if (p.flashAlpha > 0) {
          const glow = ctx.createRadialGradient(
            cx,
            cy,
            10,
            cx,
            cy,
            Math.max(80, p.radius),
          );
          glow.addColorStop(0, `rgba(34, 211, 238, ${p.flashAlpha * 0.45})`);
          glow.addColorStop(
            0.65,
            `rgba(167, 139, 250, ${p.flashAlpha * 0.16})`,
          );
          glow.addColorStop(1, "rgba(34, 211, 238, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(80, p.radius), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.strokeStyle = `rgba(34, 211, 238, ${alpha})`;
        ctx.shadowColor = "#22d3ee";
        ctx.shadowBlur = 22;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(cx, cy, p.radius, 0, Math.PI * 2);
        ctx.stroke();

        const innerR = Math.max(12, p.radius - p.secondaryOffset);
        ctx.strokeStyle = `rgba(192, 132, 252, ${alpha * 0.72})`;
        ctx.shadowColor = "#c084fc";
        ctx.shadowBlur = 14;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Deflection trails
      for (const tr of s.trails) {
        ctx.fillStyle = tr.color;
        ctx.globalAlpha = Math.max(0, tr.life * 2.5);
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Shields + magnetic endpoint ticks
      s.shields.forEach((sh, idx) => {
        if (sh.pulseAlpha > 0) {
          ctx.save();
          ctx.strokeStyle = sh.color;
          ctx.globalAlpha = sh.pulseAlpha * 0.85;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(cx, cy, sh.pulseRadius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        const readyRatio = 1 - sh.pulseCooldown / sh.pulseMax;
        ctx.strokeStyle =
          readyRatio >= 0.99 ? sh.color : "rgba(245, 158, 11, 0.5)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(
          cx,
          cy,
          35 + idx * 5,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * readyRatio,
        );
        ctx.stroke();

        const arc = s.wideTimer > 0 ? sh.baseArc * 1.38 : sh.baseArc;
        ctx.save();
        ctx.strokeStyle = sh.color;
        ctx.shadowColor = sh.color;
        ctx.shadowBlur = (s.streak >= 8 ? 22 : 13) + s.shieldFlash * 16;
        ctx.lineWidth = (s.wideTimer > 0 ? 9.5 : 7.5) + s.shieldFlash * 2.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(cx, cy, sRadius, sh.angle - arc, sh.angle + arc);
        ctx.stroke();

        for (const endAngle of [sh.angle - arc, sh.angle + arc]) {
          const ex = cx + Math.cos(endAngle) * sRadius;
          const ey = cy + Math.sin(endAngle) * sRadius;
          ctx.fillStyle = "#f8fafc";
          ctx.beginPath();
          ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });

      // Live boundary HP arc around CORE
      const isWeak = s.hp <= 30;
      const hpRatio = Math.max(0, Math.min(1, s.hp / 100));
      ctx.strokeStyle = isWeak ? "#fb7185" : "#34d399";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 31, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpRatio);
      ctx.stroke();

      // Core node
      ctx.fillStyle =
        s.coreFlash > 0 || isWeak
          ? `rgba(251, 113, 133, ${0.35 + s.coreFlash * 0.5})`
          : "#0f2942";
      ctx.strokeStyle = s.coreFlash > 0 || isWeak ? "#fb7185" : "#22d3ee";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("CORE", cx, cy);

      // Telemetry-rich Chaos & Power-Up cards
      for (const card of s.cards) {
        ctx.save();
        ctx.translate(card.x, card.y);
        ctx.rotate(card.angle);

        ctx.fillStyle = card.deflected
          ? "rgba(30, 41, 59, 0.52)"
          : card.isPowerup
            ? "rgba(6, 78, 59, 0.58)"
            : "rgba(10, 18, 34, 0.96)";
        ctx.strokeStyle = card.deflected ? "#64748b" : card.color;
        ctx.lineWidth = card.heavy ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.roundRect(-card.w / 2, -card.h / 2, card.w, card.h, 8);
        ctx.fill();
        ctx.stroke();

        // Top severity/accent stripe
        ctx.fillStyle = card.deflected ? "#64748b" : card.color;
        ctx.beginPath();
        ctx.roundRect(
          -card.w / 2 + 1,
          -card.h / 2 + 1,
          card.w - 2,
          4,
          [7, 7, 0, 0],
        );
        ctx.fill();

        // Code + HP pips row
        ctx.fillStyle = card.deflected ? "#94a3b8" : card.color;
        ctx.font = "800 8px ui-monospace, SFMono-Regular, monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(
          card.isPowerup ? `${card.code} · BUFF` : card.code,
          -card.w / 2 + 7,
          -card.h / 2 + 7,
        );

        if (!card.isPowerup && card.hpMax > 1) {
          for (let pIdx = 0; pIdx < card.hpMax; pIdx++) {
            ctx.fillStyle =
              pIdx < card.hp ? card.color : "rgba(148, 163, 184, 0.25)";
            ctx.fillRect(
              card.w / 2 - 8 - (card.hpMax - pIdx) * 7,
              -card.h / 2 + 8,
              5,
              5,
            );
          }
        }

        // Main title
        ctx.fillStyle = card.deflected ? "#94a3b8" : "#f8fafc";
        ctx.font = "800 9.6px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(card.label, 0, 3);

        // Footer telemetry (DMG & PTS)
        ctx.fillStyle = "rgba(148, 163, 184, 0.9)";
        ctx.font = "700 7.8px ui-monospace, SFMono-Regular, monospace";
        ctx.textBaseline = "bottom";
        const meta = card.isPowerup
          ? `+${card.points} PTS`
          : `-${card.damage}% · +${card.points} PTS`;
        ctx.fillText(meta, 0, card.h / 2 - 4);

        ctx.restore();
      }

      for (const p of s.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const pop of s.popups) {
        ctx.globalAlpha = Math.min(1, pop.life * 1.4);
        ctx.fillStyle = pop.color;
        ctx.font = "800 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;

      if (s.edgeFlash && s.edgeFlash.alpha > 0) {
        const ef = s.edgeFlash;
        const edgeX = cx + Math.cos(ef.angle) * (cssW * 0.52);
        const edgeY = cy + Math.sin(ef.angle) * (cssH * 0.52);
        const grad = ctx.createRadialGradient(
          edgeX,
          edgeY,
          12,
          edgeX,
          edgeY,
          Math.max(cssW, cssH) * 0.42,
        );
        grad.addColorStop(0, `${ef.color}cc`);
        grad.addColorStop(0.45, `${ef.color}44`);
        grad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.save();
        ctx.globalAlpha = Math.max(0, ef.alpha);
        ctx.fillStyle = grad;
        ctx.fillRect(-20, -20, cssW + 40, cssH + 40);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [finishGame, playTone, pushToast, syncHudFromState, triggerWaveSweep]);

  const handleToggleScorecard = () => {
    const s = stateRef.current;
    if (scorecardOpen) {
      setScorecardOpen(false);
      if (midRunScorecard && s.running) {
        s.paused = pausedBeforeScorecard;
        transitionTo(s.paused ? "paused" : "playing");
      }
      setMidRunScorecard(false);
      return;
    }
    if (s.running) {
      setPausedBeforeScorecard(s.paused);
      s.paused = true;
      transitionTo("paused");
    }
    setMidRunScorecard(s.running);
    setScorecardOpen(true);
  };

  const handleTogglePause = () => {
    const s = stateRef.current;
    if (!s.running) return;
    if (midRunScorecard) {
      handleToggleScorecard();
      return;
    }
    s.paused = !s.paused;
    transitionTo(s.paused ? "paused" : "playing");
  };

  const handleToggleAlerts = async () => {
    if (!("Notification" in window)) return;
    if (Notification.permission === "granted") {
      setAlertsEnabled((prev) => !prev);
      return;
    }
    const perm = await Notification.requestPermission();
    setAlertsEnabled(perm === "granted");
  };

  const activeTeamKey = stateRef.current.running
    ? stateRef.current.teamKey
    : getTeamKey();
  const activeRecord = records[activeTeamKey] ?? { last: 0, best: 0 };
  const topTrapEntry = Object.entries(blockedCounts).sort(
    (a, b) => b[1] - a[1],
  )[0];
  const topTrapText = topTrapEntry
    ? `${topTrapEntry[0]} (${topTrapEntry[1]}x)`
    : "None yet";
  const waveLabel = `W${hud.wave} · ${hud.diffLabel}${selectedPlayers === 2 ? " · 2P" : ""}`;
  const shareText = `${activeTeamKey} — Scope Dodger (${DIFF_CONFIG[selectedDiff].label} · ${selectedPlayers}P) | Final: ${hud.score.toLocaleString()} | Last: ${activeRecord.last.toLocaleString()} | Best: ${Math.max(activeRecord.best, hud.score).toLocaleString()} | Streak: ${hud.maxStreak} | Wave: ${hud.wave} | Top Block: ${topTrapText}`;
  const coreCritical = hud.hp > 0 && hud.hp <= 30;

  return (
    <main
      ref={containerRef}
      className="relative flex h-dvh w-screen flex-col overflow-hidden bg-[#040812] text-slate-50"
    >
      <style jsx global>{`
        @keyframes sceneEnter {
          0% {
            opacity: 0;
            transform: translateY(14px) scale(0.985);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        .motion-scene {
          animation: sceneEnter 0.34s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
      `}</style>

      {coreCritical && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-20 animate-pulse"
          style={{
            boxShadow: "inset 0 0 110px 28px rgba(251, 113, 133, 0.45)",
          }}
        />
      )}

      {rebuildFlash && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30 bg-emerald-400/15 transition-opacity duration-300"
        />
      )}

      {launchFlash && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30 bg-cyan-400/20 transition-opacity duration-300"
        />
      )}

      {edgeFlash && (
        <div
          key={edgeFlash.key}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-20 transition-opacity duration-200"
          style={{
            background: `radial-gradient(circle at ${50 + Math.cos(edgeFlash.angle) * 48}% ${
              50 + Math.sin(edgeFlash.angle) * 48
            }%, ${edgeFlash.color}38 0%, transparent 42%)`,
          }}
        />
      )}

      {waveBanner && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-30 -translate-x-1/2 rounded-full border border-emerald-400/60 bg-slate-950/90 px-5 py-1.5 text-xs font-extrabold tracking-widest text-emerald-300 shadow-lg shadow-emerald-500/20">
          {waveBanner}
        </div>
      )}

      <header className="relative z-30 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/85 px-4 py-2 backdrop-blur-md">
        <div className="flex flex-wrap gap-5 text-xs">
          <div>
            <div className="text-[10px] uppercase text-slate-400">
              {hud.label}
            </div>
            <div className="text-sm font-extrabold text-cyan-400">
              {hud.score.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-slate-400">Streak</div>
            <div className="text-sm font-extrabold text-amber-400">
              {hud.streak} ({hud.mult}x)
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-slate-400">
              Wave / Mode
            </div>
            <div className="text-sm font-extrabold">{waveLabel}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-slate-400">
              Boundaries
            </div>
            <div
              className={`text-sm font-extrabold ${
                coreCritical ? "text-rose-400" : "text-emerald-400"
              }`}
            >
              {hud.hp}%
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-slate-400">Pulse</div>
            <div className="text-sm font-extrabold text-violet-300">
              {hud.pulse}%
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={triggerCoreRebuild}
            disabled={hud.pulse < 100 || hud.hp >= 100}
            className="rounded-lg border border-emerald-500/50 bg-slate-800 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-slate-700 disabled:opacity-45"
          >
            Rebuild (R)
          </button>
          <button
            type="button"
            onClick={handleToggleScorecard}
            className="rounded-lg border border-cyan-500/40 bg-slate-800 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-slate-700"
          >
            Scorecard
          </button>
          <button
            type="button"
            onClick={handleTogglePause}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold hover:bg-slate-700"
          >
            {screen === "paused" ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold hover:bg-slate-700"
          >
            {isFullscreen ? "Exit Full" : "Full Screen"}
          </button>
          <button
            type="button"
            onClick={handleToggleAlerts}
            className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${
              alertsEnabled
                ? "border-emerald-500 text-emerald-300"
                : "border-slate-700 bg-slate-800"
            }`}
          >
            {alertsEnabled ? "Alerts: ON" : "Alerts: OFF"}
          </button>
          <button
            type="button"
            onClick={() => setSfxEnabled((p) => !p)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold hover:bg-slate-700"
          >
            {sfxEnabled ? "SFX: ON" : "SFX: OFF"}
          </button>
        </div>
      </header>

      <section className="relative flex-1 overflow-hidden">
        {toastMsg && (
          <div className="pointer-events-none fixed left-1/2 top-16 z-30 -translate-x-1/2 rounded-full border border-cyan-400/50 bg-slate-900/95 px-4 py-1.5 text-xs font-bold text-cyan-100 shadow-lg">
            {toastMsg}
          </div>
        )}

        <canvas
          ref={canvasRef}
          onPointerMove={(e) => {
            const s = stateRef.current;
            if (!s.running || s.paused) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const cx = rect.width * 0.5;
            const cy = rect.height * 0.5;
            const idx =
              s.playersCount === 1 ? 0 : e.clientX - rect.left < cx ? 0 : 1;
            const sh = s.shields[idx];
            if (sh)
              sh.targetAngle = Math.atan2(
                e.clientY - rect.top - cy,
                e.clientX - rect.left - cx,
              );
          }}
          onPointerDown={(e) => {
            const s = stateRef.current;
            if (!s.running || s.paused) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const cx = rect.width * 0.5;
            const cy = rect.height * 0.5;
            const idx =
              s.playersCount === 1 ? 0 : e.clientX - rect.left < cx ? 0 : 1;
            const sh = s.shields[idx];
            if (sh)
              sh.targetAngle = Math.atan2(
                e.clientY - rect.top - cy,
                e.clientX - rect.left - cx,
              );
            triggerPulse(idx);
          }}
          className="h-full w-full touch-none"
        />

        {(hud.wide > 0 || hud.freeze > 0 || hud.rush > 0) && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 gap-2">
            {hud.wide > 0 && (
              <span className="rounded-full border border-emerald-400/50 bg-slate-900/90 px-3 py-1 text-[11px] font-bold">
                WIDE ARC {hud.wide.toFixed(1)}s
              </span>
            )}
            {hud.freeze > 0 && (
              <span className="rounded-full border border-sky-400/50 bg-slate-900/90 px-3 py-1 text-[11px] font-bold">
                FREEZE {hud.freeze.toFixed(1)}s
              </span>
            )}
            {hud.rush > 0 && (
              <span className="rounded-full border border-amber-400/50 bg-slate-900/90 px-3 py-1 text-[11px] font-bold">
                DEADLINE RUSH {hud.rush.toFixed(1)}s
              </span>
            )}
          </div>
        )}

        {screen === "playing" && selectedPlayers === 2 && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-between md:hidden">
            <div className="pointer-events-auto flex gap-1.5">
              <button
                type="button"
                onPointerDown={() => {
                  stateRef.current.keys.a = true;
                }}
                onPointerUp={() => {
                  stateRef.current.keys.a = false;
                }}
                className="h-11 w-11 rounded-xl border border-cyan-400/60 bg-slate-900/85 font-extrabold text-cyan-300"
              >
                ◀
              </button>
              <button
                type="button"
                onPointerDown={() => {
                  stateRef.current.keys.d = true;
                }}
                onPointerUp={() => {
                  stateRef.current.keys.d = false;
                }}
                className="h-11 w-11 rounded-xl border border-cyan-400/60 bg-slate-900/85 font-extrabold text-cyan-300"
              >
                ▶
              </button>
              <button
                type="button"
                onPointerDown={() => triggerPulse(0)}
                className="h-11 w-11 rounded-xl border border-cyan-400/60 bg-slate-900/85 font-extrabold text-cyan-300"
              >
                ⚡
              </button>
            </div>
            <div className="pointer-events-auto flex gap-1.5">
              <button
                type="button"
                onPointerDown={() => {
                  stateRef.current.keys.left = true;
                }}
                onPointerUp={() => {
                  stateRef.current.keys.left = false;
                }}
                className="h-11 w-11 rounded-xl border border-violet-400/60 bg-slate-900/85 font-extrabold text-violet-300"
              >
                ◀
              </button>
              <button
                type="button"
                onPointerDown={() => {
                  stateRef.current.keys.right = true;
                }}
                onPointerUp={() => {
                  stateRef.current.keys.right = false;
                }}
                className="h-11 w-11 rounded-xl border border-violet-400/60 bg-slate-900/85 font-extrabold text-violet-300"
              >
                ▶
              </button>
              <button
                type="button"
                onPointerDown={() => triggerPulse(1)}
                className="h-11 w-11 rounded-xl border border-violet-400/60 bg-slate-900/85 font-extrabold text-violet-300"
              >
                ⚡
              </button>
            </div>
          </div>
        )}

        {/* Landing Page */}
        {screen === "landing" && (
          <div
            key={`landing-${sceneKey}`}
            className="motion-scene absolute inset-0 z-20 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md"
          >
            <div className="w-full max-w-3xl rounded-3xl border border-slate-700/80 bg-slate-900/95 p-7 text-center shadow-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
                Banao.pk · 360° Client Chaos Arcade
              </div>
              <h1 className="mt-3 text-4xl font-black tracking-tight sm:text-5xl">
                Scope{" "}
                <span className="bg-gradient-to-r from-cyan-400 via-sky-300 to-violet-400 bg-clip-text text-transparent">
                  Dodger
                </span>
              </h1>
              <p className="mx-auto mt-2.5 max-w-xl text-sm text-slate-300">
                Deflect 360° scope creep, survive multi-hit heavy rebuilds,
                trigger shockwaves, and rebuild your core boundaries before
                deadlines collapse.
              </p>

              <div className="mt-6 grid gap-3 text-left sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
                  <div className="text-xs font-extrabold text-cyan-300">
                    360° Shields & 2P
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Pointer aim, A/D or Arrows, plus split-screen dual-player
                    co-op.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
                  <div className="text-xs font-extrabold text-emerald-300">
                    Core Rebuild (R)
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Heavy blocks heal +8%, streak milestones heal +12%, and R
                    restores +25%.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
                  <div className="text-xs font-extrabold text-amber-300">
                    Power-Ups & Rush
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Grab Wide Shield, Scope Freeze, and Boundary heals across
                    escalating waves.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => transitionTo("menu")}
                  className="rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-7 py-3 text-sm font-extrabold text-white shadow-lg shadow-cyan-500/25 transition hover:brightness-110"
                >
                  Enter Lobby
                </button>
                <button
                  type="button"
                  onClick={resetGame}
                  className="rounded-xl border border-slate-600 bg-slate-800 px-5 py-3 text-sm font-bold text-slate-100 transition hover:bg-slate-700"
                >
                  Quick Launch
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {screen === "paused" && !scorecardOpen && (
          <div
            key={`paused-${sceneKey}`}
            className="motion-scene absolute inset-0 z-20 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm"
          >
            <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center">
              <span className="inline-block rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-[11px] font-bold uppercase text-cyan-300">
                Paused
              </span>
              <h2 className="mt-2 text-2xl font-extrabold">Run Paused</h2>
              <p className="mt-1 text-xs text-slate-400">
                Saans lo aur apne boundaries dobara set karo.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-xs font-extrabold text-white"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={resetGame}
                  className="rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-bold ring-1 ring-slate-600"
                >
                  Restart
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stateRef.current.running = false;
                    stateRef.current.paused = false;
                    transitionTo("menu");
                  }}
                  className="rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-bold ring-1 ring-slate-600"
                >
                  Change Player / Mode
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Setup Menu Overlay */}
        {screen === "menu" && (
          <div
            key={`menu-${sceneKey}`}
            className="motion-scene absolute inset-0 z-20 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center">
              <span className="inline-block rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-[11px] font-bold uppercase text-cyan-300">
                360° Client Chaos Arcade
              </span>
              <h2 className="mt-2 text-2xl font-extrabold">Run Lobby</h2>
              <p className="mt-1 text-xs text-slate-400">
                Apna naam likho, mode chuno, aur center core ko 360° client
                chaos se bachao.
              </p>

              {records[getTeamKey()] && (
                <div className="mt-2.5 inline-block rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-300">
                  {getTeamKey()} — Last:{" "}
                  {records[getTeamKey()].last.toLocaleString()} · Best:{" "}
                  {records[getTeamKey()].best.toLocaleString()}
                </div>
              )}

              <div
                className={`mt-4 grid gap-2.5 text-left ${
                  selectedPlayers === 2 ? "sm:grid-cols-2" : "grid-cols-1"
                }`}
              >
                <input
                  value={p1Name}
                  onChange={(e) => setP1Name(e.target.value)}
                  maxLength={18}
                  placeholder="Player 1 Name (e.g. Ali)"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
                {selectedPlayers === 2 && (
                  <input
                    value={p2Name}
                    onChange={(e) => setP2Name(e.target.value)}
                    maxLength={18}
                    placeholder="Player 2 Name (e.g. Sara)"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                  />
                )}
              </div>

              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-left">
                  <div className="mb-1.5 text-[10px] font-bold uppercase text-slate-400">
                    Difficulty
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["easy", "medium", "hard"] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setSelectedDiff(d)}
                        className={`rounded-lg py-1.5 text-xs font-bold capitalize ${
                          selectedDiff === d
                            ? "border border-cyan-400 bg-cyan-500/20 text-white"
                            : "bg-slate-900 text-slate-300"
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-left">
                  <div className="mb-1.5 text-[10px] font-bold uppercase text-slate-400">
                    Players
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([1, 2] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setSelectedPlayers(n)}
                        className={`rounded-lg py-1.5 text-xs font-bold ${
                          selectedPlayers === n
                            ? "border border-cyan-400 bg-cyan-500/20 text-white"
                            : "bg-slate-900 text-slate-300"
                        }`}
                      >
                        {n === 1 ? "1P Solo" : "2P Dual"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-left">
                <div className="mb-1.5 text-[10px] font-bold uppercase text-slate-400">
                  Top 5 Local Leaderboard
                </div>
                {leaderboard.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    No runs recorded yet. Be #1!
                  </div>
                ) : (
                  <div className="space-y-1 text-xs">
                    {leaderboard.map((entry, idx) => (
                      <div
                        key={`${entry.name}-${entry.score}-${idx}`}
                        className="flex items-center justify-between rounded-lg bg-slate-900/90 px-3 py-1.5"
                      >
                        <span>
                          <strong className="text-cyan-300">#{idx + 1}</strong>{" "}
                          {entry.name}
                        </span>
                        <span className="text-slate-400">
                          {entry.score.toLocaleString()} · W{entry.wave} ·{" "}
                          {entry.mode}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => transitionTo("landing")}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={resetGame}
                  className="flex-1 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 py-2.5 text-sm font-extrabold text-white"
                >
                  Launch Run
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-2 px-3 py-1 text-[11px] text-slate-400">
        <span>
          360° Spawns · Heavy [2x/3x] Cards · Power-Ups · Core Rebuild (R)
        </span>
        <span>
          1P: Pointer / A-D / Space | 2P: P1 (A/D/W) · P2 (Arrows) | P: Pause
        </span>
      </footer>

      <ScorecardModal
        isOpen={scorecardOpen}
        isMidRun={midRunScorecard}
        playerName={activeTeamKey}
        currentScore={hud.score}
        record={activeRecord}
        maxStreak={hud.maxStreak}
        waveLabel={waveLabel}
        topTrapText={topTrapText}
        leaderboard={leaderboard}
        shareText={shareText}
        onResumeMidRun={handleToggleScorecard}
        onPlayAgain={resetGame}
        onChangePlayer={() => {
          stateRef.current.running = false;
          stateRef.current.paused = false;
          setScorecardOpen(false);
          setMidRunScorecard(false);
          transitionTo("menu");
        }}
      />
    </main>
  );
}
