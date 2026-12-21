import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  computeFlipTransform,
  resolveIntroTarget,
  notifyIntroAppReady,
  resetIntroSplashStateForTests,
  DEFAULT_INTRO_TRANSITION_MS,
  DEFAULT_INTRO_FALLBACK_MS,
  DEFAULT_APP_READY_GRACE_MS,
} from '../../../src/ui/components/IntroSplash';

describe('IntroSplash (CT-UI-08 / BR-UI-07)', () => {
  afterEach(() => {
    resetIntroSplashStateForTests();
    vi.restoreAllMocks();
  });

  it('define la transición FLIP en exactamente 500ms (0,5s), timeout de seguridad >= 2500ms y ventana de gracia', () => {
    expect(DEFAULT_INTRO_TRANSITION_MS).toBe(500);
    expect(DEFAULT_INTRO_FALLBACK_MS).toBeGreaterThanOrEqual(2500);
    expect(DEFAULT_APP_READY_GRACE_MS).toBeGreaterThanOrEqual(1000);
    expect(() => notifyIntroAppReady()).not.toThrow();
  });

  it('calcula correctamente el desplazamiento y escala FLIP hacia el logotipo de login', () => {
    const sourceRect = { left: 0, top: 222, width: 390, height: 390 };
    const authLogoRect = { left: 155, top: 140, width: 80, height: 80 };

    const result = computeFlipTransform(sourceRect, authLogoRect);

    expect(result.dx).toBeCloseTo(0, 1);
    expect(result.dy).toBeCloseTo(-237, 1);
    expect(result.scale).toBeCloseTo(80 / 390, 4);
  });

  it('calcula correctamente el desplazamiento y escala FLIP hacia el icono de Mapa en el dock', () => {
    const sourceRect = { left: 0, top: 222, width: 390, height: 390 };
    const mapTabRect = { left: 95, top: 760, width: 66, height: 46 };

    const result = computeFlipTransform(sourceRect, mapTabRect);

    expect(result.dx).toBeCloseTo((95 + 33) - 195, 1);
    expect(result.dy).toBeCloseTo((760 + 23) - (222 + 195), 1);
    expect(result.scale).toBeCloseTo(66 / 390, 4);
  });

  it('prioriza #auth-app-logo cuando está presente en el DOM', () => {
    const logoEl = { id: 'auth-app-logo' } as HTMLElement;
    const mockRoot = {
      querySelector: vi.fn((selector: string) => (selector === '#auth-app-logo' ? logoEl : null)),
    } as unknown as ParentNode;

    const target = resolveIntroTarget(mockRoot);
    expect(target).toEqual({ element: logoEl, kind: 'auth-logo' });
  });

  it('selecciona #nav-btn-map cuando el usuario está logeado y no existe #auth-app-logo', () => {
    const mapBtnEl = { id: 'nav-btn-map' } as HTMLElement;
    const mockRoot = {
      querySelector: vi.fn((selector: string) => (selector === '#nav-btn-map' ? mapBtnEl : null)),
    } as unknown as ParentNode;

    const target = resolveIntroTarget(mockRoot);
    expect(target).toEqual({ element: mapBtnEl, kind: 'map-tab' });
  });

  it('devuelve null si no hay ningún objetivo FLIP montado (fallback fade-out)', () => {
    const mockRoot = {
      querySelector: vi.fn(() => null),
    } as unknown as ParentNode;

    expect(resolveIntroTarget(mockRoot)).toBeNull();
  });
});
