export interface IntroSplashOptions {
  videoSrc?: string;
  posterSrc?: string;
  fallbackTimeoutMs?: number;
  appReadyGraceMs?: number;
  transitionDurationMs?: number;
  onComplete?: () => void;
}

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FlipTransform {
  dx: number;
  dy: number;
  scale: number;
}

export interface IntroTarget {
  element: HTMLElement;
  kind: 'auth-logo' | 'map-tab';
}

export const DEFAULT_INTRO_VIDEO_SRC = '/media/intro-splash.mp4';
export const DEFAULT_INTRO_POSTER_SRC = '/media/intro-splash-poster.jpg';
export const DEFAULT_INTRO_FALLBACK_MS = 2750;
export const DEFAULT_APP_READY_GRACE_MS = 1500;
export const DEFAULT_INTRO_TRANSITION_MS = 500;

let appReadyFlag = false;
let onAppReadyCallback: (() => void) | null = null;

/**
 * Señala al splash que la primera vista real de la aplicación ya está pintada en #app.
 * Permite coordinar el cierre FLIP en el instante exacto en que vídeo y contenido están listos.
 */
export function notifyIntroAppReady(): void {
  if (appReadyFlag) return;
  appReadyFlag = true;
  if (onAppReadyCallback) {
    const cb = onAppReadyCallback;
    onAppReadyCallback = null;
    cb();
  }
}

export function resetIntroSplashStateForTests(): void {
  appReadyFlag = false;
  onAppReadyCallback = null;
}

/**
 * Localiza el ancla visual de destino para la transición FLIP de 0,5 s:
 * - #auth-app-logo en la pantalla de inicio de sesión
 * - #nav-btn-map en el dock inferior cuando el usuario entra logeado al mapa
 */
export function resolveIntroTarget(root: ParentNode = document): IntroTarget | null {
  const authLogo = root.querySelector('#auth-app-logo') as HTMLElement | null;
  if (authLogo) {
    return { element: authLogo, kind: 'auth-logo' };
  }

  const mapTab = root.querySelector('#nav-btn-map') as HTMLElement | null;
  if (mapTab) {
    return { element: mapTab, kind: 'map-tab' };
  }

  return null;
}

/**
 * Calcula desplazamiento y escala FLIP desde el centro del vídeo hacia el elemento destino.
 */
export function computeFlipTransform(
  sourceRect: RectLike,
  targetRect: RectLike
): FlipTransform {
  const sourceCx = sourceRect.left + sourceRect.width / 2;
  const sourceCy = sourceRect.top + sourceRect.height / 2;
  const targetCx = targetRect.left + targetRect.width / 2;
  const targetCy = targetRect.top + targetRect.height / 2;

  const dx = targetCx - sourceCx;
  const dy = targetCy - sourceCy;
  const safeSourceWidth = sourceRect.width > 0 ? sourceRect.width : 1;
  const rawScale = targetRect.width / safeSourceWidth;
  const scale = Math.max(0.05, Math.min(1, rawScale));

  return { dx, dy, scale };
}

/**
 * Coordina la pantalla de intro no bloqueante (pre-montada en index.html o creada dinámicamente).
 * Usa sincronización de doble puerta (videoDone + appReady) para evitar parpadeos al terminar
 * el vídeo y garantizar que la transición FLIP de 500 ms aterrice sobre el logo o el icono Mapa.
 */
export function mountIntroSplash(options: IntroSplashOptions = {}): () => void {
  if (typeof document === 'undefined' || !document.body) {
    options.onComplete?.();
    return () => {};
  }

  const {
    videoSrc = DEFAULT_INTRO_VIDEO_SRC,
    posterSrc = DEFAULT_INTRO_POSTER_SRC,
    fallbackTimeoutMs = DEFAULT_INTRO_FALLBACK_MS,
    appReadyGraceMs = DEFAULT_APP_READY_GRACE_MS,
    transitionDurationMs = DEFAULT_INTRO_TRANSITION_MS,
    onComplete,
  } = options;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Adoptar el overlay pre-montado en index.html para arranque desde ms 0
  let overlay = document.getElementById('intro-splash-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'intro-splash-overlay';
    overlay.className = 'intro-splash-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `
      <div id="intro-splash-backdrop" class="intro-splash-backdrop"></div>
      <div id="intro-splash-stage" class="intro-splash-stage">
        <video
          id="intro-splash-video"
          class="intro-splash-video"
          src="${videoSrc}"
          poster="${posterSrc}"
          autoplay
          muted
          playsinline
          preload="auto"
        ></video>
      </div>
    `;
    document.body.appendChild(overlay);
  }

  const backdrop = overlay.querySelector('#intro-splash-backdrop') as HTMLElement | null;
  const stage = overlay.querySelector('#intro-splash-stage') as HTMLElement | null;
  const video = overlay.querySelector('#intro-splash-video') as HTMLVideoElement | null;

  if (video) {
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('webkit-playsinline', '');
  }

  let isVideoDone = false;
  let isDismissing = false;
  let isCleanedUp = false;
  let fallbackTimerId: ReturnType<typeof setTimeout> | null = null;
  let graceTimerId: ReturnType<typeof setTimeout> | null = null;
  let removeTimerId: ReturnType<typeof setTimeout> | null = null;

  function cleanup(): void {
    if (isCleanedUp) return;
    isCleanedUp = true;
    onAppReadyCallback = null;

    if (fallbackTimerId) {
      clearTimeout(fallbackTimerId);
      fallbackTimerId = null;
    }
    if (graceTimerId) {
      clearTimeout(graceTimerId);
      graceTimerId = null;
    }
    if (removeTimerId) {
      clearTimeout(removeTimerId);
      removeTimerId = null;
    }
    if (video) {
      video.removeEventListener('ended', handleVideoDone);
      video.removeEventListener('error', handleVideoDone);
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignorar en entornos sin implementación multimedia completa (tests)
      }
    }
    overlay?.remove();
    onComplete?.();
  }

  function startDismissTransition(): void {
    if (isDismissing || isCleanedUp) return;
    isDismissing = true;
    onAppReadyCallback = null;

    if (fallbackTimerId) {
      clearTimeout(fallbackTimerId);
      fallbackTimerId = null;
    }
    if (graceTimerId) {
      clearTimeout(graceTimerId);
      graceTimerId = null;
    }

    const runFlip = () => {
      if (isCleanedUp || !overlay) return;
      overlay.style.pointerEvents = 'none';

      if (backdrop) {
        backdrop.style.opacity = '0';
      }

      if (stage) {
        stage.classList.add('intro-splash-stage--morphing');
        const target = resolveIntroTarget(document);

        if (target && !prefersReducedMotion) {
          const sourceRect = stage.getBoundingClientRect();
          const targetRect = target.element.getBoundingClientRect();
          if (sourceRect.width > 0 && targetRect.width > 0) {
            const { dx, dy, scale } = computeFlipTransform(sourceRect, targetRect);
            stage.style.borderRadius = target.kind === 'map-tab' ? '9999px' : '24%';
            stage.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
            stage.style.opacity = '0';
          } else {
            stage.style.transform = 'scale(0.85)';
            stage.style.opacity = '0';
          }
        } else {
          stage.style.transform = 'scale(0.92)';
          stage.style.opacity = '0';
        }
      }

      removeTimerId = setTimeout(cleanup, prefersReducedMotion ? 50 : transitionDurationMs + 40);
    };

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(runFlip));
    } else {
      runFlip();
    }
  }

  function handleVideoDone(): void {
    if (isVideoDone || isDismissing || isCleanedUp) return;
    isVideoDone = true;

    if (fallbackTimerId) {
      clearTimeout(fallbackTimerId);
      fallbackTimerId = null;
    }

    if (appReadyFlag) {
      startDismissTransition();
      return;
    }

    // Mantener el último fotograma del vídeo hasta que la vista inicial esté lista (tope de gracia)
    onAppReadyCallback = () => {
      startDismissTransition();
    };
    graceTimerId = setTimeout(startDismissTransition, appReadyGraceMs);
  }

  if (prefersReducedMotion) {
    fallbackTimerId = setTimeout(handleVideoDone, 250);
    return cleanup;
  }

  if (video) {
    if (video.ended) {
      handleVideoDone();
      return cleanup;
    }

    video.addEventListener('ended', handleVideoDone);
    video.addEventListener('error', handleVideoDone);

    if (video.paused) {
      try {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // En iOS Modo Bajo Consumo el autoplay puede rechazarse; el poster + timeout gestionan la salida
          });
        }
      } catch {
        // Ignorar si play() no está soportado
      }
    }
  }

  fallbackTimerId = setTimeout(handleVideoDone, fallbackTimeoutMs);

  return cleanup;
}
