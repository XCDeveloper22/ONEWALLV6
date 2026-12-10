export function isMobileOrTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.innerWidth < 1024 ||
    window.matchMedia('(pointer: coarse)').matches ||
    navigator.maxTouchPoints > 0
  );
}

function resetOuterViewportScroll(): void {
  if (typeof window === 'undefined' || !isMobileOrTouchViewport()) return;

  if (window.scrollX !== 0 || window.scrollY !== 0) {
    window.scrollTo(0, 0);
  }
  if (document.documentElement.scrollTop !== 0 || document.documentElement.scrollLeft !== 0) {
    document.documentElement.scrollTop = 0;
    document.documentElement.scrollLeft = 0;
  }
  if (document.body.scrollTop !== 0 || document.body.scrollLeft !== 0) {
    document.body.scrollTop = 0;
    document.body.scrollLeft = 0;
  }
}

export function installMobileViewportLock(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const timers = new Set<number>();

  const scheduleScrollReset = (delayMs: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      resetOuterViewportScroll();
    }, delayMs);
    timers.add(id);
  };

  const handleGesture = (event: Event) => {
    if (!isMobileOrTouchViewport()) return;
    event.preventDefault();
  };

  const handleTouchStartOrMove = (event: TouchEvent) => {
    if (!isMobileOrTouchViewport()) return;
    if (event.touches.length > 1) {
      event.preventDefault();
    }
  };

  const handleWheel = (event: WheelEvent) => {
    if (!isMobileOrTouchViewport()) return;
    if (event.ctrlKey) {
      event.preventDefault();
    }
  };

  const handleFocusChange = () => {
    if (!isMobileOrTouchViewport()) return;
    resetOuterViewportScroll();
    scheduleScrollReset(60);
    scheduleScrollReset(180);
    scheduleScrollReset(340);
  };

  const handleVisualViewportChange = () => {
    if (!isMobileOrTouchViewport()) return;
    resetOuterViewportScroll();
    scheduleScrollReset(50);
  };

  resetOuterViewportScroll();

  document.addEventListener('gesturestart', handleGesture, { passive: false });
  document.addEventListener('gesturechange', handleGesture, { passive: false });
  document.addEventListener('gestureend', handleGesture, { passive: false });
  document.addEventListener('touchstart', handleTouchStartOrMove, { passive: false });
  document.addEventListener('touchmove', handleTouchStartOrMove, { passive: false });
  document.addEventListener('wheel', handleWheel, { passive: false });
  document.addEventListener('focusin', handleFocusChange, true);
  document.addEventListener('focusout', handleFocusChange, true);
  window.addEventListener('scroll', resetOuterViewportScroll, { passive: true });
  window.addEventListener('resize', handleVisualViewportChange, { passive: true });
  window.addEventListener('orientationchange', handleFocusChange, { passive: true });
  window.visualViewport?.addEventListener('resize', handleVisualViewportChange);
  window.visualViewport?.addEventListener('scroll', handleVisualViewportChange);

  return () => {
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
    document.removeEventListener('gesturestart', handleGesture);
    document.removeEventListener('gesturechange', handleGesture);
    document.removeEventListener('gestureend', handleGesture);
    document.removeEventListener('touchstart', handleTouchStartOrMove);
    document.removeEventListener('touchmove', handleTouchStartOrMove);
    document.removeEventListener('wheel', handleWheel);
    document.removeEventListener('focusin', handleFocusChange, true);
    document.removeEventListener('focusout', handleFocusChange, true);
    window.removeEventListener('scroll', resetOuterViewportScroll);
    window.removeEventListener('resize', handleVisualViewportChange);
    window.removeEventListener('orientationchange', handleFocusChange);
    window.visualViewport?.removeEventListener('resize', handleVisualViewportChange);
    window.visualViewport?.removeEventListener('scroll', handleVisualViewportChange);
  };
}
