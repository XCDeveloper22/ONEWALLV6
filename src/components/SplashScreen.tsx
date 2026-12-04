import gsap from 'gsap';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { mountFallbackParticles } from './splash/fallbackParticles';
import { createOnewallEmblemAssembly } from './splash/onewallLogoGeometry';
import { createOnewallWordmarkAssembly } from './splash/onewallWordmarkGeometry';
import { SplashAudioEngine } from './splash/splashAudio';
import {
  createEnergyRingAssembly,
  createEnergySparksParticles,
  createStudioDustParticles,
  createVolumetricBeam,
} from './splash/splashShaders';

interface SplashScreenProps {
  onComplete: () => void;
}

const SPLASH_DURATION_SEC = 3.0;

function detectWebGLSupport(): { supported: boolean; isSoftwareGl: boolean } {
  if (typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      return { supported: false, isSoftwareGl: true };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

export function SplashScreen({ onComplete }: SplashScreenProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const fallbackStageRef = useRef<HTMLDivElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const audioRef = useRef<SplashAudioEngine | null>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const completedRef = useRef(false);

  const [prefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const [webglCaps] = useState<{ supported: boolean; isSoftwareGl: boolean }>(() =>
    detectWebGLSupport(),
  );
  const [useFallback2D, setUseFallback2D] = useState<boolean>(
    () => !webglCaps.supported || prefersReducedMotion,
  );

  const finishIntro = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  }, []);

  // Initialize audio & listen once for user gesture to unlock browser AudioContext cleanly
  useEffect(() => {
    const audio = new SplashAudioEngine();
    audioRef.current = audio;

    void audio.tryUnlock(0);

    const unlockOnGesture = () => {
      const elapsed = timelineRef.current ? timelineRef.current.time() : 0;
      void audio.tryUnlock(elapsed);
    };

    window.addEventListener('pointerdown', unlockOnGesture, { passive: true, once: true });
    window.addEventListener('keydown', unlockOnGesture, { passive: true, once: true });

    return () => {
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Main 3D WebGL + GSAP 5-Second Cinematic Timeline
  useEffect(() => {
    if (useFallback2D) return;
    const mountEl = canvasMountRef.current;
    const rootEl = rootRef.current;
    if (!mountEl || !rootEl) return;

    const { isSoftwareGl } = webglCaps;
    let width = mountEl.clientWidth || window.innerWidth;
    let height = mountEl.clientHeight || window.innerHeight;
    const aspect = width / Math.max(1, height);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setUseFallback2D(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x050505, 1);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    mountEl.innerHTML = '';
    mountEl.appendChild(canvas);

    // Responsive Camera Framing (bold mobile portrait scale + fog compensation)
    const camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 100);
    const computeDistanceScale = (curAspect: number) =>
      curAspect < 0.92 ? Math.min(1.62, 0.85 / Math.max(curAspect, 0.44)) : 1.0;
    let distScale = computeDistanceScale(aspect);
    let isPortrait = aspect < 0.92;

    // Scene & Atmosphere (fog density inversely scaled so mobile pull-back never dims the logo)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050505);
    const fogExp = new THREE.FogExp2(0x050505, 0.042 / distScale);
    scene.fog = fogExp;

    // Studio Reflection Environment (Mandatory for realistic silver & red PBR metals)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camState = {
      x: 0.45,
      y: 1.0,
      z: 14.5,
      lookY: 0.25,
      fov: 40,
    };
    camera.position.set(camState.x, camState.y, camState.z * distScale);
    camera.lookAt(0, camState.lookY - (isPortrait ? 0.12 : 0), 0);

    // Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xd9d9d9, 0x050505, 0.08);
    scene.add(hemiLight);

    const centerSpot = new THREE.SpotLight(0xffffff, 0, 26, Math.PI / 4.2, 0.72, 1.35);
    centerSpot.position.set(0, 7.6, 4.2);
    centerSpot.target.position.set(0, 0.1, 0);
    if (!isSoftwareGl) {
      centerSpot.castShadow = true;
      centerSpot.shadow.mapSize.set(1024, 1024);
      centerSpot.shadow.bias = -0.0004;
      centerSpot.shadow.normalBias = 0.02;
    }
    scene.add(centerSpot);
    scene.add(centerSpot.target);

    const silverKeyLight = new THREE.DirectionalLight(0xf5f5f7, 0);
    silverKeyLight.position.set(-4.8, 4.2, 5.4);
    scene.add(silverKeyLight);

    const redRimLight = new THREE.SpotLight(0xe50914, 0, 22, Math.PI / 3, 0.65, 1.2);
    redRimLight.position.set(4.6, 2.4, -3.4);
    redRimLight.target.position.set(0, 0.2, 0);
    scene.add(redRimLight);
    scene.add(redRimLight.target);

    const sweepPointLight = new THREE.PointLight(0xffffff, 0, 7.5, 1.5);
    sweepPointLight.position.set(-4.5, -1.85, 2.1);
    scene.add(sweepPointLight);

    // Dark Reflective Studio Stage Floor & Volumetric Spotlight Cones
    const floorGeo = new THREE.CircleGeometry(18, 64);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#070709'),
      metalness: 0.9,
      roughness: 0.28,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.85,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -2.65;
    floorMesh.receiveShadow = !isSoftwareGl;
    scene.add(floorMesh);

    const mainBeam = createVolumetricBeam(0.28, 4.6, 13.5, '#FFFFFF');
    mainBeam.mesh.position.set(0, 7.2, 0.8);
    mainBeam.mesh.rotation.x = 0.08;
    scene.add(mainBeam.mesh);

    const redBeam = createVolumetricBeam(0.22, 3.6, 11.5, '#E50914');
    redBeam.mesh.position.set(3.2, 5.6, -2.1);
    redBeam.mesh.rotation.z = 0.34;
    redBeam.mesh.rotation.x = -0.15;
    scene.add(redBeam.mesh);

    // Hero ONEWALL Emblem Assembly (positioned at y = 0.76 above wordmark)
    const emblem = createOnewallEmblemAssembly();
    emblem.group.position.set(0, 0.76, -3.4);
    emblem.group.scale.setScalar(0.72);
    emblem.group.rotation.set(0.18, -0.55, 0);
    emblem.oneGroup.position.z = -0.35;
    scene.add(emblem.group);

    // Glowing Red Energy Ring Assembly centered on Emblem
    const energyRing = createEnergyRingAssembly(2.08);
    energyRing.group.position.set(0, 0.76, 0.08);
    energyRing.group.rotation.set(0.26, 0.42, -Math.PI * 1.45);
    scene.add(energyRing.group);

    // 3D Extruded Wordmark 'ONEWALL' below the Emblem
    const wordmark = createOnewallWordmarkAssembly();
    wordmark.group.position.set(0, -1.96, 0);
    scene.add(wordmark.group);
    wordmark.letterMeshes.forEach((letterMesh) => {
      letterMesh.position.z = -0.85;
      letterMesh.scale.setScalar(0.84);
      letterMesh.rotation.x = 0.36;
    });

    // Studio Dust & Energy Sparks Particles (boost point size slightly on portrait mobile for OLED pop)
    const pixelRatio = renderer.getPixelRatio();
    const particleScale = pixelRatio * (isPortrait ? 1.4 : 1.0);
    const dust = createStudioDustParticles(isSoftwareGl ? 130 : 230);
    dust.material.uniforms.uPixelRatio.value = particleScale;
    scene.add(dust.points);

    const sparks = createEnergySparksParticles(isSoftwareGl ? 90 : 150, 2.08);
    sparks.points.position.copy(energyRing.group.position);
    sparks.material.uniforms.uPixelRatio.value = particleScale;
    scene.add(sparks.points);

    // Post-Processing (GPU only)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
      composer = new EffectComposer(renderer);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.42, 0.55, 0.7);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    // Context Loss Resilience
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setUseFallback2D(true);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);

    // Resize Handler
    const handleResize = () => {
      if (!mountEl) return;
      width = mountEl.clientWidth || window.innerWidth;
      height = mountEl.clientHeight || window.innerHeight;
      const newAspect = width / Math.max(1, height);
      distScale = computeDistanceScale(newAspect);
      isPortrait = newAspect < 0.92;
      fogExp.density = 0.042 / distScale;
      const nextParticleScale = renderer.getPixelRatio() * (isPortrait ? 1.4 : 1.0);
      dust.material.uniforms.uPixelRatio.value = nextParticleScale;
      sparks.material.uniforms.uPixelRatio.value = nextParticleScale;
      camera.aspect = newAspect;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      if (composer && bloomPass) {
        composer.setSize(width, height);
        bloomPass.resolution.set(width, height);
      }
    };
    window.addEventListener('resize', handleResize);

    // ------------------------------------------------------------------
    // GSAP EXACT 3.0-SECOND CINEMATIC STORYBOARD (SPLASH_DURATION_SEC = 3.0)
    // ------------------------------------------------------------------
    const shaderState = {
      emblemVisible: 0,
      dustOpacity: 0,
      beamIntensity: 0,
      redBeamIntensity: 0,
      ringProgress: 0,
      ringIntensity: 0,
      gyroOpacity: 0,
      sparkBurst: 0,
      sparkOpacity: 0,
      wordmarkOpacity: 0,
      sweepX: -4.4,
      sweepIntensity: 0,
      wordmarkGlow: 0.35,
      sweepLightIntensity: 0,
    };

    const tl = gsap.timeline({
      onUpdate: () => {
        audioRef.current?.syncToTimeline(tl.time());
      },
      onComplete: () => {
        finishIntro();
      },
    });
    timelineRef.current = tl;

    // 0.0 - 0.6s: DARKNESS -> Spotlight awakens, floating dust appears, camera push starts
    tl.to(centerSpot, { intensity: 72, duration: 0.6, ease: 'power2.inOut' }, 0.0)
      .to(hemiLight, { intensity: 0.32, duration: 0.6, ease: 'power1.out' }, 0.0)
      .to(shaderState, { beamIntensity: 0.21, dustOpacity: 0.85, duration: 0.56, ease: 'power2.out' }, 0.03)
      .to(camState, { x: 0.25, y: 0.55, z: 11.4, lookY: 0.32, duration: 0.6, ease: 'power1.inOut' }, 0.0);

    // 0.6 - 1.2s: LOGO EMERGENCE -> Metallic 3D depth, silver & red reflections, dramatic lighting
    tl.to(
      emblem.group.position,
      { z: 0, duration: 0.6, ease: 'power3.out' },
      0.6,
    )
      .to(
        emblem.group.scale,
        { x: 1, y: 1, z: 1, duration: 0.6, ease: 'power3.out' },
        0.6,
      )
      .to(
        emblem.group.rotation,
        { x: 0.04, y: 0.08, z: 0, duration: 0.62, ease: 'power3.out' },
        0.6,
      )
      .to(emblem.oneGroup.position, { z: 0, duration: 0.54, ease: 'power2.out' }, 0.66)
      .to(silverKeyLight, { intensity: 2.35, duration: 0.54, ease: 'power2.out' }, 0.63)
      .to(redRimLight, { intensity: 95, duration: 0.56, ease: 'power2.out' }, 0.66)
      .to(shaderState, { redBeamIntensity: 0.14, duration: 0.52, ease: 'power2.out' }, 0.68);

    // 1.2 - 1.8s: ENERGY REVEAL -> Glowing red energy ring orbits, sparks fly, camera pushes closer
    tl.to(
      shaderState,
      {
        ringIntensity: 1.0,
        ringProgress: 0.88,
        gyroOpacity: 0.88,
        sparkOpacity: 0.95,
        sparkBurst: 0.72,
        duration: 0.6,
        ease: 'power2.inOut',
      },
      1.2,
    )
      .to(
        energyRing.group.rotation,
        { x: 0.08, y: 0.14, z: -0.25, duration: 0.6, ease: 'power2.inOut' },
        1.2,
      )
      .to(
        camState,
        { x: -0.14, y: 0.2, z: 9.25, lookY: 0.06, duration: 0.6, ease: 'power2.inOut' },
        1.2,
      )
      .to(emblem.group.rotation, { x: 0.0, y: -0.05, duration: 0.6, ease: 'sine.inOut' }, 1.2);

    // 1.8 - 2.4s: WORDMARK APPEARANCE -> 'ONE' metallic silver + 'WALL' red metallic + light sweep
    tl.to(shaderState, { wordmarkOpacity: 1, duration: 0.18, ease: 'power2.out' }, 1.8);

    wordmark.letterMeshes.forEach((mesh, idx) => {
      const startAt = 1.8 + idx * 0.036;
      tl.to(mesh.position, { z: 0, duration: 0.28, ease: 'back.out(1.25)' }, startAt)
        .to(mesh.scale, { x: 1, y: 1, z: 1, duration: 0.28, ease: 'power3.out' }, startAt)
        .to(mesh.rotation, { x: 0, duration: 0.28, ease: 'power3.out' }, startAt);
    });

    tl.to(
      shaderState,
      {
        sweepX: 4.4,
        sweepIntensity: 1.7,
        sweepLightIntensity: 18,
        wordmarkGlow: 0.08,
        duration: 0.42,
        ease: 'power2.inOut',
      },
      1.95,
    ).to(
      shaderState,
      {
        sweepIntensity: 0,
        sweepLightIntensity: 0,
        duration: 0.12,
        ease: 'power1.out',
      },
      2.32,
    );

    // 2.4 - 3.0s: FINAL BRAND REVEAL -> Ring lock-in, full studio illumination, impact sound, smooth transition
    tl.call(
      () => {
        audioRef.current?.playFinalImpact();
      },
      undefined,
      2.4,
    )
      .to(
        shaderState,
        {
          ringProgress: 1.0,
          ringIntensity: 0.92,
          sparkOpacity: 0.0,
          sparkBurst: 1.25,
          beamIntensity: 0.16,
          redBeamIntensity: 0.18,
          duration: 0.28,
          ease: 'power3.out',
        },
        2.4,
      )
      .to(
        energyRing.group.rotation,
        { x: 0.0, y: 0.0, z: 0.0, duration: 0.28, ease: 'power3.out' },
        2.4,
      )
      .to(emblem.group.rotation, { x: 0, y: 0, z: 0, duration: 0.26, ease: 'power2.out' }, 2.4)
      .to(
        camState,
        { x: 0, y: 0.05, z: 8.75, lookY: -0.05, fov: 38.2, duration: 0.16, ease: 'power2.out' },
        2.4,
      )
      .to(camState, { fov: 40, duration: 0.22, ease: 'power2.inOut' }, 2.56)
      .to(centerSpot, { intensity: 128, duration: 0.18, ease: 'power2.out' }, 2.4)
      .to(silverKeyLight, { intensity: 2.95, duration: 0.18, ease: 'power2.out' }, 2.4)
      .to(redRimLight, { intensity: 124, duration: 0.18, ease: 'power2.out' }, 2.4)
      .to(hemiLight, { intensity: 0.58, duration: 0.18, ease: 'power2.out' }, 2.4)
      // 2.75 - 3.0s: Smooth cinematic dissolve into ONEWALL homepage
      .to(
        camState,
        { z: 7.85, duration: 0.25, ease: 'power2.in' },
        SPLASH_DURATION_SEC - 0.25,
      )
      .to(
        rootEl,
        { opacity: 0, duration: 0.25, ease: 'power2.inOut' },
        SPLASH_DURATION_SEC - 0.25,
      );

    // ------------------------------------------------------------------
    // RENDER LOOP (GPU via EffectComposer / Software WebGL via afterDraw)
    // ------------------------------------------------------------------
    const startTime = performance.now();
    let frameId = 0;
    let isDisposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (isDisposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (isDisposed) return;
      const elapsed = (performance.now() - startTime) * 0.001;

      if (Math.abs(camera.fov - camState.fov) > 0.01) {
        camera.fov = camState.fov;
        camera.updateProjectionMatrix();
      }
      camera.position.set(camState.x, camState.y, camState.z * distScale);
      camera.lookAt(0, camState.lookY - (isPortrait ? 0.12 : 0), 0);

      // Update shaders
      mainBeam.material.uniforms.uTime.value = elapsed;
      mainBeam.material.uniforms.uIntensity.value = shaderState.beamIntensity;
      redBeam.material.uniforms.uTime.value = elapsed;
      redBeam.material.uniforms.uIntensity.value = shaderState.redBeamIntensity;

      dust.material.uniforms.uTime.value = elapsed;
      dust.material.uniforms.uOpacity.value = shaderState.dustOpacity;

      energyRing.plasmaMaterial.uniforms.uTime.value = elapsed;
      energyRing.plasmaMaterial.uniforms.uArcProgress.value = shaderState.ringProgress;
      energyRing.plasmaMaterial.uniforms.uIntensity.value = shaderState.ringIntensity;
      energyRing.gyroMaterial.opacity = shaderState.gyroOpacity;

      sparks.material.uniforms.uTime.value = elapsed;
      sparks.material.uniforms.uBurst.value = shaderState.sparkBurst;
      sparks.material.uniforms.uOpacity.value = shaderState.sparkOpacity;

      wordmark.silverMaterial.opacity = shaderState.wordmarkOpacity;
      wordmark.redMaterial.opacity = shaderState.wordmarkOpacity;

      wordmark.silverSweepUniforms.uSweepX.value = shaderState.sweepX;
      wordmark.silverSweepUniforms.uSweepIntensity.value = shaderState.sweepIntensity;
      wordmark.silverSweepUniforms.uRevealGlow.value = shaderState.wordmarkGlow;

      wordmark.redSweepUniforms.uSweepX.value = shaderState.sweepX;
      wordmark.redSweepUniforms.uSweepIntensity.value = shaderState.sweepIntensity;
      wordmark.redSweepUniforms.uRevealGlow.value = shaderState.wordmarkGlow;

      sweepPointLight.position.x = shaderState.sweepX;
      sweepPointLight.intensity = shaderState.sweepLightIntensity;

      if (composer && !isSoftwareGl) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      isDisposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      tl.kill();
      timelineRef.current = null;

      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('webglcontextlost', handleContextLost);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
          const renderable = obj as THREE.Mesh | THREE.Points;
          renderable.geometry.dispose();
          const mat = renderable.material;
          if (Array.isArray(mat)) {
            mat.forEach((m) => m.dispose());
          } else {
            mat.dispose();
          }
        }
      });

      envTarget.dispose();
      composer?.dispose();
      renderer.dispose();
      if (canvas.parentElement === mountEl) {
        mountEl.removeChild(canvas);
      }
    };
  }, [finishIntro, useFallback2D, webglCaps]);

  // Fallback 2D / Reduced-Motion GSAP 3-Second Mobile Cinema Sequence
  useEffect(() => {
    if (!useFallback2D) return;
    const stageEl = fallbackStageRef.current;
    const rootEl = rootRef.current;
    const particleCanvas = fallbackCanvasRef.current;
    if (!stageEl || !rootEl) return;

    const particleController = particleCanvas
      ? mountFallbackParticles(particleCanvas, prefersReducedMotion)
      : null;

    const handleFallbackResize = () => {
      particleController?.resize();
    };
    window.addEventListener('resize', handleFallbackResize);

    const beamMain = stageEl.querySelector('[data-fallback-beam-main]');
    const beamRed = stageEl.querySelector('[data-fallback-beam-red]');
    const spot = stageEl.querySelector('[data-fallback-spot]');
    const floorGlow = stageEl.querySelector('[data-fallback-floor]');
    const lockup = stageEl.querySelector('[data-fallback-lockup]');
    const emblem = stageEl.querySelector('[data-fallback-emblem]');
    const emblemSheen = stageEl.querySelector('[data-fallback-emblem-sheen]');
    const ring = stageEl.querySelector('[data-fallback-ring]');
    const ringStroke = stageEl.querySelector('[data-fallback-ring-stroke]');
    const gyro = stageEl.querySelector('[data-fallback-gyro]');
    const shockwave = stageEl.querySelector('[data-fallback-shockwave]');
    const flare = stageEl.querySelector('[data-fallback-flare]');
    const letters = stageEl.querySelectorAll('[data-fallback-letter]');
    const sweep = stageEl.querySelector('[data-fallback-sweep]');

    const tl = gsap.timeline({
      onUpdate: () => {
        const t = tl.time();
        audioRef.current?.syncToTimeline(t);
        particleController?.setProgress(t);
      },
      onComplete: finishIntro,
    });
    timelineRef.current = tl;

    if (prefersReducedMotion) {
      // Gentle calm luminance transition respecting reduced-motion accessibility
      gsap.set([spot, beamMain, beamRed, floorGlow, emblem, ring, gyro, letters], { opacity: 0 });
      gsap.set([sweep, flare, shockwave, emblemSheen], { opacity: 0 });
      tl.to([spot, beamMain, floorGlow, emblem], { opacity: 1, duration: 0.85, ease: 'power1.out' }, 0.1)
        .to([ring, gyro, beamRed], { opacity: 0.9, duration: 0.65, ease: 'power1.out' }, 0.8)
        .to(letters, { opacity: 1, duration: 0.65, ease: 'power1.out' }, 1.45)
        .call(() => audioRef.current?.playFinalImpact(), undefined, 2.4)
        .to(rootEl, { opacity: 0, duration: 0.3, ease: 'power1.inOut' }, SPLASH_DURATION_SEC - 0.3);
    } else {
      // Mobile-First 3D CSS Perspective + Canvas Particles Cinema Sequence (3.0s exact)
      gsap.set(spot, { opacity: 0, scale: 0.55 });
      gsap.set(beamMain, { opacity: 0, scaleX: 0.65 });
      gsap.set(beamRed, { opacity: 0, scaleX: 0.6 });
      gsap.set(floorGlow, { opacity: 0, scaleX: 0.4 });
      gsap.set(lockup, { scale: 0.94 });
      gsap.set(emblem, {
        opacity: 0,
        scale: 0.54,
        z: -240,
        rotateY: -36,
        rotateX: 16,
        filter: 'brightness(0.35)',
      });
      gsap.set(emblemSheen, { opacity: 0, x: -260 });
      gsap.set(ring, { opacity: 0, rotate: -230, scale: 0.8 });
      if (ringStroke) {
        gsap.set(ringStroke, { strokeDashoffset: 540 });
      }
      gsap.set(gyro, { opacity: 0, rotate: 150, scale: 1.15 });
      gsap.set(shockwave, { opacity: 0, scale: 0.65 });
      gsap.set(flare, { opacity: 0, scaleX: 0.15, scaleY: 0.6 });
      gsap.set(letters, { opacity: 0, y: 18, scale: 0.88, rotateX: 32 });
      gsap.set(sweep, { backgroundPosition: '120% 0%', opacity: 0 });

      // 0.0 - 0.6s: Darkness -> Volumetric spotlight beams & camera push awaken
      tl.to(spot, { opacity: 1, scale: 1, duration: 0.6, ease: 'power2.out' }, 0.0)
        .to(beamMain, { opacity: 0.85, scaleX: 1, duration: 0.6, ease: 'power2.out' }, 0.04)
        .to(floorGlow, { opacity: 0.65, scaleX: 0.85, duration: 0.6, ease: 'power2.out' }, 0.1)
        .to(lockup, { scale: 0.98, duration: 0.6, ease: 'power1.inOut' }, 0.0);

      // 0.6 - 1.2s: Metallic 3D emblem emergence with perspective depth & rim light
      tl.to(
        emblem,
        {
          opacity: 1,
          scale: 1,
          z: 0,
          rotateY: 6,
          rotateX: -3,
          filter: 'brightness(1.06)',
          duration: 0.62,
          ease: 'power3.out',
        },
        0.6,
      )
        .to(beamRed, { opacity: 0.72, scaleX: 1, duration: 0.55, ease: 'power2.out' }, 0.65)
        .to(emblemSheen, { opacity: 0.85, duration: 0.12 }, 0.72)
        .to(emblemSheen, { x: 560, duration: 0.45, ease: 'power2.inOut' }, 0.72)
        .to(emblemSheen, { opacity: 0, duration: 0.12 }, 1.1);

      // 1.2 - 1.8s: Dual counter-rotating glowing energy rings ignite & push camera closer
      tl.to(
        ring,
        { opacity: 1, rotate: -22, scale: 1, duration: 0.62, ease: 'power2.inOut' },
        1.2,
      )
        .to(gyro, { opacity: 0.85, rotate: 18, scale: 1, duration: 0.62, ease: 'power2.inOut' }, 1.2)
        .to(lockup, { scale: 1.02, duration: 0.6, ease: 'power2.inOut' }, 1.2)
        .to(emblem, { rotateY: -4, rotateX: 0, duration: 0.6, ease: 'sine.inOut' }, 1.2);

      if (ringStroke) {
        tl.to(ringStroke, { strokeDashoffset: 60, duration: 0.62, ease: 'power2.inOut' }, 1.2);
      }

      // 1.8 - 2.4s: ONEWALL 3D wordmark rise & glyph-clipped light sweep
      tl.to(
        letters,
        {
          opacity: 1,
          y: 0,
          scale: 1,
          rotateX: 0,
          stagger: 0.036,
          duration: 0.34,
          ease: 'back.out(1.25)',
        },
        1.8,
      )
        .to(sweep, { opacity: 1, duration: 0.08 }, 1.95)
        .to(sweep, { backgroundPosition: '-20% 0%', duration: 0.42, ease: 'power2.inOut' }, 1.95)
        .to(sweep, { opacity: 0, duration: 0.1 }, 2.32);

      // 2.4 - 3.0s: Impact lock-in, lens flare + shockwave pulse, sound & dissolve to homepage
      tl.call(() => audioRef.current?.playFinalImpact(), undefined, 2.4)
        .to(ring, { rotate: 0, scale: 1, duration: 0.25, ease: 'power3.out' }, 2.4)
        .to(gyro, { rotate: 0, duration: 0.25, ease: 'power3.out' }, 2.4)
        .to(emblem, { rotateY: 0, rotateX: 0, filter: 'brightness(1.16)', duration: 0.25 }, 2.4)
        .to(floorGlow, { opacity: 0.95, scaleX: 1, duration: 0.25, ease: 'power2.out' }, 2.4)
        .to(lockup, { scale: 1.06, duration: 0.14, ease: 'power2.out' }, 2.4)
        .to(lockup, { scale: 1.0, duration: 0.22, ease: 'power2.inOut' }, 2.54)
        .to(flare, { opacity: 0.95, scaleX: 1.15, scaleY: 1.1, duration: 0.12, ease: 'power3.out' }, 2.4)
        .to(flare, { opacity: 0, scaleX: 1.45, scaleY: 0.4, duration: 0.28, ease: 'power2.out' }, 2.52)
        .to(shockwave, { opacity: 0.75, scale: 1.0, duration: 0.08 }, 2.4)
        .to(shockwave, { opacity: 0, scale: 1.75, duration: 0.4, ease: 'power2.out' }, 2.44);

      if (ringStroke) {
        tl.to(ringStroke, { strokeDashoffset: 0, duration: 0.25, ease: 'power3.out' }, 2.4);
      }

      tl.to(lockup, { scale: 1.1, duration: 0.25, ease: 'power2.in' }, SPLASH_DURATION_SEC - 0.25).to(
        rootEl,
        { opacity: 0, duration: 0.25, ease: 'power2.inOut' },
        SPLASH_DURATION_SEC - 0.25,
      );
    }

    return () => {
      window.removeEventListener('resize', handleFallbackResize);
      particleController?.dispose();
      tl.kill();
      timelineRef.current = null;
    };
  }, [finishIntro, prefersReducedMotion, useFallback2D]);

  return (
    <div
      ref={rootRef}
      role="status"
      aria-label="ONEWALL cinematic introduction"
      className="fixed inset-0 h-[100dvh] z-50 bg-[#050505] text-white overflow-hidden select-none"
    >
      {/* Dedicated Three.js WebGL Mount (isolated from React sibling UI controls) */}
      {!useFallback2D && <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />}

      {/* 10x Mobile-First Cinema Stage Fallback (True 3D Perspective + Volumetric Beams + Canvas Particles) */}
      {useFallback2D && (
        <div
          ref={fallbackStageRef}
          className="absolute inset-0 flex flex-col items-center justify-center px-4 sm:px-6 bg-[#050505] overflow-hidden"
        >
          {/* Real-time Canvas Studio Dust & Orbital Sparks */}
          <canvas
            ref={fallbackCanvasRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full"
          />

          {/* Volumetric White Studio Key Spotlight Cone */}
          <div
            data-fallback-beam-main
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[360px] sm:w-[520px] h-[72dvh] origin-top"
            style={{
              background:
                'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(217,217,217,0.08) 45%, rgba(5,5,5,0) 100%)',
              clipPath: 'polygon(44% 0%, 56% 0%, 96% 100%, 4% 100%)',
              filter: 'blur(18px)',
            }}
          />

          {/* Volumetric ONEWALL Red Rim Light Cone */}
          <div
            data-fallback-beam-red
            aria-hidden="true"
            className="pointer-events-none absolute -top-6 right-[-10%] sm:right-[10%] w-[320px] sm:w-[460px] h-[70dvh] origin-top rotate-[18deg]"
            style={{
              background:
                'linear-gradient(180deg, rgba(229,9,20,0.28) 0%, rgba(229,9,20,0.09) 52%, rgba(5,5,5,0) 100%)',
              clipPath: 'polygon(45% 0%, 55% 0%, 94% 100%, 6% 100%)',
              filter: 'blur(22px)',
            }}
          />

          {/* Radial Center Stage Halo */}
          <div
            data-fallback-spot
            aria-hidden="true"
            className="pointer-events-none absolute w-[420px] h-[420px] sm:w-[680px] sm:h-[680px] rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(229,9,20,0.26) 0%, rgba(217,217,217,0.09) 36%, rgba(5,5,5,0) 70%)',
            }}
          />

          {/* Main Centered 3D Lockup */}
          <div
            data-fallback-lockup
            className="relative flex flex-col items-center -mt-6 sm:mt-0 [perspective:1100px]"
          >
            <div className="relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center [transform-style:preserve-3d]">
              {/* Impact Shockwave Halo (2.4s burst) */}
              <div
                data-fallback-shockwave
                aria-hidden="true"
                className="pointer-events-none absolute -inset-7 rounded-full border-2 border-[#E50914]/75 shadow-[0_0_32px_rgba(229,9,20,0.7)]"
              />

              {/* Anamorphic Cinema Lens Flare Streak (2.4s impact) */}
              <div
                data-fallback-flare
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] sm:w-[460px] h-[3px] rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(229,9,20,0.75) 22%, rgba(255,255,255,0.98) 50%, rgba(229,9,20,0.75) 78%, transparent 100%)',
                  boxShadow: '0 0 22px 4px rgba(229,9,20,0.75)',
                }}
              />

              {/* Outer Glowing Red Plasma Energy Ring */}
              <svg
                data-fallback-ring
                viewBox="0 0 200 200"
                aria-hidden="true"
                className="absolute -inset-6 w-[calc(100%+3rem)] h-[calc(100%+3rem)] drop-shadow-[0_0_16px_rgba(229,9,20,0.85)]"
              >
                <defs>
                  <linearGradient id="fallbackRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FFFFFF" />
                    <stop offset="30%" stopColor="#FF3642" />
                    <stop offset="65%" stopColor="#E50914" />
                    <stop offset="100%" stopColor="#7A040A" />
                  </linearGradient>
                </defs>
                <circle
                  data-fallback-ring-stroke
                  cx="100"
                  cy="100"
                  r="90"
                  fill="none"
                  stroke="url(#fallbackRingGrad)"
                  strokeWidth="3.2"
                  strokeDasharray="485 82"
                  strokeLinecap="round"
                />
              </svg>

              {/* Counter-Rotating Metallic Silver Gyroscopic Ring */}
              <svg
                data-fallback-gyro
                viewBox="0 0 200 200"
                aria-hidden="true"
                className="absolute -inset-3.5 w-[calc(100%+1.75rem)] h-[calc(100%+1.75rem)]"
              >
                <circle
                  cx="100"
                  cy="100"
                  r="94"
                  fill="none"
                  stroke="rgba(217,217,217,0.45)"
                  strokeWidth="1.2"
                  strokeDasharray="120 40 30 40"
                  strokeLinecap="round"
                />
              </svg>

              {/* Original ONEWALL 3D-Shaded Metallic Emblem */}
              <div
                data-fallback-emblem
                className="relative w-full h-full [transform-style:preserve-3d]"
              >
                <svg
                  viewBox="0 0 512 512"
                  aria-hidden="true"
                  className="w-full h-full drop-shadow-[0_18px_38px_rgba(229,9,20,0.45)]"
                >
                  <defs>
                    <linearGradient id="fallbackSilver" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#FFFFFF" />
                      <stop offset="45%" stopColor="#D9D9D9" />
                      <stop offset="100%" stopColor="#707078" />
                    </linearGradient>
                    <linearGradient id="fallbackRed" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#FF4752" />
                      <stop offset="52%" stopColor="#E50914" />
                      <stop offset="100%" stopColor="#7D030A" />
                    </linearGradient>
                    <linearGradient id="emblemSheenBand" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                      <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.85" />
                      <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                    </linearGradient>
                    <mask id="emblemMetalMask">
                      <rect width="512" height="512" fill="black" />
                      <path
                        d="M 358 358 A 144 144 0 1 1 256 112 A 144 144 0 0 1 398 278"
                        fill="none"
                        stroke="white"
                        strokeWidth="60"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 218 198 L 280 144 L 280 368 L 232 368 L 232 224 L 194 224 Z"
                        fill="white"
                        stroke="white"
                        strokeWidth="18"
                        strokeLinejoin="round"
                      />
                    </mask>
                  </defs>
                  {/* Silver Metallic Bevel Chassis */}
                  <path
                    d="M 358 358 A 144 144 0 1 1 256 112 A 144 144 0 0 1 398 278"
                    fill="none"
                    stroke="url(#fallbackSilver)"
                    strokeWidth="60"
                    strokeLinecap="round"
                  />
                  {/* Vivid ONEWALL Red Metallic Inlay */}
                  <path
                    d="M 358 358 A 144 144 0 1 1 256 112 A 144 144 0 0 1 398 278"
                    fill="none"
                    stroke="url(#fallbackRed)"
                    strokeWidth="36"
                    strokeLinecap="round"
                  />
                  {/* Geometric '1' Silver Chassis */}
                  <path
                    d="M 218 198 L 280 144 L 280 368 L 232 368 L 232 224 L 194 224 Z"
                    fill="url(#fallbackSilver)"
                    stroke="url(#fallbackSilver)"
                    strokeWidth="18"
                    strokeLinejoin="round"
                  />
                  {/* Geometric '1' Vivid Red Plate */}
                  <path
                    d="M 218 198 L 280 144 L 280 368 L 232 368 L 232 224 L 194 224 Z"
                    fill="url(#fallbackRed)"
                    stroke="url(#fallbackRed)"
                    strokeWidth="5"
                    strokeLinejoin="round"
                  />
                  {/* Vector-Masked Metallic Sheen Sweep (only illuminates logo metal) */}
                  <g mask="url(#emblemMetalMask)">
                    <rect
                      data-fallback-emblem-sheen
                      x="0"
                      y="-120"
                      width="140"
                      height="750"
                      transform="rotate(20 256 256)"
                      fill="url(#emblemSheenBand)"
                    />
                  </g>
                </svg>
              </div>
            </div>

            {/* Metallic Wordmark Lockup + Glyph-Clipped Light Sweep */}
            <div className="relative mt-8 sm:mt-9 px-3 py-1 [perspective:700px]">
              <div className="tracking-[0.22em] [font-kerning:none] font-serif text-4xl sm:text-6xl font-bold leading-none whitespace-nowrap drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]">
                {'ONE'.split('').map((ch, idx) => (
                  <span
                    key={`silver-${idx}`}
                    data-fallback-letter
                    className="inline-block bg-gradient-to-b from-white via-[#D9D9D9] to-[#7D7D85] bg-clip-text text-transparent"
                  >
                    {ch}
                  </span>
                ))}
                {'WALL'.split('').map((ch, idx) => (
                  <span
                    key={`red-${idx}`}
                    data-fallback-letter
                    className="inline-block bg-gradient-to-b from-[#FF545E] via-[#E50914] to-[#8C040B] bg-clip-text text-transparent"
                  >
                    {ch}
                  </span>
                ))}
              </div>
              <div
                data-fallback-sweep
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 px-3 py-1 tracking-[0.22em] [font-kerning:none] font-serif text-4xl sm:text-6xl font-bold leading-none whitespace-nowrap bg-clip-text text-transparent opacity-0"
                style={{
                  backgroundImage:
                    'linear-gradient(110deg, transparent 36%, rgba(255,255,255,0.96) 50%, transparent 64%)',
                  backgroundSize: '260% 100%',
                  backgroundRepeat: 'no-repeat',
                  backgroundPosition: '120% 0%',
                }}
              >
                ONEWALL
              </div>
            </div>

            {/* Reflective Studio Floor Horizon Glow */}
            <div
              data-fallback-floor
              aria-hidden="true"
              className="pointer-events-none mt-4 w-64 sm:w-96 h-6 rounded-full"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(229,9,20,0.34) 0%, rgba(217,217,217,0.08) 45%, rgba(5,5,5,0) 75%)',
                filter: 'blur(6px)',
              }}
            />
          </div>
        </div>
      )}

      {/* Semantic Accessible Label */}
      <span className="sr-only">ONEWALL — Loading your campus social hub</span>
    </div>
  );
}
