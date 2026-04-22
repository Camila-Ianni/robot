# Plan de Fases - Migracion de Tabbie a Mini Robot AI (estilo Omi)

## Objetivo
Convertir Tabbie en un mini robot con comandos de voz que pueda:
- tomar notas,
- crear y editar eventos de calendario,
- reproducir musica,
- resumir noticias,
- mantener memoria conversacional,
- ejecutar acciones por conectores (apps/integraciones),
manteniendo control local de datos y feedback fisico en tiempo real.

## Principios de implementacion
- Local-first por defecto, cloud opcional.
- Cada fase entrega valor utilizable por usuario.
- Una sola fuente de verdad para estado de agente y eventos.
- Todas las acciones tienen trazabilidad (evento, accion, resultado).
- El robot siempre responde con estado fisico aunque la accion tarde.

## Paso a paso global (orden recomendado)
1. Congelar baseline tecnico y habilitar feature flags del modo agente.
2. Implementar pipeline minimo de voz a accion (MVP vertical).
3. Agregar memoria conversacional y recap diario.
4. Activar conector de calendario y operaciones de agenda.
5. Activar conector de musica y comandos multimedia.
6. Agregar modulo de noticias y resumen hablado.
7. Crear arquitectura de plugins/conectores para crecer como ecosistema.
8. Endurecer confiabilidad, privacidad, observabilidad y UX robotica.

## Plan recomendado de prioridad (que hacer primero y que dejar al final)

### Primero (maximo impacto temprano)
1. Fase 0 - Fundaciones y limpieza.
2. Fase 1 - MVP vertical de voz.
3. Fase 2 - Memoria conversacional operativa.

Por que primero:
- Reduce riesgo tecnico desde el inicio.
- Entrega una experiencia visible de robot con voz rapidamente.
- Crea la base de datos/eventos necesaria para no rehacer trabajo en fases posteriores.

### Segundo bloque (funciones de uso diario)
4. Fase 3 - Calendar Agent.
5. Fase 4 - Music Agent.
6. Fase 5 - News and World Briefing.

Por que en medio:
- Son features de alto valor para el usuario final.
- Reutilizan la infraestructura de intents, acciones y memoria ya construida.
- Permiten validar producto real (agenda, musica, noticias) sin esperar al ecosistema completo.

### Al final (escala y produccion)
7. Fase 6 - Plugin/Connector SDK.
8. Fase 7 - Hardening y produccion.

Por que al final:
- El SDK rinde mas cuando ya hay 3 conectores reales como referencia.
- El hardening debe cerrarse cuando el alcance funcional principal ya esta estabilizado.
- Evita optimizar prematuramente sobre flujos todavia cambiantes.

### Regla de avance recomendada
- No iniciar Fase 3 si Fase 1 no esta cerrada con estabilidad.
- No iniciar Fase 6 sin tener al menos calendar + music + news funcionando.
- No cerrar roadmap sin pasar por Fase 7 con pruebas E2E y SLOs definidos.

## Fase 0 - Fundaciones y limpieza
### Objetivo
Preparar el sistema para convivir temporalmente con lo legacy y evitar deuda tecnica durante la migracion.

### Paso a paso
1. Definir contratos canonicos de eventos de agente y robot.
2. Activar `agent_mode` por feature flag.
3. Separar claramente rutas y estado legacy de Pomodoro vs estado nuevo de agente.
4. Agregar trazas minimas: latencia, errores, reconexiones, fallos de tools.
5. Definir estructura de almacenamiento versionada (`schemaVersion`).

### Entregables
- Contratos de eventos estables.
- Modo agente activable sin romper flujos existentes.
- Persistencia con versionado y base para migraciones.

### Criterio de cierre
- Se puede encender/apagar modo agente sin romper tareas/notas/schedule.

## Fase 1 - MVP vertical de voz (primera utilidad real)
### Objetivo
Completar un flujo extremo a extremo: voz -> transcripcion -> intencion -> accion -> respuesta -> feedback fisico.

### Paso a paso
1. Captura de audio desde app (push-to-talk o always-on simple).
2. Integrar STT (local o proveedor externo configurable).
3. Crear parser de intencion minima con entidades.
4. Soportar 2 intenciones iniciales:
- `create_note`
- `create_reminder`
5. Emitir eventos de ciclo completo (`received`, `intent`, `action`, `response`).
6. Mapear estados de robot: `listening`, `thinking`, `executing`, `speaking`, `idle`.

### Entregables
- Comando de voz para crear nota.
- Comando de voz para crear recordatorio.
- Confirmacion en UI + animacion en robot.

### Criterio de cierre
- Flujo completo funcional en al menos 90% de comandos de prueba definidos.

## Fase 2 - Memoria conversacional operativa
### Objetivo
Que Tabbie recuerde hechos utiles y los use para responder mejor.

### Paso a paso
1. Implementar extractor de `MemoryFact` desde conversaciones.
2. Guardar `AgentEvent`, `AgentAction`, `MemoryFact` con timestamps.
3. Agregar busqueda semantica simple por texto/tags.
4. Generar recap diario automatico.
5. Exponer panel de memoria en UI para revisar/editar/borrar.

### Entregables
- Memoria consultable.
- Recap diario.
- Controles de borrado y privacidad.

### Criterio de cierre
- El agente reutiliza memoria previa para responder contexto en una nueva sesion.

## Fase 3 - Calendar Agent
### Objetivo
Permitir gestion de agenda por voz con confirmaciones seguras.

### Paso a paso
1. Crear conector de calendario (Google Calendar inicial).
2. Implementar intents:
- `create_event`
- `move_event`
- `list_today`
- `cancel_event`
3. Agregar confirmacion para cambios sensibles.
4. Manejar conflictos de horario y proponer alternativas.
5. Guardar logs de accion y resultado.

### Entregables
- Crear y mover eventos por voz.
- Vista de agenda sincronizada.

### Criterio de cierre
- Operaciones de calendario con confirmacion y rollback basico.

## Fase 4 - Music Agent
### Objetivo
Controlar reproduccion musical con comandos de voz.

### Paso a paso
1. Integrar conector Spotify (principal).
2. Implementar intents:
- `play_song`
- `play_artist`
- `pause`
- `next_track`
- `set_volume`
3. Manejar fallback si no hay cuenta conectada.
4. Sincronizar estado en UI (track actual, reproduccion).

### Entregables
- Control multimedia por voz.
- Estado de reproduccion visible.

### Criterio de cierre
- Comandos de reproduccion ejecutados con latencia aceptable y feedback fisico.

## Fase 5 - News and World Briefing
### Objetivo
Dar resumen de noticias y responder preguntas de actualidad.

### Paso a paso
1. Conectar proveedor de noticias (RSS/API).
2. Implementar intent `daily_briefing` y `news_about_topic`.
3. Resumir por prioridad e interes del usuario.
4. Responder con citas/fuentes para trazabilidad.
5. Permitir modo rapido (1 min) y modo completo (5 min).

### Entregables
- Briefing diario por voz.
- Resumen por tema bajo demanda.

### Criterio de cierre
- Noticias resumidas con fuentes y formato de respuesta consistente.

## Fase 6 - Plugin/Connector SDK (ecosistema)
### Objetivo
Permitir que Tabbie crezca por conectores y tools, no por hardcode.

### Paso a paso
1. Definir interfaz de tool estandar (`name`, `args`, `execute`, `permissions`).
2. Registrar tools dinamicamente.
3. Crear politicas de permisos por tool/conector.
4. Agregar sistema de health check por conector.
5. Publicar 3 conectores de ejemplo (calendar, music, news).

### Entregables
- SDK interno de conectores.
- Registro dinamico de tools.

### Criterio de cierre
- Se puede agregar un nuevo conector sin tocar el core del agente.

## Fase 7 - Hardening y produccion
### Objetivo
Asegurar estabilidad, seguridad y experiencia consistente en uso diario.

### Paso a paso
1. Colas de eventos con reintentos idempotentes.
2. Modo degradado offline para acciones no criticas.
3. Telemetria: latencia por etapa, tasa de error, disponibilidad conectores.
4. Politicas de retencion/borrado de datos.
5. Pruebas E2E de comandos de voz principales.
6. Pulido UX fisica: animaciones de espera, error, exito y reconexion.

### Entregables
- Sistema resiliente para uso continuo.
- Indicadores de salud operativa.

### Criterio de cierre
- Cumplimiento de SLO interno (latencia, errores, reconexion).

### Fase 7 — Detalle operativo y checklist (ampliado)
#### Objetivo detallado
Convertir la plataforma en un sistema resiliente y comprobable para uso diario, con métricas operacionales, seguridad y procesos de recovery.

#### Paso a paso (tareas ejecutables)
1. Implementar cola local de eventos con persistencia y deduplicacion (idempotencia por eventId).
2. Añadir reintentos con backoff, circuit breaker y registro de retryCount por evento.
3. Diseñar modo degradado offline: operaciones de lectura y UX funcionan; operaciones criticas se encolan.
4. Integrar telemetria: instrumentar latencia por etapa (`capture`, `stt`, `nlu`, `execute`, `response`) y errores por tipo; exportar a un backend (Prometheus/Influx/StatsD).
5. Configurar dashboards mínimos (latencia P50/P95, error rate, queue depth, connector health).
6. Definir SLOs y alertas (ej.: error rate < 1%, P95 end-to-end < 2s en local/offline-safe paths).
7. Implementar pruebas E2E automatizadas para los comandos voice -> intent -> action -> feedback (usar runner headless + fixtures de STT/NLU).
8. Ejecutar pruebas de carga sobre el pipeline de eventos y medir degradacion; ajustar limites y timeouts.
9. Revisar y aplicar politicas de retencion/anonimizado; ofrecer export/import cifrado y borrado one-click.
10. Auditoria de seguridad: dependencias, surface de APIs, manejo de tokens y scopes de conectores.
11. Pulir UX fisica: animaciones de estado, reconexiones visibles, mensajes de error accionables.
12. Preparar checklist de lanzamiento: backup, migraciones, feature-flag plan, rollback steps.

#### Entregables (con mapeo a PRs)
- PR-07a: `agent-event-queue` — implementación de cola y reintentos.
- PR-07b: `telemetry-and-dashboards` — instrumentation y dashboards básicos.
- PR-07c: `e2e-voice-tests` — suite E2E con fixtures.
- PR-07d: `offline-degraded-mode` — UX y comportamiento en offline.
- PR-07e: `retention-and-export` — export/import cifrado y borrado.
- PR-07f: `ci-slos-load-tests` — pipeline CI con checks de SLO y carga.

#### Criterios de cierre (medibles)
- Error rate de comandos críticos < 1% en prueba de integración.
- P95 end-to-end (local pipeline) < 2s en condiciones normales.
- Queue retry success rate > 99% tras 3 reintentos configurados.
- Export/import funciona y borrado prueba completa en < 30s para datasets pequeños.
- Dashboard con alertas configuradas y runbook para incidentes.

#### Notas de implementación
- Priorizar idempotencia y observabilidad sobre micro-optimización temprana.
- Mantener feature flags para nuevas protecciones para permitir rollback rápido.
- Documentar runbook en `docs/` y añadir tests que validen behaviours clave.


## Backlog funcional minimo por dominio
### Voz
- Captura audio.
- STT configurable.
- VAD o push-to-talk.

### Acciones
- Notas.
- Reminders.
- Calendario.
- Musica.
- Noticias.

### Robot
- Estado visual por fase del agente.
- Servo sincronizado con estado.
- Reconexion automatica.

### Datos
- Eventos y acciones auditables.
- Memoria editable.
- Exportacion y borrado.

## Riesgos principales y mitigacion
1. Latencia alta en voz o tools.
- Mitigacion: estado `thinking` inmediato + ejecucion asincrona + cache.
2. Fallos de integracion externa.
- Mitigacion: retries con backoff + fallback local + health checks.
3. Riesgo de privacidad de audio.
- Mitigacion: local-first, controles de retencion, borrado one-click.
4. Deuda tecnica por migracion incompleta de Pomodoro.
- Mitigacion: feature flags y retirada gradual por hitos.

## Definicion de listo (DoD) por fase
- Flujo demo funcional de inicio a fin.
- Pruebas unitarias e integracion de casos criticos.
- Logging y manejo de errores documentado.
- Actualizacion de documentacion tecnica y de usuario.

## Recomendacion de ejecucion (sprints)
- Sprint 1-2: Fase 0 + Fase 1.
- Sprint 3: Fase 2.
- Sprint 4: Fase 3.
- Sprint 5: Fase 4.
- Sprint 6: Fase 5.
- Sprint 7: Fase 6.
- Sprint 8: Fase 7 y salida a beta.

---
Este plan esta orientado a entregar valor temprano, mantener control tecnico, y construir un Tabbie realmente usable como asistente de voz robotico en escritorio.

## Plan de ejecucion tecnico alineado a archivos del repo

## Archivos nucleares (scope principal)
- app/src/contexts/TodoContext.tsx
- app/src/contexts/TabbieContext.tsx
- app/src/utils/storage.ts
- app/src/types/todo.ts
- firmware/src/main.cpp

## Archivos de soporte recomendados
- app/src/App.tsx
- app/src/components/TabbiePage.tsx
- app/src/components/EventsPage.tsx
- app/src/components/SettingsPage.tsx

## Orden de implementacion por PR (granular)
1. PR-01: Modelo y persistencia del agente.
2. PR-02: Runtime de agente en contexto (sin voz aun).
3. PR-03: Mapeo de estado de agente a robot (frontend + firmware).
4. PR-04: Pipeline de voz MVP y 2 intenciones.
5. PR-05: Memoria conversacional.
6. PR-06: Calendar connector.
7. PR-07: Music connector.
8. PR-08: News connector + hardening.

## Detalle tecnico por archivo y por fase

### 1) app/src/types/todo.ts
#### Fase 0
- Congelar tipos canonicos de agente:
	- AgentRuntimeState
	- AgentEvent
	- AgentAction
	- MemoryFact
	- AgentState
- Mantener tipos Pomodoro temporalmente, marcados como legacy.

#### Fase 1
- Agregar tipos para voz y NLU:
	- VoiceInput (id, ts, transcript, language, confidence)
	- AgentIntent (name, entities, confidence)
- Definir union de intents iniciales:
	- create_note
	- create_reminder

#### Fase 2-5
- Extender intents por dominio:
	- calendar: create_event, move_event, list_today, cancel_event
	- music: play_song, play_artist, pause, next_track, set_volume
	- news: daily_briefing, news_about_topic

#### Fase 6-7
- Definir tipos de tool framework:
	- ToolDefinition
	- ToolExecution
	- ToolPermission
- Agregar campos de telemetria operativa (latencyMs, provider, retryCount).

### 2) app/src/utils/storage.ts
#### Fase 0
- Introducir esquema versionado de datos:
	- schemaVersion
	- migrateUserData(fromVersion, data)
- Crear claves separadas de agente:
	- tabbie_agent_state
	- tabbie_agent_events
	- tabbie_agent_actions
	- tabbie_memory_facts

#### Fase 1
- Implementar utilidades concretas:
	- loadAgentEvents, saveAgentEvents
	- loadAgentActions, saveAgentActions
	- loadMemoryFacts, saveMemoryFacts
- Mantener compatibilidad de lectura con datos antiguos (fallback defensivo).

#### Fase 2
- Agregar indices livianos para consulta:
	- por sessionId
	- por type
	- por tags
- Agregar compaction basica de eventos viejos (retencion configurable).

#### Fase 3-5
- Guardar metadatos de conectores (calendar/music/news):
	- tokens no sensibles en storage local
	- secretos solo en backend o entorno seguro

#### Fase 7
- Exportar e importar snapshot cifrado opcional.
- Borrado total one-click verificable.

### 3) app/src/contexts/TodoContext.tsx
#### Fase 0
- Introducir API de agente dentro del contexto:
	- startAgentSession()
	- endAgentSession()
	- dispatchAgentEvent(event)
	- recordAgentAction(action)
- Aislar y etiquetar bloque Pomodoro como legacy.

#### Fase 1
- Implementar maquina de estados de agente (frontend runtime):
	- idle -> listening -> thinking -> executing -> speaking -> idle
- Conectar intents iniciales a acciones reales:
	- create_note => updateUserNotes
	- create_reminder => crear task/reminder en userData
- Emitir eventos de ciclo completo.

#### Fase 2
- Integrar extractor de MemoryFact post-respuesta.
- Agregar helper de recap diario.

#### Fase 3-5
- Implementar adapter pattern para conectores:
	- runCalendarAction(intent)
	- runMusicAction(intent)
	- runNewsAction(intent)
- En todos los casos, registrar action started/completed/failed.

#### Fase 7
- Reintentos idempotentes y cola local para acciones fallidas.

### 4) app/src/contexts/TabbieContext.tsx
#### Fase 0
- Reemplazar dependencia principal de pomodoroTimer por agentState.
- Definir tabla central de mapeo:
	- agentState -> animation + servo + optionalDuration

#### Fase 1
- Sincronizar estados basicos del agente al robot:
	- listening
	- thinking
	- executing
	- speaking
	- idle
- Garantizar idempotencia (no reenviar el mismo estado innecesariamente).

#### Fase 2
- Agregar telemetria basica de robot:
	- requestId
	- ackLatencyMs
	- errorRate

#### Fase 3-5
- Mostrar estado contextual por conector activo:
	- calendar sync
	- music control
	- news briefing

#### Fase 7
- Politica de reconexion robusta con backoff y health checks.

### 5) firmware/src/main.cpp
#### Fase 0
- Normalizar estados aceptados desde /api/animation y /api/status:
	- idle, listening, thinking, executing, speaking, celebrating, error, offline
- Mantener compatibilidad con animaciones actuales.

#### Fase 1
- Agregar animaciones alias para estados de voz:
	- listening (focus suave)
	- thinking (focus center)
	- speaking (break o talk)
- Extender payload para requestId y metadata simple.

#### Fase 2
- Incluir en /api/status:
	- lastCommandId
	- lastCommandTs
	- lastAckLatencyMs

#### Fase 3-5
- Añadir presets de feedback por dominio:
	- calendar success/fail
	- music success/fail
	- news briefing mode

#### Fase 7
- Endurecer manejo de errores de red y watchdog de estado.

## Ajustes de soporte (UI y navegacion)

### app/src/App.tsx
- Fase 0-1: añadir ruta o vista Agent Console.
- Fase 0: retirar ruta pomodoro del flujo principal (mantener fallback temporal).

### app/src/components/TabbiePage.tsx
- Fase 1: panel de test para estados de agente (no solo animaciones legacy).
- Fase 2+: panel de health de conectores.

### app/src/components/EventsPage.tsx
- Fase 1: convertir placeholder en reminders operativos.
- Fase 3: integrar operaciones de calendario.

### app/src/components/SettingsPage.tsx
- Fase 0-1: toggles de modo agente, modo local/cloud, proveedor STT.
- Fase 7: retencion y borrado de datos.

## Matriz fase x archivo (resumen rapido)
- Fase 0:
	- todo.ts, storage.ts, TodoContext.tsx, TabbieContext.tsx, App.tsx
- Fase 1:
	- TodoContext.tsx, TabbieContext.tsx, main.cpp, EventsPage.tsx, TabbiePage.tsx
- Fase 2:
	- storage.ts, TodoContext.tsx, todo.ts
- Fase 3:
	- TodoContext.tsx, storage.ts, EventsPage.tsx, TabbieContext.tsx
- Fase 4:
	- TodoContext.tsx, TabbieContext.tsx, SettingsPage.tsx
- Fase 5:
	- TodoContext.tsx, TabbieContext.tsx
- Fase 6:
	- todo.ts, TodoContext.tsx, storage.ts
- Fase 7:
	- main.cpp, TabbieContext.tsx, storage.ts, SettingsPage.tsx

## Checklist tecnico de validacion por PR
1. Compila frontend y firmware sin errores.
2. No hay regresion en tareas, notas y schedule.
3. Cada accion emite eventos started/completed/failed.
4. El robot cambia de estado en menos de 300 ms en LAN.
5. Hay fallback seguro cuando un conector falla.

## Definicion de terminado de migracion
- TodoContext y TabbieContext operan principalmente por estado de agente.
- storage maneja esquema versionado y memoria conversacional estable.
- todo.ts refleja dominio de agente completo, con Pomodoro como legacy opcional.
- firmware entiende estados canonicos del agente y confirma comandos.