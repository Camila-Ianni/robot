import React from 'react';
import { useTodo } from '@/contexts/TodoContext';
import { startBrowserSpeechRecognition, isBrowserSpeechSupported } from '@/lib/browserSpeech';

interface EventsPageProps {
  theme?: 'clean' | 'retro';
}

const toClock = (minutes: number) => {
  const h = Math.floor(minutes / 60).toString().padStart(2, '0');
  const m = (minutes % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
};

const EventsPage: React.FC<EventsPageProps> = ({ theme = 'clean' }) => {
  const {
    userData,
    processVoiceCommand,
    pendingCalendarAction,
    lastCalendarAction,
    requestCalendarMove,
    requestCalendarCancel,
    confirmPendingCalendarAction,
    cancelPendingCalendarAction,
    undoLastCalendarAction,
    speechState,
    updateSpeechState,
    connectGoogleCalendar,
    calendarConnection,
  } = useTodo();
  const [command, setCommand] = React.useState('agenda reunion de equipo manana a las 10');
  const [feedback, setFeedback] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const recognitionRef = React.useRef<ReturnType<typeof startBrowserSpeechRecognition> | null>(null);

  const today = new Date().toISOString().split('T')[0];
  const todayEvents = (userData.timeBlocks || [])
    .filter(block => block.date === today)
    .sort((a, b) => a.startTime - b.startTime);

  const runCommand = async () => {
    if (!command.trim()) return;
    setLoading(true);
    const result = await processVoiceCommand(command, 'es', 0.9);
    setFeedback(result.message);
    setLoading(false);
  };

  const confirmPending = async (alternativeIndex?: number) => {
    setLoading(true);
    const result = await confirmPendingCalendarAction(alternativeIndex);
    setFeedback(result.message);
    setLoading(false);
  };

  const cancelPending = () => {
    cancelPendingCalendarAction();
    setFeedback('Operacion pendiente cancelada.');
  };

  const askMoveEvent = (id: string, start: number, date?: string) => {
    const result = requestCalendarMove(id, start + 30, date);
    setFeedback(result.message);
  };

  const askCancelEvent = (id: string) => {
    const result = requestCalendarCancel(id);
    setFeedback(result.message);
  };

  const connectCalendar = () => {
    setLoading(true);
    connectGoogleCalendar().then(result => {
      setFeedback(result.message);
      setLoading(false);
    });
  };

  const startVoiceCapture = () => {
    if (!isBrowserSpeechSupported()) {
      setFeedback('SpeechRecognition no esta disponible en este navegador.');
      updateSpeechState({ isSupported: false, error: 'SpeechRecognition no disponible' });
      return;
    }

    recognitionRef.current = startBrowserSpeechRecognition({
      language: 'es-ES',
      onResult: (transcript, recognitionConfidence) => {
        setCommand(transcript);
        updateSpeechState({
          provider: 'browser',
          isSupported: true,
          isListening: true,
          transcript,
          error: null,
        });

        if (recognitionConfidence > 0.45) {
          setLoading(true);
          processVoiceCommand(transcript, 'es', recognitionConfidence).then(result => {
            setFeedback(result.message);
            setLoading(false);
          });
        }
      },
      onError: error => {
        updateSpeechState({ isListening: false, error });
        setFeedback(`Error de voz: ${error}`);
      },
      onEnd: () => {
        updateSpeechState({ isListening: false });
      },
    });

    updateSpeechState({ provider: 'browser', isSupported: true, isListening: true, transcript: '', error: null });
  };

  React.useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  return (
    <div className="p-6 space-y-6">
      <div className={
        theme === 'retro'
          ? 'bg-[#fff3b0]/30 dark:bg-[#ffd700]/10 border-2 border-black dark:border-white rounded-2xl p-6 shadow-[4px_4px_0_0_rgba(0,0,0,0.3)] dark:shadow-[4px_4px_0_0_rgba(255,255,255,0.1)]'
          : 'bg-card border rounded-xl p-6'
      }>
        <h2 className={theme === 'retro' ? 'text-2xl font-black mb-2 text-foreground' : 'text-2xl font-bold mb-2'}>Calendar Agent</h2>
        <p className={theme === 'retro' ? 'text-muted-foreground font-medium mb-4' : 'text-muted-foreground mb-4'}>
          Fase 3 activa: crea, mueve, lista y cancela eventos con confirmacion segura.
        </p>

        <div className="flex flex-col gap-3 md:flex-row">
          <input
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            className="flex-1 h-10 rounded-md border px-3 bg-background"
            placeholder="Ej: agenda reunion de equipo manana a las 10"
          />
          <button
            type="button"
            onClick={runCommand}
            disabled={loading}
            className="h-10 px-4 rounded-md bg-primary text-primary-foreground disabled:opacity-60"
          >
            {loading ? 'Procesando...' : 'Ejecutar comando'}
          </button>
          <button
            type="button"
            onClick={startVoiceCapture}
            disabled={loading}
            className="h-10 px-4 rounded-md border bg-background disabled:opacity-60"
          >
            {speechState?.isListening ? 'Escuchando...' : 'Hablar'}
          </button>
        </div>

        {feedback && <p className="text-sm mt-3 text-muted-foreground">{feedback}</p>}
        {speechState?.transcript && <p className="text-xs mt-2 text-muted-foreground">Transcripcion: {speechState.transcript}</p>}

        {pendingCalendarAction && (
          <div className="mt-4 rounded-md border border-amber-400/60 bg-amber-50/70 dark:bg-amber-400/10 p-4 space-y-3">
            <div className="flex flex-col gap-1 md:flex-row md:items-start md:justify-between">
              <div>
                <p className="font-semibold text-sm">Operacion pendiente</p>
                <p className="text-sm text-muted-foreground">{pendingCalendarAction.summary}</p>
              </div>
              <div className="text-xs text-muted-foreground">
                {pendingCalendarAction.operation === 'cancel' ? 'Cancelacion' : 'Cambio de agenda'}
              </div>
            </div>

            {pendingCalendarAction.conflicts.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Conflictos detectados</p>
                <div className="flex flex-wrap gap-2">
                  {pendingCalendarAction.conflicts.map(conflict => (
                    <span key={conflict.id} className="rounded-full border px-2 py-1 text-xs bg-background">
                      {conflict.title} {toClock(conflict.startTime)}-{toClock(conflict.endTime)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {pendingCalendarAction.alternatives.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Alternativas</p>
                <div className="flex flex-wrap gap-2">
                  {pendingCalendarAction.alternatives.map((slot, index) => (
                    <button
                      key={`${slot.date}-${slot.startTime}`}
                      type="button"
                      onClick={() => confirmPending(index)}
                      disabled={loading}
                      className="h-8 px-3 rounded-md border text-xs bg-background disabled:opacity-60"
                    >
                      {slot.date} {toClock(slot.startTime)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => confirmPending()}
                disabled={loading}
                className="h-9 px-3 rounded-md bg-primary text-primary-foreground disabled:opacity-60"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={cancelPending}
                disabled={loading}
                className="h-9 px-3 rounded-md border bg-background disabled:opacity-60"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {lastCalendarAction && (
          <div className="mt-4 rounded-md border p-3 bg-muted/30 flex items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground">Ultimo cambio: {lastCalendarAction.summary}</span>
            <button
              type="button"
              onClick={undoLastCalendarAction}
              className="h-9 px-3 rounded-md border bg-background text-sm"
            >
              Deshacer
            </button>
          </div>
        )}

        {userData.settings.calendarProvider === 'google' && !calendarConnection?.connected && (
          <div className="mt-4 rounded-md border p-3 bg-muted/40 flex items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground">Google Calendar seleccionado, pero sin OAuth activo.</span>
            <button
              type="button"
              onClick={connectCalendar}
              className="h-9 px-3 rounded-md border bg-background"
            >
              Conectar Google
            </button>
          </div>
        )}
      </div>

      <div className={
        theme === 'retro'
          ? 'bg-[#d4f1ff]/30 dark:bg-[#00d4ff]/10 border-2 border-black dark:border-white rounded-2xl p-6 shadow-[4px_4px_0_0_rgba(0,0,0,0.3)] dark:shadow-[4px_4px_0_0_rgba(255,255,255,0.1)]'
          : 'bg-card border rounded-xl p-6'
      }>
        <h3 className={theme === 'retro' ? 'font-black text-lg mb-3' : 'font-semibold text-lg mb-3'}>Agenda de hoy</h3>

        {todayEvents.length === 0 && (
          <p className="text-sm text-muted-foreground">No hay eventos para hoy.</p>
        )}

        <div className="space-y-2">
          {todayEvents.map(event => (
            <div key={event.id} className="rounded-md border p-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-medium">{event.label || 'Evento sin titulo'}</p>
                <p className="text-xs text-muted-foreground">{toClock(event.startTime)} - {toClock(event.endTime)}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => askMoveEvent(event.id, event.startTime, event.date)}
                  disabled={Boolean(pendingCalendarAction)}
                  className="h-8 px-3 rounded-md border text-xs"
                >
                  Solicitar +30 min
                </button>
                <button
                  type="button"
                  onClick={() => askCancelEvent(event.id)}
                  disabled={Boolean(pendingCalendarAction)}
                  className="h-8 px-3 rounded-md border text-xs"
                >
                  Solicitar cancelacion
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default EventsPage;
