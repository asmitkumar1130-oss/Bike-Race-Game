/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { RaceHud } from './components/RaceHud';
import { PauseModal, ResultsModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { DesertRaceScene } from './game/DesertRaceScene';
import type { HudState } from './game/types';

const INITIAL_HUD: HudState = {
  phase: 'title',
  countdown: 0,
  countdownLabel: '',
  speedKmh: 0,
  gear: 1,
  rpmRatio: 0.14,
  nitro: 70,
  boosting: false,
  offRoad: false,
  wrongWay: false,
  rank: 4,
  totalRacers: 6,
  lap: 1,
  totalLaps: 2,
  raceTime: 0,
  bestRaceTime: null,
  bannerText: '',
  bannerKey: 0,
  cameraMode: 'chase',
  muted: false,
  selectedLaps: 2,
  playerNormPos: { x: 0.2, z: 0.5, yaw: Math.PI },
  rivalNormPos: [],
  snapshot: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<DesertRaceScene | null>(null);
  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [minimapPoints, setMinimapPoints] = useState<Array<{ x: number; z: number }>>([]);

  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    const controller = new DesertRaceScene(mountEl, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onPhaseChange: (phase) => {
        document.body.dataset.state = phase;
      },
    });
    sceneRef.current = controller;
    setMinimapPoints(controller.getTrackMinimapPoints());

    return () => {
      controller.dispose();
      sceneRef.current = null;
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#1f140d]">
      {/* Isolated WebGL canvas mount so React HUD updates never tear down the 3D scene */}
      <div
        ref={mountRef}
        data-testid="race-canvas-container"
        className="absolute inset-0 h-full w-full"
      />

      {hud.phase === 'title' && (
        <TitleOverlay
          selectedLaps={hud.selectedLaps}
          bestRaceTime={hud.bestRaceTime}
          onSelectLaps={(laps) => sceneRef.current?.setSelectedLaps(laps)}
          onStart={() => sceneRef.current?.startRace(false)}
        />
      )}

      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <RaceHud
          hud={hud}
          minimapPoints={minimapPoints}
          onToggleMute={() => sceneRef.current?.toggleMute()}
          onToggleCamera={() => sceneRef.current?.toggleCamera()}
          onRestart={() => sceneRef.current?.startRace(false)}
          onTogglePause={() => sceneRef.current?.togglePause()}
          onTouchControl={(ctrl, active) => sceneRef.current?.setTouchControl(ctrl, active)}
          onTouchSteer={(val) => sceneRef.current?.setTouchSteer(val)}
        />
      )}

      {hud.phase === 'paused' && (
        <PauseModal
          onResume={() => sceneRef.current?.togglePause()}
          onRestart={() => sceneRef.current?.startRace(false)}
          onTitle={() => sceneRef.current?.returnToTitle()}
        />
      )}

      {hud.phase === 'gameover' && hud.snapshot && (
        <ResultsModal
          snapshot={hud.snapshot}
          onRaceAgain={() => sceneRef.current?.startRace(false)}
          onTitle={() => sceneRef.current?.returnToTitle()}
        />
      )}
    </main>
  );
}
