# Tareas de Implementación: Intro de arranque con video y transicion FLIP

---

## 1. Fase de Especificación y Diseño
- [x] Validar requisitos y duración (2,5 s de vídeo + 0,5 s de transición FLIP) con el usuario.
- [x] Crear propuesta OpenSpec en `.ai-harness/sdd/changes/2026-12-intro-video-splash/`.

## 2. Fase de Consolidación Documental
- [ ] Consolidar con `consolidate-change` y actualizar `.ai-harness/sdd/modules/ui.md`.

## 3. Fase de Procesamiento de Activos
- [ ] Recodificar el vídeo bruto a 2,5 s reales (720×720 centrado, H.264 sin audio, `faststart`) en `public/media/intro-splash.mp4`.
- [ ] Extraer `public/media/intro-splash-poster.jpg` (primer fotograma).

## 4. Fase de Implementación de Código
- [ ] Añadir tokens de fondo del splash en `.ai-harness/design-system/tokens.json` y `src/ui/theme/tokens.css`.
- [ ] Implementar `src/ui/components/IntroSplash.ts` (`mountIntroSplash`, cálculo FLIP, liberación determinista).
- [ ] Añadir `id="auth-app-logo"` en `src/auth/views/AuthView.ts`.
- [ ] Integrar `mountIntroSplash()` en `src/main.ts` y precachear los media en `public/sw.js`.

## 5. Fase de Pruebas y Validación Determinista
- [ ] Añadir pruebas unitarias en `tests/unit/ui/intro_splash.test.ts`.
- [ ] Ejecutar `npm run build`, `npx vitest run`, `harness-validator`, `preflight` y `sync-sdd`.
