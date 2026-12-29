import React from 'react';

interface TitleOverlayProps {
  selectedLaps: number;
  bestRaceTime: number | null;
  onSelectLaps: (laps: number) => void;
  onStart: () => void;
}

export function formatRaceTime(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  selectedLaps,
  bestRaceTime,
  onSelectLaps,
  onStart,
}) => {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 md:p-7">
      {/* Upper-left calm sky negative space lockup */}
      <div className="pointer-events-auto flex max-w-md flex-col items-start">
        <svg
          viewBox="0 0 460 128"
          className="w-[230px] sm:w-[275px] md:w-[300px] drop-shadow-[0_6px_18px_rgba(24,10,4,0.45)]"
          role="img"
          aria-label="Solar Drift"
        >
          {/* Desert sunburst emblem */}
          <g transform="translate(8, 14)">
            <circle cx="44" cy="48" r="34" fill="#f59e0b" />
            <path d="M10 56 H78 V62 H10 Z" fill="#2a160c" opacity="0.28" />
            <path d="M14 66 H74 V71 H14 Z" fill="#2a160c" opacity="0.4" />
            <path
              d="M2 74 L30 46 L48 63 L66 40 L88 74 Z"
              fill="#21120a"
              stroke="#fff4e0"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </g>
          {/* Angular rally display wordmark */}
          <text
            x="110"
            y="66"
            fill="#fff7ea"
            stroke="#1f1108"
            strokeWidth="7"
            paintOrder="stroke fill"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontStyle="italic"
            fontSize="60"
            letterSpacing="2"
          >
            SOLAR
          </text>
          <text
            x="112"
            y="112"
            fill="#f59e0b"
            stroke="#1f1108"
            strokeWidth="6"
            paintOrder="stroke fill"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontStyle="italic"
            fontSize="48"
            letterSpacing="5"
          >
            DRIFT
          </text>
        </svg>

        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="font-display cursor-pointer whitespace-nowrap rounded-md bg-[#e85d1a] px-7 py-2.5 text-base font-bold tracking-wider text-[#fff9f0] uppercase shadow-[0_5px_0_#9a3412,0_12px_24px_rgba(20,8,2,0.5)] transition-transform duration-150 hover:bg-[#f26a26] active:translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd166]"
          >
            Start Race
          </button>

          <div
            className="flex items-center rounded-md border border-[#ffd69e]/30 bg-[#1a100a]/80 p-1"
            role="group"
            aria-label="Race distance"
          >
            {[1, 2, 3].map((laps) => {
              const active = selectedLaps === laps;
              return (
                <button
                  key={laps}
                  type="button"
                  onClick={() => onSelectLaps(laps)}
                  className={`font-display cursor-pointer whitespace-nowrap rounded px-3 py-1.5 text-sm font-semibold transition-colors ${
                    active
                      ? 'bg-[#f59e0b] text-[#1a100a]'
                      : 'text-[#fce8ce] hover:text-white'
                  }`}
                >
                  {laps} {laps === 1 ? 'Lap' : 'Laps'}
                </button>
              );
            })}
          </div>
        </div>

        {bestRaceTime !== null && (
          <div className="mt-3 text-sm font-medium text-[#fff2dc] hud-text-stroke tabular-nums">
            Best Run · {formatRaceTime(bestRaceTime)}
          </div>
        )}
      </div>

      {/* Single flat borderless control hint in bottom safe margin */}
      <div className="flex justify-center">
        <p className="font-display text-xs tracking-[0.14em] text-[#fff3de] uppercase hud-text-stroke sm:text-sm">
          WASD / Arrows Drive · Space Boost · C Camera · M Audio · Esc Pause
        </p>
      </div>
    </div>
  );
};
