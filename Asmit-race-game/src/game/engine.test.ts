import test from 'node:test';
import assert from 'node:assert/strict';
import { desertNoise, PerlinNoise } from './perlin';
import {
  buildDesertTrack,
  desertTerrainHeight,
  projectToTrack,
  roadSurfaceHeightAt,
  sampleTrackAtS,
  WORLD_LAKES,
} from './track';
import {
  computeAIControls,
  createInitialSimulation,
  getGearAndRpm,
  MAX_SPEED_BASE,
  stepSimulation,
} from './physics';
import { ChunkStreamManager } from './chunks';
import { solveTwoBoneIK } from './ik';
import { poissonDiskScatter } from './poisson';
import { BoidsFlock } from './boids';
import { generateInstancedGrass, GRASS_BLADE_COUNT } from './grass';
import type { InputState } from './types';

const NO_INPUT: InputState = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  boost: false,
  touchSteer: 0,
};

test('desert track forms a smooth closed loop with valid tangents and landmarks', () => {
  const track = buildDesertTrack();
  assert.ok(track.length > 1900 && track.length < 3600, `Unexpected track length: ${track.length}`);
  assert.ok(track.boostPads.length >= 8);
  assert.ok(track.ramps.length >= 4);
  assert.ok(track.canisters.length >= 8);
  assert.ok(track.arches.length >= 4);

  const start = sampleTrackAtS(track, 0);
  const end = sampleTrackAtS(track, track.length);
  assert.ok(Math.hypot(start.x - end.x, start.y - end.y, start.z - end.z) < 0.01);

  for (const sample of track.samples) {
    assert.ok(Number.isFinite(sample.x) && Number.isFinite(sample.y) && Number.isFinite(sample.z));
    const len = Math.hypot(sample.tx, sample.ty, sample.tz);
    assert.ok(Math.abs(len - 1) < 0.01);
  }
});

test('projectToTrack accurately recovers arc length and signed lateral offset', () => {
  const track = buildDesertTrack();
  const sTarget = track.length * 0.37;
  const sample = sampleTrackAtS(track, sTarget);
  const lat = 4.2;
  const proj = projectToTrack(track, sample.x + sample.rx * lat, sample.z + sample.rz * lat);
  assert.ok(Math.abs(proj.lateral - lat) < 0.4, `Expected lateral ~${lat}, got ${proj.lateral}`);
  assert.ok(Math.abs(proj.s - sTarget) < 3.0, `Expected s ~${sTarget}, got ${proj.s}`);
});

test('simulation survives first 5 seconds with zero player input', () => {
  const track = buildDesertTrack();
  const sim = createInitialSimulation(track, 2, false);
  for (let i = 0; i < 300; i++) {
    stepSimulation(sim, NO_INPUT, 1 / 60, null);
  }
  const player = sim.bikes.find((b) => b.isPlayer)!;
  assert.ok(Number.isFinite(player.x) && Number.isFinite(player.y) && Number.isFinite(player.z));
  assert.equal(sim.countdownTimer, 0);
  assert.equal(player.finished, false);
  assert.ok(Math.abs(player.lateral) <= track.barrierHalfWidth);
});

test('throttle, steering lean, and nitro boost drive bike physics accurately', () => {
  const track = buildDesertTrack();
  const sim = createInitialSimulation(track, 2, true);
  const player = sim.bikes.find((b) => b.isPlayer)!;
  const startZ = player.z;
  const startNitro = player.nitro;

  const gasBoost: InputState = { ...NO_INPUT, throttle: true, boost: true };
  for (let i = 0; i < 180; i++) {
    stepSimulation(sim, gasBoost, 1 / 60, null);
  }

  assert.ok(player.z < startZ - 30, 'Player should advance far down the opening straight');
  assert.ok(player.speed > MAX_SPEED_BASE * 0.9, 'Boosted bike should approach high speed');
  assert.ok(player.nitro < startNitro, 'Boost should consume nitro fuel');

  // Turn right and confirm roll lean reacts smoothly
  const steerRight: InputState = { ...NO_INPUT, throttle: true, right: true };
  for (let i = 0; i < 40; i++) {
    stepSimulation(sim, steerRight, 1 / 60, null);
  }
  assert.ok(player.roll < -0.1, `Expected right-turn negative roll lean, got ${player.roll}`);
});

test('off-road flag and canyon barrier deflection keep bikes inside playable bounds', () => {
  const track = buildDesertTrack();
  const sim = createInitialSimulation(track, 2, true);
  const player = sim.bikes.find((b) => b.isPlayer)!;
  const s0 = sampleTrackAtS(track, 40);

  player.x = s0.x + s0.rx * (track.barrierHalfWidth + 6);
  player.z = s0.z + s0.rz * (track.barrierHalfWidth + 6);
  player.speed = 35;

  stepSimulation(sim, { ...NO_INPUT, throttle: true }, 1 / 60, null);
  assert.equal(player.offRoad, true);
  assert.ok(Math.abs(player.lateral) <= track.barrierHalfWidth + 0.01);
});

test('lap counter prevents reverse crossing cheat and builds finish snapshot after final lap', () => {
  const track = buildDesertTrack();
  const sim = createInitialSimulation(track, 1, true);
  const player = sim.bikes.find((b) => b.isPlayer)!;

  // Attempt fake finish without visiting sectors
  const nearEnd = sampleTrackAtS(track, track.length - 12);
  player.x = nearEnd.x;
  player.z = nearEnd.z;
  player.s = track.length - 12;
  player.maxSectorReached = 0;
  player.yaw = nearEnd.yaw;
  player.speed = 45;

  for (let i = 0; i < 45; i++) {
    stepSimulation(sim, { ...NO_INPUT, throttle: true }, 1 / 60, null);
  }
  assert.equal(player.finished, false, 'Skipping sectors must not count as finishing');

  // Now visit sector 3 and cross cleanly
  const nearEnd2 = sampleTrackAtS(track, track.length - 10);
  player.x = nearEnd2.x;
  player.z = nearEnd2.z;
  player.s = track.length - 10;
  player.yaw = nearEnd2.yaw;
  player.maxSectorReached = 3;
  player.speed = 50;

  for (let i = 0; i < 40; i++) {
    stepSimulation(sim, { ...NO_INPUT, throttle: true }, 1 / 60, null);
  }
  assert.equal(player.finished, true);
  assert.ok(sim.finishedSnapshot !== null);
  assert.equal(sim.finishedSnapshot!.standings.length, sim.bikes.length);
});

test('distinct AI policies produce different target steering decisions', () => {
  const track = buildDesertTrack();
  const sim = createInitialSimulation(track, 2, true);
  const player = sim.bikes.find((b) => b.isPlayer)!;
  const blocker = sim.bikes.find((b) => b.aiPolicy === 'blocker')!;
  const sprinter = sim.bikes.find((b) => b.aiPolicy === 'sprinter')!;

  // Place player just behind blocker on the far left
  const s = 120;
  const sample = sampleTrackAtS(track, s);
  blocker.x = sample.x;
  blocker.z = sample.z;
  blocker.s = s;
  blocker.yaw = sample.yaw;
  blocker.lateral = 0;
  player.x = sample.x - sample.rx * 6 - sample.tx * 12;
  player.z = sample.z - sample.rz * 6 - sample.tz * 12;
  player.s = s - 12;
  player.lateral = -6;

  const blockerAct = computeAIControls(blocker, player, track, 1 / 60);
  assert.ok(blockerAct.steer > 0, 'Blocker should steer left to defend against player behind-left');

  // Place sprinter right before a boost pad on right side
  const pad = track.boostPads.find((p) => p.lateral > 1.5)!;
  const beforePad = sampleTrackAtS(track, pad.s - 20);
  sprinter.x = beforePad.x - beforePad.rx * 2;
  sprinter.z = beforePad.z - beforePad.rz * 2;
  sprinter.s = pad.s - 20;
  sprinter.yaw = beforePad.yaw;
  sprinter.lateral = -2;
  const sprinterAct = computeAIControls(sprinter, player, track, 1 / 60);
  assert.ok(sprinterAct.steer < 0, 'Sprinter should steer right toward the upcoming boost pad');
});

test('gear and RPM calculation scales cleanly from 0 to top speed', () => {
  const g0 = getGearAndRpm(0);
  assert.equal(g0.gear, 1);
  assert.ok(g0.rpmRatio >= 0.14 && g0.rpmRatio <= 1);

  const gFast = getGearAndRpm(65);
  assert.equal(gFast.gear, 6);
  assert.ok(gFast.rpmRatio > 0.5 && gFast.rpmRatio <= 1);
});

test('seeded Perlin noise is deterministic, continuous, bounded, and periodic when tiled', () => {
  const n1 = new PerlinNoise(2026);
  const n2 = new PerlinNoise(2026);

  assert.equal(n1.noise2D(3.14, 2.71), n2.noise2D(3.14, 2.71));
  assert.equal(n1.fbm2D(1.2, 4.5, 4), n2.fbm2D(1.2, 4.5, 4));

  // Continuity: small step causes small value change
  const a = n1.noise2D(5.2, 8.7);
  const b = n1.noise2D(5.201, 8.701);
  assert.ok(Math.abs(a - b) < 0.02);

  // Bounded values across sample grid
  for (let i = 0; i < 40; i++) {
    const v = desertNoise.fbm2D(i * 0.37, i * 0.61, 4);
    assert.ok(v >= -1.05 && v <= 1.05, `fBm out of range: ${v}`);
    const r = desertNoise.ridged2D(i * 0.29, i * 0.53, 3);
    assert.ok(r >= 0 && r <= 1.05, `ridged out of range: ${r}`);
  }

  // Seamless periodic tiling across exact period boundary
  const p = 6;
  assert.ok(Math.abs(n1.periodicNoise2D(0.25, 1.5, p, p) - n1.periodicNoise2D(p + 0.25, 1.5, p, p)) < 1e-6);
  assert.ok(Math.abs(n1.periodicNoise2D(2.3, 0.4, p, p) - n1.periodicNoise2D(2.3, p + 0.4, p, p)) < 1e-6);

  // Terrain keeps track bed cleanly recessed while varying heights out in the dunes
  assert.equal(desertTerrainHeight(10, 10, 4.0, 2.0), 1.84);
  const h1 = desertTerrainHeight(80, -40, 35, 0);
  const h2 = desertTerrainHeight(140, -110, 35, 0);
  assert.notEqual(h1, h2);
  assert.ok(Number.isFinite(h1) && Number.isFinite(h2));
});

test('spline road uses uniform arc-length spacing and smooth inward corner banking', () => {
  const track = buildDesertTrack();
  const n = track.samples.length;
  const expectedStep = track.length / n;

  for (let i = 1; i < n; i++) {
    const step = track.samples[i].s - track.samples[i - 1].s;
    assert.ok(Math.abs(step - expectedStep) < 0.05, `Non-uniform arc step at ${i}: ${step}`);
  }

  let maxAbsBank = 0;
  for (const s of track.samples) {
    assert.ok(Math.abs(s.bank) <= 0.17, `Excessive bank angle: ${s.bank}`);
    maxAbsBank = Math.max(maxAbsBank, Math.abs(s.bank));
    const nLen = Math.hypot(s.nx, s.ny, s.nz);
    assert.ok(Math.abs(nLen - 1) < 0.01);
  }
  assert.ok(maxAbsBank > 0.04, 'Curves should include visible inward road banking');

  // Start line remains flat while banked corners elevate outer edge cleanly
  assert.ok(Math.abs(track.samples[0].bank) < 0.005);
  const banked = track.samples.find((s) => Math.abs(s.bank) > 0.04)!;
  const leftH = roadSurfaceHeightAt(banked, -5);
  const rightH = roadSurfaceHeightAt(banked, 5);
  assert.notEqual(leftH, rightH);
});

test('two-bone IK preserves bone lengths, clamps reach, handles collinear poles, and tracks shifting targets', () => {
  const root = { x: 0, y: 1.5, z: 0 };
  const pole = { x: 0.35, y: 1.15, z: -0.25 };
  const len1 = 0.34;
  const len2 = 0.32;

  const targetA = { x: 0.28, y: 1.18, z: 0.42 };
  const solA = solveTwoBoneIK(root, targetA, len1, len2, pole);
  const d1 = Math.hypot(solA.joint.x - root.x, solA.joint.y - root.y, solA.joint.z - root.z);
  const d2 = Math.hypot(solA.end.x - solA.joint.x, solA.end.y - solA.joint.y, solA.end.z - solA.joint.z);
  assert.ok(Math.abs(d1 - len1) < 1e-4, `Expected upper bone ${len1}, got ${d1}`);
  assert.ok(Math.abs(d2 - len2) < 1e-4, `Expected lower bone ${len2}, got ${d2}`);
  assert.ok(Math.hypot(solA.end.x - targetA.x, solA.end.y - targetA.y, solA.end.z - targetA.z) < 0.01);

  // Over-extended target clamps cleanly inside reach
  const far = { x: 0, y: 0, z: 5 };
  const solFar = solveTwoBoneIK(root, far, len1, len2, pole);
  const farReach = Math.hypot(solFar.end.x - root.x, solFar.end.y - root.y, solFar.end.z - root.z);
  assert.ok(farReach <= len1 + len2);

  // Collinear pole still yields finite valid elbow
  const solCol = solveTwoBoneIK(root, { x: 0, y: 1.0, z: 0 }, len1, len2, { x: 0, y: 2.0, z: 0 });
  assert.ok(Number.isFinite(solCol.joint.x) && Number.isFinite(solCol.joint.y) && Number.isFinite(solCol.joint.z));

  // Shifting handlebar target moves joint smoothly
  const targetB = { x: 0.36, y: 1.24, z: 0.25 };
  const solB = solveTwoBoneIK(root, targetB, len1, len2, pole);
  const shift = Math.hypot(solA.joint.x - solB.joint.x, solA.joint.y - solB.joint.y, solA.joint.z - solB.joint.z);
  assert.ok(shift > 0.02);
});

test('Poisson disk scatter is deterministic, bounded, and obeys minimum blue-noise spacing', () => {
  const minDist = 12;
  const p1 = poissonDiskScatter(0, 0, 120, 120, minDist, 1337, 20, 200);
  const p2 = poissonDiskScatter(0, 0, 120, 120, minDist, 1337, 20, 200);

  assert.ok(p1.length > 15, `Expected dense scatter, got ${p1.length}`);
  assert.deepEqual(p1, p2);

  for (let i = 0; i < p1.length; i++) {
    const a = p1[i];
    assert.ok(a.x >= 0 && a.x < 120 && a.z >= 0 && a.z < 120);
    for (let j = i + 1; j < p1.length; j++) {
      const b = p1[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(d >= minDist - 1e-6, `Poisson spacing violated: ${d} < ${minDist}`);
    }
  }
});

test('ChunkStreamManager loads exact neighborhood, respects hysteresis, and unloads distant chunks', () => {
  const mgr = new ChunkStreamManager(100, 2, 3);
  const d0 = mgr.update(10, 10);
  assert.equal(d0.load.length, 25); // (2 * 2 + 1)^2
  assert.equal(d0.unload.length, 0);
  assert.equal(mgr.getLoadedCount(), 25);

  // Move 1 chunk right: old left edge is at dist 3 (<= unloadRadius 3), so 0 unloaded
  const d1 = mgr.update(110, 10);
  assert.equal(d1.load.length, 5);
  assert.equal(d1.unload.length, 0);
  assert.equal(mgr.getLoadedCount(), 30);

  // Jump far away: all old chunks unload and fresh 25 load
  const d2 = mgr.update(1200, -1200);
  assert.equal(d2.load.length, 25);
  assert.equal(d2.unload.length, 30);
  assert.equal(mgr.getLoadedCount(), 25);
});

test('BoidsFlock maintains swarm size, speed envelope, altitude band, and motion', () => {
  const flock = new BoidsFlock(0, 34, -85);
  assert.equal(flock.boids.length, 260);
  const startX = flock.boids[0].x;
  const startZ = flock.boids[0].z;

  for (let i = 0; i < 120; i++) {
    flock.step(1 / 60, 0, 0, -90);
  }

  let moved = false;
  for (const b of flock.boids) {
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z));
    assert.ok(Number.isFinite(b.bank) && Math.abs(b.bank) <= 0.86);
    assert.ok(b.y >= flock.config.minAlt - 0.01 && b.y <= flock.config.maxAlt + 0.01, `Altitude out of range: ${b.y}`);
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    const minS = flock.config.minSpeed * b.speedMul - 0.05;
    const maxS = flock.config.maxSpeed * b.speedMul + 0.05;
    assert.ok(speed >= minS && speed <= maxS, `Speed out of range: ${speed}`);
    if (Math.hypot(b.x - startX, b.z - startZ) > 1) moved = true;
  }
  assert.ok(moved, 'Flock should actively soar through the sky');
});

test('generateInstancedGrass targets 400k blades and cleanly excludes roads and lakes', () => {
  assert.equal(GRASS_BLADE_COUNT, 400_000);
  const track = buildDesertTrack();
  const sampleCount = 4000;
  const buffers = generateInstancedGrass(track, WORLD_LAKES, sampleCount, 202607);
  assert.equal(buffers.count, sampleCount);
  assert.equal(buffers.positions.length, sampleCount * 4);
  assert.equal(buffers.attributes.length, sampleCount * 4);

  for (let i = 0; i < buffers.count; i++) {
    const i4 = i * 4;
    const wx = buffers.positions[i4];
    const wy = buffers.positions[i4 + 1];
    const wz = buffers.positions[i4 + 2];
    const sc = buffers.positions[i4 + 3];
    assert.ok(Number.isFinite(wx) && Number.isFinite(wy) && Number.isFinite(wz) && sc > 0);

    for (const lake of WORLD_LAKES) {
      const nx = (wx - lake.x) / (lake.rx * 1.05);
      const nz = (wz - lake.z) / (lake.rz * 1.05);
      assert.ok(nx * nx + nz * nz >= 1.0, 'Grass blade spawned inside a lake');
    }

    for (let k = 0; k < track.samples.length; k += 6) {
      const sp = track.samples[k];
      const d = Math.hypot(wx - sp.x, wz - sp.z);
      assert.ok(d >= track.halfWidth + 1.99, `Grass blade spawned too close to road: ${d}`);
    }
  }
});


