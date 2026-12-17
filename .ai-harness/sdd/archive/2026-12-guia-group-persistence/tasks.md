# Tareas de Implementación: Persistencia y segmentacion de viajes GuIA por grupo

> Checklist de ejecución técnica asociado a `proposal.md`.

---

## 1. Fase de Especificación y Diseño
- [x] Validar la propuesta con el usuario / equipo de producto.
- [x] Confirmar que no hay colisión con otros cambios en curso en `changes/`.

## 2. Fase de Consolidación Documental
- [ ] Ejecutar `/consolidate-change` (o aplicar delta en `modules/guia.md`).

## 3. Fase de Implementación de Código
- [ ] Añadir tipos del protocolo puente y `raw_itinerary` en `src/guia/types.ts`.
- [ ] Añadir `updateTrip` y preservación de `raw_itinerary` en `src/guia/guia_service.ts`.
- [ ] Implementar puente `postMessage` y selector condicional de grupo (≥ 2 grupos) en `src/guia/views/GuiaView.ts`.
- [ ] Implementar modo dual `postMessage` en `public/guia-app/index.html` (y preparar snippet/guía para `guia.marcgime.workers.dev`).
- [ ] Actualizar el `Mapa de implementación` en `.ai-harness/sdd/modules/guia.md`.

## 4. Fase de Pruebas y Validación Determinista
- [ ] Escribir/actualizar pruebas unitarias en `tests/unit/guia/guia.test.ts`.
- [ ] Ejecutar suite de tests del proyecto y verificar 100% verde.
- [ ] Ejecutar `harness-validator`, `preflight` y `sync-sdd`.
