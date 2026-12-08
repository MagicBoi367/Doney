/**
 * Device capability and fullscreen support helpers for ExamRoom proctoring.
 * Ensures mobile/tablet touch devices (including iPadOS masquerading as Mac)
 * are never blocked by desktop-only fullscreen gates.
 */

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }

  const maxTouchPoints = navigator.maxTouchPoints ?? 0;
  const hasCoarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  if (maxTouchPoints > 0 && hasCoarsePointer) {
    return true;
  }

  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }

  // iPadOS 13+ Safari reports a Macintosh userAgent while exposing multi-touch points
  const isIPadOS =
    (/Macintosh/i.test(ua) || navigator.platform === 'MacIntel') &&
    maxTouchPoints > 1;

  return isIPadOS;
}

export function isMobileOrTablet(): boolean {
  return isTouchDevice();
}

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }

  const doc = document as Document & {
    webkitFullscreenEnabled?: boolean;
  };
  const rootEl = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };

  const hasRequestMethod =
    typeof rootEl.requestFullscreen === 'function' ||
    typeof rootEl.webkitRequestFullscreen === 'function';

  if (!hasRequestMethod) {
    return false;
  }

  if (typeof doc.fullscreenEnabled === 'boolean' && !doc.fullscreenEnabled) {
    return false;
  }

  if (
    typeof doc.webkitFullscreenEnabled === 'boolean' &&
    !doc.webkitFullscreenEnabled
  ) {
    return false;
  }

  return true;
}
