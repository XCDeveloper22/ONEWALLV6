import gsap from 'gsap';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { mountFallbackParticles } from './splash/fallbackParticles';
import { createOnewallWordmarkAssembly } from './splash/onewallWordmarkGeometry';
import { SplashAudioEngine } from './splash/splashAudio';
import {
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

    // Responsive Camera Framing (ensures centered ONEWALL 3D text fits cleanly on mobile & desktop)
    const camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 100);
    const computeDistanceScale = (curAspect: number) =>
      curAspect < 0.92 ? Math.min(1.88, 0.94 / Math.max(curAspect, 0.42)) : 1.0;
    let distScale = computeDistanceScale(aspect);
    let isPortrait = aspect < 0.92;

    // Scene & Atmosphere (fog density inversely scaled so mobile pull-back never dims the typography)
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
      x: 0.4,
      y: 0.65,
      z: 13.6,
      lookY: 0.08,
      fov: 40,
    };
    camera.position.set(camState.x, camState.y, camState.z * distScale);
    camera.lookAt(0, camState.lookY, 0);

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

    const sweepPointLight = new THREE.PointLight(0xffffff, 0, 8.5, 1.4);
    sweepPointLight.position.set(-4.5, 0.1, 2.2);
    scene.add(sweepPointLight);

    // Dark Reflective Studio Stage Floor & Volumetric Spotlight Cones
    const floorGeo = new THREE.CircleGeometry(18, 64);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#070709'),
      metalness: 0.92,
      roughness: 0.24,
      clearcoat: 0.65,
      clearcoatRoughness: 0.16,
      envMapIntensity: 0.9,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -1.35;
    floorMesh.receiveShadow = !isSoftwareGl;
    scene.add(floorMesh);

    const mainBeam = createVolumetricBeam(0.28, 4.8, 12.5, '#FFFFFF');
    mainBeam.mesh.position.set(0, 6.8, 0.6);
    mainBeam.mesh.rotation.x = 0.06;
    scene.add(mainBeam.mesh);

    const redBeam = createVolumetricBeam(0.22, 3.8, 11.0, '#E50914');
    redBeam.mesh.position.set(3.2, 5.4, -1.8);
    redBeam.mesh.rotation.z = 0.32;
    redBeam.mesh.rotation.x = -0.14;
    scene.add(redBeam.mesh);

    // Centered Hero 3D Extruded Wordmark 'ONEWALL'
    const wordmark = createOnewallWordmarkAssembly();
    wordmark.group.position.set(0, 0.02, 0);
    wordmark.group.scale.setScalar(1.12);
    scene.add(wordmark.group);
    wordmark.letterMeshes.forEach((letterMesh, idx) => {
      letterMesh.position.z = -2.4 - idx * 0.18;
      letterMesh.scale.setScalar(0.68);
      letterMesh.rotation.set(0.42, -0.58, 0);
    });

    // Studio Dust & Energy Sparks Particles (boost point size slightly on portrait mobile for OLED pop)
    const pixelRatio = renderer.getPixelRatio();
    const particleScale = pixelRatio * (isPortrait ? 1.4 : 1.0);
    const dust = createStudioDustParticles(isSoftwareGl ? 130 : 230);
    dust.material.uniforms.uPixelRatio.value = particleScale;
    scene.add(dust.points);

    const sparks = createEnergySparksParticles(isSoftwareGl ? 85 : 140, 2.35);
    sparks.points.position.set(0, 0.02, 0.1);
    sparks.points.scale.set(1.35, 0.48, 1);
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
    // GSAP EXACT 3.0-SECOND PURE ONEWALL TEXT CINEMATIC STORYBOARD
    // ------------------------------------------------------------------
    const shaderState = {
      dustOpacity: 0,
      beamIntensity: 0,
      redBeamIntensity: 0,
      sparkBurst: 0,
      sparkOpacity: 0,
      wordmarkOpacity: 0,
      sweepX: -4.4,
      sweepIntensity: 0,
      wordmarkGlow: 0.32,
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

    // 0.0 - 0.55s: DARKNESS -> Spotlight awakens, floating dust appears, camera push starts
    tl.to(centerSpot, { intensity: 76, duration: 0.55, ease: 'power2.inOut' }, 0.0)
      .to(hemiLight, { intensity: 0.34, duration: 0.55, ease: 'power1.out' }, 0.0)
      .to(shaderState, { beamIntensity: 0.22, dustOpacity: 0.85, duration: 0.5, ease: 'power2.out' }, 0.04)
      .to(camState, { x: 0.2, y: 0.35, z: 10.6, lookY: 0.05, duration: 0.6, ease: 'power1.inOut' }, 0.0);

    // 0.55 - 1.55s: TEXT EMERGENCE -> Each 3D metallic letter of ONEWALL flies into spotlight
    tl.to(shaderState, { wordmarkOpacity: 1, duration: 0.22, ease: 'power2.out' }, 0.55)
      .to(silverKeyLight, { intensity: 2.5, duration: 0.6, ease: 'power2.out' }, 0.6)
      .to(redRimLight, { intensity: 102, duration: 0.6, ease: 'power2.out' }, 0.65)
      .to(shaderState, { redBeamIntensity: 0.16, duration: 0.55, ease: 'power2.out' }, 0.68);

    wordmark.letterMeshes.forEach((mesh, idx) => {
      const startAt = 0.55 + idx * 0.085;
      tl.to(mesh.position, { z: 0, duration: 0.56, ease: 'back.out(1.22)' }, startAt)
        .to(mesh.scale, { x: 1, y: 1, z: 1, duration: 0.54, ease: 'power3.out' }, startAt)
        .to(mesh.rotation, { x: 0, y: 0, z: 0, duration: 0.58, ease: 'power3.out' }, startAt);
    });

    // 1.4 - 2.35s: ENERGY SWEEP & SPARKS -> Glowing sparks orbit wordmark & metallic light sweep glides across ONEWALL
    tl.to(
      shaderState,
      {
        sparkOpacity: 0.92,
        sparkBurst: 0.72,
        duration: 0.65,
        ease: 'power2.inOut',
      },
      1.35,
    )
      .to(
        camState,
        { x: -0.1, y: 0.12, z: 8.9, lookY: 0, duration: 0.9, ease: 'power2.inOut' },
        1.3,
      )
      .to(
        shaderState,
        {
          sweepX: 4.4,
          sweepIntensity: 1.85,
          sweepLightIntensity: 20,
          wordmarkGlow: 0.1,
          duration: 0.68,
          ease: 'power2.inOut',
        },
        1.65,
      )
      .to(
        shaderState,
        {
          sweepIntensity: 0,
          sweepLightIntensity: 0,
          duration: 0.14,
          ease: 'power1.out',
        },
        2.28,
      );

    // 2.4 - 3.0s: FINAL BRAND REVEAL -> Full illumination, FOV impact punch, sound, smooth dissolve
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
        camState,
        { x: 0, y: 0.04, z: 8.45, lookY: 0, fov: 38.0, duration: 0.16, ease: 'power2.out' },
        2.4,
      )
      .to(camState, { fov: 40, duration: 0.22, ease: 'power2.inOut' }, 2.56)
      .to(centerSpot, { intensity: 132, duration: 0.18, ease: 'power2.out' }, 2.4)
      .to(silverKeyLight, { intensity: 3.0, duration: 0.18, ease: 'power2.out' }, 2.4)
      .to(redRimLight, { intensity: 128, duration: 0.18, ease: 'power2.out' }, 2.4)
      .to(hemiLight, { intensity: 0.6, duration: 0.18, ease: 'power2.out' }, 2.4)
      // 2.75 - 3.0s: Smooth cinematic dissolve into ONEWALL homepage
      .to(
        camState,
        { z: 7.45, duration: 0.25, ease: 'power2.in' },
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
      camera.lookAt(0, camState.lookY, 0);

      // Update shaders
      mainBeam.material.uniforms.uTime.value = elapsed;
      mainBeam.material.uniforms.uIntensity.value = shaderState.beamIntensity;
      redBeam.material.uniforms.uTime.value = elapsed;
      redBeam.material.uniforms.uIntensity.value = shaderState.redBeamIntensity;

      dust.material.uniforms.uTime.value = elapsed;
      dust.material.uniforms.uOpacity.value = shaderState.dustOpacity;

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

  // Fallback 2D / Reduced-Motion GSAP 3-Second Pure ONEWALL Text Cinema Sequence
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
      gsap.set([spot, beamMain, beamRed, floorGlow, letters], { opacity: 0 });
      gsap.set([sweep, flare], { opacity: 0 });
      tl.to([spot, beamMain, floorGlow], { opacity: 1, duration: 0.7, ease: 'power1.out' }, 0.1)
        .to([letters, beamRed], { opacity: 1, duration: 0.9, ease: 'power1.out' }, 0.65)
        .call(() => audioRef.current?.playFinalImpact(), undefined, 2.4)
        .to(rootEl, { opacity: 0, duration: 0.3, ease: 'power1.inOut' }, SPLASH_DURATION_SEC - 0.3);
    } else {
      // Pure ONEWALL Animated Typography Cinema Sequence (3.0s exact)
      gsap.set(spot, { opacity: 0, scale: 0.55 });
      gsap.set(beamMain, { opacity: 0, scaleX: 0.65 });
      gsap.set(beamRed, { opacity: 0, scaleX: 0.6 });
      gsap.set(floorGlow, { opacity: 0, scaleX: 0.4 });
      gsap.set(lockup, { scale: 0.94 });
      gsap.set(flare, { opacity: 0, scaleX: 0.15, scaleY: 0.6 });
      gsap.set(letters, {
        opacity: 0,
        y: 26,
        z: -160,
        scale: 0.72,
        rotateX: 38,
        rotateY: -24,
      });
      gsap.set(sweep, { backgroundPosition: '120% 0%', opacity: 0 });

      // 0.0 - 0.55s: Darkness -> Volumetric spotlight beams & dust awaken
      tl.to(spot, { opacity: 1, scale: 1, duration: 0.55, ease: 'power2.out' }, 0.0)
        .to(beamMain, { opacity: 0.85, scaleX: 1, duration: 0.55, ease: 'power2.out' }, 0.04)
        .to(floorGlow, { opacity: 0.65, scaleX: 0.85, duration: 0.55, ease: 'power2.out' }, 0.1)
        .to(lockup, { scale: 0.98, duration: 0.55, ease: 'power1.inOut' }, 0.0);

      // 0.55 - 1.6s: 3D staggered letter-by-letter ONEWALL typography emergence
      tl.to(beamRed, { opacity: 0.75, scaleX: 1, duration: 0.6, ease: 'power2.out' }, 0.55)
        .to(
          letters,
          {
            opacity: 1,
            y: 0,
            z: 0,
            scale: 1,
            rotateX: 0,
            rotateY: 0,
            stagger: 0.08,
            duration: 0.55,
            ease: 'back.out(1.25)',
          },
          0.55,
        )
        .to(lockup, { scale: 1.02, duration: 0.8, ease: 'power2.inOut' }, 1.1);

      // 1.65 - 2.35s: Metallic light sweep across ONEWALL
      tl.to(sweep, { opacity: 1, duration: 0.1 }, 1.65)
        .to(sweep, { backgroundPosition: '-20% 0%', duration: 0.6, ease: 'power2.inOut' }, 1.65)
        .to(sweep, { opacity: 0, duration: 0.12 }, 2.22);

      // 2.4 - 3.0s: Impact lock-in, anamorphic flare streak, sound & dissolve to homepage
      tl.call(() => audioRef.current?.playFinalImpact(), undefined, 2.4)
        .to(floorGlow, { opacity: 0.98, scaleX: 1.05, duration: 0.25, ease: 'power2.out' }, 2.4)
        .to(lockup, { scale: 1.07, duration: 0.14, ease: 'power2.out' }, 2.4)
        .to(lockup, { scale: 1.0, duration: 0.22, ease: 'power2.inOut' }, 2.54)
        .to(flare, { opacity: 0.95, scaleX: 1.15, scaleY: 1.1, duration: 0.12, ease: 'power3.out' }, 2.4)
        .to(flare, { opacity: 0, scaleX: 1.45, scaleY: 0.35, duration: 0.28, ease: 'power2.out' }, 2.52)
        .to(lockup, { scale: 1.12, duration: 0.25, ease: 'power2.in' }, SPLASH_DURATION_SEC - 0.25)
        .to(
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

      {/* Mobile-First Cinema Fallback: Pure Animating ONEWALL Typography */}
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
            className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[360px] sm:w-[540px] h-[72dvh] origin-top"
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
            className="pointer-events-none absolute w-[420px] h-[420px] sm:w-[700px] sm:h-[700px] rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(229,9,20,0.26) 0%, rgba(217,217,217,0.09) 36%, rgba(5,5,5,0) 70%)',
            }}
          />

          {/* Centered Pure Animating ONEWALL Text Lockup */}
          <div
            data-fallback-lockup
            className="relative flex flex-col items-center [perspective:1000px]"
          >
            {/* Anamorphic Cinema Lens Flare Streak (2.4s impact) */}
            <div
              data-fallback-flare
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[310px] sm:w-[560px] h-[3px] rounded-full z-10"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(229,9,20,0.75) 22%, rgba(255,255,255,0.98) 50%, rgba(229,9,20,0.75) 78%, transparent 100%)',
                boxShadow: '0 0 22px 4px rgba(229,9,20,0.75)',
              }}
            />

            {/* Metallic 3D-Animated ONEWALL Wordmark + Glyph-Clipped Light Sweep */}
            <div className="relative px-3 py-2 [perspective:900px] [transform-style:preserve-3d]">
              <div className="tracking-[0.16em] sm:tracking-[0.22em] [font-kerning:none] font-serif text-[clamp(2.25rem,11.5vw,5.75rem)] font-bold leading-none whitespace-nowrap drop-shadow-[0_10px_28px_rgba(0,0,0,0.9)]">
                {'ONE'.split('').map((ch, idx) => (
                  <span
                    key={`silver-${idx}`}
                    data-fallback-letter
                    className="inline-block bg-gradient-to-b from-white via-[#D9D9D9] to-[#7A7A82] bg-clip-text text-transparent"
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
                className="pointer-events-none absolute inset-0 px-3 py-2 tracking-[0.16em] sm:tracking-[0.22em] [font-kerning:none] font-serif text-[clamp(2.25rem,11.5vw,5.75rem)] font-bold leading-none whitespace-nowrap bg-clip-text text-transparent opacity-0"
                style={{
                  backgroundImage:
                    'linear-gradient(110deg, transparent 36%, rgba(255,255,255,0.98) 50%, transparent 64%)',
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
              className="pointer-events-none mt-4 sm:mt-6 w-64 sm:w-[440px] h-6 rounded-full"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(229,9,20,0.38) 0%, rgba(217,217,217,0.09) 45%, rgba(5,5,5,0) 75%)',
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
