# Tabbie AI Agent — Documento Técnico de Migración (sin Pomodoro)

## 1) Objetivo

Transformar Tabbie de un asistente centrado en Pomodoro a un **agente AI físico** orientado a:

- captura de contexto (audio + eventos de usuario),
- memoria conversacional y acciones,
- sincronización física en tiempo real (OLED/servo/animaciones),
- integración con ecosistema Omi (API/SDK/MCP) sin perder control local de datos.

---

## 2) Alcance de esta especificación

Este documento define:

1. Arquitectura objetivo.
2. Contratos de eventos (JSON) para frontend/orquestador/robot.
3. Máquina de estados del robot.
4. Checklist de implementación por archivo:
   - `app/src/App.tsx`
   - `app/src/contexts/TodoContext.tsx`
   - `app/src/contexts/TabbieContext.tsx`
   - `app/src/utils/storage.ts`
   - `app/src/types/todo.ts`

---

## 3) Arquitectura objetivo

## 3.1 Capas

### A. UI Layer (React)
- Vistas principales: Dashboard, Tasks, Notes, Schedule, Tabbie, Settings.
- Nueva vista recomendada: `Agent Console` (estado, transcripción, acciones, errores).
- `PomodoroPage` y navegación Pomodoro quedan fuera del flujo principal.

### B. Domain Layer (Context + Event Bus)
- Reemplazar la lógica temporal de Pomodoro por lógica de agente:
  - `agentState`
  - `currentSession`
  - `recentEvents`
  - `pendingActions`
- Fuente de verdad para estado conversacional y ejecución de herramientas.

### C. Integration Layer (Omi)
- Conectores a Omi para:
  - ingestión/transcripción,
  - memoria/resúmenes,
  - acciones (task/reminder/email/calendar según herramientas habilitadas),
  - MCP para tool-calling contextual.
- Debe soportar modo degradado local si Omi no responde.

### D. Embodiment Layer (Tabbie Device)
- `TabbieContext` mapea `agentState` -> animación/servo vía firmware:
  - `POST /api/animation`
  - `POST /api/servo`
  - `GET /api/status`
- Reconexión automática y idempotencia de comandos.

### E. Persistence Layer
- `storage.ts` migra de `pomodoro_state` a `agent_state` + `memory_index` + `action_log`.
- Versionado de esquema para migraciones seguras (`schemaVersion`).

---

## 3.2 Flujo end-to-end (alto nivel)

1. Usuario habla / dispara evento UI.
2. Se emite `agent.input.received`.
3. Omi (o adaptador local) produce transcripción y contexto.
4. Orquestador decide intención + tool calls.
5. Se emiten `agent.action.started|completed|failed`.
6. `TabbieContext` actualiza estado físico (escucha/piensa/habla/ejecuta/error).
7. Se persiste sesión y memoria útil en `storage.ts`.

---

## 4) Contratos de eventos (JSON)

> Convención: todos los eventos comparten envelope y payload tipado.

## 4.1 Envelope base

```json
{
  "id": "evt_01HZX...",
  "type": "agent.input.received",
  "ts": "2026-04-21T15:10:45.120Z",
  "source": "ui|mic|omi|robot|system",
  "sessionId": "ses_01HZX...",
  "traceId": "trc_01HZX...",
  "payload": {}
}
```

## 4.2 Entrada del agente

### `agent.input.received`

```json
{
  "id": "evt_1001",
  "type": "agent.input.received",
  "ts": "2026-04-21T15:10:45.120Z",
  "source": "mic",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "modality": "audio",
    "language": "es",
    "text": "recuérdame enviar el reporte a las 5",
    "confidence": 0.92,
    "deviceContext": {
      "robotConnected": true,
      "battery": 0.78
    }
  }
}
```

### `agent.transcript.ready`

```json
{
  "id": "evt_1002",
  "type": "agent.transcript.ready",
  "ts": "2026-04-21T15:10:46.010Z",
  "source": "omi",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "text": "Recuérdame enviar el reporte a las 5.",
    "language": "es",
    "speaker": "user",
    "segments": [
      { "startMs": 0, "endMs": 1420, "text": "Recuérdame..." }
    ]
  }
}
```

## 4.3 Intención y planificación

### `agent.intent.detected`

```json
{
  "id": "evt_1003",
  "type": "agent.intent.detected",
  "ts": "2026-04-21T15:10:46.300Z",
  "source": "system",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "intent": "create_reminder",
    "entities": {
      "title": "enviar reporte",
      "time": "17:00"
    },
    "confidence": 0.89
  }
}
```

### `agent.plan.ready`

```json
{
  "id": "evt_1004",
  "type": "agent.plan.ready",
  "ts": "2026-04-21T15:10:46.450Z",
  "source": "system",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "steps": [
      { "tool": "reminder.create", "args": { "title": "enviar reporte", "time": "17:00" } }
    ],
    "requiresConfirmation": false
  }
}
```

## 4.4 Ejecución de acciones

### `agent.action.started`

```json
{
  "id": "evt_1005",
  "type": "agent.action.started",
  "ts": "2026-04-21T15:10:46.510Z",
  "source": "system",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "actionId": "act_7001",
    "tool": "reminder.create",
    "args": { "title": "enviar reporte", "time": "17:00" }
  }
}
```

### `agent.action.completed`

```json
{
  "id": "evt_1006",
  "type": "agent.action.completed",
  "ts": "2026-04-21T15:10:46.890Z",
  "source": "omi",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "actionId": "act_7001",
    "tool": "reminder.create",
    "result": {
      "reminderId": "rem_321",
      "status": "created"
    }
  }
}
```

### `agent.action.failed`

```json
{
  "id": "evt_1007",
  "type": "agent.action.failed",
  "ts": "2026-04-21T15:10:47.020Z",
  "source": "omi",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "actionId": "act_7001",
    "tool": "reminder.create",
    "error": {
      "code": "NETWORK_TIMEOUT",
      "message": "Timeout calling Omi action endpoint"
    },
    "retryable": true
  }
}
```

## 4.5 Respuesta y memoria

### `agent.response.ready`

```json
{
  "id": "evt_1008",
  "type": "agent.response.ready",
  "ts": "2026-04-21T15:10:47.120Z",
  "source": "system",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "text": "Listo, te lo recordaré a las 5 PM.",
    "speak": true,
    "emotion": "positive"
  }
}
```

### `memory.fact.upserted`

```json
{
  "id": "evt_1009",
  "type": "memory.fact.upserted",
  "ts": "2026-04-21T15:10:47.200Z",
  "source": "omi",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "factId": "fact_881",
    "kind": "preference|contact|project|task|schedule",
    "content": "Usuario suele enviar reporte diario a las 5 PM",
    "confidence": 0.71,
    "tags": ["work", "report"]
  }
}
```

## 4.6 Eventos robot

### `robot.state.changed`

```json
{
  "id": "evt_1010",
  "type": "robot.state.changed",
  "ts": "2026-04-21T15:10:47.250Z",
  "source": "system",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "state": "executing",
    "animation": "focus",
    "servo": "center"
  }
}
```

### `robot.command.sent`

```json
{
  "id": "evt_1011",
  "type": "robot.command.sent",
  "ts": "2026-04-21T15:10:47.300Z",
  "source": "system",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "endpoint": "/api/animation",
    "body": { "animation": "love", "task": "Reminder Created" },
    "requestId": "req_451"
  }
}
```

### `robot.command.ack`

```json
{
  "id": "evt_1012",
  "type": "robot.command.ack",
  "ts": "2026-04-21T15:10:47.360Z",
  "source": "robot",
  "sessionId": "ses_9001",
  "traceId": "trc_5001",
  "payload": {
    "requestId": "req_451",
    "ok": true,
    "latencyMs": 58
  }
}
```

---

## 5) Estados del robot (máquina de estados)

## 5.1 Estados canónicos

- `idle`: sin interacción activa.
- `listening`: capturando audio/contexto.
- `thinking`: analizando intención/plan.
- `executing`: ejecutando herramienta/acción.
- `speaking`: devolviendo respuesta al usuario.
- `celebrating`: acción importante completada.
- `error`: fallo recuperable/no recuperable.
- `offline`: robot o integración no disponible.

## 5.2 Transiciones

- `idle -> listening`: llega `agent.input.received`.
- `listening -> thinking`: llega `agent.transcript.ready`.
- `thinking -> executing`: llega `agent.plan.ready`.
- `executing -> speaking`: `agent.action.completed` y `agent.response.ready`.
- `executing -> error`: `agent.action.failed`.
- `speaking -> idle`: TTS finalizado o timeout de cierre.
- `* -> offline`: pérdida de conexión robot (`/api/status` fallido por N intentos).
- `offline -> idle`: reconexión confirmada.

## 5.3 Mapeo estado -> animación/servo

- `idle` -> `idle`, `center`
- `listening` -> `focus`, `slight-left`
- `thinking` -> `focus`, `center`
- `executing` -> `focus`, `center`
- `speaking` -> `break` (o nueva animación `talk`), `left-right-light`
- `celebrating` -> `love`, `left-right`
- `error` -> `paused` (angry), `center`
- `offline` -> `paused`, `center`

---

## 6) Modelo de datos objetivo (resumen)

## 6.1 Entidades nuevas/reemplazo

- `AgentSession`
- `AgentEvent`
- `AgentAction`
- `MemoryFact`
- `RobotStateSnapshot`

## 6.2 Política de migración

- Mantener `tasks`, `notes`, `schedule` existentes.
- Eliminar o deprecar:
  - `PomodoroSession`
  - `pomodoroTimer`
  - `workDuration/shortBreakDuration/autoStartPomodoros`
  - `tabbie_pomodoro_state`
- Añadir `schemaVersion` para migración forward-only.

---

## 7) Checklist de implementación por archivo

## 7.1 `app/src/App.tsx`

- [ ] Remover ruta/render de `PomodoroPage` del flujo principal.
- [ ] Añadir nueva ruta/página `Agent Console` (o equivalente).
- [ ] Actualizar breadcrumbs y navegación para estados de agente.
- [ ] Revisar onboarding para presentar capacidades de agente AI físico.

## 7.2 `app/src/contexts/TodoContext.tsx`

- [ ] Extraer toda lógica Pomodoro (timer, overtime, pausa, sonidos, recuperación).
- [ ] Introducir estado de dominio de agente (`agentState`, `currentSessionId`, `pendingActions`).
- [ ] Exponer API de dominio para eventos:
  - [ ] `dispatchAgentEvent(event)`
  - [ ] `startAgentSession()`
  - [ ] `endAgentSession()`
  - [ ] `recordAgentAction()`
- [ ] Mantener tareas/categorías/notas/schedule sin regresión funcional.

## 7.3 `app/src/contexts/TabbieContext.tsx`

- [ ] Cambiar `TabbieActivityState` de enfoque Pomodoro a estados canónicos del agente.
- [ ] Sustituir sincronización basada en `pomodoroTimer` por sincronización basada en eventos de agente.
- [ ] Implementar mapeo centralizado `agentState -> animation/servo`.
- [ ] Garantizar idempotencia y reintentos al enviar comandos al firmware.
- [ ] Registrar telemetría mínima de latencia y errores de comando robot.

## 7.4 `app/src/utils/storage.ts`

- [ ] Eliminar funciones `load/save/clearPomodoroState` y tests asociados.
- [ ] Añadir persistencia para:
  - [ ] `agent_state`
  - [ ] `agent_events`
  - [ ] `agent_actions`
  - [ ] `memory_facts`
- [ ] Añadir `schemaVersion` y función de migración (v1->v2).
- [ ] Mantener compatibilidad de lectura con datos antiguos (fallback defensivo).

## 7.5 `app/src/types/todo.ts`

- [ ] Deprecar y remover tipos Pomodoro (`PomodoroSession`, campos relacionados en `Task`, `UserData.settings`).
- [ ] Añadir tipos:
  - [ ] `AgentState`
  - [ ] `AgentEvent`
  - [ ] `AgentAction`
  - [ ] `MemoryFact`
  - [ ] `RobotState`
- [ ] Actualizar `DEFAULT_SETTINGS` para modo agente (sin parámetros Pomodoro).

---

## 8) Definición de completitud (DoD)

- [ ] No quedan referencias de runtime a Pomodoro en `App.tsx`, contextos y storage.
- [ ] Los eventos JSON definidos aquí se emiten y consumen de punta a punta.
- [ ] El robot refleja estados de agente en < 300 ms promedio en LAN local.
- [ ] Reconexión robot automática y recuperación de sesión tras refresh.
- [ ] Pruebas de regresión pasan para tareas, notas y schedule.

---

## 9) Riesgos técnicos y mitigaciones

- **Riesgo:** dependencia excesiva del backend de Omi.
  - **Mitigación:** adaptador local + cola de eventos + modo degradado offline.
- **Riesgo:** latencia alta afecta percepción del robot.
  - **Mitigación:** estado intermedio `thinking` inmediato + animaciones no bloqueantes.
- **Riesgo:** migración de storage rompe datos existentes.
  - **Mitigación:** migrador versionado, backups de snapshot y rollback simple.
- **Riesgo:** privacidad/consentimiento de audio.
  - **Mitigación:** indicadores visibles de escucha, toggle mute, retención configurable.

---

## 10) Siguiente paso recomendado

Implementar primero un **MVP vertical** con un único caso de uso:

1. voz -> transcripción,
2. detectar intención `create_reminder`,
3. ejecutar acción,
4. feedback físico del robot,
5. persistencia de evento y memoria.

Con ese flujo estable, expandir herramientas e integraciones progresivamente.
