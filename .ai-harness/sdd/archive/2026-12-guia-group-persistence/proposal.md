# Propuesta de Cambio: Persistencia y segmentacion de viajes GuIA por grupo

```yaml
change_id: "2026-12-guia-group-persistence"
title: "Persistencia y segmentacion de viajes GuIA por grupo"
module: "MOD-guia"
status: CONSOLIDATED
consolidated_at: "2026-12-17"
created_at: "2026-12-17"
author: "Product Engineering"
tier: standard
```

---

## 1. Motivación y Contexto

Actualmente `renderGuiaView` (`src/guia/views/GuiaView.ts`) embebe la aplicación GuIA (`https://guia.marcgime.workers.dev/` o fallback local `/guia-app/index.html`) mediante un `<iframe>` sin conectarla con `GuiaService`. Como la app embebida guarda sus itinerarios únicamente en `localStorage`, al cerrar y volver a abrir la PWA (especialmente en iOS Safari / almacenamiento particionado) o al acceder desde otro dispositivo, se pierden los viajes creados y reaparece únicamente el ejemplo inicial de Granada, además de no compartirse entre los miembros del grupo.

Este cambio conecta `GuiaView` con `GuiaService` (Firestore `groups/{groupId}/trips`) mediante un puente `postMessage` en modo dual, manteniendo la independencia de GuIA cuando se abre de forma autónoma fuera de DondeEstan y segmentando los viajes por grupo cuando se accede desde DondeEstan.

---

## 2. Delta de Especificación (Cambios sobre el Módulo Maestro)

### Contratos Afectados
- **[~] Modificado:** `CT-GUIA-01` (`src/guia/types.ts`)
  - Se añaden los tipos del protocolo puente `postMessage` (`GuiaBridgeHostMessage`, `GuiaBridgeClientMessage`, `GuiaItineraryPayload`) y soporte opcional para almacenar el payload completo de itinerario GuIA (`raw_itinerary`) junto a los metadatos y plan diario de `GroupTrip`.
- **[~] Modificado:** `CT-GUIA-02` (`src/guia/guia_service.ts::GuiaService`)
  - Se añade `updateTrip(groupId: string, tripId: string, tripData: Partial<Omit<GroupTrip, 'id' | 'created_at'>>): Promise<void>` para actualizar viajes existentes en `groups/{groupId}/trips/{tripId}`.
  - `subscribeToGroupTrips` y `createTrip` preservan los campos adicionales del itinerario GuIA (`raw_itinerary`) cuando existen.
- **[~] Modificado:** `CT-GUIA-03` (`src/guia/views/GuiaView.ts::renderGuiaView`)
  - Conecta `guiaService` con el `<iframe>` mediante `postMessage` validando `event.origin`.
  - Gestiona el grupo activo (`activeGroupId`) entre los grupos del usuario con `guia_enabled: true` y muestra un selector de grupo únicamente cuando el usuario pertenece a 2 o más grupos habilitados.
- **[+] Añadido:** `CT-GUIA-05` (Protocolo Puente Host ↔ GuIA)
  - Mensajes Host → GuIA: `GUIA_HOST_INIT`, `GUIA_SYNC_TRIPS`.
  - Mensajes GuIA → Host: `GUIA_READY`, `GUIA_CREATE_TRIP`, `GUIA_UPDATE_TRIP`, `GUIA_DELETE_TRIP`.
  - Los gastos (`expenses`) quedan explícitamente fuera de alcance en esta fase.

### Invariantes y Reglas Afectadas
- **[~] Modificado:** `BR-GUIA-02`
  - El acceso a GuIA se mantiene en una única pestaña `GuIA` del dock cuando el usuario pertenece a ≥ 1 grupo con `guia_enabled: true`. Si pertenece a 1 solo grupo habilitado, entra directamente sin selector; si pertenece a 2 o más grupos habilitados, se muestra un selector compacto para cambiar el grupo activo y recargar los viajes correspondientes.
- **[+] Añadido:** `BR-GUIA-03` (Persistencia y Segmentación por Grupo)
  - En modo embebido dentro de DondeEstan, Firestore (`groups/{groupId}/trips`) es la única fuente de verdad de los viajes; si un grupo no tiene viajes, se muestra vacío sin sembrar el demo de Granada.
  - En modo autónomo (fuera de `<iframe>`), GuIA conserva su almacenamiento `localStorage` independiente.

### Flujos Afectados
1. Al montar `renderGuiaView`, se cargan los grupos accesibles con `guia_enabled: true` y se selecciona `activeGroupId` (recordando el último válido o usando el primero).
2. `GuiaService.subscribeToGroupTrips(activeGroupId, ...)` escucha en tiempo real los viajes de ese grupo.
3. Cuando el `<iframe>` emite `GUIA_READY` (o al recibir cambios de Firestore), el Host envía `GUIA_HOST_INIT` / `GUIA_SYNC_TRIPS` al `<iframe>`.
4. Las acciones `GUIA_CREATE_TRIP`, `GUIA_UPDATE_TRIP` y `GUIA_DELETE_TRIP` emitidas por GuIA se ejecutan en Firestore sobre `activeGroupId`, propagándose automáticamente vía `onSnapshot` a todos los miembros del grupo.
5. Si el usuario cambia de grupo en el selector (cuando tiene ≥ 2), se cancela la suscripción anterior, se suscribe al nuevo `groupId` y se sincroniza el `<iframe>` con `GUIA_SYNC_TRIPS`.

---

## 3. Casos Límite y Compatibilidad Hacia Atrás

- **Compatibilidad:** `GuiaViewOptions.guiaService` sigue siendo opcional en la firma para no romper tests o llamadas sin servicio, pero en `src/main.ts` ya se inyecta `guiaService`.
- **Modo autónomo de GuIA:** `public/guia-app/index.html` (y el despliegue remoto `https://guia.marcgime.workers.dev/`) solo activan el modo puente tras recibir `GUIA_HOST_INIT` desde un origen válido; en acceso directo siguen usando `localStorage`.
- **Seguridad:** Validación estricta de `event.origin` en ambos lados del `postMessage` y limpieza determinista de listeners y suscripciones de Firestore al desmontar `GuiaView`.
