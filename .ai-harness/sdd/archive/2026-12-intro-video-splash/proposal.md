# Propuesta de Cambio: Intro de arranque con video y transicion FLIP

```yaml
change_id: "2026-12-intro-video-splash"
title: "Intro de arranque con video y transicion FLIP"
module: "MOD-ui"
status: CONSOLIDATED
consolidated_at: "2026-12-21"
created_at: "2026-12-21"
author: "Design & Frontend Team"
tier: standard
```

---

## 1. Motivación y Contexto

Al abrir la PWA **DondeEstan**, Firebase Auth, Firestore y la vista inicial (Login o Mapa) necesitan unos instantes para hidratarse. Se introduce una pantalla de introducción animada (`IntroSplash`) que reproduce el vídeo oficial de la marca pre-procesado a **2,5 segundos** mientras la aplicación carga en paralelo por detrás, cerrándose con una transición **FLIP de 0,5 segundos** hacia el logotipo de inicio de sesión o hacia el icono de Mapa en el dock inferior.

---

## 2. Delta de Especificación (Cambios sobre el Módulo Maestro)

### Contratos Afectados
- **[+] Añadido:** `CT-UI-08: Pantalla de Intro de Arranque (IntroSplash)`
  - **Símbolo / Archivo:** `src/ui/components/IntroSplash.ts::mountIntroSplash`
  - **Invariantes:**
    - Monta un overlay no bloqueante sobre `#app` desde el arranque de la app (`src/main.ts`) mientras los servicios y vistas cargan debajo.
    - Reproduce `/media/intro-splash.mp4` (pre-procesado a 2,5 s, 720×720 centrado, H.264 sin audio, `faststart`, con `poster` `/media/intro-splash-poster.jpg`) sobre un fondo degradado adaptable a cualquier relación de aspecto (móvil vertical o escritorio horizontal).
    - Atributos obligatorios iOS Safari PWA: `autoplay`, `muted`, `playsinline`, `preload="auto"` y timeout de seguridad (~2800 ms) para evitar bloqueos en Modo de Bajo Consumo.
    - Al finalizar el vídeo (o expirar el timeout), ejecuta una transición FLIP de **500 ms** (`0,5 s`) hacia:
      1. `#auth-app-logo` cuando la vista activa es Inicio de Sesión (`AuthView`).
      2. `#nav-btn-map` cuando el usuario ya está autenticado y la vista activa es el Mapa (`MapView`).
      3. Fade-out centrado de `500 ms` como fallback si ningún destino está visible (ej. Gatekeeper) o si `prefers-reduced-motion: reduce` está activo.
    - Al finalizar la transición, libera el elemento `<video>`, limpia timers y elimina el overlay del DOM de forma determinista.
- **[~] Modificado:** `CT-UI-01` (`src/ui/theme/tokens.css` y `.ai-harness/design-system/tokens.json`)
  - Se añaden los tokens de degradado del splash (`splash.top`, `splash.mid`, `splash.bottom`) y clases CSS `.intro-splash-*` para evitar cualquier HEX literal en componentes.
- **[~] Modificado:** `CT-UI-07` (`src/auth/views/AuthView.ts`)
  - Se añade `id="auth-app-logo"` al contenedor del logotipo de la app en `AuthView` para servir de ancla exacta a la transición FLIP.

### Invariantes y Reglas Afectadas
- **[+] Añadido:** `BR-UI-07` (Intro de Arranque No Bloqueante y Transición FLIP)
  - El splash se ejecuta una vez en cada apertura de la aplicación, nunca bloquea la carga de Firebase/vistas en segundo plano, dura ~2,5 s de reproducción + 0,5 s de transición dirigida al objetivo del DOM (`#auth-app-logo` o `#nav-btn-map`) y respeta `prefers-reduced-motion`.

---

## 3. Casos Límite y Compatibilidad Hacia Atrás

- **iOS Bajo Consumo / Autoplay bloqueado:** el `poster` del primer fotograma evita pantalla negra y el timeout de seguridad (~2,8 s) garantiza la transición y desmontaje aunque `play()` sea rechazado.
- **PWA Offline / Service Worker:** `/media/intro-splash.mp4` y `/media/intro-splash-poster.jpg` se añaden al precache de `public/sw.js` (subiendo versión de caché) para carga instantánea en aperturas sucesivas.
- **Sin dependencias nuevas:** el procesamiento del vídeo se realiza offline; en runtime solo se usa HTML5 `<video>` y CSS Transforms GPU.
