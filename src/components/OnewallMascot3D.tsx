import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildOnewallMascotRig, type MascotMood } from './onewallMascotBuilder';

export type MascotSize = 'xs' | 'sm' | 'md' | 'lg';

interface OnewallMascot3DProps {
  mood?: MascotMood;
  size?: MascotSize;
  interactive?: boolean;
  className?: string;
  ariaLabel?: string;
}

const SIZE_PX: Record<MascotSize, number> = {
  xs: 34,
  sm: 52,
  md: 84,
  lg: 148,
};

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function OnewallMascot3D({
  mood = 'idle',
  size = 'lg',
  interactive = false,
  className = '',
  ariaLabel = 'ONEWALL AI 3D mascot',
}: OnewallMascot3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const moodRef = useRef<MascotMood>(mood);
  const interactiveRef = useRef(interactive);
  const pointerTargetRef = useRef({ x: 0, y: 0, inside: false });
  const cheerRef = useRef(0); // > 0 means joyful jump/wave celebration timer (seconds)
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  useEffect(() => {
    interactiveRef.current = interactive;
  }, [interactive]);

  const dim = SIZE_PX[size];

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    renderer.shadowMap.enabled = !isSoftwareGl && size === 'lg';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initialW = container.clientWidth || dim;
    const initialH = container.clientHeight || dim;
    renderer.setSize(initialW, initialH, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Zero-dependency procedural studio reflections for crisp clearcoat highlights
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(32, initialW / initialH, 0.1, 30);
    camera.position.set(0, 0.08, 5.25);
    camera.lookAt(0, -0.02, 0);

    // Warm/cool 3-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xfef2f6, 0x3b2a34, 0.95);
    hemiLight.position.set(0, 8, 2);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6ed, 2.05);
    keyLight.position.set(3.2, 4.4, 5.0);
    keyLight.castShadow = !isSoftwareGl && size === 'lg';
    if (keyLight.castShadow) {
      keyLight.shadow.mapSize.width = 512;
      keyLight.shadow.mapSize.height = 512;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.camera.left = -2.2;
      keyLight.shadow.camera.right = 2.2;
      keyLight.shadow.camera.top = 2.2;
      keyLight.shadow.camera.bottom = -2.2;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xfda4af, 1.05);
    rimLight.position.set(-3.4, 2.2, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.55);
    fillLight.position.set(-3.0, -0.6, 3.2);
    scene.add(fillLight);

    // Build modular 3D ONEWALL character rig
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const rig = buildOnewallMascotRig(maxAniso);
    scene.add(rig.root);

    // Pre-compile shaders on hardware GPUs
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Track pointer smoothly across the viewport for the interactive hero mascot
    const onWindowPointerMove = (e: PointerEvent) => {
      if (!interactiveRef.current) return;
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const nx = THREE.MathUtils.clamp((e.clientX - cx) / Math.max(220, window.innerWidth * 0.35), -1, 1);
      const ny = THREE.MathUtils.clamp((e.clientY - cy) / Math.max(220, window.innerHeight * 0.35), -1, 1);
      pointerTargetRef.current.x = nx;
      pointerTargetRef.current.y = ny;
    };

    if (interactive) {
      window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
    }

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.round(entry.contentRect.width));
        const h = Math.max(1, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    // Animation state (zero GC allocation per frame)
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = Math.random() * 10; // Offset multiple mascots slightly so they feel alive independently
    let nextBlinkAt = elapsed + 1.8 + Math.random() * 2.2;
    let blinkTimer = 0;

    // Damped pose state
    let curPosY = 0;
    let curRotX = 0;
    let curRotY = 0;
    let curRotZ = 0;
    let curScaleX = 1;
    let curScaleY = 1;
    let curEyeX = 0;
    let curEyeY = 0;
    let curLeftArmZ = 0;
    let curRightArmZ = 0;
    let curLeftArmX = 0;
    let curRightArmX = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext | null;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      const motionScale = prefersReducedMotion ? 0.18 : 1;
      elapsed += dt * motionScale;

      const activeMood = moodRef.current;

      // Joy jump celebration countdown
      let cheerProgress = 0;
      if (cheerRef.current > 0) {
        cheerRef.current = Math.max(0, cheerRef.current - dt);
        cheerProgress = 1 - cheerRef.current / 0.85;
      }
      const isCheering = cheerRef.current > 0;

      // Target poses per mood
      let targetY = 0;
      let targetRotX = 0;
      let targetRotY = 0;
      let targetRotZ = 0;
      let targetScaleX = 1;
      let targetScaleY = 1;
      let targetEyeX = 0;
      let targetEyeY = 0;
      let targetLeftArmZ = 0.08;
      let targetRightArmZ = -0.08;
      let targetLeftArmX = 0;
      let targetRightArmX = 0;

      let showHappyEyes = false;
      let showTalkMouth = false;
      let showThinkMouth = false;
      let talkOpenScale = 1;

      if (activeMood === 'idle') {
        // Happy little bounce + friendly wave + soft breathing
        const bounce = Math.abs(Math.sin(elapsed * 2.55));
        targetY = bounce * 0.11;
        targetRotZ = Math.sin(elapsed * 1.45) * 0.065;
        targetRotY = Math.sin(elapsed * 0.95) * 0.18;
        targetRotX = Math.sin(elapsed * 1.9) * 0.04;

        // Subtle squash & stretch tied to bounce
        targetScaleY = 1 + (bounce - 0.5) * 0.055;
        targetScaleX = 1 - (bounce - 0.5) * 0.04;

        // Right hand gives a cheerful friendly wave periodically
        const waveCycle = (elapsed % 5.2);
        if (waveCycle < 2.1 || (interactiveRef.current && pointerTargetRef.current.inside)) {
          targetRightArmZ = 0.58 + Math.sin(elapsed * 9.5) * 0.28;
          targetRightArmX = -0.22;
        } else {
          targetRightArmZ = 0.06 + Math.sin(elapsed * 2.55) * 0.12;
        }
        targetLeftArmZ = -0.08 - Math.sin(elapsed * 2.55) * 0.1;

        // Cursor tracking for interactive hero
        if (interactiveRef.current) {
          targetRotY += pointerTargetRef.current.x * 0.30;
          targetRotX += pointerTargetRef.current.y * 0.14;
          targetEyeX = pointerTargetRef.current.x * 0.045;
          targetEyeY = -pointerTargetRef.current.y * 0.035;
        }

        // Little happy foot pitter-patter
        rig.leftFoot.rotation.x = Math.sin(elapsed * 5.1) * 0.14 * motionScale;
        rig.rightFoot.rotation.x = -Math.sin(elapsed * 5.1) * 0.14 * motionScale;
        rig.leftFoot.position.y = -1.03 + Math.max(0, Math.sin(elapsed * 5.1)) * 0.04 * motionScale;
        rig.rightFoot.position.y = -1.03 + Math.max(0, -Math.sin(elapsed * 5.1)) * 0.04 * motionScale;
      } else if (activeMood === 'thinking') {
        // Curious head tilt, thoughtful hand near cheek, upward gaze
        const sway = Math.sin(elapsed * 2.1);
        targetY = Math.sin(elapsed * 2.6) * 0.05 + 0.03;
        targetRotZ = 0.14 + sway * 0.055;
        targetRotY = -0.20 + Math.sin(elapsed * 1.25) * 0.14;
        targetRotX = -0.09;

        targetScaleY = 1 + Math.sin(elapsed * 2.6) * 0.025;
        targetScaleX = 1 - Math.sin(elapsed * 2.6) * 0.02;

        // Right hand gently taps/thinks near the cheek
        targetRightArmZ = 0.62 + Math.sin(elapsed * 4.4) * 0.08;
        targetRightArmX = -0.45;
        targetLeftArmZ = -0.22 + Math.sin(elapsed * 2.1) * 0.06;

        // Eyes drift up thoughtfully
        targetEyeX = 0.04 + Math.sin(elapsed * 1.8) * 0.015;
        targetEyeY = 0.048;

        showThinkMouth = true;

        rig.leftFoot.rotation.x = Math.sin(elapsed * 2.2) * 0.08 * motionScale;
        rig.rightFoot.rotation.x = Math.sin(elapsed * 2.2 + Math.PI) * 0.08 * motionScale;
        rig.leftFoot.position.y = -1.03;
        rig.rightFoot.position.y = -1.03;
      } else {
        // Talking: excited upbeat bounce, expressive gestures, open happy talking mouth
        const hop = Math.abs(Math.sin(elapsed * 6.8));
        targetY = hop * 0.13;
        targetRotZ = Math.sin(elapsed * 4.2) * 0.09;
        targetRotY = Math.sin(elapsed * 2.6) * 0.22;
        targetRotX = -0.03 + Math.sin(elapsed * 6.8) * 0.05;

        targetScaleY = 1 + (hop - 0.5) * 0.075;
        targetScaleX = 1 - (hop - 0.5) * 0.055;

        // Both hands bob and gesture cheerfully
        targetLeftArmZ = -0.42 - Math.sin(elapsed * 7.8) * 0.22;
        targetRightArmZ = 0.42 + Math.cos(elapsed * 7.8) * 0.22;
        targetLeftArmX = -0.18;
        targetRightArmX = -0.18;

        // Periodic brief joyful eye squints while talking excitedly
        if ((elapsed % 3.2) > 2.6) {
          showHappyEyes = true;
        }

        showTalkMouth = true;
        talkOpenScale = 0.55 + Math.abs(Math.sin(elapsed * 12.5)) * 0.9;

        rig.leftFoot.rotation.x = Math.sin(elapsed * 9.5) * 0.20 * motionScale;
        rig.rightFoot.rotation.x = -Math.sin(elapsed * 9.5) * 0.20 * motionScale;
        rig.leftFoot.position.y = -1.03 + Math.max(0, Math.sin(elapsed * 9.5)) * 0.055 * motionScale;
        rig.rightFoot.position.y = -1.03 + Math.max(0, -Math.sin(elapsed * 9.5)) * 0.055 * motionScale;
      }

      // Click happy celebration jump overlay
      if (isCheering) {
        const arc = Math.sin(cheerProgress * Math.PI);
        targetY += arc * 0.36;
        targetRotY += Math.sin(cheerProgress * Math.PI * 2) * 0.58;
        targetScaleY += (arc - 0.3) * 0.14;
        targetScaleX -= (arc - 0.3) * 0.08;
        targetLeftArmZ = -0.82 - Math.sin(elapsed * 16) * 0.16;
        targetRightArmZ = 0.82 + Math.sin(elapsed * 16) * 0.16;
        showHappyEyes = true;
        showTalkMouth = true;
        talkOpenScale = 1.25;
      }

      // Frame-rate independent exponential damping for silky motion
      const lambda = 10;
      curPosY = THREE.MathUtils.damp(curPosY, targetY, lambda, dt);
      curRotX = THREE.MathUtils.damp(curRotX, targetRotX, lambda, dt);
      curRotY = THREE.MathUtils.damp(curRotY, targetRotY, lambda, dt);
      curRotZ = THREE.MathUtils.damp(curRotZ, targetRotZ, lambda, dt);
      curScaleX = THREE.MathUtils.damp(curScaleX, targetScaleX, 12, dt);
      curScaleY = THREE.MathUtils.damp(curScaleY, targetScaleY, 12, dt);
      curEyeX = THREE.MathUtils.damp(curEyeX, targetEyeX, 14, dt);
      curEyeY = THREE.MathUtils.damp(curEyeY, targetEyeY, 14, dt);
      curLeftArmZ = THREE.MathUtils.damp(curLeftArmZ, targetLeftArmZ, 12, dt);
      curRightArmZ = THREE.MathUtils.damp(curRightArmZ, targetRightArmZ, 12, dt);
      curLeftArmX = THREE.MathUtils.damp(curLeftArmX, targetLeftArmX, 12, dt);
      curRightArmX = THREE.MathUtils.damp(curRightArmX, targetRightArmX, 12, dt);

      rig.bodyPivot.position.y = 0.04 + curPosY;
      rig.bodyPivot.rotation.set(curRotX, curRotY, curRotZ);
      rig.bodyPivot.scale.set(curScaleX, curScaleY, 1 + (curScaleX - 1) * 0.4);

      // Gentle secondary parallax on the inner "1" so it feels deeply 3D without clipping facial features
      rig.oneGroup.rotation.y = curRotY * 0.22;
      rig.oneGroup.position.z = 0.004 + Math.sin(elapsed * 2.5) * 0.008 * motionScale;

      rig.leftHand.rotation.set(curLeftArmX, 0, curLeftArmZ);
      rig.rightHand.rotation.set(curRightArmX, 0, curRightArmZ);

      // Contact shadow responds naturally to jump height
      const shadowScale = Math.max(0.68, 1 - curPosY * 0.55);
      rig.shadowPlane.scale.setScalar(shadowScale);
      rig.shadowMat.opacity = Math.max(0.12, 0.32 - curPosY * 0.28);

      // Natural spontaneous blinking
      if (elapsed >= nextBlinkAt && !showHappyEyes) {
        blinkTimer = 0.16;
        nextBlinkAt = elapsed + 2.4 + Math.random() * 2.6;
      }
      let eyeBlinkScale = 1;
      if (blinkTimer > 0) {
        blinkTimer = Math.max(0, blinkTimer - dt);
        const blinkPhase = Math.sin((blinkTimer / 0.16) * Math.PI);
        eyeBlinkScale = Math.max(0.12, 1 - blinkPhase * 0.92);
      }

      rig.leftEye.visible = !showHappyEyes;
      rig.rightEye.visible = !showHappyEyes;
      rig.happyLeftEye.visible = showHappyEyes;
      rig.happyRightEye.visible = showHappyEyes;

      rig.leftEye.scale.set(1, eyeBlinkScale, 1);
      rig.rightEye.scale.set(1, eyeBlinkScale, 1);
      rig.leftEye.position.set(-0.27 + curEyeX, 0.06 + curEyeY, 0.02);
      rig.rightEye.position.set(0.27 + curEyeX, 0.06 + curEyeY, 0.02);

      // Facial mouth expression swap
      rig.mouthSmile.visible = !showTalkMouth && !showThinkMouth;
      rig.mouthTalk.visible = showTalkMouth;
      rig.mouthThink.visible = showThinkMouth;
      if (showTalkMouth) {
        rig.mouthTalk.scale.set(1, talkOpenScale, 1);
      }

      // Orbiting sparkles react to mood
      const sparkleSpeedMul = activeMood === 'thinking' ? 2.6 : activeMood === 'talking' ? 2.1 : 1.0;
      const sparkleSpread = activeMood === 'talking' ? 1.08 + Math.sin(elapsed * 6.8) * 0.07 : activeMood === 'thinking' ? 0.96 : 1.0;
      for (let i = 0; i < rig.sparkles.length; i += 1) {
        const sp = rig.sparkles[i];
        const angle = sp.baseAngle + elapsed * sp.speed * sparkleSpeedMul * (activeMood === 'thinking' ? 1.0 : 0.35);
        const r = sp.radius * sparkleSpread;
        sp.mesh.position.set(
          Math.cos(angle) * r,
          sp.yOffset + Math.sin(elapsed * 3.1 + sp.phase) * 0.10,
          Math.sin(angle) * 0.32 + 0.18,
        );
        sp.mesh.rotation.y = elapsed * 2.2 + sp.phase;
        sp.mesh.rotation.z = Math.sin(elapsed * 2.0 + sp.phase) * 0.3;
        const twinkle = 0.65 + 0.45 * Math.sin(elapsed * 4.5 + sp.phase);
        const boost = isCheering ? 1.38 : activeMood === 'thinking' ? 1.18 : 1.0;
        const s = (0.7 + (i === 0 ? 0.3 : 0.05)) * twinkle * boost;
        sp.mesh.scale.setScalar(s);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      if (interactive) {
        window.removeEventListener('pointermove', onWindowPointerMove);
      }

      for (const g of rig.disposables.geometries) g.dispose();
      for (const m of rig.disposables.materials) m.dispose();
      for (const t of rig.disposables.textures) t.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [dim, interactive, size]);

  function handleClick() {
    if (!interactive) return;
    cheerRef.current = 0.85;
  }

  function handlePointerEnter() {
    pointerTargetRef.current.inside = true;
  }

  function handlePointerLeave() {
    pointerTargetRef.current.inside = false;
    pointerTargetRef.current.x = 0;
    pointerTargetRef.current.y = 0;
  }

  if (webglFailed) {
    return (
      <img
        src="/onewallnewlogo.png"
        alt={ariaLabel}
        style={{ width: dim, height: dim }}
        className={`object-contain select-none ${className}`}
      />
    );
  }

  if (interactive) {
    return (
      <button
        type="button"
        onClick={handleClick}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        aria-label={`${ariaLabel}. Click to say hi`}
        title="Click to say hi!"
        style={{ width: dim, height: dim }}
        className={`relative inline-flex items-center justify-center shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337]/40 cursor-pointer select-none ${className}`}
      >
        <div ref={mountRef} className="w-full h-full pointer-events-none" />
      </button>
    );
  }

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      style={{ width: dim, height: dim }}
      className={`relative inline-flex items-center justify-center shrink-0 pointer-events-none select-none ${className}`}
    >
      <div ref={mountRef} className="w-full h-full" />
    </div>
  );
}
