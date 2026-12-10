import { useEffect, useState } from 'react';

export type DeviceClass = 'mobile' | 'tablet' | 'desktop';

export interface ViewportInfo {
  width: number;
  height: number;
  visualHeight: number;
  visualOffsetTop: number;
  visualOffsetLeft: number;
  isKeyboardOpen: boolean;
  dpr: number;
  deviceClass: DeviceClass;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isLandscape: boolean;
  isTouchDevice: boolean;
}

function readViewport(): ViewportInfo {
  if (typeof window === 'undefined') {
    return {
      width: 1440,
      height: 900,
      visualHeight: 900,
      visualOffsetTop: 0,
      visualOffsetLeft: 0,
      isKeyboardOpen: false,
      dpr: 1,
      deviceClass: 'desktop',
      isMobile: false,
      isTablet: false,
      isDesktop: true,
      isLandscape: true,
      isTouchDevice: false,
    };
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  const vv = window.visualViewport;
  const visualHeight = vv?.height ? Math.round(vv.height) : height;
  const visualOffsetTop = vv?.offsetTop ? Math.max(0, Math.round(vv.offsetTop)) : 0;
  const visualOffsetLeft = vv?.offsetLeft ? Math.max(0, Math.round(vv.offsetLeft)) : 0;
  const dpr = window.devicePixelRatio || 1;
  const deviceClass: DeviceClass =
    width < 768 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';
  const isTouchDevice =
    window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const isKeyboardOpen = (deviceClass === 'mobile' || isTouchDevice) && height - visualHeight > 120;

  return {
    width,
    height,
    visualHeight,
    visualOffsetTop,
    visualOffsetLeft,
    isKeyboardOpen,
    dpr,
    deviceClass,
    isMobile: deviceClass === 'mobile',
    isTablet: deviceClass === 'tablet',
    isDesktop: deviceClass === 'desktop',
    isLandscape: width > height,
    isTouchDevice,
  };
}

export function useViewport(): ViewportInfo {
  const [viewport, setViewport] = useState<ViewportInfo>(() => readViewport());

  useEffect(() => {
    let rafId: number | null = null;
    const timeoutIds = new Set<number>();

    const handleUpdate = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => {
        setViewport(readViewport());
      });
    };

    const handleFocusTransition = () => {
      handleUpdate();
      const t1 = window.setTimeout(() => {
        timeoutIds.delete(t1);
        handleUpdate();
      }, 120);
      const t2 = window.setTimeout(() => {
        timeoutIds.delete(t2);
        handleUpdate();
      }, 300);
      timeoutIds.add(t1);
      timeoutIds.add(t2);
    };

    window.addEventListener('resize', handleUpdate);
    window.addEventListener('orientationchange', handleUpdate);
    window.addEventListener('focusin', handleFocusTransition);
    window.addEventListener('focusout', handleFocusTransition);
    window.visualViewport?.addEventListener('resize', handleUpdate);
    window.visualViewport?.addEventListener('scroll', handleUpdate);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      timeoutIds.forEach((id) => window.clearTimeout(id));
      timeoutIds.clear();
      window.removeEventListener('resize', handleUpdate);
      window.removeEventListener('orientationchange', handleUpdate);
      window.removeEventListener('focusin', handleFocusTransition);
      window.removeEventListener('focusout', handleFocusTransition);
      window.visualViewport?.removeEventListener('resize', handleUpdate);
      window.visualViewport?.removeEventListener('scroll', handleUpdate);
    };
  }, []);

  return viewport;
}
