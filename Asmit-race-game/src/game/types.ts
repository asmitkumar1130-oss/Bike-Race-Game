export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type CameraMode = 'chase' | 'low';

export type AIPolicy = 'apex' | 'sprinter' | 'blocker';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackSample {
  /** Arc length distance from start line in meters */
  s: number;
  /** World-space position of track centerline */
  x: number;
  y: number;
  z: number;
  /** Unit forward tangent (horizontal XZ + pitch Y) */
  tx: number;
  ty: number;
  tz: number;
  /** Unit right vector on XZ plane */
  rx: number;
  rz: number;
  /** Signed horizontal curvature (rad/m), positive turns right */
  curvature: number;
  /** Inward road superelevation/banking angle in radians */
  bank: number;
  /** Unit surface normal perpendicular to tangent and banked right vector */
  nx: number;
  ny: number;
  nz: number;
  /** Heading yaw in radians (atan2(tx, tz)) */
  yaw: number;
}

export interface BoostPad {
  id: number;
  s: number;
  lateral: number; // offset from centerline (m)
  length: number;
  width: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface JumpRamp {
  id: number;
  s: number;
  lateral: number;
  length: number;
  width: number;
  height: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface NitroCanister {
  id: number;
  s: number;
  lateral: number;
  x: number;
  y: number;
  z: number;
  respawnTimer: number; // 0 = available
}

export interface TrackHazard {
  id: number;
  s: number;
  lateral: number;
  radius: number;
  x: number;
  y: number;
  z: number;
  kind: 'boulder' | 'barrel';
}

export interface TrackArch {
  s: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  span: number;
  height: number;
}

export interface TrackData {
  samples: TrackSample[];
  length: number;
  halfWidth: number;
  barrierHalfWidth: number;
  boostPads: BoostPad[];
  ramps: JumpRamp[];
  canisters: NitroCanister[];
  hazards: TrackHazard[];
  arches: TrackArch[];
}

export interface BikeState {
  id: string;
  name: string;
  color: string;
  accentColor: string;
  isPlayer: boolean;
  aiPolicy: AIPolicy;
  aiPreferredOffset: number;
  aiSkill: number;
  aiBoostCooldown: number;

  // World transform
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number; // lean angle (rad)
  pitch: number; // wheelie / jump pitch (rad)
  vy: number; // vertical speed (m/s)
  grounded: boolean;
  airTime: number;

  // Track coordinates
  s: number;
  lateral: number;
  sampleIndex: number;
  headingDelta: number; // angle diff from track forward tangent
  wrongWay: boolean;

  // Kinematics
  speed: number; // forward speed (m/s)
  steerInput: number;
  nitro: number; // 0..100
  boosting: boolean;
  boostPadTimer: number; // remaining seconds of pad surge
  offRoad: boolean;
  wheelSpin: number;
  suspensionCompression: number; // 0..1 squash on landing
  hitFlash: number; // seconds left of hit flash

  // Race progress
  lap: number; // 1-indexed active lap
  maxSectorReached: number; // 0..3 anti-cheat sectors
  totalProgress: number; // (lap - 1) * trackLength + s
  finished: boolean;
  finishTime: number;
  bestLapTime: number;
  lapStartTime: number;
  topSpeedKmh: number;
  boostsUsed: number;
}

export interface InputState {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  /** Touch override steering in -1..1 */
  touchSteer: number;
}

export interface SimEvent {
  type:
    | 'impact'
    | 'bikeBump'
    | 'boostPad'
    | 'boostStart'
    | 'pickup'
    | 'jump'
    | 'land'
    | 'lap'
    | 'finish';
  intensity: number; // 0..1
  x: number;
  y: number;
  z: number;
  label?: string;
}

export interface StandingRow {
  id: string;
  name: string;
  color: string;
  isPlayer: boolean;
  rank: number;
  finished: boolean;
  finishTime: number;
  gapSeconds: number;
  progress: number;
}

export interface RaceSnapshot {
  rank: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  raceTime: number;
  bestRaceTime: number | null;
  topSpeedKmh: number;
  boostsUsed: number;
  standings: StandingRow[];
  isNewRecord: boolean;
}

export interface HudState {
  phase: GamePhase;
  countdown: number; // >0 during 3-2-1 countdown, 0 when racing
  countdownLabel: string; // "3", "2", "1", "GO!", ""
  speedKmh: number;
  gear: number;
  rpmRatio: number;
  nitro: number;
  boosting: boolean;
  offRoad: boolean;
  wrongWay: boolean;
  rank: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  raceTime: number;
  bestRaceTime: number | null;
  bannerText: string;
  bannerKey: number;
  cameraMode: CameraMode;
  muted: boolean;
  selectedLaps: number;
  playerNormPos: { x: number; z: number; yaw: number };
  rivalNormPos: Array<{ x: number; z: number; color: string }>;
  snapshot: RaceSnapshot | null;
}

export interface SimulationState {
  track: TrackData;
  bikes: BikeState[];
  totalLaps: number;
  raceTime: number;
  countdownTimer: number; // counts down from 3.0 to 0
  countdownStep: number; // last announced step (3,2,1,0)
  hitstopTimer: number; // brief 0.03-0.06s freeze on heavy hits
  cameraTrauma: number; // decaying 0..1 shake energy
  finishedSnapshot: RaceSnapshot | null;
  events: SimEvent[];
}
