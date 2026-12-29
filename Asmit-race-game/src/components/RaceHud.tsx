import React from 'react';
import { formatRaceTime } from './TitleOverlay';
import type { HudState } from '../game/types';

interface RaceHudProps {
  hud: HudState;
  minimapPoints: Array<{ x: number; z: number }>;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onRestart: () => void;
  onTogglePause: () => void;
  onTouchControl: (control: 'throttle' | 'brake' | 'boost', active: boolean) => void;
  onTouchSteer: (value: number) => void;
}

function ordinalSuffix(rank: number): string {
  if (rank === 1) return 'ST';
  if (rank === 2) return 'ND';
  if (rank === 3) return 'RD';
  return 'TH';
}

export const RaceHud: React.FC<RaceHudProps> = ({
  hud,
  minimapPoints,
  onToggleMute,
  onToggleCamera,
  onRestart,
  onTogglePause,
  onTouchControl,
  onTouchSteer,
}) => {
  const pathD = minimapPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${(p.x * 96 + 12).toFixed(1)},${(p.z * 96 + 12).toFixed(1)}`)
    .join(' ') + ' Z';

  const startPt = minimapPoints[0] ?? { x: 0.5, z: 0.5 };
  const px = hud.playerNormPos.x * 96 + 12;
  const pz = hud.playerNormPos.z * 96 + 12;
  const arrowDeg = (hud.playerNormPos.yaw * 180) / Math.PI;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Perimeter Row */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Position, Lap, Timer */}
        <div className="flex items-end gap-5 rounded-md hud-panel px-4 py-2.5">
          <div>
            <div className="font-display text-[11px] font-semibold tracking-[0.16em] text-[#ffd69e]/80 uppercase">
              Pos
            </div>
            <div className="font-display flex items-baseline leading-none tabular-nums">
              <span className="text-4xl font-bold text-[#fff7ea]">{hud.rank}</span>
              <span className="ml-0.5 text-sm font-bold text-[#f59e0b]">
                {ordinalSuffix(hud.rank)}
              </span>
              <span className="ml-1 text-sm font-medium text-[#ffd69e]/65">
                /{hud.totalRacers}
              </span>
            </div>
          </div>

          <div className="h-9 w-px bg-[#ffd69e]/20" aria-hidden="true" />

          <div>
            <div className="font-display text-[11px] font-semibold tracking-[0.16em] text-[#ffd69e]/80 uppercase">
              Lap
            </div>
            <div className="font-display text-2xl leading-none font-bold text-[#fff7ea] tabular-nums">
              {hud.lap}
              <span className="text-sm font-medium text-[#ffd69e]/65">/{hud.totalLaps}</span>
            </div>
          </div>

          <div className="hidden h-9 w-px bg-[#ffd69e]/20 sm:block" aria-hidden="true" />

          <div className="hidden sm:block">
            <div className="font-display text-[11px] font-semibold tracking-[0.16em] text-[#ffd69e]/80 uppercase">
              Time
            </div>
            <div className="font-display text-2xl leading-none font-bold text-[#fff7ea] tabular-nums">
              {formatRaceTime(hud.raceTime)}
            </div>
          </div>
        </div>

        {/* Top-Right: Compact Square SVG Utility Buttons */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
            title={hud.muted ? 'Unmute [M]' : 'Mute [M]'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="hud-panel flex h-10 w-10 cursor-pointer items-center justify-center rounded-md text-[#fff2dc] transition-colors hover:border-[#f59e0b]/70 hover:text-[#f59e0b]"
          >
            {hud.muted ? (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <path d="M23 9l-6 6M17 9l6 6" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <path d="M15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14" />
              </svg>
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Switch camera view (C)"
            title={`Camera: ${hud.cameraMode === 'chase' ? 'Chase' : 'Low'} [C]`}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCamera();
            }}
            className="hud-panel flex h-10 w-10 cursor-pointer items-center justify-center rounded-md text-[#fff2dc] transition-colors hover:border-[#f59e0b]/70 hover:text-[#f59e0b]"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Restart race (R)"
            title="Restart [R]"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="hud-panel flex h-10 w-10 cursor-pointer items-center justify-center rounded-md text-[#fff2dc] transition-colors hover:border-[#f59e0b]/70 hover:text-[#f59e0b]"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause race (Esc)"
            title="Pause [Esc]"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className="hud-panel flex h-10 w-10 cursor-pointer items-center justify-center rounded-md text-[#fff2dc] transition-colors hover:border-[#f59e0b]/70 hover:text-[#f59e0b]"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          </button>
        </div>
      </div>

      {/* Transient Center Countdown / Event Alerts */}
      <div className="pointer-events-none flex flex-col items-center justify-center gap-2">
        {hud.countdownLabel && (
          <div className="font-display text-7xl font-bold italic tracking-wider text-[#ffd166] hud-text-stroke sm:text-8xl">
            {hud.countdownLabel}
          </div>
        )}
        {!hud.countdownLabel && hud.wrongWay && (
          <div className="font-display rounded-md bg-[#b91c1c]/90 px-4 py-1.5 text-xl font-bold tracking-widest text-white uppercase shadow-lg">
            Wrong Way
          </div>
        )}
        {!hud.countdownLabel && !hud.wrongWay && hud.bannerText && (
          <div
            key={hud.bannerKey}
            className="font-display text-3xl font-bold italic tracking-widest text-[#fff3d6] uppercase hud-text-stroke sm:text-4xl"
          >
            {hud.bannerText}
          </div>
        )}
      </div>

      {/* Bottom Perimeter Row */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: Minimal SVG Desert Circuit Minimap */}
        <div className="hidden hud-panel rounded-md p-2 sm:block">
          <svg viewBox="0 0 120 120" className="h-24 w-24" aria-label="Track minimap">
            <path
              d={pathD}
              fill="none"
              stroke="rgba(255, 214, 158, 0.25)"
              strokeWidth="7"
              strokeLinejoin="round"
            />
            <path
              d={pathD}
              fill="none"
              stroke="#d99e62"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <circle
              cx={startPt.x * 96 + 12}
              cy={startPt.z * 96 + 12}
              r="3"
              fill="#fff7ea"
            />
            {hud.rivalNormPos.map((r, i) => (
              <circle
                key={i}
                cx={r.x * 96 + 12}
                cy={r.z * 96 + 12}
                r="3.2"
                fill={r.color}
                stroke="#140c07"
                strokeWidth="1"
              />
            ))}
            <g transform={`translate(${px.toFixed(1)}, ${pz.toFixed(1)}) rotate(${(-arrowDeg + 180).toFixed(0)})`}>
              <polygon points="0,-5.5 4.2,4.5 0,2 -4.2,4.5" fill="#ffd166" stroke="#140c07" strokeWidth="1" />
            </g>
          </svg>
        </div>

        {/* Mobile Touch Controls (shown only on narrow viewports) */}
        <div className="pointer-events-auto flex items-center gap-2 sm:hidden">
          <button
            type="button"
            aria-label="Steer left"
            onPointerDown={() => onTouchSteer(-1)}
            onPointerUp={() => onTouchSteer(0)}
            onPointerCancel={() => onTouchSteer(0)}
            onPointerLeave={() => onTouchSteer(0)}
            className="hud-panel flex h-12 w-12 items-center justify-center rounded-md text-xl font-bold text-[#fff2dc] active:bg-[#f59e0b]/40"
          >
            ◀
          </button>
          <button
            type="button"
            aria-label="Steer right"
            onPointerDown={() => onTouchSteer(1)}
            onPointerUp={() => onTouchSteer(0)}
            onPointerCancel={() => onTouchSteer(0)}
            onPointerLeave={() => onTouchSteer(0)}
            className="hud-panel flex h-12 w-12 items-center justify-center rounded-md text-xl font-bold text-[#fff2dc] active:bg-[#f59e0b]/40"
          >
            ▶
          </button>
        </div>

        {/* Bottom-Right: Speedometer, Gear, RPM & Nitro Tank */}
        <div className="flex flex-col items-end gap-2">
          <div className="hud-panel flex flex-col gap-2 rounded-md px-4 py-2.5 min-w-[172px] sm:min-w-[210px]">
            <div className="flex items-end justify-between gap-3">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-4xl leading-none font-bold text-[#fff7ea] tabular-nums sm:text-5xl">
                  {hud.speedKmh}
                </span>
                <span className="font-display text-xs font-semibold tracking-wider text-[#ffd69e]/75 uppercase">
                  km/h
                </span>
              </div>
              <div className="flex flex-col items-end">
                <span className="font-display text-[10px] font-semibold tracking-widest text-[#ffd69e]/70 uppercase">
                  Gear
                </span>
                <span className="font-display text-2xl leading-none font-bold text-[#f59e0b] tabular-nums">
                  {hud.gear}
                </span>
              </div>
            </div>

            {/* RPM bar */}
            <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[#ffffff]/12">
              <div
                className="h-full transition-transform duration-75 origin-left"
                style={{
                  transform: `scaleX(${Math.max(0.05, hud.rpmRatio)})`,
                  backgroundColor: hud.rpmRatio > 0.86 ? '#ef4444' : '#f59e0b',
                }}
              />
            </div>

            {/* Nitro boost bar */}
            <div className="flex items-center gap-2">
              <span className="font-display text-[11px] font-semibold tracking-wider text-[#7dd3fc] uppercase">
                Nitro
              </span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-sm bg-[#0c2333]">
                <div
                  className="h-full transition-transform duration-75 origin-left"
                  style={{
                    transform: `scaleX(${Math.max(0, hud.nitro / 100)})`,
                    backgroundColor: hud.boosting ? '#fef08a' : '#0ea5e9',
                  }}
                />
              </div>
              <span className="font-display text-[11px] font-semibold text-[#ffd69e]/75 tabular-nums">
                {hud.nitro}
              </span>
            </div>
          </div>

          {/* Mobile Gas / Boost buttons */}
          <div className="pointer-events-auto flex items-center gap-2 sm:hidden">
            <button
              type="button"
              aria-label="Nitro boost"
              onPointerDown={() => onTouchControl('boost', true)}
              onPointerUp={() => onTouchControl('boost', false)}
              onPointerCancel={() => onTouchControl('boost', false)}
              onPointerLeave={() => onTouchControl('boost', false)}
              className="font-display rounded-md bg-[#0284c7]/90 px-4 py-3 text-xs font-bold tracking-wider text-white uppercase"
            >
              Nitro
            </button>
            <button
              type="button"
              aria-label="Throttle"
              onPointerDown={() => onTouchControl('throttle', true)}
              onPointerUp={() => onTouchControl('throttle', false)}
              onPointerCancel={() => onTouchControl('throttle', false)}
              onPointerLeave={() => onTouchControl('throttle', false)}
              className="font-display rounded-md bg-[#e85d1a]/95 px-5 py-3 text-xs font-bold tracking-wider text-white uppercase"
            >
              Gas
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
