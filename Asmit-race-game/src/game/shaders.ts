import * as THREE from 'three';

export const SHARED_SUN_DIR = new THREE.Vector3(-0.34, 0.27, -0.9).normalize();

/**
 * 1. Physically-inspired Rayleigh + Mie Atmospheric Scattering Sky Dome.
 */
export function createAtmosphericSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: SHARED_SUN_DIR.clone() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uSunDir;

      // Henyey-Greenstein phase for Mie aerosol scattering
      float miePhase(float cosTheta, float g) {
        float g2 = g * g;
        return (1.0 - g2) / (4.0 * 3.1415926 * pow(max(0.05, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
      }

      // Rayleigh phase function
      float rayleighPhase(float cosTheta) {
        return 0.75 * (1.0 + cosTheta * cosTheta);
      }

      void main() {
        vec3 d = normalize(vDir);
        vec3 sun = normalize(uSunDir);
        float cosT = dot(d, sun);

        float elev = max(d.y, 0.002);
        // Optical depth approximation (thicker atmosphere near horizon)
        float airMass = 1.0 / (elev + 0.14);
        float sunElev = max(sun.y, 0.08);
        float sunAirMass = 1.0 / (sunElev + 0.16);

        // Wavelength-dependent Rayleigh extinction coefficients (R, G, B)
        vec3 betaR = vec3(0.058, 0.135, 0.331);
        vec3 transmittance = exp(-betaR * (airMass * 0.48 + sunAirMass * 0.35));

        // Rich cinematic golden-hour alpine sky (deep cerulean zenith + warm sunlit amber break)
        vec3 zenithCol = vec3(0.075, 0.22, 0.48);
        vec3 midSkyCol = vec3(0.16, 0.36, 0.56);
        vec3 rayleighCol = mix(midSkyCol, zenithCol, smoothstep(0.08, 0.65, elev)) * (0.95 + 0.35 * rayleighPhase(cosT));
        vec3 sunTint = mix(vec3(1.0, 0.68, 0.34), vec3(1.0, 0.88, 0.64), smoothstep(0.08, 0.45, sunElev));

        // Luminous volumetric mist forward-scattering Mie halo & warm horizon break
        float mie = miePhase(cosT, 0.78);
        vec3 mieCol = sunTint * mie * (0.42 + 0.55 * exp(-elev * 4.6));

        // Crisp warm golden-peach horizon haze transitioning into cool misty valley blue-green
        vec3 horizonBase = mix(vec3(0.38, 0.52, 0.56), vec3(0.92, 0.66, 0.38), pow(max(cosT, 0.0), 2.5) * 0.68);
        vec3 horizonGlow = horizonBase * exp(-abs(d.y) * 4.8);
        vec3 col = rayleighCol * 1.02 + mieCol * 0.54 + horizonGlow * 0.92;

        // Softened golden-hour solar disc peeking above the valley horizon
        float sunDisc = smoothstep(0.9956, 0.9986, cosT);
        col += vec3(1.0, 0.90, 0.68) * sunDisc * 2.1;

        // Cool mossy bounced ground hemisphere below horizon
        if (d.y < 0.0) {
          col = mix(horizonGlow * 0.95, vec3(0.10, 0.16, 0.12), clamp(-d.y * 3.5, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 2. Lightweight Raymarched Volumetric Cloud Layer drifting over the canyon.
 */
export function createVolumetricCloudMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SHARED_SUN_DIR.clone() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform float uTime;
      uniform vec3 uSunDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        if (d.y <= 0.04) discard;

        vec3 sun = normalize(uSunDir);
        float sunDot = max(dot(d, sun), 0.0);

        // Raymarch across a planar cloud slab at elevated virtual altitude
        float totalDensity = 0.0;
        float lightAccum = 0.0;
        float transmittance = 1.0;

        vec2 drift = vec2(uTime * 0.028, uTime * 0.012);
        const int STEPS = 7;

        for (int i = 0; i < STEPS; i++) {
          float layerH = 0.92 + float(i) * 0.065;
          vec2 uv = (d.xz / max(0.20, d.y + 0.06)) * layerH * 0.78 + drift;
          float base = fbm(uv);
          float detail = noise(uv * 2.8 - drift * 1.5) * 0.22;
          float heightShape = sin((float(i) + 0.5) / float(STEPS) * 3.14159);
          float dens = smoothstep(0.56, 0.80, base + detail * 0.32) * heightShape * 0.56;

          if (dens > 0.005) {
            // Directional sun-step optical shadow sample (Beer-Lambert)
            vec2 sunUv = uv + sun.xz * 0.16;
            float shadowDens = smoothstep(0.54, 0.84, fbm(sunUv));
            float directLight = exp(-shadowDens * 1.5);
            lightAccum += transmittance * dens * (0.48 + 0.72 * directLight);
            transmittance *= exp(-dens * 1.25);
            totalDensity += dens;
            if (transmittance < 0.06) break;
          }
        }

        if (totalDensity < 0.012) discard;

        // Warm sunlit cream-gold tops, soft desert lavender-blue bases (linear space)
        vec3 shadowCol = vec3(0.46, 0.44, 0.54);
        vec3 litCol = vec3(1.15, 1.00, 0.82);
        vec3 scatterCol = mix(shadowCol, litCol, clamp(lightAccum * 1.35 + 0.28, 0.0, 1.0));

        // Forward silver-lining glow when looking toward the desert sun
        scatterCol += vec3(1.15, 0.82, 0.46) * pow(sunDot, 5.0) * 0.52;

        float alpha = (1.0 - transmittance) * smoothstep(0.05, 0.22, d.y) * 0.90;
        gl_FragColor = vec4(scatterCol, clamp(alpha, 0.0, 0.92));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 3. 4-Layer Texture-Mapped Terrain Splat Shader (Sand, Gravel, Triplanar Rock, Cracked Alkali Silt).
 * Uses vertex attribute `aSplat` (vec4 weights) + slope triplanar rock mapping + directional sunlight + fog.
 */
export function createSplatTerrainMaterial(
  sandMap: THREE.Texture,
  gravelMap: THREE.Texture,
  rockMap: THREE.Texture,
  siltMap: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSandMap: { value: sandMap },
      uGravelMap: { value: gravelMap },
      uRockMap: { value: rockMap },
      uSiltMap: { value: siltMap },
      uTime: { value: 0 },
      uWetness: { value: 0.78 },
      uSunDir: { value: SHARED_SUN_DIR.clone() },
      uSunColor: { value: new THREE.Color('#ffdca8') },
      uSkyColor: { value: new THREE.Color('#7ca39c') },
      uGroundBounce: { value: new THREE.Color('#283622') },
      uFogColor: { value: new THREE.Color('#5e7168') },
      uFogDensity: { value: 0.0044 },
    },
    vertexShader: `
      attribute vec4 aSplat;
      varying vec4 vSplat;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vFogDepth;

      void main() {
        vSplat = aSplat;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uSandMap;
      uniform sampler2D uGravelMap;
      uniform sampler2D uRockMap;
      uniform sampler2D uSiltMap;
      uniform float uTime;
      uniform float uWetness;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uGroundBounce;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec4 vSplat;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vFogDepth;

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec2 sandUv = vWorldPos.xz * 0.032;
        vec2 gravelUv = vWorldPos.xz * 0.085;
        vec2 siltUv = vWorldPos.xz * 0.09;

        // Layer 0 (R): Wind-rippled golden desert sand
        vec3 sandCol = texture2D(uSandMap, sandUv).rgb;
        // Layer 1 (G): Packed pebble gravel road shoulder
        vec3 gravelCol = texture2D(uGravelMap, gravelUv).rgb;
        // Layer 2 (B): Triplanar-mapped terracotta sandstone so steep cliffs never stretch
        vec3 triW = pow(abs(n), vec3(4.0));
        triW /= max(0.001, triW.x + triW.y + triW.z);
        float rockScale = 0.048;
        vec3 rockX = texture2D(uRockMap, vec2(vWorldPos.z, vWorldPos.y) * rockScale).rgb;
        vec3 rockY = texture2D(uRockMap, vWorldPos.xz * rockScale).rgb;
        vec3 rockZ = texture2D(uRockMap, vec2(vWorldPos.x, vWorldPos.y) * rockScale).rgb;
        vec3 rockCol = (rockX * triW.x + rockY * triW.y + rockZ * triW.z) * 1.18;
        // Layer 3 (A): Cracked pale alkali oasis playa silt
        vec3 siltCol = texture2D(uSiltMap, siltUv).rgb;

        // Normalize splat weights and reveal sandstone dynamically on steeper cliffs
        float slopeRock = smoothstep(0.84, 0.54, n.y);
        vec4 w = vSplat;
        w.b = max(w.b * 0.85, slopeRock * 1.05);
        float sumW = max(0.001, w.r + w.g + w.b + w.a);
        w /= sumW;

        vec3 albedo = sandCol * w.r + gravelCol * w.g + rockCol * w.b + siltCol * w.a;

        // Wet shader: darken rain-soaked porous desert sand, silt & rock
        float flatness = smoothstep(0.62, 0.96, n.y);
        float puddleNoise = sin(vWorldPos.x * 0.09) * cos(vWorldPos.z * 0.08) * 0.5 + 0.5;
        float wetPool = smoothstep(0.55, 0.82, puddleNoise) * flatness * uWetness;
        albedo *= mix(1.0, 0.66, uWetness * (0.45 + 0.55 * flatness));

        // Perturb wet sheen normal with subtle animated rain ripple
        vec3 nWet = normalize(n + vec3(
          sin(vWorldPos.x * 1.8 + uTime * 5.2) * 0.03 * wetPool,
          0.0,
          cos(vWorldPos.z * 1.9 - uTime * 4.8) * 0.03 * wetPool
        ));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 sun = normalize(uSunDir);
        float ndl = max(dot(nWet, sun), 0.0);
        // Soft dappled overhead forest canopy shadow drifting gently with the breeze
        float canopyA = sin(vWorldPos.x * 0.14 + uTime * 0.18 + sin(vWorldPos.z * 0.09) * 1.4);
        float canopyB = cos(vWorldPos.z * 0.16 - uTime * 0.14 + cos(vWorldPos.x * 0.11) * 1.2);
        float softCanopyShadow = mix(0.52, 1.0, smoothstep(-0.35, 0.65, canopyA * 0.55 + canopyB * 0.45));
        vec3 hemi = mix(uGroundBounce * 0.72, uSkyColor, n.y * 0.5 + 0.5) * 0.68;
        vec3 lit = albedo * (uSunColor * ndl * 1.38 * softCanopyShadow + hemi);

        // Damp Fresnel sky reflection + subtle wet specular glints across mossy soil & puddles
        float fresnel = pow(1.0 - max(dot(viewDir, nWet), 0.0), 3.6);
        vec3 skyRefl = vec3(0.38, 0.48, 0.46);
        lit = mix(lit, skyRefl, fresnel * (0.08 + 0.36 * wetPool) * uWetness);
        vec3 halfVec = normalize(sun + viewDir);
        float specPow = mix(22.0, 72.0, wetPool);
        float spec = pow(max(dot(nWet, halfVec), 0.0), specPow);
        lit += uSunColor * spec * (0.07 + 0.45 * wetPool) * uWetness;

        // Height-attenuated volumetric forest mist + Mie sun in-scattering
        float heightMist = exp(-max(0.0, vWorldPos.y - 1.0) * 0.085);
        float fogDist = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        float volFog = clamp(fogDist * (0.65 + 0.62 * heightMist), 0.0, 0.96);
        float sunAlign = pow(max(dot(-viewDir, sun), 0.0), 3.0);
        vec3 mistTint = mix(uFogColor, vec3(0.92, 0.82, 0.56), sunAlign * 0.52);
        vec3 finalCol = mix(lit, mistTint, volFog);

        gl_FragColor = vec4(finalCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 4. Animated Desert Oasis Water Shader (waves, shoreline foam, Fresnel sky reflection, sun glint).
 */
export function createOasisWaterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SHARED_SUN_DIR.clone() },
      uFogColor: { value: new THREE.Color('#5e7168') },
      uFogDensity: { value: 0.0044 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vFogDepth;
      varying float vWaveH;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float w1 = sin(pos.x * 0.24 + uTime * 2.1) * 0.14;
        float w2 = cos(pos.y * 0.31 - uTime * 1.7) * 0.11;
        float w3 = sin((pos.x + pos.y) * 0.42 + uTime * 2.8) * 0.06;
        pos.z += w1 + w2 + w3;
        vWaveH = w1 + w2 + w3;

        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vFogDepth;
      varying float vWaveH;

      void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float edgeDist = length(centered);

        // Animated capillary ripple normal perturbation + falling raindrop impact rings
        float nx = cos(vWorldPos.x * 0.65 + uTime * 2.4) * 0.12 + sin(vWorldPos.z * 0.9 - uTime * 1.9) * 0.08;
        float nz = sin(vWorldPos.z * 0.58 - uTime * 2.2) * 0.12 + cos(vWorldPos.x * 0.8 + uTime * 1.5) * 0.08;
        vec2 cell = fract(vWorldPos.xz * 0.28) - 0.5;
        vec2 cellId = floor(vWorldPos.xz * 0.28);
        float seed = fract(sin(dot(cellId, vec2(127.1, 311.7))) * 43758.5453);
        float rt = fract(uTime * 1.4 + seed);
        float rd = length(cell);
        float ring = sin((rd - rt * 0.45) * 48.0) * exp(-abs(rd - rt * 0.45) * 18.0) * (1.0 - rt);
        nx += (cell.x / max(0.05, rd)) * ring * 0.28;
        nz += (cell.y / max(0.05, rd)) * ring * 0.28;
        vec3 n = normalize(vec3(nx, 1.0, nz));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 sun = normalize(uSunDir);

        // Schlick Fresnel sky reflection
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.4);
        fresnel = clamp(fresnel * 0.85 + 0.12, 0.0, 0.95);

        vec3 shallowCol = vec3(0.14, 0.68, 0.72);
        vec3 deepCol = vec3(0.04, 0.25, 0.42);
        vec3 skyRefl = vec3(0.68, 0.80, 0.94);
        vec3 baseWater = mix(shallowCol, deepCol, clamp(1.0 - edgeDist, 0.0, 1.0));
        vec3 col = mix(baseWater, skyRefl, fresnel);

        // Crisp golden sun specular sparkle
        vec3 halfVec = normalize(sun + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 86.0);
        col += vec3(1.0, 0.92, 0.70) * spec * 1.85;

        // Animated white shoreline foam rim
        float foamWave = sin(edgeDist * 18.0 - uTime * 3.0 + vWaveH * 4.0);
        float foam = smoothstep(0.68, 0.94, edgeDist + foamWave * 0.05) * smoothstep(1.04, 0.85, edgeDist);
        col = mix(col, vec3(0.95, 0.96, 0.92), foam * 0.78);

        float alpha = smoothstep(1.0, 0.74, edgeDist) * (0.76 + fresnel * 0.2);

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 5. Wind Sway Vertex Shader for desert scrub bushes (root-pinned) and rally flags (pole-pinned).
 */
export function createWindSwayMaterial(
  baseColorHex: string,
  swayStrength = 0.28,
  windSpeed = 2.4,
  isFlag = false,
  map?: THREE.Texture,
  alphaTest = 0.0
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uBaseColor: { value: new THREE.Color(baseColorHex) },
      uSunDir: { value: SHARED_SUN_DIR.clone() },
      uSway: { value: swayStrength },
      uSpeed: { value: windSpeed },
      uIsFlag: { value: isFlag ? 1.0 : 0.0 },
      uMap: { value: map ?? null },
      uHasMap: { value: map ? 1.0 : 0.0 },
      uAlphaTest: { value: alphaTest },
      uFogColor: { value: new THREE.Color('#5e7168') },
      uFogDensity: { value: 0.0044 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSway;
      uniform float uSpeed;
      uniform float uIsFlag;
      varying vec3 vNormalW;
      varying vec3 vColorTint;
      varying vec2 vUv;
      varying float vFogDepth;

      void main() {
        vUv = uv;
        vec3 pos = position;

        #ifdef USE_INSTANCING
          vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float phase = instOrigin.x * 0.18 + instOrigin.z * 0.14;
          #ifdef USE_INSTANCING_COLOR
            vColorTint = instanceColor;
          #else
            vColorTint = vec3(1.0);
          #endif
        #else
          float phase = modelMatrix[3].x * 0.18 + modelMatrix[3].z * 0.14;
          vColorTint = vec3(1.0);
        #endif

        if (uIsFlag > 0.5) {
          // Pin flag edge along pole at x = 0 and ripple smoothly along +X
          float pin = clamp(pos.x / 1.25, 0.0, 1.0);
          float wave = sin(pos.x * 4.2 - uTime * uSpeed + pos.y * 0.8 + phase) * 0.7
                     + sin(pos.x * 7.5 - uTime * uSpeed * 1.65) * 0.3;
          pos.z += wave * uSway * pin;
          pos.y += sin(pos.x * 3.1 - uTime * uSpeed * 0.9) * uSway * 0.14 * pin;
        } else {
          // Weight foliage sway quadratically by height so roots stay pinned to ground
          float heightMask = clamp((pos.y + 0.35) * 0.75, 0.0, 1.4);
          float w = heightMask * heightMask;
          float gust = sin(uTime * uSpeed + phase) * 0.7 + sin(uTime * (uSpeed * 1.9) + phase * 1.7) * 0.3;
          pos.x += gust * uSway * w;
          pos.z += cos(uTime * (uSpeed * 0.85) + phase) * uSway * 0.45 * w;
        }

        vec4 worldPos;
        #ifdef USE_INSTANCING
          worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          worldPos = modelMatrix * vec4(pos, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
        #endif

        vec4 mvPos = viewMatrix * worldPos;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uIsFlag;
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform float uAlphaTest;
      varying vec3 vNormalW;
      varying vec3 vColorTint;
      varying vec2 vUv;
      varying float vFogDepth;

      void main() {
        vec3 n = normalize(vNormalW);
        vec3 base = uBaseColor * vColorTint;
        if (uHasMap > 0.5) {
          vec4 tex = texture2D(uMap, vUv);
          if (uAlphaTest > 0.0 && tex.a < uAlphaTest) discard;
          base *= tex.rgb;
        }

        float ndl = max(dot(n, normalize(uSunDir)), 0.0);
        // Soft wrap lighting through translucent evergreen needles
        float wrap = max(0.0, (dot(n, normalize(uSunDir)) + 0.45) / 1.45);
        if (uIsFlag > 0.5) {
          float fold = 0.82 + 0.18 * sin(vUv.x * 16.0);
          base *= fold;
        }

        vec3 hemi = mix(vec3(0.09, 0.15, 0.10), vec3(0.38, 0.52, 0.48), n.y * 0.5 + 0.5);
        vec3 col = base * (hemi * 1.15 + vec3(1.0, 0.90, 0.68) * (uIsFlag > 0.5 ? ndl : wrap) * 1.38);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 6. Wet Asphalt Road Shader with procedural rainwater puddles, animated raindrop ripple rings,
 * Fresnel storm-sky reflections, soaked darkening, and golden low-sun specular glints.
 */
export function createWetRoadMaterial(
  map: THREE.Texture,
  bumpMap: THREE.Texture,
  roughnessMap: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uBumpMap: { value: bumpMap },
      uRoughMap: { value: roughnessMap },
      uTime: { value: 0 },
      uWetness: { value: 0.92 },
      uSunDir: { value: SHARED_SUN_DIR.clone() },
      uSunColor: { value: new THREE.Color('#ffdca4') },
      uSkyRefl: { value: new THREE.Color('#7aa0c8') },
      uFogColor: { value: new THREE.Color('#5e7168') },
      uFogDensity: { value: 0.0044 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vFogDepth;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform sampler2D uBumpMap;
      uniform sampler2D uRoughMap;
      uniform float uTime;
      uniform float uWetness;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyRefl;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vFogDepth;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float puddleField(vec2 p) {
        return noise(p * 0.10) * 0.62 + noise(p * 0.23 + 4.1) * 0.38;
      }

      // Expanding raindrop ripple perturbation
      vec2 rainRipple(vec2 wp, float t) {
        vec2 cell = fract(wp * 0.42) - 0.5;
        vec2 id = floor(wp * 0.42);
        float seed = hash(id);
        float age = fract(t * 1.55 + seed);
        float d = length(cell);
        float wave = sin((d - age * 0.44) * 52.0) * exp(-abs(d - age * 0.44) * 20.0) * (1.0 - age);
        return (cell / max(0.04, d)) * wave * 0.24;
      }

      void main() {
        vec2 tiledUv = vec2(vUv.x, vUv.y * 52.0);
        vec3 baseCol = texture2D(uMap, tiledUv).rgb;
        float bumpH = texture2D(uBumpMap, tiledUv).r;
        float baseRough = texture2D(uRoughMap, tiledUv).r;

        // World-space rainwater puddle mask (stronger in flat lanes & tire grooves)
        float laneBoost = smoothstep(0.05, 0.22, vUv.x) * smoothstep(0.95, 0.78, vUv.x);
        float pNoise = puddleField(vWorldPos.xz);
        float puddle = smoothstep(0.42, 0.66, pNoise + laneBoost * 0.14) * uWetness;

        // Darken rain-soaked asphalt & slightly saturate rumble kerbs
        vec3 wetCol = baseCol * mix(0.84, 0.48, puddle * 0.85 + (1.0 - baseRough) * 0.25);

        // Combine road normal + asphalt grit + concentric raindrop ripples inside puddles
        vec3 n = normalize(vWorldNormal);
        vec2 ripA = rainRipple(vWorldPos.xz, uTime);
        vec2 ripB = rainRipple(vWorldPos.xz + vec2(3.7, 1.9), uTime * 1.13);
        vec2 rip = (ripA + ripB) * (0.28 + 0.72 * puddle);
        float gritN = (bumpH - 0.5) * 0.14 * (1.0 - puddle * 0.85);
        n = normalize(n + vec3(rip.x + gritN, 0.0, rip.y - gritN));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 sun = normalize(uSunDir);
        float ndl = max(dot(n, sun), 0.0);

        // Soft dappled overhead forest canopy shadow drifting across the wet tarmac
        float dappleA = noise(vWorldPos.xz * 0.095 + vec2(uTime * 0.02, -uTime * 0.012));
        float dappleB = noise(vWorldPos.xz * 0.21 - vec2(uTime * 0.015, uTime * 0.018));
        float edgeShade = smoothstep(0.45, 0.04, min(vUv.x, 1.0 - vUv.x));
        float canopyShadow = mix(
          1.0,
          mix(0.46, 0.96, smoothstep(0.30, 0.72, dappleA * 0.6 + dappleB * 0.4)),
          0.42 + edgeShade * 0.55
        );

        // Base ambient + storm sun illumination softened by overhead bough shadows
        vec3 hemi = mix(vec3(0.18, 0.22, 0.18), uSkyRefl, n.y * 0.5 + 0.5) * 0.68;
        vec3 col = wetCol * (uSunColor * ndl * 1.18 * canopyShadow + hemi);

        // Schlick Fresnel cool sky + subtle amber horizon mirror reflection in puddles
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.2);
        vec3 reflCol = mix(uSkyRefl, vec3(0.96, 0.72, 0.46), pow(max(dot(reflect(-viewDir, n), sun), 0.0), 3.0) * 0.65);
        col = mix(col, reflCol, clamp(fresnel * (0.18 + 0.78 * puddle), 0.0, 0.82));

        // Crisp glossy wet sun specular streak attenuated inside canopy shade
        vec3 halfVec = normalize(sun + viewDir);
        float shininess = mix(24.0, 128.0, puddle);
        float spec = pow(max(dot(n, halfVec), 0.0), shininess);
        col += uSunColor * spec * (0.22 + 1.25 * puddle) * (0.35 + 0.65 * canopyShadow);

        // Height-attenuated volumetric forest mist + golden forward-scattered sun glow
        float heightMist = exp(-max(0.0, vWorldPos.y - 0.5) * 0.09);
        float fogDist = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        float volFog = clamp(fogDist * (0.62 + 0.58 * heightMist), 0.0, 0.94);
        float sunAlign = pow(max(dot(-viewDir, sun), 0.0), 3.0);
        vec3 mistTint = mix(uFogColor, vec3(0.92, 0.80, 0.54), sunAlign * 0.5);
        col = mix(col, mistTint, volFog);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 7. Speed-Driven Radial Motion Blur Post-Processing Shader Pass.
 * Samples along velocity vector radiating from the road vanishing point;
 * scales dynamically with bike speed & Nitro boost, keeping center crisp.
 */
export function createMotionBlurMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uSceneMap: { value: null },
      uBlurStrength: { value: 0 },
      uBoostTint: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uSceneMap;
      uniform float uBlurStrength;
      uniform float uBoostTint;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        vec2 center = vec2(0.5, 0.44);
        vec2 dir = vUv - center;
        float dist = length(dir);
        // Protect center focal area so player bike & horizon stay razor sharp
        float mask = smoothstep(0.14, 0.72, dist);
        vec2 stepUv = dir * uBlurStrength * mask;

        vec3 accum = texture2D(uSceneMap, vUv).rgb * 0.20;
        accum += texture2D(uSceneMap, vUv - stepUv * 0.25).rgb * 0.16;
        accum += texture2D(uSceneMap, vUv - stepUv * 0.50).rgb * 0.14;
        accum += texture2D(uSceneMap, vUv - stepUv * 0.75).rgb * 0.12;
        accum += texture2D(uSceneMap, vUv - stepUv * 1.00).rgb * 0.10;
        accum += texture2D(uSceneMap, vUv + stepUv * 0.22).rgb * 0.10;
        accum += texture2D(uSceneMap, vUv + stepUv * 0.44).rgb * 0.08;
        accum += texture2D(uSceneMap, vUv + stepUv * 0.66).rgb * 0.06;
        accum += texture2D(uSceneMap, vUv + stepUv * 0.90).rgb * 0.04;

        // Subtle cool rain-mist chromatic edge glint under high-speed Nitro boost
        if (uBoostTint > 0.01) {
          float edgeR = texture2D(uSceneMap, vUv + stepUv * 0.65).r;
          float edgeB = texture2D(uSceneMap, vUv - stepUv * 0.65).b;
          accum.r = mix(accum.r, edgeR, uBoostTint * mask * 0.42);
          accum.b = mix(accum.b, edgeB, uBoostTint * mask * 0.42);
        }

        // Cinematic Alpine Valley Color Grading (Lift / Gamma / Gain + S-Curve Contrast + Soft Bloom Glow)
        vec3 lift = vec3(0.94, 0.99, 0.99);
        vec3 gamma = vec3(0.99, 1.01, 0.98);
        vec3 gain = vec3(1.09, 1.03, 0.91);
        accum = max(accum, vec3(0.0));
        // Subtle warm highlight halation bloom boost on headlights, glowing cabin windows & sunbreak
        float bright = max(max(accum.r, accum.g), accum.b);
        accum += accum * smoothstep(0.85, 1.85, bright) * 0.14;
        accum = pow(accum * lift, 1.0 / gamma) * gain;

        // Continuous HDR-safe S-curve contrast (avoids negative inversion when accum > 1.0)
        vec3 s01 = clamp(accum, 0.0, 1.0);
        accum += (s01 * s01 * (3.0 - 2.0 * s01) - s01) * 0.22;
        float luma = dot(accum, vec3(0.2126, 0.7152, 0.0722));
        accum = mix(vec3(luma), accum, 1.12);

        // Soft filmic vignette & gentle rain-mist glow around outer edges
        float vignette = smoothstep(0.32, 1.08, dist);
        accum = mix(accum, accum * vec3(0.84, 0.90, 0.88), vignette * 0.35);

        // Faint analog film grain to eliminate gradient banding in volumetric mist
        float grain = (fract(sin(dot(vUv * vec2(1280.0, 720.0) + uTime * 3.1, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;
        accum += grain;

        gl_FragColor = vec4(max(accum, vec3(0.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 8. Layered Volumetric Forest Fog Bank Sheet drifting slowly through the dense pines.
 */
export function createVolumetricFogLayerMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SHARED_SUN_DIR.clone() },
      uMistColor: { value: new THREE.Color('#7a9488') },
      uSunMist: { value: new THREE.Color('#f4dca4') },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uMistColor;
      uniform vec3 uSunMist;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 p = vWorldPos.xz * 0.014 + vec2(uTime * 0.022, uTime * 0.01);
        float f = noise(p) * 0.56 + noise(p * 2.1 - vec2(uTime * 0.028, 0.0)) * 0.44;
        float dist = length(cameraPosition - vWorldPos);
        float distFade = smoothstep(55.0, 185.0, dist) * smoothstep(780.0, 320.0, dist);
        // Feather strongly at grazing view angles so horizontal sheet edges never slice across trees
        vec3 viewDir = normalize(vWorldPos - cameraPosition);
        float angleFade = smoothstep(0.04, 0.24, abs(viewDir.y));
        float edge = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x)
                   * smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
        float alpha = smoothstep(0.4, 0.84, f) * distFade * angleFade * edge * 0.16;

        float scatter = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 3.0);
        vec3 col = mix(uMistColor, uSunMist, scatter * 0.65);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 9. Volumetric Sunbeam God-Ray Shafts slanting down through the forest canopy.
 */
export function createGodRayMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#ffe8b6') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float beam = sin(vUv.x * 3.14159);
        float fadeY = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float pulse = 0.75 + 0.25 * sin(uTime * 0.8 + vUv.x * 9.0);
        float alpha = beam * beam * fadeY * 0.14 * pulse;
        gl_FragColor = vec4(uColor * alpha, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 10. Ultra-lean GPU shader for 400,000 individual instanced curved grass blades
 * with rolling meadow wind gusts, distance culling, backlit translucency & root AO.
 */
export function createInstancedGrassMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SHARED_SUN_DIR.clone() },
      uFogColor: { value: new THREE.Color('#5e7168') },
      uFogDensity: { value: 0.004 },
      uCullDist: { value: 185.0 },
    },
    vertexShader: `
      attribute vec4 aBladePos;  // x, y, z, scale
      attribute vec4 aBladeData; // yaw, lean, shade, hue
      uniform float uTime;
      uniform float uCullDist;

      varying float vH;
      varying float vShade;
      varying float vHue;
      varying float vFogDepth;
      varying float vSunBack;

      uniform vec3 uSunDir;

      void main() {
        vec3 root = aBladePos.xyz;
        float sc = aBladePos.w;
        vec3 toCam = root - cameraPosition;
        float distSq = dot(toCam, toCam);

        // Clip blades outside visible draw range at vertex stage for zero fragment cost
        if (distSq > uCullDist * uCullDist) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vH = 0.0;
          vShade = 0.0;
          vHue = 0.0;
          vFogDepth = 0.0;
          vSunBack = 0.0;
          return;
        }

        float yaw = aBladeData.x;
        float lean = aBladeData.y;
        float h = uv.y; // 0 at root, 1 at tapered tip
        vH = h;
        vShade = aBladeData.z;
        vHue = aBladeData.w;

        // Smooth distance taper so horizon transitions without abrupt popping
        float dist = sqrt(distSq);
        float distFade = 1.0 - smoothstep(uCullDist * 0.72, uCullDist, dist);
        float sY = sc * distFade;

        // Local tapered blade vertex scaled & rotated around Y
        vec3 lp = vec3(position.x * (0.85 + 0.3 * sc), position.y * sY, position.z);
        float bend = h * h * lean * sY;
        lp.z += bend;

        float cy = cos(yaw);
        float sy = sin(yaw);
        vec3 wp = vec3(
          lp.x * cy + lp.z * sy,
          lp.y,
          -lp.x * sy + lp.z * cy
        ) + root;

        // Rolling coherent wind gust wave sweeping through the valley meadows
        float gust = sin(root.x * 0.075 + uTime * 2.15 + root.z * 0.045)
                   + cos(root.z * 0.095 - uTime * 1.45) * 0.55;
        float sway = gust * h * h * 0.34 * sY;
        wp.x += sway;
        wp.z += sway * 0.42;

        vec3 viewDir = normalize(toCam);
        vSunBack = max(0.0, dot(viewDir, normalize(uSunDir)));

        vec4 mvPos = viewMatrix * vec4(wp, 1.0);
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying float vH;
      varying float vShade;
      varying float vHue;
      varying float vFogDepth;
      varying float vSunBack;

      void main() {
        // Rich mossy root AO blending smoothly into natural emerald-olive meadow blade tips
        vec3 rootCol = vec3(0.028, 0.068, 0.022);
        vec3 tipGreen = mix(vec3(0.10, 0.27, 0.065), vec3(0.22, 0.30, 0.085), vHue);
        vec3 tipGold = vec3(0.36, 0.33, 0.11);
        vec3 tipCol = mix(tipGreen, tipGold, smoothstep(0.72, 1.0, vHue) * 0.45);

        vec3 col = mix(rootCol, tipCol, smoothstep(0.0, 0.94, vH)) * (0.68 + vShade * 0.48);

        // Subtle golden-hour backlit grass blade rim scatter
        col += vec3(0.38, 0.32, 0.12) * vH * vH * (0.18 + 0.75 * vSunBack) * 0.32;

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.95));

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 11. Animated Flapping Sky Bird Swarm Material driven by per-instance wingbeat phase.
 */
export function createBirdFlockMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SHARED_SUN_DIR.clone() },
      uFogColor: { value: new THREE.Color('#5e7168') },
      uFogDensity: { value: 0.0022 },
    },
    vertexShader: `
      attribute float aFlapPhase;
      uniform float uTime;
      varying float vFogDepth;
      varying float vWingPos;
      varying vec3 vNormalW;

      void main() {
        vec3 pos = position;
        float wingSpan = abs(pos.x);
        vWingPos = clamp(wingSpan / 1.55, 0.0, 1.0);

        // Smooth natural downward power stroke + lighter upstroke along wingtips
        float flap = sin(uTime * 7.8 + aFlapPhase);
        pos.y += flap * pow(vWingPos, 1.25) * 0.86;
        pos.z -= flap * vWingPos * 0.09;

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          vec4 worldPos = modelMatrix * vec4(pos, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
        #endif

        vec4 mvPos = viewMatrix * worldPos;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying float vFogDepth;
      varying float vWingPos;
      varying vec3 vNormalW;

      void main() {
        vec3 n = normalize(vNormalW);
        float ndl = max(dot(n, normalize(uSunDir)), 0.0);
        // Dark raven/hawk silhouette with subtle warm rim on upper sunlit primary feathers
        vec3 bodyCol = mix(vec3(0.06, 0.07, 0.08), vec3(0.18, 0.16, 0.14), vWingPos * 0.65);
        vec3 col = bodyCol + vec3(0.45, 0.36, 0.22) * ndl * 0.35;
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.72));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 12. Dual-Phase Flow-Map Distorted River Water Shader with Turbulence Caustics & Whitewater Foam.
 * Samples an RG flow map across two triangle-blended time phases so the rushing current swirls
 * seamlessly around banks, boulders, and bridge piers with zero texture stretching or popping.
 */
export function createFlowRiverMaterial(
  flowMap: THREE.Texture,
  turbMap: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uFlowMap: { value: flowMap },
      uTurbMap: { value: turbMap },
      uSunDir: { value: SHARED_SUN_DIR.clone() },
      uFogColor: { value: new THREE.Color('#5e7168') },
      uFogDensity: { value: 0.0038 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vFogDepth;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float ripple = sin(pos.x * 0.35 + uTime * 3.4) * 0.08 + cos(pos.y * 0.55 - uTime * 2.6) * 0.06;
        pos.y += ripple;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform sampler2D uFlowMap;
      uniform sampler2D uTurbMap;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vFogDepth;

      void main() {
        // Sample RG tangent-space flow velocity field along the river ribbon (u = downstream, v = across)
        vec2 flowSample = texture2D(uFlowMap, vec2(vUv.x * 1.4, vUv.y)).rg * 2.0 - 1.0;
        vec2 flowDir = flowSample * 0.24 + vec2(0.18, 0.0);

        // Valve/GDC dual-phase flow blending (prevents continuous UV shear/stretching)
        float cycleSpeed = 0.45;
        float phase0 = fract(uTime * cycleSpeed);
        float phase1 = fract(uTime * cycleSpeed + 0.5);
        float blend = abs((0.5 - phase0) * 2.0);

        vec2 baseUv = vec2(vUv.x * 7.5, vUv.y * 1.6);
        vec2 scrollUv = baseUv - vec2(uTime * 0.22, 0.0);

        float t0 = texture2D(uTurbMap, scrollUv - flowDir * phase0).r;
        float t1 = texture2D(uTurbMap, scrollUv - flowDir * phase1).r;
        float turb = mix(t0, t1, blend);

        // Fine secondary cross-current turbulence for crisp sparkling rapids
        vec2 fineUv = baseUv * 2.15 + vec2(-uTime * 0.36, 0.14);
        float f0 = texture2D(uTurbMap, fineUv - flowDir * phase0 * 1.4).r;
        float f1 = texture2D(uTurbMap, fineUv - flowDir * phase1 * 1.4).r;
        float fineTurb = mix(f0, f1, blend);

        float combined = turb * 0.65 + fineTurb * 0.35;

        // Flow-distorted capillary normal perturbation for realistic moving sun glints
        float ddx = dFdx(combined) * 2.4;
        float ddy = dFdy(combined) * 2.4;
        vec3 n = normalize(vec3(-ddx * 8.0 + flowSample.x * 0.22, 1.0, -ddy * 8.0 + flowSample.y * 0.22));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 sun = normalize(uSunDir);
        float fresnel = clamp(pow(1.0 - max(dot(viewDir, n), 0.0), 3.1) * 0.85 + 0.1, 0.0, 0.92);

        // Edge bank distance (v = 0 or 1) + upstream plunge-pool turbulence (vUv.x close to 0)
        float bankEdge = abs(vUv.y - 0.5) * 2.0;
        float plungeZone = smoothstep(0.18, 0.0, vUv.x);

        vec3 deepRiver = vec3(0.03, 0.22, 0.34);
        vec3 shallowTurq = vec3(0.10, 0.56, 0.58);
        vec3 skyRefl = vec3(0.58, 0.72, 0.82);

        vec3 col = mix(deepRiver, shallowTurq, clamp(bankEdge * 0.65 + combined * 0.45, 0.0, 1.0));
        col = mix(col, skyRefl, fresnel * 0.58);

        // Swirling turbulent whitewater foam ribbons along rapids, banks, and waterfall plunge pool
        float bankFoam = smoothstep(0.68, 0.96, bankEdge + combined * 0.24);
        float rapidFoam = smoothstep(0.56, 0.84, combined + plungeZone * 0.42);
        float foam = clamp(max(bankFoam * 0.82, rapidFoam * 0.78), 0.0, 0.95);
        col = mix(col, vec3(0.88, 0.94, 0.96), foam);

        // Crisp golden sunlight sparkle along rushing wave crests
        vec3 halfVec = normalize(sun + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 72.0);
        col += vec3(1.0, 0.92, 0.72) * spec * 1.65;

        float alpha = smoothstep(1.0, 0.86, bankEdge) * (0.86 + foam * 0.12);

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.96));

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 13. Animated Cascading Waterfall Shader driven by dual scrolling turbulence sheets,
 * frothy crest lip, backlit sunlight glow, and billowing plunge-pool spray fade.
 */
export function createWaterfallMaterial(turbMap: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uTurbMap: { value: turbMap },
      uFogColor: { value: new THREE.Color('#5e7168') },
      uFogDensity: { value: 0.0036 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying float vFogDepth;
      void main() {
        vUv = uv;
        vec3 pos = position;
        // Subtle billowing surge ripple down the curtain
        pos.z += sin(uv.y * 12.0 + uTime * 7.5 + uv.x * 5.0) * 0.22 * (1.0 - uv.y * 0.65);
        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform sampler2D uTurbMap;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying float vFogDepth;

      void main() {
        // Accelerating vertical scrolling turbulence streaks (fast plunge toward bottom uv.y = 0)
        float t1 = texture2D(uTurbMap, vec2(vUv.x * 2.4, vUv.y * 1.45 + uTime * 0.72)).r;
        float t2 = texture2D(uTurbMap, vec2(vUv.x * 4.2 + 0.35, vUv.y * 2.8 + uTime * 1.18)).r;
        float t3 = texture2D(uTurbMap, vec2(vUv.x * 1.3 - 0.12, vUv.y * 0.9 + uTime * 0.45)).r;
        float streak = t1 * 0.46 + t2 * 0.34 + t3 * 0.2;

        // Bright foaming crest lip at top (vUv.y ~ 1) + heavy white impact mist at bottom (vUv.y ~ 0)
        float crestFoam = smoothstep(0.76, 0.98, vUv.y);
        float baseMist = smoothstep(0.32, 0.0, vUv.y);
        float edgeFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);

        vec3 aquaCore = vec3(0.24, 0.62, 0.72);
        vec3 foamWhite = vec3(0.92, 0.96, 0.99);
        float foamMix = clamp(smoothstep(0.36, 0.78, streak) + crestFoam * 0.65 + baseMist * 0.85, 0.0, 1.0);
        vec3 col = mix(aquaCore, foamWhite, foamMix);

        float alpha = (0.58 + foamMix * 0.38) * edgeFade * smoothstep(1.0, 0.94, vUv.y * 0.99);
        alpha = max(alpha, baseMist * edgeFade * 0.82);

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.88));

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 14. Soft Alpha-Cut Falling Blossom Petal Material with warm backlit translucency.
 */
export function createPetalMaterial(petalTex: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: petalTex,
    alphaTest: 0.25,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}


