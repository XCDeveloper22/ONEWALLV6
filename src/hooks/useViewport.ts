import { useEffect, useState } from 'react';

export type DeviceClass = 'mobile' | 'tablet' | 'desktop';

export interface ViewportInfo {
  width: number;
  height: number;
  visualHeight: number;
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
  const visualHeight = window.visualViewport?.height
    ? Math.round(window.visualViewport.height)
    : height;
  const dpr = window.devicePixelRatio || 1;
  const deviceClass: DeviceClass =
    width < 768 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';
  const isTouchDevice =
    window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

  return {
    width,
    height,
    visualHeight,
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

    const handleUpdate = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => {
        setViewport(readViewport());
      });
    };

    window.addEventListener('resize', handleUpdate);
    window.addEventListener('orientationchange', handleUpdate);
    window.visualViewport?.addEventListener('resize', handleUpdate);
    window.visualViewport?.addEventListener('scroll', handleUpdate);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('resize', handleUpdate);
      window.removeEventListener('orientationchange', handleUpdate);
      window.visualViewport?.removeEventListener('resize', handleUpdate);
      window.visualViewport?.removeEventListener('scroll', handleUpdate);
    };
  }, []);

  return viewport;
}
