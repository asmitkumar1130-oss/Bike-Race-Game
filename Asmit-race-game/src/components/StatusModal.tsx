import React from 'react';
import { formatRaceTime } from './TitleOverlay';
import type { RaceSnapshot } from '../game/types';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({ onResume, onRestart, onTitle }) => (
  <div
    className="fixed inset-0 z-30 flex items-center justify-center bg-[#120b07]/70 p-4"
    role="dialog"
    aria-modal="true"
    aria-label="Race Paused"
  >
    <div className="hud-panel flex w-full max-w-sm flex-col gap-5 rounded-lg p-7">
      <div className="text-center">
        <h2 className="font-display text-3xl font-bold italic tracking-wider text-[#fff7ea] uppercase">
          Paused
        </h2>
        <p className="mt-1 text-sm text-[#ffd69e]/75">Press Esc or P to resume</p>
      </div>

      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onResume}
          className="font-display cursor-pointer rounded-md bg-[#e85d1a] py-3 text-base font-bold tracking-wider text-white uppercase transition-colors hover:bg-[#f26a26]"
        >
          Resume Race
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="font-display cursor-pointer rounded-md border border-[#ffd69e]/30 bg-[#241812] py-2.5 text-sm font-semibold tracking-wider text-[#fff2dc] uppercase transition-colors hover:border-[#f59e0b]"
        >
          Restart
        </button>
        <button
          type="button"
          onClick={onTitle}
          className="font-display cursor-pointer rounded-md py-2 text-sm font-semibold tracking-wider text-[#ffd69e]/80 uppercase transition-colors hover:text-white"
        >
          Back to Title
        </button>
      </div>
    </div>
  </div>
);

interface ResultsModalProps {
  snapshot: RaceSnapshot;
  onRaceAgain: () => void;
  onTitle: () => void;
}

export const ResultsModal: React.FC<ResultsModalProps> = ({
  snapshot,
  onRaceAgain,
  onTitle,
}) => {
  const won = snapshot.rank === 1;
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#120b07]/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Race Results"
    >
      <div className="hud-panel flex w-full max-w-lg flex-col gap-5 rounded-lg p-6 sm:p-7">
        <div className="flex items-baseline justify-between border-b border-[#ffd69e]/20 pb-3">
          <div>
            <div className="font-display text-xs font-semibold tracking-[0.18em] text-[#f59e0b] uppercase">
              {won ? 'Stage Victory' : 'Race Complete'}
            </div>
            <h2 className="font-display text-4xl font-bold italic tracking-wide text-[#fff7ea] uppercase">
              {snapshot.rank}
              {snapshot.rank === 1
                ? 'st'
                : snapshot.rank === 2
                  ? 'nd'
                  : snapshot.rank === 3
                    ? 'rd'
                    : 'th'}{' '}
              Place
            </h2>
          </div>
          {snapshot.isNewRecord && (
            <span className="font-display text-xs font-bold tracking-wider text-[#38bdf8] uppercase">
              New Best Time
            </span>
          )}
        </div>

        {/* 3 key mastery stat tiles */}
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded bg-[#100a06]/80 px-2 py-2.5">
            <div className="font-display text-[11px] tracking-wider text-[#ffd69e]/70 uppercase">
              Total Time
            </div>
            <div className="font-display mt-0.5 text-xl font-bold text-[#fff7ea] tabular-nums">
              {formatRaceTime(snapshot.raceTime)}
            </div>
          </div>
          <div className="rounded bg-[#100a06]/80 px-2 py-2.5">
            <div className="font-display text-[11px] tracking-wider text-[#ffd69e]/70 uppercase">
              Top Speed
            </div>
            <div className="font-display mt-0.5 text-xl font-bold text-[#fff7ea] tabular-nums">
              {snapshot.topSpeedKmh} <span className="text-xs font-normal text-[#ffd69e]/65">km/h</span>
            </div>
          </div>
          <div className="rounded bg-[#100a06]/80 px-2 py-2.5">
            <div className="font-display text-[11px] tracking-wider text-[#ffd69e]/70 uppercase">
              Boosts
            </div>
            <div className="font-display mt-0.5 text-xl font-bold text-[#fff7ea] tabular-nums">
              {snapshot.boostsUsed}
            </div>
          </div>
        </div>

        {/* Standings table */}
        <div className="flex flex-col gap-1">
          {snapshot.standings.map((row) => (
            <div
              key={row.id}
              className={`flex items-center justify-between rounded px-3 py-1.5 text-sm ${
                row.isPlayer ? 'bg-[#e85d1a]/25 text-[#fff7ea] font-semibold' : 'text-[#f2dfc4]/90'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className="font-display w-5 font-bold tabular-nums text-[#f59e0b]">
                  {row.rank}
                </span>
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: row.color }}
                  aria-hidden="true"
                />
                <span>{row.name}</span>
              </div>
              <span className="font-display text-xs tabular-nums text-[#ffd69e]/85">
                {row.rank === 1
                  ? row.finished
                    ? formatRaceTime(row.finishTime)
                    : 'Leader'
                  : `+${row.gapSeconds.toFixed(1)}s`}
              </span>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            data-start="true"
            onClick={onRaceAgain}
            className="font-display flex-1 cursor-pointer rounded-md bg-[#e85d1a] py-3 text-base font-bold tracking-wider text-white uppercase transition-colors hover:bg-[#f26a26]"
          >
            Race Again
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="font-display cursor-pointer rounded-md border border-[#ffd69e]/30 bg-[#241812] px-5 py-3 text-sm font-semibold tracking-wider text-[#fff2dc] uppercase transition-colors hover:border-[#f59e0b]"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
};
