# Versiones de fases

## 2026-04-21 - Fase 0 completada (Fundaciones y limpieza)
- Se consolidaron contratos canónicos del runtime de agente en tipos compartidos.
- Se habilito `agentMode` para convivencia entre flujo legacy y flujo agente.
- Se versiono persistencia con `schemaVersion` y migracion base en storage.

Archivos clave:
- app/src/types/todo.ts
- app/src/utils/storage.ts
- app/src/contexts/TodoContext.tsx
- app/src/contexts/TabbieContext.tsx

## 2026-04-21 - Fase 1 completada (MVP vertical de voz)
- Se implemento pipeline minimo de comando: input -> intent -> action -> response.
- Se activaron intents iniciales `create_note` y `create_reminder`.
- Se incorporo ciclo de estado de agente para feedback al robot.

Archivos clave:
- app/src/contexts/TodoContext.tsx
- app/src/contexts/TabbieContext.tsx
- firmware/src/main.cpp

## 2026-04-21 - Fase 2 completada (Memoria conversacional operativa)
- Se guardan `AgentEvent`, `AgentAction` y `MemoryFact` con timestamps.
- Se habilito recap diario basico de actividad.
- Se extendio storage para persistencia dedicada de memoria y eventos.

Archivos clave:
- app/src/utils/storage.ts
- app/src/contexts/TodoContext.tsx
- app/src/types/todo.ts

## 2026-04-21 - Fase 3 completada (Calendar Agent)
- Se agregaron intents de calendario: `create_event`, `move_event`, `list_today`, `cancel_event`.
- Se ejecuto flujo de acciones de calendario con trazabilidad (`recordAgentAction`) y respuestas del agente.
- Se activo panel de Events para ejecutar comandos y operar agenda del dia (mover/cancelar).
- Se agregaron settings de proveedor para iniciar bloque de uso diario (calendar/music/news).

Archivos clave:
- app/src/contexts/TodoContext.tsx
- app/src/components/EventsPage.tsx
- app/src/components/SettingsPage.tsx
- app/src/types/todo.ts
- app/src/utils/storage.ts

## 2026-04-21 - Fase 4 completada (Music Agent)
- Se agrego estado persistente de musica en `UserData` con cola, volumen, pista actual y modo de reproduccion.
- Se implemento manejador local-first para `play_song`, `play_artist`, `pause`, `next_track` y `set_volume` con fallback local real cuando Spotify no esta conectado.
- Se sincroniza musica con el robot en `TabbieContext` y se expone el estado actual en `SettingsPage`.
- Comandos de voz de reproduccion ejecutados con latencia aceptable y feedback fisico en el robot.

Archivos clave:
- app/src/contexts/TodoContext.tsx
- app/src/contexts/TabbieContext.tsx
- app/src/components/SettingsPage.tsx
- app/src/types/todo.ts
- app/src/utils/storage.ts

## 2026-04-22 - Fase 5 completada (News and World Briefing)
- Se habilito el resumen de noticias con feeds RSS reales y priorizacion por temas favoritos.
- Se implementaron intents `daily_briefing` y `news_about_topic` con trazabilidad de acciones y memoria de ultimo fetch.
- Se persistio el estado de noticias en `UserData` y se expuso salud del conector en Settings.
- La Fase 5 queda lista como bloque previo al SDK de conectores.

Archivos clave:
- app/src/lib/news.ts
- app/src/contexts/TodoContext.tsx
- app/src/components/SettingsPage.tsx
- app/src/types/todo.ts
- app/src/utils/storage.ts

## 2026-04-22 - Fase 6 completada (Plugin/Connector SDK)
- Se definio un SDK interno de conectores con interfaz de tool estandar (`name`, `description`, `permissions`, `execute`) y registro dinamico por intents.
- Se publicaron tres conectores de ejemplo (`calendar`, `music`, `news`) conectados al runtime actual sin hardcodear la resolucion en el core del agente.
- Se agregaron politicas de permisos por tool y health checks persistidos para cada conector, con migracion de `schemaVersion` a 4.
- Se expuso el estado del SDK en `SettingsPage` para revisar salud, tools registradas y permisos activos.

Archivos clave:
- app/src/lib/connectors.ts
- app/src/contexts/TodoContext.tsx
- app/src/components/SettingsPage.tsx
- app/src/types/todo.ts
- app/src/utils/storage.ts

## 2026-04-22 - Fase 7 en progreso (Hardening y Producción)
- Se inicia la fase de estabilización y optimización para uso continuo.
- Objetivos principales:
  - Colas de eventos con reintentos idempotentes.
  - Modo degradado offline para acciones no críticas.
  - Telemetría: latencia, errores, disponibilidad de conectores.
  - Políticas de retención/borrado de datos.
  - Pruebas E2E de comandos de voz principales.
  - Pulido UX física: animaciones de espera, error, éxito y reconexión.

Archivos clave:
- app/src/contexts/TodoContext.tsx
- app/src/utils/storage.ts
- app/src/components/SettingsPage.tsx
