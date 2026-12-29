import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DesertAudio } from './audio';
import { BoidsFlock } from './boids';
import { ChunkStreamManager } from './chunks';
import { generateInstancedGrass, GRASS_BLADE_COUNT } from './grass';
import {
  createBikeRig,
  createBirchTrunkGeometry,
  createBirdGeometry,
  createBoulderGeometry,
  createCanyonArch,
  createFernGeometry,
  createMesaMesh,
  createNeedleTuftGeometry,
  createOakTrunkGeometry,
  createPineCanopyGeometry,
  createPineTrunkGeometry,
  createStartGantry,
  createWoodenHouse,
  getBirchTuftLocalOffsets,
  getOakTuftLocalOffsets,
  getTreeTuftLocalOffsets,
  updateRiderIK,
  type BikeRig,
  type HouseMaterials,
  type TuftPlacement,
} from './models';
import {
  createInitialSimulation,
  getGearAndRpm,
  getSortedStandings,
  stepSimulation,
} from './physics';
import { poissonDiskScatter } from './poisson';
import {
  createAtmosphericSkyMaterial,
  createBirdFlockMaterial,
  createGodRayMaterial,
  createInstancedGrassMaterial,
  createMotionBlurMaterial,
  createOasisWaterMaterial,
  createSplatTerrainMaterial,
  createVolumetricCloudMaterial,
  createVolumetricFogLayerMaterial,
  createWetRoadMaterial,
  createWindSwayMaterial,
} from './shaders';
import {
  createBarkTextures,
  createBirchBarkTextures,
  createBoostPadTexture,
  createBroadleafClusterTexture,
  createCarbonFiberTexture,
  createCheckeredLineTexture,
  createContactShadowTexture,
  createFernFrondTexture,
  createFlagTexture,
  createForestFloorTextures,
  createHazardBaseTexture,
  createMossyRockTextures,
  createMudTextures,
  createPineNeedleBranchTexture,
  createRoadTextures,
  createRoofShingleTextures,
  createSoftCanopyShadowTexture,
  createStartBannerTexture,
  createSteelTrussTexture,
  createTireTextures,
  createWoodCabinTextures,
  createWornLeatherTextures,
} from './textures';
import {
  buildCabinPlacements,
  buildDesertTrack,
  desertTerrainHeight,
  roadSurfaceHeightAt,
  sampleTrackAtS,
  WORLD_LAKES,
  type CabinPlacement,
} from './track';
import type {
  CameraMode,
  GamePhase,
  HudState,
  InputState,
  SimulationState,
  TrackData,
} from './types';

const STORAGE_BEST_KEY = 'solar_drift_best_time_v1';
const PARTICLE_COUNT = 220;
const RAIN_COUNT = 720;
const SPLASH_COUNT = 64;

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  color: THREE.Color;
}

interface RainDrop {
  x: number;
  y: number;
  z: number;
  speed: number;
  len: number;
}

interface SplashRing {
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
}

// Reusable scratch objects (zero allocations inside render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _mat4 = new THREE.Matrix4();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _white = new THREE.Color('#fff5e0');
const _dustColor = new THREE.Color('#d99e62');
const _sprayColor = new THREE.Color('#cbd5e1');
const _sparkCyan = new THREE.Color('#38bdf8');
const _sparkAmber = new THREE.Color('#fbbf24');

export interface SceneCallbacks {
  onHudUpdate: (hud: HudState) => void;
  onPhaseChange: (phase: GamePhase) => void;
}

export class DesertRaceScene {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private sunLight!: THREE.DirectionalLight;
  private isSoftwareGl: boolean;
  private disposed = false;

  private track: TrackData;
  private sim: SimulationState;
  private audio = new DesertAudio();

  private phase: GamePhase = 'title';
  private selectedLaps = 2;
  private cameraMode: CameraMode = 'chase';
  private bestRaceTime: number | null = null;

  private bikeRigs = new Map<string, BikeRig>();
  private canisterMeshes: THREE.Group[] = [];
  private hazardMeshes: THREE.Object3D[] = [];
  private particleMesh!: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Chunk streaming & animated shader references
  private chunkManager = new ChunkStreamManager(120, 3, 4);
  private chunkGroups = new Map<string, THREE.Group>();
  private terrainMat!: THREE.ShaderMaterial;
  private wetRoadMat!: THREE.ShaderMaterial;
  private cloudMat!: THREE.ShaderMaterial;
  private waterMat!: THREE.ShaderMaterial;
  private windScrubMat!: THREE.ShaderMaterial;
  private windFlagMat!: THREE.ShaderMaterial;

  // Rain particle system & splash ripple pool
  private rainMesh!: THREE.InstancedMesh;
  private rainDrops: RainDrop[] = [];
  private splashMesh!: THREE.InstancedMesh;
  private splashes: SplashRing[] = [];

  // Speed-sensitive radial motion blur post-processing pass
  private sceneTarget!: THREE.WebGLRenderTarget;
  private postScene!: THREE.Scene;
  private postCamera!: THREE.OrthographicCamera;
  private motionBlurMat!: THREE.ShaderMaterial;
  private currentBlur = 0;

  private fogLayerMat!: THREE.ShaderMaterial;
  private godRayMat!: THREE.ShaderMaterial;
  private sandstoneMat!: THREE.MeshStandardMaterial;
  private barkMat!: THREE.MeshStandardMaterial;
  private birchBarkMat!: THREE.MeshStandardMaterial;
  private pineCanopyMat!: THREE.MeshStandardMaterial;
  private needleTuftMat!: THREE.ShaderMaterial;
  private needleTuftDepthMat!: THREE.MeshDepthMaterial;
  private birchLeafMat!: THREE.ShaderMaterial;
  private birchLeafDepthMat!: THREE.MeshDepthMaterial;
  private oakLeafMat!: THREE.ShaderMaterial;
  private oakLeafDepthMat!: THREE.MeshDepthMaterial;
  private canopyShadowMat!: THREE.MeshBasicMaterial;
  private chunkRockGeo!: THREE.BufferGeometry;
  private chunkScrubGeo!: THREE.BufferGeometry;
  private pineTrunkGeo!: THREE.BufferGeometry;
  private birchTrunkGeo!: THREE.BufferGeometry;
  private oakTrunkGeo!: THREE.BufferGeometry;
  private pineCanopyGeo!: THREE.BufferGeometry;
  private needleTuftGeo!: THREE.BufferGeometry;
  private canopyShadowGeo!: THREE.BufferGeometry;
  private treeTuftOffsets: TuftPlacement[] = getTreeTuftLocalOffsets();
  private birchTuftOffsets: TuftPlacement[] = getBirchTuftLocalOffsets();
  private oakTuftOffsets: TuftPlacement[] = getOakTuftLocalOffsets();
  private oasisCenters = WORLD_LAKES;
  private cabins: CabinPlacement[] = [];

  // 400,000 instanced grass blades (1 GPU draw call)
  private grassMat!: THREE.ShaderMaterial;
  private grassCount = 0;

  // Sky boids flocking swarm (260 flapping soaring birds)
  private flock!: BoidsFlock;
  private birdMesh!: THREE.InstancedMesh;
  private birdMat!: THREE.ShaderMaterial;
  private birdLookMat = new THREE.Matrix4();
  private birdForward = new THREE.Vector3();
  private birdUp = new THREE.Vector3(0, 1, 0);
  private birdRollQuat = new THREE.Quaternion();
  private birdAxisZ = new THREE.Vector3(0, 0, 1);

  // Rising animated chimney smoke puffs above wooden cabins
  private chimneyTops: THREE.Vector3[] = [];
  private smokeMesh!: THREE.InstancedMesh;
  private smokePuffs: Array<{ cx: number; cy: number; cz: number; age: number; speed: number; drift: number }> = [];

  private camPos = new THREE.Vector3(0, 6, 18);
  private camLook = new THREE.Vector3(0, 2, -20);
  private currentFov = 58;
  private titleTime = 0;

  private input: InputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    boost: false,
    touchSteer: 0,
  };
  private heldKeys = new Set<string>();

  private frameId = 0;
  private lastTimestamp = 0;
  private hudTimer = 0;
  private bannerText = '';
  private bannerTimer = 0;
  private bannerKey = 0;
  private trackBounds = { minX: -100, maxX: 350, minZ: -350, maxZ: 280 };
  private lastCountdownBeep = 4;
  private finishDelayTimer = 0;

  private disposables: Array<{ dispose: () => void }> = [];

  constructor(container: HTMLElement, callbacks: SceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.bestRaceTime = this.loadBestTime();
    this.track = buildDesertTrack();
    this.cabins = buildCabinPlacements(this.track);
    this.computeTrackBounds();
    this.sim = createInitialSimulation(this.track, this.selectedLaps, false);

    this.isSoftwareGl = this.detectSoftwareWebGL();
    this.initRenderer();
    this.initScene();
    this.bindEvents();

    // Check ?autostart=1 query param for instant start / testability
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.startRace(true, false);
    } else {
      this.setPhase('title');
    }

    this.lastTimestamp = performance.now();
    this.emitHud();
    this.loop(this.lastTimestamp);
  }

  private detectSoftwareWebGL(): boolean {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  }

  private loadBestTime(): number | null {
    try {
      const raw = window.localStorage.getItem(STORAGE_BEST_KEY);
      if (!raw) return null;
      const val = Number(raw);
      return Number.isFinite(val) && val > 5 ? val : null;
    } catch {
      return null;
    }
  }

  private saveBestTime(t: number): void {
    this.bestRaceTime = t;
    try {
      window.localStorage.setItem(STORAGE_BEST_KEY, String(t));
    } catch {
      // Ignore quota errors
    }
  }

  private computeTrackBounds(): void {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const s of this.track.samples) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.z < minZ) minZ = s.z;
      if (s.z > maxZ) maxZ = s.z;
    }
    const pad = 28;
    this.trackBounds = {
      minX: minX - pad,
      maxX: maxX + pad,
      minZ: minZ - pad,
      maxZ: maxZ + pad,
    };
  }

  private normCoord(x: number, z: number): { x: number; z: number } {
    const b = this.trackBounds;
    return {
      x: (x - b.minX) / Math.max(1, b.maxX - b.minX),
      z: (z - b.minZ) / Math.max(1, b.maxZ - b.minZ),
    };
  }

  public getTrackMinimapPoints(): Array<{ x: number; z: number }> {
    const pts: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < this.track.samples.length; i += 4) {
      const s = this.track.samples[i];
      pts.push(this.normCoord(s.x, s.z));
    }
    return pts;
  }

  private initRenderer(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.camera = new THREE.PerspectiveCamera(58, w / Math.max(1, h), 0.25, 1900);
  }

  private initScene(): void {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#5e7168');
    scene.fog = new THREE.FogExp2('#5e7168', 0.0038);
    this.scene = scene;

    // Zero-dependency procedural studio environment map on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();
    this.disposables.push(envTex);

    // 1. Physically-inspired Rayleigh + Mie Atmospheric Scattering Sky Dome (expanded horizon)
    const skyMat = createAtmosphericSkyMaterial();
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1250, 28, 18), skyMat);
    scene.add(skyMesh);
    this.disposables.push(skyMesh.geometry, skyMat);

    // 2. Raymarched Volumetric Cloud Layer drifting over the expanded alpine forest valley
    const cloudMat = createVolumetricCloudMaterial();
    const cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(1150, 28, 16), cloudMat);
    scene.add(cloudMesh);
    this.cloudMat = cloudMat;
    this.disposables.push(cloudMesh.geometry, cloudMat);

    // Balanced misty forest canopy lighting rig (cool emerald sky fill + warm sun break)
    const hemi = new THREE.HemisphereLight('#8db2a2', '#263022', 0.96);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#ffe2b0', 2.25);
    sun.position.set(-140, 120, -260);
    sun.castShadow = true;
    const shadowSize = this.isSoftwareGl ? 1024 : 2048;
    sun.shadow.mapSize.width = shadowSize;
    sun.shadow.mapSize.height = shadowSize;
    sun.shadow.radius = 4.5;
    const d = 64;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 380;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.035;
    scene.add(sun);
    scene.add(sun.target);
    this.sunLight = sun;

    // Subtle cool-amber mist rim light through pine trunks
    const rim = new THREE.DirectionalLight('#9ec7b3', 0.72);
    rim.position.set(120, 48, 180);
    scene.add(rim);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const roadTex = createRoadTextures(maxAniso);
    const barkTex = createBarkTextures(maxAniso);
    const mudTex = createMudTextures(maxAniso);
    const leatherTex = createWornLeatherTextures(maxAniso);
    const forestFloorTex = createForestFloorTextures(maxAniso);
    const mossyRockTex = createMossyRockTextures(maxAniso);
    const tireTex = createTireTextures(maxAniso);
    const carbonTex = createCarbonFiberTexture(maxAniso);
    const steelTex = createSteelTrussTexture(maxAniso);
    const hazardBaseTex = createHazardBaseTexture(maxAniso);
    const flagTex = createFlagTexture(maxAniso);
    const bannerTex = createStartBannerTexture(maxAniso);
    const checkeredTex = createCheckeredLineTexture(maxAniso);
    const boostTex = createBoostPadTexture(maxAniso);
    const shadowTex = createContactShadowTexture();
    const needleTex = createPineNeedleBranchTexture(maxAniso);
    const birchBarkTex = createBirchBarkTextures(maxAniso);
    const birchLeafTex = createBroadleafClusterTexture(maxAniso, 'birch');
    const oakLeafTex = createBroadleafClusterTexture(maxAniso, 'oak');
    const woodWallTex = createWoodCabinTextures(maxAniso);
    const shingleTex = createRoofShingleTextures(maxAniso);
    const fernTex = createFernFrondTexture(maxAniso);
    const canopyShadowTex = createSoftCanopyShadowTexture();
    this.disposables.push(
      roadTex.map,
      roadTex.bumpMap,
      roadTex.roughnessMap,
      barkTex.map,
      barkTex.normalMap,
      barkTex.roughnessMap,
      birchBarkTex.map,
      birchBarkTex.normalMap,
      birchBarkTex.roughnessMap,
      birchLeafTex,
      oakLeafTex,
      woodWallTex.map,
      woodWallTex.normalMap,
      woodWallTex.roughnessMap,
      shingleTex.map,
      shingleTex.normalMap,
      shingleTex.roughnessMap,
      mudTex.map,
      mudTex.normalMap,
      mudTex.roughnessMap,
      leatherTex.map,
      leatherTex.normalMap,
      leatherTex.roughnessMap,
      forestFloorTex.map,
      forestFloorTex.normalMap,
      forestFloorTex.roughnessMap,
      mossyRockTex.map,
      mossyRockTex.normalMap,
      mossyRockTex.roughnessMap,
      tireTex.map,
      tireTex.bumpMap,
      carbonTex,
      steelTex,
      hazardBaseTex,
      flagTex,
      bannerTex,
      checkeredTex,
      boostTex,
      shadowTex,
      needleTex,
      fernTex,
      canopyShadowTex
    );

    // Wet mossy granite PBR material for cliffs, arches, and boulders
    const sandstoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: mossyRockTex.map,
      normalMap: mossyRockTex.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: mossyRockTex.roughnessMap,
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    });
    this.sandstoneMat = sandstoneMat;

    // Furrowed cedar/redwood bark PBR material for Douglas fir & oak trunks
    this.barkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barkTex.map,
      normalMap: barkTex.normalMap,
      normalScale: new THREE.Vector2(1.65, 1.65),
      roughnessMap: barkTex.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
    });

    // Papery white-and-charcoal PBR bark material for Silver Birch / Aspen trees
    this.birchBarkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: birchBarkTex.map,
      normalMap: birchBarkTex.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: birchBarkTex.roughnessMap,
      roughness: 0.84,
      metalness: 0.02,
    });

    // Legacy fallback material reference
    this.pineCanopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    });

    // Alpha-cut wind-animated foliage materials for 3 distinct tree species
    this.needleTuftMat = createWindSwayMaterial('#ffffff', 0.16, 1.8, false, needleTex, 0.36);
    this.needleTuftDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: needleTex,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
    });
    this.birchLeafMat = createWindSwayMaterial('#ffffff', 0.2, 2.2, false, birchLeafTex, 0.34);
    this.birchLeafDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: birchLeafTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
    });
    this.oakLeafMat = createWindSwayMaterial('#ffffff', 0.14, 1.6, false, oakLeafTex, 0.34);
    this.oakLeafDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: oakLeafTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
    });

    // Soft dappled radial forest canopy ground shadow beneath every tree
    this.canopyShadowMat = new THREE.MeshBasicMaterial({
      map: canopyShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.terrainMat = createSplatTerrainMaterial(
      forestFloorTex.map,
      mudTex.map,
      mossyRockTex.map,
      mudTex.map
    );
    this.terrainMat.uniforms.uFogDensity.value = 0.0038;
    this.waterMat = createOasisWaterMaterial();
    // Alpha-cut serrated woodland fern fronds swaying gently in the forest breeze
    this.windScrubMat = createWindSwayMaterial('#ffffff', 0.18, 2.2, false, fernTex, 0.34);
    this.windFlagMat = createWindSwayMaterial('#ffffff', 0.36, 4.4, true, flagTex, 0.0);
    this.fogLayerMat = createVolumetricFogLayerMaterial();
    this.godRayMat = createGodRayMaterial();

    this.chunkRockGeo = createBoulderGeometry(1.45);
    this.chunkScrubGeo = createFernGeometry();
    this.pineTrunkGeo = createPineTrunkGeometry();
    this.birchTrunkGeo = createBirchTrunkGeometry();
    this.oakTrunkGeo = createOakTrunkGeometry();
    this.pineCanopyGeo = createPineCanopyGeometry();
    this.needleTuftGeo = createNeedleTuftGeometry();
    this.canopyShadowGeo = new THREE.PlaneGeometry(11.5, 11.5);
    this.canopyShadowGeo.rotateX(-Math.PI / 2);

    this.disposables.push(
      sandstoneMat,
      this.barkMat,
      this.birchBarkMat,
      this.pineCanopyMat,
      this.needleTuftMat,
      this.needleTuftDepthMat,
      this.birchLeafMat,
      this.birchLeafDepthMat,
      this.oakLeafMat,
      this.oakLeafDepthMat,
      this.canopyShadowMat,
      this.terrainMat,
      this.waterMat,
      this.windScrubMat,
      this.windFlagMat,
      this.fogLayerMat,
      this.godRayMat,
      this.chunkRockGeo,
      this.chunkScrubGeo,
      this.pineTrunkGeo,
      this.birchTrunkGeo,
      this.oakTrunkGeo,
      this.pineCanopyGeo,
      this.needleTuftGeo,
      this.canopyShadowGeo
    );

    // Build grounded wooden cabins & ranger lodges around the expanded alpine valley
    this.buildWoodenCabins(woodWallTex, shingleTex, sandstoneMat, shadowTex);

    // 1. Streamed splat-mapped forest terrain chunks & Poisson-scattered pine forest props
    this.updateStreamedChunks(0, 0);

    // 2. Rain-rippled woodland ponds (Water Shader)
    this.buildOasisLagoons();

    // 3. Smooth crowned banked spline road mesh + wet PBR mud embankment skirts + guardrails
    this.buildRoadRibbon(
      roadTex.map,
      roadTex.bumpMap,
      roadTex.roughnessMap,
      mudTex.map,
      mudTex.normalMap,
      mudTex.roughnessMap
    );

    // 4. Start/Finish checkered rally gantry with wind-rippling woven flags & hazard chevron bases
    const startSample = sampleTrackAtS(this.track, 0);
    const gantry = createStartGantry(bannerTex, this.track.halfWidth, this.windFlagMat, {
      steelMap: steelTex,
      baseMap: hazardBaseTex,
    });
    gantry.position.set(startSample.x, startSample.y, startSample.z);
    gantry.rotation.y = startSample.yaw;
    scene.add(gantry);

    // Start line checkered strip sitting cleanly above crowned spline surface
    const finishLineGeo = new THREE.PlaneGeometry(this.track.halfWidth * 1.65, 2.3);
    const finishLineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: checkeredTex,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const finishLine = new THREE.Mesh(finishLineGeo, finishLineMat);
    finishLine.rotation.x = -Math.PI / 2;
    finishLine.rotation.z = -startSample.yaw;
    finishLine.position.set(startSample.x, roadSurfaceHeightAt(startSample, 0) + 0.11, startSample.z);
    finishLine.renderOrder = 2;
    scene.add(finishLine);

    // 5. Mossy granite canyon arches spanning the forest track
    for (const archSpec of this.track.arches) {
      const arch = createCanyonArch(archSpec.span, archSpec.height, sandstoneMat);
      arch.position.set(archSpec.x, archSpec.y, archSpec.z);
      arch.rotation.y = archSpec.yaw;
      scene.add(arch);
    }

    // 6. Distant misty granite peaks framing the expanded alpine valley horizon
    const mesaConfigs: Array<[number, number, number, number]> = [
      [-230, -340, 88, 72],
      [60, -760, 125, 96],
      [340, -780, 118, 92],
      [650, -610, 112, 86],
      [780, -320, 108, 84],
      [760, 20, 120, 92],
      [690, 340, 115, 88],
      [440, 620, 112, 86],
      [140, 650, 118, 92],
      [-180, 500, 98, 76],
      [-290, 140, 102, 78],
      [-310, -140, 96, 74],
      [255, -245, 42, 34],
      [195, 165, 38, 30],
    ];
    for (const [mx, mz, mr, mh] of mesaConfigs) {
      const mesa = createMesaMesh(mr, mh, sandstoneMat);
      mesa.position.x = mx;
      mesa.position.z = mz;
      scene.add(mesa);
    }

    // 7. Trackside chevron turn markers (InstancedMesh)
    this.buildTurnChevrons();

    // 8. Interactive track props: boost pads, jump ramps, canisters, hazards
    this.buildTrackProps(boostTex, sandstoneMat, shadowTex);

    // 9. Composite 3D bikes + riders with knobby tire, carbon-fiber & worn leather PBR maps
    const bikeTextures = {
      tireMap: tireTex.map,
      tireBump: tireTex.bumpMap,
      carbonMap: carbonTex,
      leatherMap: leatherTex.map,
      leatherNormal: leatherTex.normalMap,
      leatherRough: leatherTex.roughnessMap,
    };
    for (const bike of this.sim.bikes) {
      const rig = createBikeRig(bike.color, bike.accentColor, shadowTex, bikeTextures);
      rig.root.position.set(bike.x, bike.y, bike.z);
      rig.root.rotation.y = bike.yaw;
      scene.add(rig.root);
      this.bikeRigs.set(bike.id, rig);
    }

    // 10. Pooled mud/spray particle ring buffer (zero-GC InstancedMesh)
    const partGeo = new THREE.DodecahedronGeometry(0.28, 0);
    const partMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
    });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, PARTICLE_COUNT);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    scene.add(this.particleMesh);
    this.disposables.push(partGeo, partMat);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        color: new THREE.Color('#4a3828'),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _dustColor);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;

    // 11. Drifting soft volumetric forest mist sheets & canopy god-ray sunbeam shafts
    this.buildVolumetricFogLayers();
    this.buildGodRays();

    // 12. 400,000 individual instanced curved grass blades carpeting the valley meadows (1 draw call)
    this.buildInstancedGrassField();

    // 13. Sky Boids Flocking Swarm (260 animated flapping birds wheeling overhead)
    this.buildBirdSwarm();

    // 14. Rain streaks & wet-road splash ripple rings
    this.buildRainSystem();

    // 15. Fullscreen radial motion blur + cinematic color grading post-processing pass
    this.initMotionBlurPass();

    // Pre-warm shaders on GPU only (skip on software WebGL)
    if (!this.isSoftwareGl) {
      this.renderer.compile(scene, this.camera);
    }
  }

  private buildVolumetricFogLayers(): void {
    const heights = [6.5, 16.0];
    for (const fy of heights) {
      const geo = new THREE.PlaneGeometry(1550, 1550);
      geo.rotateX(-Math.PI / 2);
      const mist = new THREE.Mesh(geo, this.fogLayerMat);
      mist.position.set(220, fy, -60);
      mist.renderOrder = 5;
      this.scene.add(mist);
      this.disposables.push(geo);
    }
  }

  private buildGodRays(): void {
    const rayStations = [0.03, 0.1, 0.18, 0.27, 0.36, 0.46, 0.56, 0.66, 0.76, 0.86, 0.94];
    const rayGeo = new THREE.PlaneGeometry(28, 76);
    this.disposables.push(rayGeo);

    for (let i = 0; i < rayStations.length; i++) {
      const s = sampleTrackAtS(this.track, this.track.length * rayStations[i]);
      const side = i % 2 === 0 ? -1 : 1;
      const offset = this.track.halfWidth * (0.4 + (i % 3) * 0.45) * side;
      const mesh = new THREE.Mesh(rayGeo, this.godRayMat);
      mesh.position.set(s.x + s.rx * offset, s.y + 24, s.z + s.rz * offset);
      mesh.rotation.y = s.yaw + side * 0.32;
      mesh.rotation.z = 0.28;
      mesh.rotation.x = -0.14;
      mesh.renderOrder = 6;
      this.scene.add(mesh);
    }
  }

  private buildInstancedGrassField(): void {
    const buffers = generateInstancedGrass(this.track, this.oasisCenters, GRASS_BLADE_COUNT);
    this.grassCount = buffers.count;

    // 1-triangle razor-sharp curved tapered grass blade (3 verts, 1 draw call for 400k blades!)
    const instGeo = new THREE.InstancedBufferGeometry();
    const basePos = new Float32Array([
      -0.075, 0.0, 0.0,
       0.075, 0.0, 0.0,
       0.0,   0.92, 0.0,
    ]);
    const baseUv = new Float32Array([
      0.0, 0.0,
      1.0, 0.0,
      0.5, 1.0,
    ]);
    instGeo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
    instGeo.setAttribute('uv', new THREE.BufferAttribute(baseUv, 2));
    instGeo.setAttribute('aBladePos', new THREE.InstancedBufferAttribute(buffers.positions, 4));
    instGeo.setAttribute('aBladeData', new THREE.InstancedBufferAttribute(buffers.attributes, 4));
    instGeo.instanceCount = buffers.count;

    this.grassMat = createInstancedGrassMaterial();
    const grassMesh = new THREE.Mesh(instGeo, this.grassMat);
    grassMesh.frustumCulled = false;
    grassMesh.renderOrder = 1;
    grassMesh.name = 'instanced-grass-400k';
    this.scene.add(grassMesh);
    this.disposables.push(instGeo, this.grassMat);
  }

  private buildWoodenCabins(
    woodWallTex: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture },
    shingleTex: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture },
    stoneMat: THREE.MeshStandardMaterial,
    shadowTex: THREE.CanvasTexture
  ): void {
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: woodWallTex.map,
      normalMap: woodWallTex.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: woodWallTex.roughnessMap,
      roughness: 0.86,
      metalness: 0.03,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: shingleTex.map,
      normalMap: shingleTex.normalMap,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughnessMap: shingleTex.roughnessMap,
      roughness: 0.82,
      metalness: 0.05,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#4c3220',
      roughness: 0.84,
      metalness: 0.04,
    });
    const doorMat = new THREE.MeshStandardMaterial({
      color: '#342014',
      roughness: 0.72,
      metalness: 0.08,
    });
    const windowMat = new THREE.MeshStandardMaterial({
      color: '#ffe8b0',
      emissive: '#ffaa44',
      emissiveIntensity: 1.55,
      roughness: 0.14,
      metalness: 0.25,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.56,
    });
    const houseMats: HouseMaterials = {
      wallMat,
      roofMat,
      stoneMat,
      trimMat,
      windowMat,
      doorMat,
      shadowMat,
    };
    this.disposables.push(wallMat, roofMat, trimMat, doorMat, windowMat, shadowMat);

    this.chimneyTops = [];
    for (const c of this.cabins) {
      const { group, chimneyTop } = createWoodenHouse(houseMats, c.variant);
      const groundY = desertTerrainHeight(c.x, c.z, c.distFromRoad, c.nearestY);
      group.position.set(c.x, groundY - 0.12, c.z);
      group.rotation.y = c.yaw;
      group.scale.setScalar(c.scale);
      this.scene.add(group);

      // Compute exact world chimney emitter position
      group.updateMatrixWorld(true);
      const worldChim = chimneyTop.clone().applyMatrix4(group.matrixWorld);
      this.chimneyTops.push(worldChim);
    }

    // Animated rising curling chimney smoke puffs across all wooden cabins
    const puffsPerCabin = 6;
    const totalPuffs = this.chimneyTops.length * puffsPerCabin;
    if (totalPuffs > 0) {
      const smokeGeo = new THREE.IcosahedronGeometry(0.45, 1);
      const smokeMat = new THREE.MeshBasicMaterial({
        color: '#dbe4df',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      });
      this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, totalPuffs);
      this.smokeMesh.frustumCulled = false;
      this.smokeMesh.renderOrder = 6;
      this.scene.add(this.smokeMesh);
      this.disposables.push(smokeGeo, smokeMat);

      for (let i = 0; i < this.chimneyTops.length; i++) {
        const top = this.chimneyTops[i];
        for (let p = 0; p < puffsPerCabin; p++) {
          this.smokePuffs.push({
            cx: top.x,
            cy: top.y,
            cz: top.z,
            age: p / puffsPerCabin,
            speed: 0.2 + (p % 3) * 0.04,
            drift: (i * 1.7 + p * 0.9) % (Math.PI * 2),
          });
        }
      }
    }
  }

  private updateChimneySmoke(dt: number): void {
    if (!this.smokeMesh) return;
    _quat.identity();
    for (let i = 0; i < this.smokePuffs.length; i++) {
      const s = this.smokePuffs[i];
      s.age = (s.age + dt * s.speed) % 1;
      const k = s.age;
      const px = s.cx + k * 4.5 + Math.sin(k * 6.0 + s.drift) * 0.6;
      const py = s.cy + k * 8.5;
      const pz = s.cz + k * 2.2 + Math.cos(k * 5.0 + s.drift) * 0.45;
      const sc = 0.65 + k * 2.6;
      _vecA.set(px, py, pz);
      _scale.setScalar(sc * (1 - k * 0.35));
      _mat4.compose(_vecA, _quat, _scale);
      this.smokeMesh.setMatrixAt(i, _mat4);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
  }

  private buildBirdSwarm(): void {
    const birdCount = 260;
    this.flock = new BoidsFlock(0, 32, -92, { count: birdCount });
    const birdGeo = createBirdGeometry();
    const phases = new Float32Array(birdCount);
    // Notice: per-instance wingbeat phase attribute!
    for (let i = 0; i < birdCount; i++) {
      phases[i] = this.flock.boids[i].phase;
    }
    birdGeo.setAttribute('aFlapPhase', new THREE.InstancedBufferAttribute(phases, 1));

    this.birdMat = createBirdFlockMaterial();
    this.birdMesh = new THREE.InstancedMesh(birdGeo, this.birdMat, birdCount);
    this.birdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.birdMesh.frustumCulled = false;
    this.birdMesh.renderOrder = 4;
    this.scene.add(this.birdMesh);
    this.disposables.push(birdGeo, this.birdMat);

    this.updateBirdSwarm(0.016, 0, 2, -92);
  }

  private updateBirdSwarm(dt: number, anchorX: number, anchorY: number, anchorZ: number): void {
    if (!this.flock || !this.birdMesh) return;
    this.flock.step(dt, anchorX, anchorY, anchorZ);

    const boids = this.flock.boids;
    for (let i = 0; i < boids.length; i++) {
      const b = boids[i];
      _vecA.set(b.x, b.y, b.z);
      this.birdForward.set(b.vx, b.vy, b.vz).normalize();
      _vecB.copy(_vecA).add(this.birdForward);
      this.birdLookMat.lookAt(_vecB, _vecA, this.birdUp);
      _quat.setFromRotationMatrix(this.birdLookMat);
      this.birdRollQuat.setFromAxisAngle(this.birdAxisZ, b.bank);
      _quat.multiply(this.birdRollQuat);

      const sc = 0.85 + (i % 5) * 0.14;
      _scale.set(sc, sc, sc);
      _mat4.compose(_vecA, _quat, _scale);
      this.birdMesh.setMatrixAt(i, _mat4);
    }
    this.birdMesh.instanceMatrix.needsUpdate = true;
  }

  private buildRainSystem(): void {
    // Thin diagonal translucent rain streak quads (consistent crisp width on all GPUs/SwiftShader)
    const rainGeo = new THREE.PlaneGeometry(0.02, 1.0);
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#d8eefc',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
    this.rainMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.renderOrder = 10;
    this.scene.add(this.rainMesh);
    this.disposables.push(rainGeo, rainMat);

    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 90,
        y: Math.random() * 34,
        z: (Math.random() - 0.5) * 90,
        speed: 36 + Math.random() * 16,
        len: 1.5 + Math.random() * 1.4,
      });
    }

    // Expanding rainwater splash rings popping across wet tarmac ahead of the rider
    const splashGeo = new THREE.RingGeometry(0.22, 0.3, 12);
    splashGeo.rotateX(-Math.PI / 2);
    const splashMat = new THREE.MeshBasicMaterial({
      color: '#e2e8f0',
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.splashMesh = new THREE.InstancedMesh(splashGeo, splashMat, SPLASH_COUNT);
    this.splashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.renderOrder = 4;
    this.scene.add(this.splashMesh);
    this.disposables.push(splashGeo, splashMat);

    for (let i = 0; i < SPLASH_COUNT; i++) {
      this.splashes.push({
        x: (Math.random() - 0.5) * 20,
        y: 0.14,
        z: -Math.random() * 36,
        age: Math.random() * 0.45,
        maxAge: 0.36 + Math.random() * 0.24,
      });
    }
  }

  private initMotionBlurPass(): void {
    const db = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(db);
    const rtW = Math.max(1, Math.floor(db.x));
    const rtH = Math.max(1, Math.floor(db.y));

    this.sceneTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: this.renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.motionBlurMat = createMotionBlurMaterial();
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(quadGeo, this.motionBlurMat);
    this.postScene = new THREE.Scene();
    this.postScene.add(quad);
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.disposables.push(this.sceneTarget, this.motionBlurMat, quadGeo);
  }

  private updateRain(dt: number, focusX: number, focusY: number, focusZ: number, bikeSpeed: number): void {
    const halfSpan = 45;
    const minY = focusY - 2;
    const maxY = focusY + 32;
    const spanY = maxY - minY;
    const windX = 3.8;
    const windZ = 1.6 + bikeSpeed * 0.14;

    // Tilt rain streaks slightly along desert crosswind + rider speed
    _euler.set(Math.min(0.28, 0.04 + bikeSpeed * 0.003), 0, -0.14);
    _quat.setFromEuler(_euler);

    for (let i = 0; i < RAIN_COUNT; i++) {
      const r = this.rainDrops[i];
      r.x += windX * dt;
      r.y -= r.speed * dt;
      r.z += windZ * dt;

      if (r.y < minY) {
        r.y += spanY;
        r.x = focusX + (Math.random() - 0.5) * halfSpan * 2;
        r.z = focusZ + (Math.random() - 0.5) * halfSpan * 2 - 12;
      }
      if (r.x < focusX - halfSpan) r.x += halfSpan * 2;
      else if (r.x > focusX + halfSpan) r.x -= halfSpan * 2;
      if (r.z < focusZ - halfSpan - 12) r.z += halfSpan * 2;
      else if (r.z > focusZ + halfSpan - 12) r.z -= halfSpan * 2;

      // Hide drops passing too close to the camera lens so no chunky vertical ribbon appears
      const dxCam = r.x - this.camera.position.x;
      const dyCam = r.y - this.camera.position.y;
      const dzCam = r.z - this.camera.position.z;
      if (dxCam * dxCam + dyCam * dyCam + dzCam * dzCam < 18) {
        _mat4.makeScale(0, 0, 0);
      } else {
        _vecA.set(r.x, r.y, r.z);
        _scale.set(1, r.len, 1);
        _mat4.compose(_vecA, _quat, _scale);
      }
      this.rainMesh.setMatrixAt(i, _mat4);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;

    // Popping rainwater splash rings along road ahead of player
    _quat.identity();
    for (let i = 0; i < SPLASH_COUNT; i++) {
      const sp = this.splashes[i];
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        sp.age = 0;
        sp.x = focusX + (Math.random() - 0.5) * 20;
        sp.z = focusZ + 2 - Math.random() * 34;
        const proj = this.nearestTrackSample(sp.x, sp.z);
        sp.y = proj.dist <= this.track.halfWidth + 1.5 ? proj.y + 0.19 : -100;
      }
      if (sp.y < -50) {
        _mat4.makeScale(0, 0, 0);
      } else {
        const k = sp.age / sp.maxAge;
        const s = 0.25 + k * 1.45;
        _vecA.set(sp.x, sp.y, sp.z);
        _scale.set(s, 1, s);
        _mat4.compose(_vecA, _quat, _scale);
      }
      this.splashMesh.setMatrixAt(i, _mat4);
    }
    this.splashMesh.instanceMatrix.needsUpdate = true;
  }

  private nearestTrackSample(wx: number, wz: number): { dist: number; y: number } {
    const samples = this.track.samples;
    let bestDistSq = Infinity;
    let bestY = 0;
    for (let k = 0; k < samples.length; k += 2) {
      const s = samples[k];
      const dx = wx - s.x;
      const dz = wz - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestY = s.y;
      }
    }
    return { dist: Math.sqrt(bestDistSq), y: bestY };
  }

  private oasisFactorAt(wx: number, wz: number): number {
    let best = 0;
    for (const o of this.oasisCenters) {
      const nx = (wx - o.x) / o.rx;
      const nz = (wz - o.z) / o.rz;
      const d = Math.hypot(nx, nz);
      if (d < 1.65) {
        const f = Math.max(0, 1 - d / 1.65);
        if (f > best) best = f;
      }
    }
    return best;
  }

  private buildOasisLagoons(): void {
    for (const o of this.oasisCenters) {
      const geo = new THREE.PlaneGeometry(o.rx * 2.1, o.rz * 2.1, 22, 22);
      const mesh = new THREE.Mesh(geo, this.waterMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(o.x, o.y, o.z);
      mesh.renderOrder = 1;
      this.scene.add(mesh);
      this.disposables.push(geo);
    }
  }

  private updateStreamedChunks(focusX: number, focusZ: number): void {
    const delta = this.chunkManager.update(focusX, focusZ);
    for (const key of delta.unload) {
      const grp = this.chunkGroups.get(key);
      if (grp) {
        this.scene.remove(grp);
        grp.traverse((obj) => {
          if (
            obj instanceof THREE.Mesh &&
            obj.geometry !== this.chunkRockGeo &&
            obj.geometry !== this.chunkScrubGeo &&
            obj.geometry !== this.pineTrunkGeo &&
            obj.geometry !== this.birchTrunkGeo &&
            obj.geometry !== this.oakTrunkGeo &&
            obj.geometry !== this.pineCanopyGeo &&
            obj.geometry !== this.needleTuftGeo &&
            obj.geometry !== this.canopyShadowGeo
          ) {
            obj.geometry.dispose();
          }
        });
        this.chunkGroups.delete(key);
      }
    }
    for (const coord of delta.load) {
      const grp = this.createDesertChunk(coord.cx, coord.cz);
      this.chunkGroups.set(coord.key, grp);
      this.scene.add(grp);
    }
  }

  private createDesertChunk(cx: number, cz: number): THREE.Group {
    const size = this.chunkManager.chunkSize;
    const minX = cx * size;
    const minZ = cz * size;
    const segs = 36;
    const rowStride = segs + 1;

    const grp = new THREE.Group();

    // 1. Splat-mapped forest terrain patch (`aSplat`: R=Mossy Floor, G=Wet Mud Shoulder, B=Mossy Granite, A=Pond Mud Bank)
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const splats = new Float32Array(pos.count * 4);
    const heights = new Float32Array(pos.count);

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i) + minX + size * 0.5;
      const vz = pos.getZ(i) + minZ + size * 0.5;
      const nearest = this.nearestTrackSample(vx, vz);
      let h = desertTerrainHeight(vx, vz, nearest.dist, nearest.y);

      // Carve gentle woodland pond basin depression
      const oasis = this.oasisFactorAt(vx, vz);
      if (oasis > 0 && nearest.dist > this.track.halfWidth + 4.5) {
        const targetBed = -3.2;
        const blend = Math.min(1, oasis * 1.55);
        h = h + (targetBed - h) * blend * blend * (3 - 2 * blend);
      }
      heights[i] = h;
      pos.setXYZ(i, vx, h, vz);

      // Splat weights: R=mossy pine floor, G=churned mud shoulders, B=wet mossy granite cliff, A=muddy pond bank
      const mudShoulderW = Math.max(0, 1 - Math.max(0, nearest.dist - this.track.halfWidth) / 14);
      const rockW = Math.max(0, Math.min(1, (h - 11) / 17));
      const pondMudW = Math.min(1, oasis * 1.9);
      const floorW = Math.max(0.18, 1 - mudShoulderW * 0.72 - rockW * 0.65 - pondMudW * 0.85);

      splats[i * 4] = floorW;
      splats[i * 4 + 1] = mudShoulderW;
      splats[i * 4 + 2] = rockW;
      splats[i * 4 + 3] = pondMudW;
    }
    geo.setAttribute('aSplat', new THREE.BufferAttribute(splats, 4));
    geo.computeVertexNormals();

    const terrainMesh = new THREE.Mesh(geo, this.terrainMat);
    terrainMesh.receiveShadow = true;
    grp.add(terrainMesh);

    // Bilinear sample against exact rendered chunk height grid so trees & boulders never float
    const sampleGridHeight = (wx: number, wz: number): number => {
      const fx = Math.max(0, Math.min(segs - 0.0001, ((wx - minX) / size) * segs));
      const fz = Math.max(0, Math.min(segs - 0.0001, ((wz - minZ) / size) * segs));
      const ix = Math.floor(fx);
      const iz = Math.floor(fz);
      const tx = fx - ix;
      const tz = fz - iz;
      const h00 = heights[iz * rowStride + ix];
      const h10 = heights[iz * rowStride + ix + 1];
      const h01 = heights[(iz + 1) * rowStride + ix];
      const h11 = heights[(iz + 1) * rowStride + ix + 1];
      return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
    };

    // 2. Dense Bridson Poisson Disk Scattering for 3 tree species (Fir, Birch, Oak), boulders & ferns
    const chunkSeed = ((cx * 73856093) ^ (cz * 19349663) ^ 2026) >>> 0;
    const scatterPts = poissonDiskScatter(minX, minZ, size, size, 9.6, chunkSeed, 14, 78);

    const rockMats: THREE.Matrix4[] = [];
    const scrubMats: THREE.Matrix4[] = [];
    const scrubColors: THREE.Color[] = [];
    const pineMats: THREE.Matrix4[] = [];
    const pineColors: THREE.Color[] = [];
    const birchMats: THREE.Matrix4[] = [];
    const birchColors: THREE.Color[] = [];
    const oakMats: THREE.Matrix4[] = [];
    const oakColors: THREE.Color[] = [];

    const scrubPalette = ['#bdd9ad', '#a4c896', '#cde3bc', '#90b886'];
    const pinePalette = ['#9db897', '#89a886', '#acc4a4', '#7d9b7c', '#98b493'];
    const birchPalette = ['#f7dfa0', '#edd086', '#ffe7b2', '#dfd28e', '#f2c87e'];
    const oakPalette = ['#b4cc9c', '#9ebc88', '#c6d29d', '#a2b782', '#c8ba8c'];

    for (let i = 0; i < scatterPts.length; i++) {
      const pt = scatterPts[i];
      const nearest = this.nearestTrackSample(pt.x, pt.z);
      if (nearest.dist < this.track.halfWidth + 4.8) continue;
      if (this.oasisFactorAt(pt.x, pt.z) > 0.35) continue;

      // Keep clearings open right around wooden cabins & front porches
      let nearCabin = false;
      for (let ci = 0; ci < this.cabins.length; ci++) {
        const c = this.cabins[ci];
        if ((pt.x - c.x) * (pt.x - c.x) + (pt.z - c.z) * (pt.z - c.z) < 16 * 16) {
          nearCabin = true;
          break;
        }
      }
      if (nearCabin) continue;

      const py = sampleGridHeight(pt.x, pt.z);
      const kind = (i + Math.abs(cx * 3 + cz * 7)) % 10;

      if (kind < 7) {
        // Assign 3 distinct woodland tree species in natural groves: Fir, Birch, Oak
        const sc = 0.92 + ((i * 17) % 10) * 0.095;
        const yaw = (i * 2.39996) % (Math.PI * 2);
        const tiltX = (((i * 13) % 7) - 3) * 0.015;
        const tiltZ = (((i * 19) % 7) - 3) * 0.015;
        _euler.set(tiltX, yaw, tiltZ);
        _quat.setFromEuler(_euler);
        _vecA.set(pt.x, py - 1.35, pt.z);
        _scale.set(
          sc * (0.98 + ((i * 7) % 5) * 0.05),
          sc * (0.98 + ((i * 11) % 7) * 0.06),
          sc * (0.98 + ((i * 7) % 5) * 0.05)
        );
        const m = new THREE.Matrix4();
        m.compose(_vecA, _quat, _scale);

        const speciesPick = (i * 3 + Math.abs(cx + cz * 5)) % 4;
        if (speciesPick === 0) {
          birchMats.push(m);
          birchColors.push(new THREE.Color(birchPalette[i % birchPalette.length]));
        } else if (speciesPick === 1) {
          oakMats.push(m);
          oakColors.push(new THREE.Color(oakPalette[i % oakPalette.length]));
        } else {
          pineMats.push(m);
          pineColors.push(new THREE.Color(pinePalette[i % pinePalette.length]));
        }
      } else if (kind === 7 && nearest.dist > this.track.barrierHalfWidth + 2.5) {
        const sx = 0.78 + ((i * 17) % 10) * 0.14;
        const sy = 0.65 + ((i * 13) % 10) * 0.12;
        const sz = 0.82 + ((i * 23) % 10) * 0.13;
        _euler.set(0.15, (i * 2.1) % (Math.PI * 2), -0.1);
        _quat.setFromEuler(_euler);
        _vecA.set(pt.x, py - sy * 0.38, pt.z);
        _scale.set(sx, sy, sz);
        const m = new THREE.Matrix4();
        m.compose(_vecA, _quat, _scale);
        rockMats.push(m);
      } else {
        const sc = 0.85 + ((i * 7) % 8) * 0.14;
        _euler.set(0, (i * 1.4) % (Math.PI * 2), 0);
        _quat.setFromEuler(_euler);
        _vecA.set(pt.x, py - 0.12, pt.z);
        _scale.set(sc * 1.15, sc * 1.0, sc * 1.15);
        const m = new THREE.Matrix4();
        m.compose(_vecA, _quat, _scale);
        scrubMats.push(m);
        scrubColors.push(new THREE.Color(scrubPalette[i % scrubPalette.length]));
      }
    }

    const addTreeSpecies = (
      mats: THREE.Matrix4[],
      colors: THREE.Color[],
      trunkGeo: THREE.BufferGeometry,
      trunkMat: THREE.MeshStandardMaterial,
      leafMat: THREE.ShaderMaterial,
      leafDepthMat: THREE.MeshDepthMaterial,
      tuftOffsets: TuftPlacement[],
      shadowScale: number,
      shadeGain: number
    ) => {
      if (mats.length === 0) return;
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, mats.length);
      trunkInst.castShadow = true;
      trunkInst.receiveShadow = true;

      const shadowInst = new THREE.InstancedMesh(this.canopyShadowGeo, this.canopyShadowMat, mats.length);
      shadowInst.renderOrder = 1;

      const tuftInst = new THREE.InstancedMesh(
        this.needleTuftGeo,
        leafMat,
        mats.length * tuftOffsets.length
      );
      tuftInst.customDepthMaterial = leafDepthMat;
      tuftInst.castShadow = true;
      tuftInst.receiveShadow = true;

      const localMat = new THREE.Matrix4();
      const worldMat = new THREE.Matrix4();
      const lPos = new THREE.Vector3();
      const lEuler = new THREE.Euler();
      const lQuat = new THREE.Quaternion();
      const lScale = new THREE.Vector3();
      const tPos = new THREE.Vector3();
      const tQuat = new THREE.Quaternion();
      const tScale = new THREE.Vector3();
      const tuftCol = new THREE.Color();

      let ti = 0;
      mats.forEach((m, i) => {
        trunkInst.setMatrixAt(i, m);

        m.decompose(tPos, tQuat, tScale);
        lPos.set(tPos.x + 1.4, tPos.y + 1.48, tPos.z + 2.1);
        lEuler.set(0, i * 1.1, 0);
        lQuat.setFromEuler(lEuler);
        lScale.set(tScale.x * shadowScale, 1, tScale.z * shadowScale);
        localMat.compose(lPos, lQuat, lScale);
        shadowInst.setMatrixAt(i, localMat);

        const baseHue = colors[i];
        for (let k = 0; k < tuftOffsets.length; k++) {
          const tf = tuftOffsets[k];
          lPos.set(tf.x, tf.y, tf.z);
          lEuler.set(tf.rx, tf.ry, tf.rz);
          lQuat.setFromEuler(lEuler);
          lScale.setScalar(tf.s);
          localMat.compose(lPos, lQuat, lScale);
          worldMat.multiplyMatrices(m, localMat);
          tuftInst.setMatrixAt(ti, worldMat);

          tuftCol.copy(baseHue).multiplyScalar(tf.shade * shadeGain);
          tuftInst.setColorAt(ti, tuftCol);
          ti++;
        }
      });

      trunkInst.computeBoundingSphere();
      shadowInst.computeBoundingSphere();
      tuftInst.computeBoundingSphere();
      grp.add(trunkInst, shadowInst, tuftInst);
    };

    // 1. Towering Douglas Fir / Spruce with 28 alpha-cut needle tufts per tree
    addTreeSpecies(
      pineMats,
      pineColors,
      this.pineTrunkGeo,
      this.barkMat,
      this.needleTuftMat,
      this.needleTuftDepthMat,
      this.treeTuftOffsets,
      1.0,
      1.02
    );
    // 2. Papery-white Silver Birch / Aspen with sunlit golden alpha-cut leaves
    addTreeSpecies(
      birchMats,
      birchColors,
      this.birchTrunkGeo,
      this.birchBarkMat,
      this.birchLeafMat,
      this.birchLeafDepthMat,
      this.birchTuftOffsets,
      0.86,
      1.04
    );
    // 3. Ancient Gnarled Oak / Maple with wide spreading emerald-olive alpha-cut crowns
    addTreeSpecies(
      oakMats,
      oakColors,
      this.oakTrunkGeo,
      this.barkMat,
      this.oakLeafMat,
      this.oakLeafDepthMat,
      this.oakTuftOffsets,
      1.24,
      1.06
    );

    if (rockMats.length > 0) {
      const rockInst = new THREE.InstancedMesh(this.chunkRockGeo, this.sandstoneMat, rockMats.length);
      rockInst.castShadow = true;
      rockInst.receiveShadow = true;
      rockMats.forEach((m, i) => rockInst.setMatrixAt(i, m));
      rockInst.computeBoundingSphere();
      grp.add(rockInst);
    }

    if (scrubMats.length > 0) {
      const scrubInst = new THREE.InstancedMesh(this.chunkScrubGeo, this.windScrubMat, scrubMats.length);
      scrubInst.receiveShadow = true;
      scrubMats.forEach((m, i) => {
        scrubInst.setMatrixAt(i, m);
        scrubInst.setColorAt(i, scrubColors[i]);
      });
      scrubInst.computeBoundingSphere();
      grp.add(scrubInst);
    }

    return grp;
  }

  private buildRoadRibbon(
    map: THREE.CanvasTexture,
    bumpMap: THREE.CanvasTexture,
    roughnessMap: THREE.CanvasTexture,
    mudMap: THREE.CanvasTexture,
    mudNormal: THREE.CanvasTexture,
    mudRoughness: THREE.CanvasTexture
  ): void {
    const samples = this.track.samples;
    const n = samples.length;
    const halfW = this.track.halfWidth + 0.9;

    // 1. High-smoothness crowned, banked 3D spline roadway (9 cross-section verts)
    const roadOffsets = [
      -halfW,
      -halfW * 0.75,
      -halfW * 0.5,
      -halfW * 0.25,
      0,
      halfW * 0.25,
      halfW * 0.5,
      halfW * 0.75,
      halfW,
    ];
    const roadUs = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
    const rCols = roadOffsets.length;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      const v = i === n ? 1 : s.s / this.track.length;

      for (let j = 0; j < rCols; j++) {
        const lat = roadOffsets[j];
        const py = roadSurfaceHeightAt(s, lat) + 0.08;
        positions.push(s.x + s.rx * lat, py, s.z + s.rz * lat);
        uvs.push(roadUs[j], v);
      }

      if (i < n) {
        const rowA = i * rCols;
        const rowB = (i + 1) * rCols;
        for (let j = 0; j < rCols - 1; j++) {
          const a = rowA + j;
          const b = a + 1;
          const c = rowB + j;
          const d = c + 1;
          indices.push(a, b, c, b, d, c);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.wetRoadMat = createWetRoadMaterial(map, bumpMap, roughnessMap);
    const mesh = new THREE.Mesh(geo, this.wetRoadMat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.disposables.push(geo, this.wetRoadMat);

    // 2. Sloped wet mud embankment skirts with PBR normal + roughness maps blended into forest floor
    const skirtPos: number[] = [];
    const skirtUvs: number[] = [];
    const skirtIdx: number[] = [];
    const skirtW = 4.2;
    for (const side of [-1, 1]) {
      const baseVertex = skirtPos.length / 3;
      const innerLat = side * (halfW - 0.1);
      const outerLat = side * (halfW + skirtW);
      for (let i = 0; i <= n; i++) {
        const s = samples[i % n];
        const innerY = roadSurfaceHeightAt(s, innerLat) + 0.04;
        const outerY = s.y + side * halfW * Math.sin(s.bank) - 0.9;
        const ix = s.x + s.rx * innerLat;
        const iz = s.z + s.rz * innerLat;
        const ox = s.x + s.rx * outerLat;
        const oz = s.z + s.rz * outerLat;
        const uvScale = 0.085 / (mudMap.repeat.x || 1);
        skirtPos.push(ix, innerY, iz, ox, outerY, oz);
        skirtUvs.push(ix * uvScale, iz * uvScale, ox * uvScale, oz * uvScale);
        if (i < n) {
          const a = baseVertex + i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          skirtIdx.push(a, b, c, b, d, c);
        }
      }
    }
    const skirtGeo = new THREE.BufferGeometry();
    skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
    skirtGeo.setAttribute('uv', new THREE.Float32BufferAttribute(skirtUvs, 2));
    skirtGeo.setIndex(skirtIdx);
    skirtGeo.computeVertexNormals();
    const skirtMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: mudMap,
      normalMap: mudNormal,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: mudRoughness,
      roughness: 0.72,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.receiveShadow = true;
    this.scene.add(skirtMesh);
    this.disposables.push(skirtGeo, skirtMat);

    // 3. Continuous spline-swept steel guardrails hugging high-curvature outer canyon bends
    this.buildSplineGuardrails(samples, halfW);
  }

  private buildSplineGuardrails(samples: TrackData['samples'], halfW: number): void {
    const railPos: number[] = [];
    const railIdx: number[] = [];
    const postTransforms: Array<{ x: number; y: number; z: number; yaw: number; side: number }> = [];
    const railOffset = halfW + 1.15;
    // True 5-point corrugated W-beam highway barrier profile (yOffset, radialInset)
    const profile: Array<[number, number]> = [
      [0.48, 0.08],
      [0.6, -0.09],
      [0.74, 0.06],
      [0.88, -0.09],
      [1.0, 0.08],
    ];
    const pLen = profile.length;
    const n = samples.length;

    const curvThreshold = 0.0048;
    let i = 0;
    while (i < n) {
      if (Math.abs(samples[i].curvature) <= curvThreshold) {
        i++;
        continue;
      }
      const side = -Math.sign(samples[i].curvature);
      const start = i;
      while (i < n && Math.abs(samples[i].curvature) > curvThreshold && -Math.sign(samples[i].curvature) === side) {
        i++;
      }
      const end = i;
      if (end - start < 4) continue;

      const baseV = railPos.length / 3;
      for (let k = start; k <= end; k++) {
        const s = samples[k % n];
        const groundY = s.y + side * halfW * Math.sin(s.bank);
        for (let p = 0; p < pLen; p++) {
          const [pyOff, rInset] = profile[p];
          const lat = side * (railOffset - rInset);
          railPos.push(s.x + s.rx * lat, groundY + pyOff, s.z + s.rz * lat);
        }
        if ((k - start) % 3 === 0) {
          postTransforms.push({
            x: s.x + s.rx * side * (railOffset + 0.14),
            y: groundY,
            z: s.z + s.rz * side * (railOffset + 0.14),
            yaw: s.yaw,
            side,
          });
        }
        if (k < end) {
          const rowA = baseV + (k - start) * pLen;
          const rowB = rowA + pLen;
          for (let p = 0; p < pLen - 1; p++) {
            const a = rowA + p;
            const b = a + 1;
            const c = rowB + p;
            const d = c + 1;
            railIdx.push(a, b, c, b, d, c);
          }
        }
      }
    }

    if (railPos.length === 0) return;

    const railGeo = new THREE.BufferGeometry();
    railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPos, 3));
    railGeo.setIndex(railIdx);
    railGeo.computeVertexNormals();
    const railMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.3,
      metalness: 0.85,
      side: THREE.DoubleSide,
    });
    const railMesh = new THREE.Mesh(railGeo, railMat);
    railMesh.castShadow = !this.isSoftwareGl;
    this.scene.add(railMesh);
    this.disposables.push(railGeo, railMat);

    if (postTransforms.length > 0) {
      const postGeo = new THREE.BoxGeometry(0.16, 1.85, 0.16);
      const postMat = new THREE.MeshStandardMaterial({
        color: '#3f3a36',
        roughness: 0.68,
        metalness: 0.55,
      });
      const reflGeo = new THREE.BoxGeometry(0.12, 0.14, 0.08);
      const reflMat = new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#d97706',
        emissiveIntensity: 0.55,
        roughness: 0.25,
      });
      const posts = new THREE.InstancedMesh(postGeo, postMat, postTransforms.length);
      const refls = new THREE.InstancedMesh(reflGeo, reflMat, postTransforms.length);
      postTransforms.forEach((pt, idx) => {
        _euler.set(0, pt.yaw, 0);
        _quat.setFromEuler(_euler);
        _vecA.set(pt.x, pt.y + 0.12, pt.z);
        _scale.set(1, 1, 1);
        _mat4.compose(_vecA, _quat, _scale);
        posts.setMatrixAt(idx, _mat4);

        _vecA.set(pt.x, pt.y + 1.08, pt.z);
        _mat4.compose(_vecA, _quat, _scale);
        refls.setMatrixAt(idx, _mat4);
      });
      posts.computeBoundingSphere();
      refls.computeBoundingSphere();
      this.scene.add(posts, refls);
      this.disposables.push(postGeo, postMat, reflGeo, reflMat);
    }
  }

  private buildTurnChevrons(): void {
    const samples = this.track.samples;
    const transforms: Array<{ x: number; y: number; z: number; yaw: number }> = [];
    for (let i = 0; i < samples.length; i += 6) {
      const s = samples[i];
      if (Math.abs(s.curvature) > 0.0055) {
        const outerSide = -Math.sign(s.curvature);
        const offset = this.track.halfWidth + 2.6;
        transforms.push({
          x: s.x + s.rx * outerSide * offset,
          y: s.y,
          z: s.z + s.rz * outerSide * offset,
          yaw: s.yaw,
        });
      }
    }

    if (transforms.length === 0) return;

    const postGeo = new THREE.BoxGeometry(0.16, 1.95, 0.16);
    const postMat = new THREE.MeshStandardMaterial({ color: '#322d29', roughness: 0.7, metalness: 0.45 });
    const frameGeo = new THREE.BoxGeometry(1.22, 0.94, 0.08);
    const signGeo = new THREE.BoxGeometry(1.06, 0.76, 0.12);
    const signMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#b45309',
      emissiveIntensity: 0.28,
      roughness: 0.36,
    });

    const posts = new THREE.InstancedMesh(postGeo, postMat, transforms.length);
    const frames = new THREE.InstancedMesh(frameGeo, postMat, transforms.length);
    const signs = new THREE.InstancedMesh(signGeo, signMat, transforms.length);

    transforms.forEach((t, i) => {
      _euler.set(0, t.yaw, 0);
      _quat.setFromEuler(_euler);

      _vecA.set(t.x, t.y + 0.92, t.z);
      _scale.set(1, 1, 1);
      _mat4.compose(_vecA, _quat, _scale);
      posts.setMatrixAt(i, _mat4);

      _vecA.set(t.x, t.y + 1.9, t.z);
      _mat4.compose(_vecA, _quat, _scale);
      frames.setMatrixAt(i, _mat4);
      signs.setMatrixAt(i, _mat4);
    });

    posts.computeBoundingSphere();
    frames.computeBoundingSphere();
    signs.computeBoundingSphere();
    this.scene.add(posts, frames, signs);
    this.disposables.push(postGeo, postMat, frameGeo, signGeo, signMat);
  }

  // Static scenery replaced by Poisson-scattered chunk-streamed props above.

  private buildTrackProps(
    boostTex: THREE.CanvasTexture,
    sandstoneMat: THREE.MeshStandardMaterial,
    shadowTex: THREE.CanvasTexture
  ): void {
    // Boost pads
    const padMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: boostTex,
      emissive: '#0284c7',
      emissiveIntensity: 0.45,
      roughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.disposables.push(padMat);
    for (const pad of this.track.boostPads) {
      const sample = sampleTrackAtS(this.track, pad.s);
      const padY = roadSurfaceHeightAt(sample, pad.lateral) + 0.11;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(pad.width, pad.length), padMat);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = pad.yaw;
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -sample.bank;
      mesh.position.set(pad.x, padY, pad.z);
      mesh.renderOrder = 2;
      this.scene.add(mesh);
    }

    // Desert jump ramps (wedge ExtrudeGeometry)
    const rampMat = new THREE.MeshStandardMaterial({
      color: '#c97a38',
      roughness: 0.78,
      metalness: 0.08,
    });
    const rampStripeMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      roughness: 0.42,
      emissive: '#92400e',
      emissiveIntensity: 0.25,
    });
    this.disposables.push(rampMat, rampStripeMat);
    for (const ramp of this.track.ramps) {
      const shape = new THREE.Shape();
      shape.moveTo(-ramp.length * 0.5, 0);
      shape.lineTo(ramp.length * 0.5, 0);
      shape.lineTo(ramp.length * 0.5, ramp.height);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: ramp.width,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.06,
        bevelSegments: 2,
      });
      geo.translate(0, 0, -ramp.width * 0.5);
      geo.rotateY(-Math.PI / 2);

      const group = new THREE.Group();
      const wedge = new THREE.Mesh(geo, rampMat);
      wedge.castShadow = true;
      wedge.receiveShadow = true;
      group.add(wedge);

      const lip = new THREE.Mesh(new THREE.BoxGeometry(ramp.width + 0.22, 0.24, 0.62), rampStripeMat);
      lip.position.set(0, ramp.height - 0.1, ramp.length * 0.5 - 0.3);
      group.add(lip);

      // Side steel curb rails flanking the jump deck
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.34, ramp.length * 0.92),
          rampStripeMat
        );
        rail.position.set(side * (ramp.width * 0.5 + 0.08), ramp.height * 0.44, 0.1);
        rail.rotation.x = -Math.atan2(ramp.height, ramp.length);
        group.add(rail);
      }

      group.position.set(ramp.x, ramp.y, ramp.z);
      group.rotation.y = ramp.yaw;
      this.scene.add(group);
    }

    // High-detail glowing floating nitro fuel canisters with valve collars & guard rings
    const canBodyMat = new THREE.MeshStandardMaterial({
      color: '#0ea5e9',
      emissive: '#0284c7',
      emissiveIntensity: 0.78,
      roughness: 0.18,
      metalness: 0.65,
    });
    const canCapMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      roughness: 0.28,
      metalness: 0.88,
    });
    const canShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.45,
    });
    this.disposables.push(canBodyMat, canCapMat, canShadowMat);

    for (const c of this.track.canisters) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.05, 18), canBodyMat);
      body.position.y = 0.2;
      g.add(body);
      const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.22, 18), canCapMat);
      capT.position.y = 0.82;
      g.add(capT);
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.18, 12), canCapMat);
      valve.position.y = 1.0;
      g.add(valve);
      const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.28, 0.22, 18), canCapMat);
      capB.position.y = -0.42;
      g.add(capB);
      for (const ry of [-0.12, 0.52]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.445, 0.032, 8, 20), canCapMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = ry;
        g.add(ring);
      }
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), canShadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = -0.95;
      g.add(sh);

      g.position.set(c.x, c.y, c.z);
      this.scene.add(g);
      this.canisterMeshes.push(g);
    }

    // Trackside edge hazards (subdivided fBm boulders & ribbed hoop-chime rally barrels)
    const barrelMat = new THREE.MeshStandardMaterial({ color: '#d94d26', roughness: 0.48, metalness: 0.3 });
    const barrelBandMat = new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.42 });
    const barrelHoopMat = new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.4, metalness: 0.78 });
    this.disposables.push(barrelMat, barrelBandMat, barrelHoopMat);

    for (const h of this.track.hazards) {
      if (h.kind === 'boulder') {
        const rock = new THREE.Mesh(this.chunkRockGeo, sandstoneMat);
        rock.position.set(h.x, h.y + h.radius * 0.48, h.z);
        const rs = h.radius / 1.45;
        rock.scale.set(rs * 1.15, rs * 0.88, rs * 1.05);
        rock.rotation.y = (h.x + h.z) * 0.35;
        rock.castShadow = true;
        rock.receiveShadow = true;
        this.scene.add(rock);
        this.hazardMeshes.push(rock);
      } else {
        const g = new THREE.Group();
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 1.35, 18), barrelMat);
        cyl.position.y = 0.68;
        cyl.castShadow = true;
        g.add(cyl);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.648, 0.648, 0.28, 18), barrelBandMat);
        band.position.y = 0.72;
        g.add(band);
        // 3 rolled steel structural hoop chimes
        for (const hy of [0.06, 0.44, 0.96, 1.32]) {
          const r = hy < 0.7 ? 0.66 : 0.635;
          const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.026, 6, 18), barrelHoopMat);
          hoop.rotation.x = Math.PI / 2;
          hoop.position.y = hy;
          g.add(hoop);
        }
        g.position.set(h.x, h.y, h.z);
        this.scene.add(g);
        this.hazardMeshes.push(g);
      }
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    maxLife: number,
    color: THREE.Color
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_COUNT;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.scale = scale;
    p.life = 0;
    p.maxLife = maxLife;
    p.color.copy(color);
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    document.body.dataset.state = phase;
    if (phase !== 'playing') {
      this.audio.updateEngine(false, 0, 0, false);
    }
    this.callbacks.onPhaseChange(phase);
    this.emitHud();
  }

  public setSelectedLaps(laps: number): void {
    this.selectedLaps = Math.max(1, Math.min(3, laps));
    this.emitHud();
  }

  public startRace(skipCountdown = false, unlockAudio = true): void {
    if (unlockAudio) {
      this.audio.unlock();
    }
    this.clearHeldInputs();
    this.sim = createInitialSimulation(this.track, this.selectedLaps, skipCountdown);
    this.finishDelayTimer = 0;
    this.lastCountdownBeep = skipCountdown ? 0 : 4;
    this.bannerText = skipCountdown ? 'GO!' : '';
    this.bannerTimer = skipCountdown ? 0.9 : 0;
    this.bannerKey += 1;

    // Snap camera immediately behind player bike on start so transition is crisp
    const player = this.sim.bikes.find((b) => b.isPlayer)!;
    this.camPos.set(
      player.x - Math.sin(player.yaw) * 8.2,
      player.y + 4.1,
      player.z - Math.cos(player.yaw) * 8.2
    );
    this.camLook.set(
      player.x + Math.sin(player.yaw) * 14,
      player.y + 1.5,
      player.z + Math.cos(player.yaw) * 14
    );

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.setPhase('playing');
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.clearHeldInputs();
      this.setPhase('paused');
    } else if (this.phase === 'paused') {
      this.clearHeldInputs();
      this.setPhase('playing');
    }
  }

  public returnToTitle(): void {
    this.clearHeldInputs();
    this.sim = createInitialSimulation(this.track, this.selectedLaps, false);
    this.bannerText = '';
    this.bannerTimer = 0;
    this.setPhase('title');
  }

  public toggleCamera(): void {
    this.cameraMode = this.cameraMode === 'chase' ? 'low' : 'chase';
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.emitHud();
  }

  public setTouchControl(control: 'throttle' | 'brake' | 'boost', active: boolean): void {
    this.audio.unlock();
    this.input[control] = active;
  }

  public setTouchSteer(value: number): void {
    this.input.touchSteer = Math.max(-1, Math.min(1, value));
  }

  private clearHeldInputs(): void {
    this.heldKeys.clear();
    this.input.throttle = false;
    this.input.brake = false;
    this.input.left = false;
    this.input.right = false;
    this.input.boost = false;
    this.input.touchSteer = 0;
  }

  private syncInputFromKeys(): void {
    const k = this.heldKeys;
    this.input.throttle = k.has('KeyW') || k.has('ArrowUp');
    this.input.brake = k.has('KeyS') || k.has('ArrowDown');
    this.input.left = k.has('KeyA') || k.has('ArrowLeft');
    this.input.right = k.has('KeyD') || k.has('ArrowRight');
    this.input.boost = k.has('Space') || k.has('ShiftLeft') || k.has('ShiftRight');
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    // Unlock audio on first key press
    this.audio.unlock();

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startRace(false);
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (code === 'Enter' || code === 'Space' || code === 'KeyR') {
        this.startRace(false);
      }
      return;
    }

    if (!e.repeat) {
      if (code === 'Escape' || code === 'KeyP') {
        this.togglePause();
        return;
      }
      if (code === 'KeyM') {
        this.toggleMute();
        return;
      }
      if (code === 'KeyC') {
        this.toggleCamera();
        return;
      }
      if (code === 'KeyR' && (this.phase === 'playing' || this.phase === 'paused')) {
        this.startRace(false);
        return;
      }
    }

    this.heldKeys.add(code);
    this.syncInputFromKeys();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
    this.syncInputFromKeys();
  };

  private onBlur = (): void => {
    this.clearHeldInputs();
  };

  private onResize = (): void => {
    if (!this.container || !this.renderer || !this.camera) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.sceneTarget) {
      const db = new THREE.Vector2();
      this.renderer.getDrawingBufferSize(db);
      this.sceneTarget.setSize(Math.max(1, Math.floor(db.x)), Math.max(1, Math.floor(db.y)));
    }
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
    window.addEventListener('resize', this.onResize);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.loop(performance.now()));
    } else {
      this.frameId = requestAnimationFrame((ts) => this.loop(ts));
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private loop(now: number): void {
    if (this.disposed) return;
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.bannerTimer = Math.max(0, this.bannerTimer - dt);

    if (this.phase === 'title') {
      this.titleTime += dt;
      this.updateTitleCamera(dt);
      this.syncBikesVisuals(dt, true);
      this.updateParticles(dt);
    } else if (this.phase === 'playing') {
      stepSimulation(this.sim, this.input, dt, this.bestRaceTime);

      // Handle countdown audio beeps
      if (this.sim.countdownTimer > 0) {
        const step = Math.ceil(this.sim.countdownTimer);
        if (step !== this.lastCountdownBeep && step >= 1 && step <= 3) {
          this.lastCountdownBeep = step;
          this.audio.playCountdown(false);
        }
      } else if (this.lastCountdownBeep > 0) {
        this.lastCountdownBeep = 0;
        this.audio.playCountdown(true);
        this.showBanner('GO!');
      }

      // Process discrete events for SFX, particles, and floating banners
      for (const ev of this.sim.events) {
        if (ev.type === 'boostStart' || ev.type === 'boostPad') {
          this.audio.playBoost();
          for (let i = 0; i < 10; i++) {
            this.spawnParticle(
              ev.x + (Math.random() - 0.5) * 0.8,
              ev.y + 0.7,
              ev.z + (Math.random() - 0.5) * 0.8,
              (Math.random() - 0.5) * 5,
              1 + Math.random() * 2.5,
              (Math.random() - 0.5) * 5,
              0.55,
              0.38,
              i % 2 === 0 ? _sparkCyan : _sparkAmber
            );
          }
        } else if (ev.type === 'pickup') {
          this.audio.playPickup();
          for (let i = 0; i < 10; i++) {
            this.spawnParticle(
              ev.x,
              ev.y,
              ev.z,
              (Math.random() - 0.5) * 7,
              2 + Math.random() * 4,
              (Math.random() - 0.5) * 7,
              0.6,
              0.45,
              _sparkCyan
            );
          }
        } else if (ev.type === 'impact' || ev.type === 'bikeBump') {
          this.audio.playImpact(ev.intensity);
          const count = ev.type === 'impact' ? 14 : 7;
          for (let i = 0; i < count; i++) {
            this.spawnParticle(
              ev.x + (Math.random() - 0.5) * 1.1,
              ev.y + 0.6,
              ev.z + (Math.random() - 0.5) * 1.1,
              (Math.random() - 0.5) * 11,
              2 + Math.random() * 5,
              (Math.random() - 0.5) * 11,
              0.85,
              0.5,
              i % 3 === 0 ? _sparkAmber : _dustColor
            );
          }
        } else if (ev.type === 'jump') {
          this.audio.playJump();
        } else if (ev.type === 'land') {
          this.audio.playLand(ev.intensity);
          for (let i = 0; i < 12; i++) {
            this.spawnParticle(
              ev.x + (Math.random() - 0.5) * 1.2,
              ev.y + 0.15,
              ev.z + (Math.random() - 0.5) * 1.2,
              (Math.random() - 0.5) * 8,
              1 + Math.random() * 3,
              (Math.random() - 0.5) * 8,
              0.9,
              0.55,
              _dustColor
            );
          }
        } else if (ev.type === 'lap') {
          this.audio.playLap(ev.label === 'FINAL LAP');
        } else if (ev.type === 'finish') {
          if (this.sim.finishedSnapshot?.isNewRecord) {
            this.saveBestTime(this.sim.finishedSnapshot.raceTime);
          }
          this.audio.playFinish((this.sim.finishedSnapshot?.rank ?? 6) === 1);
          this.finishDelayTimer = 0.7;
        }
        if (ev.label) {
          this.showBanner(ev.label);
        }
      }

      const player = this.sim.bikes.find((b) => b.isPlayer)!;
      const { rpmRatio } = getGearAndRpm(player.speed);
      this.audio.updateEngine(
        this.sim.countdownTimer <= 0 && !player.finished,
        this.sim.countdownTimer > 0 ? 0.18 : rpmRatio,
        player.speed,
        player.boosting
      );

      this.syncBikesVisuals(dt, false);
      this.updateChaseCamera(dt, player);
      this.updateParticles(dt);

      if (this.sim.finishedSnapshot) {
        this.finishDelayTimer -= dt;
        if (this.finishDelayTimer <= 0) {
          this.setPhase('gameover');
        }
      }
    }

    // Rotate & bob nitro canisters + drive clouds, water, wind, volumetric mist, grass, birds & rain
    const tSec = performance.now() * 0.001;
    this.cloudMat.uniforms.uTime.value = tSec;
    this.waterMat.uniforms.uTime.value = tSec;
    this.windScrubMat.uniforms.uTime.value = tSec;
    this.windFlagMat.uniforms.uTime.value = tSec;
    if (this.needleTuftMat) this.needleTuftMat.uniforms.uTime.value = tSec;
    if (this.birchLeafMat) this.birchLeafMat.uniforms.uTime.value = tSec;
    if (this.oakLeafMat) this.oakLeafMat.uniforms.uTime.value = tSec;
    if (this.grassMat) this.grassMat.uniforms.uTime.value = tSec;
    if (this.birdMat) this.birdMat.uniforms.uTime.value = tSec;
    this.terrainMat.uniforms.uTime.value = tSec;
    if (this.fogLayerMat) this.fogLayerMat.uniforms.uTime.value = tSec;
    if (this.godRayMat) this.godRayMat.uniforms.uTime.value = tSec;
    if (this.wetRoadMat) this.wetRoadMat.uniforms.uTime.value = tSec;

    for (let i = 0; i < this.track.canisters.length; i++) {
      const c = this.track.canisters[i];
      const mesh = this.canisterMeshes[i];
      if (!mesh) continue;
      mesh.visible = c.respawnTimer <= 0;
      if (mesh.visible) {
        mesh.rotation.y = tSec * 2.1 + i;
        mesh.position.y = c.y + Math.sin(tSec * 3.4 + i) * 0.22;
      }
    }

    // Stream valley terrain + Poisson prop chunks dynamically around player position
    const focus = this.sim.bikes.find((b) => b.isPlayer)!;
    this.updateStreamedChunks(focus.x, focus.z);

    // Update soaring sky boids flock ahead of player / title camera vista
    const flockAnchorX = focus.x + Math.sin(focus.yaw) * 68;
    const flockAnchorZ = focus.z + Math.cos(focus.yaw) * 68;
    this.updateBirdSwarm(dt, flockAnchorX, focus.y, flockAnchorZ);

    // Update curling chimney smoke puffs drifting above wooden cabins
    this.updateChimneySmoke(dt);

    // Update falling rain streaks & wet-road splash rings around the camera focus
    this.updateRain(dt, focus.x, focus.y, focus.z, this.phase === 'title' ? 0 : focus.speed);

    // Keep tight directional sun shadow frustum centered near player
    this.sunLight.position.set(focus.x - 52, focus.y + 68, focus.z - 84);
    this.sunLight.target.position.set(focus.x, focus.y, focus.z - 12);

    // Compute dynamic radial motion blur driven by bike speed & Nitro boost (stays crisp off the line)
    const speedRatio = this.phase === 'title' ? 0 : Math.min(1, Math.max(0, focus.speed / 72));
    const boostTerm = focus.boosting && this.phase === 'playing' ? 0.25 + speedRatio * 0.75 : 0;
    const targetBlur = 0.001 + speedRatio * 0.036 + boostTerm * 0.022;
    this.currentBlur += (targetBlur - this.currentBlur) * (1 - Math.exp(-8 * dt));
    this.motionBlurMat.uniforms.uSceneMap.value = this.sceneTarget.texture;
    this.motionBlurMat.uniforms.uBlurStrength.value = this.currentBlur;
    this.motionBlurMat.uniforms.uBoostTint.value = boostTerm;
    this.motionBlurMat.uniforms.uTime.value = tSec;

    // Pass 1: Render 3D scene into offscreen linear HDR render target
    this.renderer.setRenderTarget(this.sceneTarget);
    this.renderer.render(this.scene, this.camera);
    // Pass 2: Fullscreen radial motion blur + ACES filmic tone mapping + sRGB output
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);

    // Throttled HUD updates (~12Hz)
    this.hudTimer += dt;
    if (this.hudTimer >= 0.08 && this.phase === 'playing') {
      this.hudTimer = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private showBanner(text: string): void {
    this.bannerText = text;
    this.bannerTimer = 1.45;
    this.bannerKey += 1;
  }

  private updateTitleCamera(dt: number): void {
    const player = this.sim.bikes.find((b) => b.isPlayer)!;
    // Frame the gantry, racers, lush grass carpet, wooden cabin, 3 tree species & sky bird swarm
    const orbit = Math.sin(this.titleTime * 0.2) * 0.24;
    const targetX = player.x + 8.8 + Math.sin(orbit) * 2.2;
    const targetY = player.y + 4.1 + Math.sin(this.titleTime * 0.32) * 0.22;
    const targetZ = player.z + 13.8;

    const alpha = 1 - Math.exp(-3.5 * dt);
    this.camPos.lerp(_vecA.set(targetX, targetY, targetZ), alpha);
    this.camLook.lerp(_vecB.set(player.x - 1.6, player.y + 4.2, player.z - 28), alpha);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Ambient desert dust breeze across the starting grid
    if (Math.random() < 0.25) {
      this.spawnParticle(
        player.x + (Math.random() - 0.5) * 28,
        player.y + 0.3 + Math.random() * 1.4,
        player.z - Math.random() * 35,
        2.6 + Math.random() * 2,
        0.15,
        0.6,
        0.55 + Math.random() * 0.4,
        2.2,
        _dustColor
      );
    }
  }

  private updateChaseCamera(dt: number, player: SimulationState['bikes'][number]): void {
    const isLow = this.cameraMode === 'low';
    const followDist = isLow ? 5.6 : 7.8;
    const followHeight = isLow ? 2.45 : 3.9;
    const lookAhead = isLow ? 18 : 15;

    const sinY = Math.sin(player.yaw);
    const cosY = Math.cos(player.yaw);
    const rx = Math.cos(player.yaw);
    const rz = -Math.sin(player.yaw);

    // Subtle lateral lag when steering for tactile speed feel
    const desiredX = player.x - sinY * followDist - rx * player.roll * 1.4;
    const desiredY = player.y + followHeight - player.pitch * 1.1;
    const desiredZ = player.z - cosY * followDist - rz * player.roll * 1.4;

    const posAlpha = 1 - Math.exp(-8.5 * dt);
    const lookAlpha = 1 - Math.exp(-12 * dt);
    this.camPos.lerp(_vecA.set(desiredX, desiredY, desiredZ), posAlpha);
    this.camLook.lerp(
      _vecB.set(player.x + sinY * lookAhead, player.y + (isLow ? 1.35 : 1.75), player.z + cosY * lookAhead),
      lookAlpha
    );

    // Decaying trauma^2 camera shake on impacts, boost start & rough sand off-road
    let trauma = this.sim.cameraTrauma;
    if (player.offRoad && player.speed > 14 && player.grounded) {
      trauma = Math.max(trauma, 0.16);
    }
    const shake = trauma * trauma * 0.48;
    _vecC.set(
      (Math.random() - 0.5) * shake * 2,
      (Math.random() - 0.5) * shake * 1.4,
      (Math.random() - 0.5) * shake
    );

    this.camera.position.copy(this.camPos).add(_vecC);
    this.camera.lookAt(this.camLook);
    this.camera.rotateZ(player.roll * 0.1);

    // Dynamic FOV kick with speed & nitro boost
    const targetFov = (isLow ? 64 : 58) + Math.min(18, (player.speed / 70) * 14) + (player.boosting ? 7 : 0);
    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-7 * dt));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private syncBikesVisuals(dt: number, idleMode: boolean): void {
    const t = performance.now() * 0.001;
    for (const bike of this.sim.bikes) {
      const rig = this.bikeRigs.get(bike.id);
      if (!rig) continue;

      rig.root.position.set(bike.x, bike.y, bike.z);
      rig.root.rotation.y = bike.yaw;

      // Subtle engine idle bounce on starting grid
      const idleBob = idleMode || bike.speed < 2 ? Math.sin(t * 16 + bike.x) * 0.015 : 0;
      const squash = 1 - bike.suspensionCompression * 0.16;
      rig.leanGroup.position.y = idleBob;
      rig.leanGroup.scale.set(1 + bike.suspensionCompression * 0.08, squash, 1);
      // Local +Z rotates +Y toward -X; flip sign so left turn leans bike LEFT into corner
      rig.leanGroup.rotation.z = -bike.roll;
      rig.leanGroup.rotation.x = bike.pitch;

      rig.frontWheel.rotation.x = bike.wheelSpin;
      rig.rearWheel.rotation.x = bike.wheelSpin;
      const steerAngle = bike.steerInput * 0.24;
      rig.frontFork.rotation.y = steerAngle;
      rig.riderBody.rotation.z = -bike.roll * 0.35;
      // Drive real-time 2-bone analytic IK on both arms & legs
      updateRiderIK(rig, steerAngle, bike.roll, bike.boosting && !idleMode);

      // Contact shadow stays glued to banked spline road surface during jumps
      const groundY = roadSurfaceHeightAt(sampleTrackAtS(this.track, bike.s), bike.lateral);
      const heightAbove = Math.max(0, bike.y - groundY);
      rig.shadowDisc.position.y = 0.03 - heightAbove;
      const shScale = Math.max(0.45, 1 - heightAbove * 0.08);
      rig.shadowDisc.scale.set(shScale, shScale, 1);

      // Exhaust boost flames
      const showFlame = bike.boosting && !idleMode;
      rig.flameLeft.visible = showFlame;
      rig.flameRight.visible = showFlame;
      if (showFlame) {
        const flicker = 0.78 + Math.random() * 0.45;
        rig.flameLeft.scale.set(1, 1, flicker);
        rig.flameRight.scale.set(1, 1, flicker);
      }

      // Hit flash feedback on collisions
      for (let i = 0; i < rig.flashMaterials.length; i++) {
        const mat = rig.flashMaterials[i];
        if (bike.hitFlash > 0) {
          mat.color.copy(_white);
        } else {
          mat.color.copy(rig.baseColors[i]);
        }
      }

      // Rear tire desert dust rooster-tails & nitro exhaust sparks
      if (!idleMode && bike.grounded && bike.speed > 9 && dt > 0) {
        const spawnProb = bike.offRoad ? 0.85 : Math.abs(bike.roll) > 0.2 ? 0.6 : 0.28;
        if (Math.random() < spawnProb) {
          const bx = bike.x - Math.sin(bike.yaw) * 1.15;
          const bz = bike.z - Math.cos(bike.yaw) * 1.15;
          this.spawnParticle(
            bx + (Math.random() - 0.5) * 0.35,
            bike.y + 0.16,
            bz + (Math.random() - 0.5) * 0.35,
            (Math.random() - 0.5) * 1.8,
            0.9 + Math.random() * (bike.offRoad ? 2.6 : 1.4),
            (Math.random() - 0.5) * 1.8,
            bike.offRoad ? 0.95 : 0.56,
            bike.offRoad ? 0.78 : 0.52,
            bike.offRoad ? _dustColor : _sprayColor
          );
        }
        if (bike.boosting && Math.random() < 0.7) {
          const bx = bike.x - Math.sin(bike.yaw) * 1.45;
          const bz = bike.z - Math.cos(bike.yaw) * 1.45;
          this.spawnParticle(
            bx + (Math.random() - 0.5) * 0.45,
            bike.y + 0.72,
            bz + (Math.random() - 0.5) * 0.45,
            (Math.random() - 0.5) * 1.5,
            0.2,
            (Math.random() - 0.5) * 1.5,
            0.4,
            0.24,
            Math.random() > 0.35 ? _sparkCyan : _sparkAmber
          );
        }
      }
    }
  }

  private updateParticles(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 2.2 * dt;
      const t = p.life / p.maxLife;
      const s = p.scale * (1 + t * 1.15) * (1 - t * 0.7);
      _euler.set(t * 2, t * 3, 0);
      _quat.setFromEuler(_euler);
      _vecA.set(p.x, p.y, p.z);
      _scale.set(s, s, s);
      _mat4.compose(_vecA, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private emitHud(): void {
    const player = this.sim.bikes.find((b) => b.isPlayer)!;
    const standings = getSortedStandings(this.sim);
    const playerRow = standings.find((r) => r.isPlayer)!;
    const { gear, rpmRatio } = getGearAndRpm(player.speed);

    const cd = this.sim.countdownTimer;
    const cdLabel = cd > 0 ? String(Math.ceil(cd)) : '';
    const pNorm = this.normCoord(player.x, player.z);
    const rivalNormPos = this.sim.bikes
      .filter((b) => !b.isPlayer)
      .map((b) => {
        const n = this.normCoord(b.x, b.z);
        return { x: n.x, z: n.z, color: b.color };
      });

    this.callbacks.onHudUpdate({
      phase: this.phase,
      countdown: cd,
      countdownLabel: cdLabel,
      speedKmh: Math.round(Math.max(0, player.speed * 3.6)),
      gear,
      rpmRatio,
      nitro: Math.round(player.nitro),
      boosting: player.boosting,
      offRoad: player.offRoad,
      wrongWay: player.wrongWay,
      rank: playerRow.rank,
      totalRacers: this.sim.bikes.length,
      lap: Math.min(this.sim.totalLaps, player.lap),
      totalLaps: this.sim.totalLaps,
      raceTime: this.sim.raceTime,
      bestRaceTime: this.bestRaceTime,
      bannerText: this.bannerTimer > 0 ? this.bannerText : '',
      bannerKey: this.bannerKey,
      cameraMode: this.cameraMode,
      muted: this.audio.isMuted(),
      selectedLaps: this.selectedLaps,
      playerNormPos: { x: pNorm.x, z: pNorm.z, yaw: player.yaw },
      rivalNormPos,
      snapshot: this.sim.finishedSnapshot,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);
    window.removeEventListener('resize', this.onResize);

    this.audio.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
