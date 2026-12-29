import {
  projectToTrack,
  roadSurfaceHeightAt,
  sampleTrackAtS,
  signedArcDelta,
  wrapS,
} from './track';
import type {
  AIPolicy,
  BikeState,
  InputState,
  RaceSnapshot,
  SimEvent,
  SimulationState,
  StandingRow,
  TrackData,
} from './types';

export const MAX_SPEED_BASE = 54; // ~194 km/h cruising top speed
export const MAX_SPEED_BOOST = 70; // ~252 km/h nitro top speed
export const MAX_SPEED_PAD = 76; // ~274 km/h boost pad surge
export const OFFROAD_SPEED_FACTOR = 0.68;
export const GRAVITY = 28;
export const NITRO_DRAIN_PER_SEC = 28;
export const NITRO_REGEN_PER_SEC = 5.5;
export const BIKE_COLLISION_RADIUS = 1.15;

export interface RacerSpec {
  id: string;
  name: string;
  color: string;
  accentColor: string;
  isPlayer: boolean;
  aiPolicy: AIPolicy;
  aiPreferredOffset: number;
  aiSkill: number;
}

export const RACER_ROSTER: RacerSpec[] = [
  {
    id: 'player',
    name: 'YOU',
    color: '#e85d1a', // sunburnt rally orange
    accentColor: '#ffd166',
    isPlayer: true,
    aiPolicy: 'apex',
    aiPreferredOffset: 0,
    aiSkill: 1.0,
  },
  {
    id: 'rival-1',
    name: 'K. VANCE',
    color: '#1e6fd9', // cobalt blue
    accentColor: '#7dd3fc',
    isPlayer: false,
    aiPolicy: 'apex',
    aiPreferredOffset: -2.4,
    aiSkill: 0.96,
  },
  {
    id: 'rival-2',
    name: 'M. SATO',
    color: '#d9264a', // crimson red
    accentColor: '#fda4af',
    isPlayer: false,
    aiPolicy: 'sprinter',
    aiPreferredOffset: 2.6,
    aiSkill: 0.93,
  },
  {
    id: 'rival-3',
    name: 'J. ORTIZ',
    color: '#16a34a', // desert emerald
    accentColor: '#86efac',
    isPlayer: false,
    aiPolicy: 'blocker',
    aiPreferredOffset: 0.4,
    aiSkill: 0.89,
  },
  {
    id: 'rival-4',
    name: 'R. KOURY',
    color: '#cbd5e1', // brushed titanium
    accentColor: '#f59e0b',
    isPlayer: false,
    aiPolicy: 'sprinter',
    aiPreferredOffset: -3.6,
    aiSkill: 0.86,
  },
  {
    id: 'rival-5',
    name: 'T. NOOR',
    color: '#7c3aed', // canyon violet
    accentColor: '#e9d5ff',
    isPlayer: false,
    aiPolicy: 'apex',
    aiPreferredOffset: 3.4,
    aiSkill: 0.82,
  },
];

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export function createInitialSimulation(
  track: TrackData,
  totalLaps = 2,
  skipCountdown = false
): SimulationState {
  // Reset canisters
  for (const c of track.canisters) {
    c.respawnTimer = 0;
  }

  // Place bikes on a clean staggered 2-column grid right behind the start line
  const gridSlots: Array<{ sOffset: number; lat: number }> = [
    { sOffset: -14, lat: -2.6 }, // Player starts P6? Actually P4 gives immediate overtaking excitement!
    { sOffset: -4, lat: -2.6 },
    { sOffset: -4, lat: 2.6 },
    { sOffset: -9, lat: -2.6 },
    { sOffset: -9, lat: 2.6 },
    { sOffset: -14, lat: 2.6 },
  ];
  // Put player at middle-front grid slot (P3/P4 feeling) facing straight down the canyon arch!
  const playerSlot = { sOffset: -9, lat: 0 };
  const rivalSlots = [
    { sOffset: -3, lat: -3.0 },
    { sOffset: -3, lat: 3.0 },
    { sOffset: -6.5, lat: -4.2 },
    { sOffset: -6.5, lat: 4.2 },
    { sOffset: -12.5, lat: -2.8 },
  ];
  void gridSlots;

  let rivalIdx = 0;
  const bikes: BikeState[] = RACER_ROSTER.map((spec) => {
    const slot = spec.isPlayer ? playerSlot : rivalSlots[rivalIdx++];
    const startS = wrapS(slot.sOffset, track.length);
    const sample = sampleTrackAtS(track, startS);
    const x = sample.x + sample.rx * slot.lat;
    const z = sample.z + sample.rz * slot.lat;
    const proj = projectToTrack(track, x, z);

    return {
      id: spec.id,
      name: spec.name,
      color: spec.color,
      accentColor: spec.accentColor,
      isPlayer: spec.isPlayer,
      aiPolicy: spec.aiPolicy,
      aiPreferredOffset: spec.aiPreferredOffset,
      aiSkill: spec.aiSkill,
      aiBoostCooldown: 4 + rivalIdx * 1.4,

      x,
      y: sample.y,
      z,
      yaw: sample.yaw,
      roll: 0,
      pitch: 0,
      vy: 0,
      grounded: true,
      airTime: 0,

      s: startS,
      lateral: slot.lat,
      sampleIndex: proj.sampleIndex,
      headingDelta: 0,
      wrongWay: false,

      speed: 0,
      steerInput: 0,
      nitro: 70,
      boosting: false,
      boostPadTimer: 0,
      offRoad: false,
      wheelSpin: 0,
      suspensionCompression: 0,
      hitFlash: 0,

      lap: 1,
      maxSectorReached: 0,
      // Negative offset before crossing line keeps starting order accurate
      totalProgress: slot.sOffset,
      finished: false,
      finishTime: 0,
      bestLapTime: 0,
      lapStartTime: 0,
      topSpeedKmh: 0,
      boostsUsed: 0,
    };
  });

  return {
    track,
    bikes,
    totalLaps: Math.max(1, Math.min(3, totalLaps)),
    raceTime: 0,
    countdownTimer: skipCountdown ? 0 : 2.6,
    countdownStep: skipCountdown ? 0 : 4,
    hitstopTimer: 0,
    cameraTrauma: 0,
    finishedSnapshot: null,
    events: [],
  };
}

/**
 * Distinct 3-policy rival AI controller:
 * - 'apex': hugs the inside curve line for smooth speed
 * - 'sprinter': hunts boost pads & fires nitro on straights
 * - 'blocker': defends centerline when player closes in from behind
 */
export function computeAIControls(
  bike: BikeState,
  player: BikeState,
  track: TrackData,
  dt: number
): { throttle: boolean; brake: boolean; steer: number; boost: boolean } {
  const lookAheadS = wrapS(bike.s + 18 + bike.speed * 0.32, track.length);
  const ahead = sampleTrackAtS(track, lookAheadS);
  const farAhead = sampleTrackAtS(track, wrapS(bike.s + 40, track.length));

  let targetLateral = bike.aiPreferredOffset;

  if (bike.aiPolicy === 'apex') {
    // Dive toward inside of upcoming corner
    const curveSign = Math.sign(farAhead.curvature);
    if (Math.abs(farAhead.curvature) > 0.004) {
      targetLateral = curveSign * (track.halfWidth * 0.52);
    }
  } else if (bike.aiPolicy === 'sprinter') {
    // Hunt any nearby boost pad ahead
    for (const pad of track.boostPads) {
      const ds = signedArcDelta(bike.s, pad.s, track.length);
      if (ds > 4 && ds < 55) {
        targetLateral = pad.lateral;
        break;
      }
    }
  } else if (bike.aiPolicy === 'blocker') {
    // Defend the line when player approaches from close behind
    const dsBehind = signedArcDelta(player.s, bike.s, track.length);
    if (dsBehind > 2 && dsBehind < 28 && !player.finished) {
      targetLateral = Math.max(-5.5, Math.min(5.5, player.lateral * 0.8));
    }
  }

  // Steer gently around upcoming edge hazards
  for (const h of track.hazards) {
    const ds = signedArcDelta(bike.s, h.s, track.length);
    if (ds > 2 && ds < 26 && Math.abs(targetLateral - h.lateral) < h.radius + 2.4) {
      targetLateral = h.lateral > 0 ? h.lateral - 4.2 : h.lateral + 4.2;
    }
  }

  targetLateral = Math.max(
    -track.halfWidth + 2.4,
    Math.min(track.halfWidth - 2.4, targetLateral)
  );

  const tx = ahead.x + ahead.rx * targetLateral;
  const tz = ahead.z + ahead.rz * targetLateral;
  const desiredYaw = Math.atan2(tx - bike.x, tz - bike.z);
  const diff = normalizeAngle(desiredYaw - bike.yaw);
  const steer = Math.max(-1, Math.min(1, diff * 2.8));

  const sharpCorner = Math.abs(farAhead.curvature) > 0.011 && bike.speed > 44;

  // Dynamic gentle rubber-banding so packs remain exciting without cheating blatantly
  const gapToPlayer = bike.totalProgress - player.totalProgress;
  let boost = false;
  bike.aiBoostCooldown = Math.max(0, bike.aiBoostCooldown - dt);
  if (
    bike.aiPolicy === 'sprinter' &&
    bike.aiBoostCooldown <= 0 &&
    bike.nitro > 35 &&
    Math.abs(farAhead.curvature) < 0.005 &&
    gapToPlayer < 45
  ) {
    boost = true;
    bike.aiBoostCooldown = 6.5;
  } else if (gapToPlayer < -65 && bike.nitro > 25 && Math.abs(diff) < 0.25) {
    boost = true;
  }

  return {
    throttle: !sharpCorner,
    brake: sharpCorner && bike.speed > 48,
    steer,
    boost,
  };
}

export function getSortedStandings(sim: SimulationState): StandingRow[] {
  const sorted = [...sim.bikes].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });

  const leader = sorted[0];
  return sorted.map((bike, idx) => {
    let gapSeconds = 0;
    if (idx > 0) {
      if (bike.finished && leader.finished) {
        gapSeconds = Math.max(0, bike.finishTime - leader.finishTime);
      } else {
        const distGap = Math.max(0, leader.totalProgress - bike.totalProgress);
        gapSeconds = distGap / Math.max(24, bike.speed || 32);
      }
    }
    return {
      id: bike.id,
      name: bike.name,
      color: bike.color,
      isPlayer: bike.isPlayer,
      rank: idx + 1,
      finished: bike.finished,
      finishTime: bike.finishTime,
      gapSeconds,
      progress: bike.totalProgress,
    };
  });
}

export function getGearAndRpm(speedMps: number): { gear: number; rpmRatio: number } {
  const kmh = Math.max(0, speedMps * 3.6);
  const thresholds = [0, 38, 76, 114, 152, 190, 275];
  let gear = 1;
  for (let i = 1; i < thresholds.length; i++) {
    if (kmh >= thresholds[i]) gear = Math.min(6, i + 1);
  }
  const low = thresholds[gear - 1];
  const high = thresholds[Math.min(thresholds.length - 1, gear)];
  const ratio = high > low ? (kmh - low) / (high - low) : 0;
  const floor = gear === 1 ? 0.14 : 0.44;
  return {
    gear,
    rpmRatio: Math.max(floor, Math.min(1, ratio * (1 - floor) + floor)),
  };
}

export function stepSimulation(
  sim: SimulationState,
  playerInput: InputState,
  rawDt: number,
  bestRaceTime: number | null
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  sim.events.length = 0;

  // Decay camera shake in real time even during brief hitstop
  sim.cameraTrauma = Math.max(0, sim.cameraTrauma - dt * 1.9);

  // Hitstop freeze keeps rendering & shake alive while pausing physics briefly
  if (sim.hitstopTimer > 0) {
    sim.hitstopTimer = Math.max(0, sim.hitstopTimer - dt);
    return;
  }

  // Countdown phase before green flag
  if (sim.countdownTimer > 0) {
    sim.countdownTimer = Math.max(0, sim.countdownTimer - dt);
    const step = Math.ceil(sim.countdownTimer);
    if (step !== sim.countdownStep) {
      sim.countdownStep = step;
    }
    return;
  }

  sim.raceTime += dt;
  const track = sim.track;
  const player = sim.bikes.find((b) => b.isPlayer)!;

  // Tick canister respawn timers
  for (const c of track.canisters) {
    if (c.respawnTimer > 0) {
      c.respawnTimer = Math.max(0, c.respawnTimer - dt);
    }
  }

  // Update every bike
  for (const bike of sim.bikes) {
    bike.hitFlash = Math.max(0, bike.hitFlash - dt);
    bike.boostPadTimer = Math.max(0, bike.boostPadTimer - dt);
    bike.suspensionCompression = Math.max(0, bike.suspensionCompression - dt * 3.8);

    let throttle = false;
    let brake = false;
    let steer = 0;
    let wantsBoost = false;

    if (bike.isPlayer && !bike.finished) {
      throttle = playerInput.throttle;
      brake = playerInput.brake;
      if (Math.abs(playerInput.touchSteer) > 0.05) {
        steer = -playerInput.touchSteer;
      } else {
        steer = (playerInput.left ? 1 : 0) - (playerInput.right ? 1 : 0);
      }
      wantsBoost = playerInput.boost;
    } else {
      const ai = computeAIControls(bike, player, track, dt);
      throttle = ai.throttle;
      brake = ai.brake;
      steer = ai.steer;
      wantsBoost = ai.boost;
      // Keep finished bikes cruising gently past the arch
      if (bike.finished) {
        wantsBoost = false;
        throttle = bike.speed < 28;
      }
    }

    // Track projection
    const prevS = bike.s;
    const proj = projectToTrack(track, bike.x, bike.z, bike.sampleIndex);
    bike.sampleIndex = proj.sampleIndex;
    bike.s = proj.s;
    bike.lateral = proj.lateral;
    bike.offRoad = Math.abs(bike.lateral) > track.halfWidth + 0.3;

    // Gentle rubber-banding scalar for rivals only
    let speedMultiplier = 1;
    if (!bike.isPlayer) {
      const gap = bike.totalProgress - player.totalProgress;
      const rubber = gap > 90 ? 0.9 : gap < -80 ? 1.07 : 1.0;
      speedMultiplier = bike.aiSkill * rubber;
    }

    // Boost logic
    const wasBoosting = bike.boosting;
    const canBoost = wantsBoost && bike.nitro > (wasBoosting ? 1 : 10) && !bike.wrongWay;
    bike.boosting = canBoost || bike.boostPadTimer > 0;

    if (canBoost) {
      bike.nitro = Math.max(0, bike.nitro - NITRO_DRAIN_PER_SEC * dt);
      if (!wasBoosting && bike.isPlayer) {
        bike.boostsUsed += 1;
        sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.2);
        sim.events.push({ type: 'boostStart', intensity: 0.7, x: bike.x, y: bike.y, z: bike.z });
      }
    } else {
      bike.nitro = Math.min(100, bike.nitro + NITRO_REGEN_PER_SEC * dt);
    }

    // Compute target top speed
    let maxSpeed = MAX_SPEED_BASE * speedMultiplier;
    if (bike.boostPadTimer > 0) {
      maxSpeed = MAX_SPEED_PAD * (bike.isPlayer ? 1 : speedMultiplier);
    } else if (canBoost) {
      maxSpeed = MAX_SPEED_BOOST * (bike.isPlayer ? 1 : speedMultiplier);
    }
    if (bike.offRoad && bike.grounded) {
      maxSpeed *= OFFROAD_SPEED_FACTOR;
    }

    // Longitudinal acceleration / braking / drag
    const accel = bike.boostPadTimer > 0 ? 52 : canBoost ? 38 : throttle ? 24 : 0;
    if (accel > 0) {
      bike.speed += accel * dt;
    } else if (brake) {
      if (bike.speed > 0.5) {
        bike.speed = Math.max(0, bike.speed - 38 * dt);
      } else {
        bike.speed = Math.max(-9, bike.speed - 12 * dt);
      }
    } else {
      // Natural aerodynamic & rolling coast decay
      const drag = bike.offRoad ? 14 : 6.2;
      if (bike.speed > 0) {
        bike.speed = Math.max(0, bike.speed - drag * dt);
      } else if (bike.speed < 0) {
        bike.speed = Math.min(0, bike.speed + drag * dt);
      }
    }

    if (bike.speed > maxSpeed) {
      bike.speed += (maxSpeed - bike.speed) * Math.min(1, dt * 4.5);
    }

    // Smooth steering input & yaw turning scaled by speed
    bike.steerInput += (steer - bike.steerInput) * Math.min(1, dt * 11);
    const speedFactor = Math.min(1, Math.abs(bike.speed) / 14);
    const turnRate = (bike.grounded ? 1.85 : 0.65) * (0.45 + 0.55 * speedFactor);
    const reverseSign = bike.speed < -0.5 ? -1 : 1;
    bike.yaw = normalizeAngle(bike.yaw + bike.steerInput * turnRate * reverseSign * dt);

    // Subtle track-assist when player is near center and going very fast? Keep steering authentic!
    // Update horizontal position
    const moveX = Math.sin(bike.yaw) * bike.speed * dt;
    const moveZ = Math.cos(bike.yaw) * bike.speed * dt;
    bike.x += moveX;
    bike.z += moveZ;

    // Re-project for ground height & barrier wall containment
    const nextProj = projectToTrack(track, bike.x, bike.z, bike.sampleIndex);
    bike.sampleIndex = nextProj.sampleIndex;
    bike.s = nextProj.s;
    bike.lateral = nextProj.lateral;

    // Check banked spline road surface + jump ramp elevation under bike
    const roadY = roadSurfaceHeightAt(nextProj.sample, bike.lateral);
    let rampSurfaceY = roadY;
    let onRampSlope = 0;
    for (const ramp of track.ramps) {
      const ds = signedArcDelta(ramp.s, bike.s, track.length);
      if (Math.abs(ds) <= ramp.length * 0.5 && Math.abs(bike.lateral - ramp.lateral) <= ramp.width * 0.55) {
        const t = (ds + ramp.length * 0.5) / ramp.length; // 0 entry -> 1 lip
        rampSurfaceY = Math.max(rampSurfaceY, roadY + t * ramp.height);
        onRampSlope = ramp.height / ramp.length;
      }
    }

    // Vertical physics (gravity, jump launch off ramp lip, landing squash)
    if (bike.grounded) {
      if (onRampSlope > 0 && bike.speed > 18) {
        bike.y = rampSurfaceY;
        // Launch when cresting the lip
        if (rampSurfaceY > roadY + 1.65) {
          bike.grounded = false;
          bike.vy = Math.max(9.5, bike.speed * onRampSlope * 1.15);
          bike.airTime = 0;
          if (bike.isPlayer) {
            sim.events.push({ type: 'jump', intensity: 0.7, x: bike.x, y: bike.y, z: bike.z });
          }
        }
      } else {
        bike.y = rampSurfaceY;
        bike.vy = 0;
      }
    } else {
      bike.airTime += dt;
      bike.vy -= GRAVITY * dt;
      bike.y += bike.vy * dt;
      if (bike.y <= rampSurfaceY) {
        bike.y = rampSurfaceY;
        const impactVy = Math.abs(bike.vy);
        bike.vy = 0;
        bike.grounded = true;
        bike.suspensionCompression = Math.min(1, impactVy / 14);
        if (bike.airTime > 0.35 && bike.isPlayer) {
          bike.nitro = Math.min(100, bike.nitro + 18);
          sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.32);
          sim.events.push({
            type: 'land',
            intensity: Math.min(1, impactVy / 16),
            x: bike.x,
            y: bike.y,
            z: bike.z,
            label: 'AIRTIME +NITRO',
          });
        }
      }
    }

    // Natural sandstone canyon wall deflection (keeps bike smoothly in-bounds)
    if (Math.abs(bike.lateral) > track.barrierHalfWidth) {
      const sign = Math.sign(bike.lateral);
      const clampedLat = sign * track.barrierHalfWidth;
      bike.x = nextProj.sample.x + nextProj.sample.rx * clampedLat;
      bike.z = nextProj.sample.z + nextProj.sample.rz * clampedLat;
      bike.lateral = clampedLat;

      // Gently align yaw back along road tangent and drop some speed
      const yawDiff = normalizeAngle(nextProj.sample.yaw - bike.yaw);
      bike.yaw = normalizeAngle(bike.yaw + yawDiff * 0.45);
      bike.speed *= 0.84;

      if (bike.isPlayer && bike.speed > 10) {
        bike.hitFlash = 0.08;
        sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.28);
        sim.events.push({ type: 'impact', intensity: 0.45, x: bike.x, y: bike.y, z: bike.z });
      }
    }

    // Expressive bike roll lean & wheelie / jump pitch
    const targetRoll = bike.steerInput * (bike.grounded ? 0.56 : 0.28) * Math.min(1, Math.abs(bike.speed) / 22);
    bike.roll += (targetRoll - bike.roll) * Math.min(1, dt * 10);

    let targetPitch = -nextProj.sample.ty * 0.85;
    if (!bike.grounded) {
      targetPitch = Math.max(-0.42, Math.min(0.38, -bike.vy * 0.032));
    } else if (bike.boosting && bike.speed > 18) {
      targetPitch -= 0.14; // slight heroic wheelie under nitro!
    }
    bike.pitch += (targetPitch - bike.pitch) * Math.min(1, dt * 9);
    bike.wheelSpin += bike.speed * dt * 1.9;

    // Heading delta & wrong-way detector
    bike.headingDelta = normalizeAngle(bike.yaw - nextProj.sample.yaw);
    bike.wrongWay = Math.abs(bike.headingDelta) > Math.PI * 0.58 && bike.speed > 5;

    // Boost pads
    for (const pad of track.boostPads) {
      const ds = Math.abs(signedArcDelta(pad.s, bike.s, track.length));
      if (ds <= pad.length * 0.52 && Math.abs(bike.lateral - pad.lateral) <= pad.width * 0.6 && bike.grounded) {
        if (bike.boostPadTimer <= 0.15) {
          bike.boostPadTimer = 1.65;
          bike.nitro = Math.min(100, bike.nitro + 20);
          bike.speed = Math.max(bike.speed, MAX_SPEED_BOOST * 0.94);
          if (bike.isPlayer) {
            sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.3);
            sim.events.push({
              type: 'boostPad',
              intensity: 0.9,
              x: bike.x,
              y: bike.y,
              z: bike.z,
              label: 'BOOST PAD',
            });
          }
        }
      }
    }

    // Nitro canisters pickup
    for (const canister of track.canisters) {
      if (canister.respawnTimer > 0) continue;
      const dx = bike.x - canister.x;
      const dz = bike.z - canister.z;
      if (dx * dx + dz * dz < 2.9 * 2.9 && Math.abs(bike.y - nextProj.sample.y) < 3.0) {
        canister.respawnTimer = 12;
        bike.nitro = Math.min(100, bike.nitro + 40);
        if (bike.isPlayer) {
          sim.events.push({
            type: 'pickup',
            intensity: 0.6,
            x: canister.x,
            y: canister.y,
            z: canister.z,
            label: '+NITRO',
          });
        }
      }
    }

    // Trackside boulder & barrel collisions
    for (const h of track.hazards) {
      const dx = bike.x - h.x;
      const dz = bike.z - h.z;
      const minDist = h.radius + BIKE_COLLISION_RADIUS;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && bike.y < h.y + 2.2) {
        const dist = Math.sqrt(dSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        const push = minDist - dist;
        bike.x += nx * push;
        bike.z += nz * push;
        bike.speed = Math.max(8, bike.speed * (h.kind === 'boulder' ? 0.56 : 0.72));
        bike.hitFlash = 0.09;

        if (bike.isPlayer) {
          sim.hitstopTimer = h.kind === 'boulder' ? 0.048 : 0.025;
          sim.cameraTrauma = Math.min(1, sim.cameraTrauma + (h.kind === 'boulder' ? 0.68 : 0.4));
          sim.events.push({
            type: 'impact',
            intensity: h.kind === 'boulder' ? 0.95 : 0.65,
            x: bike.x,
            y: bike.y,
            z: bike.z,
          });
        }
      }
    }

    // Lap sector validation (prevents reversing across finish line to cheat!)
    const sector = Math.min(3, Math.floor((bike.s / track.length) * 4));
    if (sector === bike.maxSectorReached + 1 || (bike.maxSectorReached === 0 && sector === 1)) {
      bike.maxSectorReached = sector;
    }

    // Detect forward wrap across finish line s=0
    const crossedForward =
      prevS > track.length * 0.78 && bike.s < track.length * 0.22 && bike.maxSectorReached >= 2;
    if (crossedForward) {
      const lapTime = sim.raceTime - bike.lapStartTime;
      if (bike.bestLapTime === 0 || lapTime < bike.bestLapTime) {
        bike.bestLapTime = lapTime;
      }
      bike.lapStartTime = sim.raceTime;
      bike.maxSectorReached = 0;

      if (bike.lap >= sim.totalLaps && !bike.finished) {
        bike.finished = true;
        bike.finishTime = sim.raceTime;
        if (bike.isPlayer) {
          const standings = getSortedStandings(sim);
          const playerRow = standings.find((r) => r.isPlayer)!;
          const isNewRecord = bestRaceTime === null || sim.raceTime < bestRaceTime;
          sim.finishedSnapshot = {
            rank: playerRow.rank,
            totalRacers: sim.bikes.length,
            lap: sim.totalLaps,
            totalLaps: sim.totalLaps,
            raceTime: sim.raceTime,
            bestRaceTime: isNewRecord ? sim.raceTime : bestRaceTime,
            topSpeedKmh: Math.round(bike.topSpeedKmh),
            boostsUsed: bike.boostsUsed,
            standings,
            isNewRecord,
          };
          sim.events.push({
            type: 'finish',
            intensity: 1,
            x: bike.x,
            y: bike.y,
            z: bike.z,
            label: playerRow.rank === 1 ? 'VICTORY!' : `FINISHED #${playerRow.rank}`,
          });
        }
      } else if (!bike.finished) {
        bike.lap += 1;
        if (bike.isPlayer) {
          sim.events.push({
            type: 'lap',
            intensity: 0.85,
            x: bike.x,
            y: bike.y,
            z: bike.z,
            label: bike.lap === sim.totalLaps ? 'FINAL LAP' : `LAP ${bike.lap}`,
          });
        }
      }
    }

    // Smooth continuous race progress metric
    const rawS = bike.maxSectorReached === 0 && bike.s > track.length * 0.8 ? bike.s - track.length : bike.s;
    bike.totalProgress = (bike.lap - 1) * track.length + rawS;

    const kmh = Math.max(0, bike.speed * 3.6);
    if (kmh > bike.topSpeedKmh) {
      bike.topSpeedKmh = kmh;
    }
  }

  // Bike-to-bike rubbing & elastic bump collisions
  const n = sim.bikes.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = sim.bikes[i];
      const b = sim.bikes[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const minDist = BIKE_COLLISION_RADIUS * 1.9;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && Math.abs(a.y - b.y) < 1.8) {
        const dist = Math.sqrt(dSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = (minDist - dist) * 0.55;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;

        // Slight momentum rub
        const avg = (a.speed + b.speed) * 0.5;
        a.speed = a.speed * 0.85 + avg * 0.15;
        b.speed = b.speed * 0.85 + avg * 0.15;

        if (a.isPlayer || b.isPlayer) {
          const p = a.isPlayer ? a : b;
          p.hitFlash = 0.05;
          sim.cameraTrauma = Math.min(1, sim.cameraTrauma + 0.24);
          sim.events.push({ type: 'bikeBump', intensity: 0.55, x: p.x, y: p.y, z: p.z });
        }
      }
    }
  }
}
