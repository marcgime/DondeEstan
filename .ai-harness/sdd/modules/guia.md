# Módulo: Planificador de Viajes e Itinerarios GuIA (MOD-guia)

```yaml
module_id: MOD-guia
name: "Planificador de Viajes e Itinerarios GuIA"
target_path: "src/guia/"
scope: "block_guia.md"
owner: "Product Engineering"
version: "1.1.0"
last_updated: "2026-12-17"
```

---

## 1. Propósito y Responsabilidades

Es la autoridad funcional responsable de **la integración de la ventana de viajes e itinerarios GuIA para usuarios cuyos grupos tengan acceso habilitado por el administrador (`guia_enabled`), con persistencia segmentada por grupo en Firestore y modo puente `postMessage`.** dentro de `DondeEstan`.

### Lo que hace
- Renderiza la vista de GuIA (`renderGuiaView`) conectada a `GuiaService` mediante puente `postMessage` en modo dual.
- Verifica que el usuario pertenezca a al menos un grupo con `guia_enabled: true` y redirige a `map` en caso contrario.
- Muestra un selector de grupo activo únicamente cuando el usuario pertenece a 2 o más grupos con `guia_enabled: true`.
- Expone el servicio y generador de itinerarios de viaje (`GuiaService`, `generateGroupItinerary`).

### Lo que NO hace
- No duplica barras de navegación superiores redundantes cuando el usuario solo tiene 1 grupo habilitado.
- No obliga a seleccionar grupo si el usuario solo pertenece a un grupo con `guia_enabled: true`.
- No persiste gastos (`expenses`) en Firestore en esta fase.

---

## 2. Contratos y Tipos Públicos (CT-*)

### CT-GUIA-01: Modelos de Itinerarios y Puente (`GroupTrip`, `GuiaBridgeMessage`)
- **Símbolo / Archivo:** `src/guia/types.ts`
- **Invariantes:** Estructuras tipadas de metadatos, plan diario por franjas, `raw_itinerary` opcional para fidelidad con la app GuIA embebida y contratos de mensajes `postMessage`.

### CT-GUIA-02: Servicio de Viajes (`GuiaService`)
- **Símbolo / Archivo:** `src/guia/guia_service.ts::GuiaService`
- **Invariantes:** Suscripción en tiempo real (`subscribeToGroupTrips`), creación (`createTrip`), actualización (`updateTrip`) y borrado (`deleteTrip`) en Firestore `groups/{groupId}/trips`.

### CT-GUIA-03: Vista de GuIA (`renderGuiaView`)
- **Símbolo / Archivo:** `src/guia/views/GuiaView.ts::renderGuiaView`
- **Invariantes:** Vista embebida conectada a Firestore por `activeGroupId`, con selector de grupo condicional (≥ 2 grupos con `guia_enabled: true`) y validación estricta de `event.origin` en `postMessage`.

### CT-GUIA-05: Protocolo Puente Host ↔ GuIA
- **Símbolo / Archivo:** `src/guia/types.ts`, `src/guia/views/GuiaView.ts`, `public/guia-app/index.html`
- **Invariantes:** Mensajes Host → GuIA (`GUIA_HOST_INIT`, `GUIA_SYNC_TRIPS`) y GuIA → Host (`GUIA_READY`, `GUIA_CREATE_TRIP`, `GUIA_UPDATE_TRIP`, `GUIA_DELETE_TRIP`). En acceso autónomo fuera de `<iframe>`, GuIA conserva `localStorage`.

---

## 3. Reglas de Negocio e Invariantes (BR-*)

- **BR-GUIA-01:** Todo grupo sin `guia_enabled` explícito tiene el acceso a GuIA desactivado por defecto.
- **BR-GUIA-02:** El acceso a GuIA se mantiene en una única pestaña `GuIA` del dock cuando el usuario pertenece a ≥ 1 grupo con `guia_enabled: true`. Si tiene 1 grupo habilitado entra directo sin selector; si tiene ≥ 2 grupos habilitados, dispone de un selector para cambiar el grupo activo y recargar sus viajes.
- **BR-GUIA-03:** En modo embebido dentro de DondeEstan, Firestore (`groups/{groupId}/trips`) es la única fuente de verdad de los viajes del grupo; si un grupo no tiene viajes, se muestra vacío sin sembrar el demo de Granada.

---

## 4. Mapa de implementación

| Contrato / Flujo | Símbolo de Código | Ruta en Disco | Pruebas Unitarias |
|---|---|---|---|
| CT-GUIA-01 / CT-GUIA-05 | `GroupTrip`, `NewTripRequest`, `GuiaBridgeHostMessage`, `GuiaBridgeClientMessage` | `src/guia/types.ts` | `tests/unit/guia/guia.test.ts` |
| CT-GUIA-02 | `GuiaService` | `src/guia/guia_service.ts` | `tests/unit/guia/guia.test.ts` |
| CT-GUIA-03 | `generateGroupItinerary` | `src/guia/generator.ts` | `tests/unit/guia/guia.test.ts` |
| CT-GUIA-03 / CT-GUIA-05 | `renderGuiaView` | `src/guia/views/GuiaView.ts` | `tests/unit/guia/guia.test.ts` |
