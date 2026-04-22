import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import type { UserData, Category, Task, PomodoroSession, CompletedTask, TimeBlock, AgentState, AgentRuntimeState, AgentEvent, AgentAction, MemoryFact, AgentIntent, AgentIntentName, PendingCalendarAction, MusicState, MusicTrack, NewsState, ConnectorHealthSnapshot, ConnectorPermission, SpeechCaptureState, CalendarConnectionState } from '@/types/todo';
import { DEFAULT_CATEGORIES } from '@/types/todo';
import { loadUserData, saveUserData, generateId, loadPomodoroState, savePomodoroState, clearPomodoroState, type PomodoroState } from '@/utils/storage';
import { computeTimeLeftSeconds, sanitizePausedSeconds } from '@/utils/pomodoroTime';
import { collectConnectorHealth, findConnectorForIntent, findToolByIntent, registerConnectorMap, type ConnectorDefinition, type ToolExecutionResult } from '@/lib/connectors';
import { findRelevantMemoryFacts, buildMemoryRecap } from '@/lib/memory';
import { fetchRssArticles } from '@/lib/news';
import { createDefaultConnectorDefinitions } from '@/lib/defaultConnectors';
import { isGoogleCalendarAvailable, listGoogleCalendarEvents, createGoogleCalendarEvent, updateGoogleCalendarEvent, deleteGoogleCalendarEvent, loadGoogleCalendarSession, requestGoogleCalendarAccess } from '@/lib/googleCalendar';
import { beginSpotifyAuth, getSpotifyPlaybackState, isSpotifyAvailable, loadSpotifySession, nextSpotifyTrack, pauseSpotifyPlayback, playSpotifyUri, searchSpotifyTracks, setSpotifyVolume } from '@/lib/spotify';

type OvertimeAutoPausedState = {
  sessionType: 'work' | 'shortBreak' | 'longBreak';
  triggeredAt: Date;
  overtimeSeconds: number;
};

interface TodoContextType {
  userData: UserData;
  agentState: AgentState;
  selectedCategoryId: string | null;
  currentTaskId: string | null;
  currentTask: Task | null;
  pomodoroTimer: {
    isRunning: boolean;
    timeLeft: number; // in seconds
    currentSession: PomodoroSession | null;
    sessionType: 'work' | 'shortBreak' | 'longBreak';
    justCompleted: boolean; // New field to show completion state
    pausedAt: Date | null; // Track when paused
    totalPausedTime: number; // Total time paused in seconds
    overtimeAutoPaused: OvertimeAutoPausedState | null;
  };

  // Category methods
  addCategory: (name: string, color: string, icon: string) => void;
  updateCategory: (categoryId: string, updates: Partial<Category>) => void;
  deleteCategory: (categoryId: string) => void;
  setSelectedCategory: (categoryId: string | null) => void;
  resetCategoriesToDefault: () => void;

  // Task methods
  addTask: (title: string, categoryId?: string, description?: string, dueDate?: Date, estimatedPomodoros?: number, workspaceUrls?: string[]) => string;
  updateTask: (taskId: string, updates: Partial<Task>) => void;
  deleteTask: (taskId: string) => void;
  toggleTaskComplete: (taskId: string) => void;
  reorderTasks: (taskIds: string[]) => void;

  // Pomodoro methods
  startPomodoro: (task: Task) => void;
  pausePomodoro: () => void;
  resumePomodoro: () => void;
  stopPomodoro: () => void;
  completePomodoro: () => void;
  completeWorkSession: () => Promise<void>; // New method to manually complete work sessions
  startNextSession: () => Promise<void>; // New method for manual next session start
  skipBreak: () => void; // New method to skip break and start next work session
  debugSetTimerTo10Seconds: () => void; // Debug function to set timer to 10 seconds
  debugSetTimerTo14m45Overtime: () => void; // Debug function to jump to 14:45 overtime
  debugStart30SecondTimer: () => void; // Debug function to start a 30-second test timer
  debugAdd23Minutes: () => void; // Debug function to add 23 minutes to current timer

  // Notes methods
  updateUserNotes: (type: 'global' | 'category', content: string, categoryId?: string) => void;

  // Calendar methods
  pendingCalendarAction: PendingCalendarAction | null;
  lastCalendarAction: { summary: string; ts: Date } | null;
  musicState: MusicState | null;
  newsState: NewsState | null;
  speechState: SpeechCaptureState | null;
  calendarConnection: CalendarConnectionState | null;
  connectorHealth: ConnectorHealthSnapshot[];
  requestCalendarMove: (eventId: string, proposedStartTime: number, proposedDate?: string) => { success: boolean; message: string };
  requestCalendarCancel: (eventId: string) => { success: boolean; message: string };
  confirmPendingCalendarAction: (alternativeIndex?: number) => Promise<{ success: boolean; message: string }>;
  cancelPendingCalendarAction: () => void;
  undoLastCalendarAction: () => void;
  refreshConnectorHealth: () => ConnectorHealthSnapshot[];
  connectGoogleCalendar: () => Promise<{ success: boolean; message: string }>;
  connectSpotify: () => Promise<{ success: boolean; message: string }>;
  updateSpeechState: (patch: Partial<SpeechCaptureState>) => void;
  deleteMemoryFact: (factId: string) => void;

  // News methods
  fetchNews: () => Promise<void>;
  setNewsBriefingMode: (mode: 'quick' | 'full') => void;
  addFavoriteTopic: (topic: string) => void;
  removeFavoriteTopic: (topic: string) => void;

  // Agent methods
  startAgentSession: () => string;
  endAgentSession: () => void;
  dispatchAgentEvent: (event: Omit<AgentEvent, 'id' | 'ts'>) => AgentEvent;
  recordAgentAction: (action: Omit<AgentAction, 'id' | 'startedAt'>) => AgentAction;
  processVoiceCommand: (transcript: string, language?: string, confidence?: number) => Promise<{ intent: AgentIntentName; success: boolean; message: string }>;
  createMemoryFact: (fact: Omit<MemoryFact, 'id' | 'updatedAt'>) => MemoryFact;
  createDailyRecap: () => string;

  // TimeBlock methods
  addTimeBlock: (categoryId: string, dayOfWeek: number, startTime: number, endTime: number, taskId?: string, label?: string, isBusy?: boolean, date?: string) => void;
  updateTimeBlock: (id: string, updates: Partial<TimeBlock>) => void;
  deleteTimeBlock: (id: string) => void;
}

const TodoContext = createContext<TodoContextType | undefined>(undefined);

export const useTodo = () => {
  const context = useContext(TodoContext);
  if (context === undefined) {
    throw new Error('useTodo must be used within a TodoProvider');
  }
  return context;
};

export const TodoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [userData, setUserData] = useState<UserData>(loadUserData);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [currentTaskId, setCurrentTaskId] = useState<string | null>(null);
  const [pendingCalendarAction, setPendingCalendarAction] = useState<PendingCalendarAction | null>(null);
  const [lastCalendarRollback, setLastCalendarRollback] = useState<{ summary: string; ts: Date; snapshot: TimeBlock[]; actionId: string } | null>(null);
  const isStoppingRef = useRef(false);
  const activeSessionRef = useRef<string | null>(null);
  const connectorRegistryRef = useRef<Map<string, ConnectorDefinition>>(new Map());

  const createDefaultMusicTrack = (title: string, artist: string, source: 'local' | 'spotify' = 'local'): MusicTrack => ({
    id: `${source}_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${artist.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    title,
    artist,
    source,
  });

  const createDefaultMusicState = (provider: 'local' | 'spotify' = 'local'): MusicState => ({
    provider,
    playbackMode: provider === 'spotify' ? 'fallback-local' : 'local',
    isPlaying: false,
    volume: 50,
    currentTrack: null,
    queue: [
      createDefaultMusicTrack('Focus Loop', 'Tabbie Local'),
      createDefaultMusicTrack('Warm Signals', 'Tabbie Local'),
      createDefaultMusicTrack('Desk Sunset', 'Tabbie Local'),
    ],
    updatedAt: new Date(),
  });

  const createDefaultNewsState = (provider: 'rss' | 'api' = 'rss'): NewsState => ({
    provider,
    lastFetchedAt: null,
    articles: [],
    favoriteTopics: ['tecnologia', 'ciencia', 'negocios'],
    briefingMode: 'quick',
    lastSources: [],
    updatedAt: new Date(),
  });

  const createDefaultSpeechState = (provider: 'local' | 'browser' | 'cloud' = 'browser'): SpeechCaptureState => ({
    provider,
    isSupported: provider === 'browser' ? Boolean(window.SpeechRecognition || window.webkitSpeechRecognition) : true,
    isListening: false,
    transcript: '',
    error: null,
    updatedAt: new Date(),
  });

  const createDefaultCalendarConnection = (provider: 'local' | 'google' = 'local'): CalendarConnectionState => ({
    provider,
    connected: false,
    email: null,
    expiresAt: null,
    lastSyncedAt: null,
  });

  const agentState: AgentState = userData.agentState || {
    state: 'idle',
    currentSessionId: null,
    lastEventId: null,
    updatedAt: new Date(),
  };

  const setAgentRuntimeState = (state: AgentRuntimeState, patch: Partial<AgentState> = {}) => {
    setUserData(prev => ({
      ...prev,
      agentState: {
        ...(prev.agentState || agentState),
        state,
        ...patch,
        updatedAt: new Date(),
      },
    }));
  };

  const setConnectorHealth = (health: ConnectorHealthSnapshot[]) => {
    setUserData(prev => ({
      ...prev,
      connectorHealth: health,
    }));
  };

  const refreshConnectorHealth = (): ConnectorHealthSnapshot[] => {
    const nextHealth = collectConnectorHealth(connectorRegistryRef.current, userData);
    setConnectorHealth(nextHealth);
    return nextHealth;
  };

  const connectGoogleCalendar = async () => {
    if (!isGoogleCalendarAvailable()) {
      return { success: false, message: 'Google Calendar requiere `VITE_GOOGLE_CLIENT_ID` y el script de Google Identity.' };
    }

    try {
      const session = await requestGoogleCalendarAccess();
      setUserData(prev => ({
        ...prev,
        calendarConnection: {
          provider: 'google',
          connected: true,
          email: session.email || null,
          expiresAt: new Date(session.expiresAt),
          lastSyncedAt: new Date(),
        },
        settings: {
          ...prev.settings,
          calendarProvider: 'google',
          calendarConnected: true,
        },
      }));
      return { success: true, message: `Google Calendar conectado${session.email ? ` como ${session.email}` : ''}.` };
    } catch (error) {
      return { success: false, message: error instanceof Error ? error.message : 'No se pudo conectar Google Calendar.' };
    }
  };

  const connectSpotify = async () => {
    if (!isSpotifyAvailable()) {
      return { success: false, message: 'Spotify requiere `VITE_SPOTIFY_CLIENT_ID` configurado.' };
    }

    try {
      await beginSpotifyAuth();
      return { success: true, message: 'Redirigiendo a Spotify para autenticar.' };
    } catch (error) {
      return { success: false, message: error instanceof Error ? error.message : 'No se pudo iniciar Spotify OAuth.' };
    }
  };

  const getPermissionPolicy = (permission: ConnectorPermission): { allowed: boolean; reason?: string } => {
    switch (permission) {
      case 'calendar.read':
        return { allowed: true };
      case 'calendar.write':
        if (userData.settings.calendarProvider === 'google' && !userData.calendarConnection?.connected) {
          return { allowed: false, reason: 'Google Calendar esta seleccionado, pero la sesion OAuth no esta activa.' };
        }
        return { allowed: true };
      case 'music.control':
        if (userData.settings.musicProvider === 'spotify' && !loadSpotifySession()) {
          return { allowed: false, reason: 'Spotify esta seleccionado, pero no hay sesion autenticada.' };
        }
        return { allowed: true };
      case 'news.read':
        return { allowed: true };
      default:
        return { allowed: false, reason: 'Permiso no reconocido.' };
    }
  };

  const ensureToolPermissions = (permissions: ConnectorPermission[]): ToolExecutionResult | null => {
    for (const permission of permissions) {
      const policy = getPermissionPolicy(permission);
      if (!policy.allowed) {
        return {
          success: false,
          message: policy.reason || `El permiso ${permission} no esta disponible.`,
          result: { permission },
        };
      }
    }

    return null;
  };

  const startAgentSession = (): string => {
    const sessionId = `ses_${generateId()}`;
    activeSessionRef.current = sessionId;
    setAgentRuntimeState('idle', { currentSessionId: sessionId });
    return sessionId;
  };

  const endAgentSession = () => {
    activeSessionRef.current = null;
    setAgentRuntimeState('idle', { currentSessionId: null });
  };

  const dispatchAgentEvent = (event: Omit<AgentEvent, 'id' | 'ts'>): AgentEvent => {
    const nextEvent: AgentEvent = {
      ...event,
      id: `evt_${generateId()}`,
      ts: new Date(),
    };

    setUserData(prev => {
      const events = [...(prev.agentEvents || []), nextEvent];
      return {
        ...prev,
        agentEvents: events,
        agentState: {
          ...(prev.agentState || agentState),
          lastEventId: nextEvent.id,
          updatedAt: new Date(),
        },
      };
    });

    return nextEvent;
  };

  const recordAgentAction = (action: Omit<AgentAction, 'id' | 'startedAt'>): AgentAction => {
    const nextAction: AgentAction = {
      ...action,
      id: `act_${generateId()}`,
      startedAt: new Date(),
    };

    setUserData(prev => ({
      ...prev,
      agentActions: [...(prev.agentActions || []), nextAction],
    }));

    return nextAction;
  };

  const createMemoryFact = (fact: Omit<MemoryFact, 'id' | 'updatedAt'>): MemoryFact => {
    const nextFact: MemoryFact = {
      ...fact,
      id: `fact_${generateId()}`,
      updatedAt: new Date(),
    };

    setUserData(prev => ({
      ...prev,
      memoryFacts: [...(prev.memoryFacts || []), nextFact],
    }));

    return nextFact;
  };

  const deleteMemoryFact = (factId: string) => {
    setUserData(prev => ({
      ...prev,
      memoryFacts: (prev.memoryFacts || []).filter(fact => fact.id !== factId),
    }));
  };

  const updateSpeechState = (patch: Partial<SpeechCaptureState>) => {
    setUserData(prev => ({
      ...prev,
      speechState: {
        ...(prev.speechState || createDefaultSpeechState(prev.settings.sttProvider || 'browser')),
        ...patch,
        updatedAt: new Date(),
      },
    }));
  };

  const parseDateFromTranscript = (text: string): string => {
    const now = new Date();

    if (text.includes('pasado manana') || text.includes('pasado mañana')) {
      const target = new Date(now);
      target.setDate(now.getDate() + 2);
      return target.toISOString().split('T')[0];
    }

    if (text.includes('manana') || text.includes('mañana')) {
      const target = new Date(now);
      target.setDate(now.getDate() + 1);
      return target.toISOString().split('T')[0];
    }

    return now.toISOString().split('T')[0];
  };

  const parseTimeFromTranscript = (text: string): number => {
    const match = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (!match) return 9 * 60;

    const rawHour = Number(match[1]);
    const minutes = Number(match[2] || '0');
    const suffix = (match[3] || '').toLowerCase();

    let hour = rawHour;
    if (suffix === 'pm' && hour < 12) hour += 12;
    if (suffix === 'am' && hour === 12) hour = 0;

    if (hour > 23 || minutes > 59) return 9 * 60;
    return hour * 60 + minutes;
  };

  const parseIntent = (transcript: string): AgentIntent => {
    const text = transcript.toLowerCase();
    let name: AgentIntentName = 'unknown';
    let entities: Record<string, unknown> = {};

    if (text.includes('recordatorio') || text.includes('recuerdame') || text.includes('recuérdame')) {
      name = 'create_reminder';
      entities = {
        title: transcript
          .replace(/recu[eé]rdame/i, '')
          .replace(/recordatorio/i, '')
          .trim() || 'Nuevo recordatorio',
      };
    } else if (text.includes('nota') || text.includes('anota') || text.includes('guardar')) {
      name = 'create_note';
      entities = {
        content: transcript
          .replace(/anota/i, '')
          .replace(/nota/i, '')
          .trim() || transcript.trim(),
      };
    } else if (text.includes('mueve') || text.includes('reprograma')) {
      name = 'move_event';
      const title = transcript
        .replace(/(mueve|reprograma|evento|reunion|reunión)/gi, '')
        .replace(/a las?\s*\d{1,2}(:\d{2})?\s*(am|pm)?/gi, '')
        .trim();
      entities = {
        title,
        date: parseDateFromTranscript(text),
        startTime: parseTimeFromTranscript(text),
      };
    } else if (text.includes('hoy') && (text.includes('agenda') || text.includes('eventos') || text.includes('calendario'))) {
      name = 'list_today';
      entities = {
        date: new Date().toISOString().split('T')[0],
      };
    } else if (text.includes('cancela') || text.includes('elimina evento') || text.includes('borrar evento')) {
      name = 'cancel_event';
      entities = {
        title: transcript
          .replace(/(cancela|elimina evento|borrar evento)/gi, '')
          .trim(),
      };
    } else if (text.includes('agenda') || text.includes('evento') || text.includes('reunion') || text.includes('reunión')) {
      name = 'create_event';
      const title = transcript
        .replace(/(agenda|evento|reunion|reunión|crear|crea)/gi, '')
        .replace(/(hoy|manana|mañana|pasado manana|pasado mañana)/gi, '')
        .replace(/a las?\s*\d{1,2}(:\d{2})?\s*(am|pm)?/gi, '')
        .trim() || 'Nuevo evento';
      entities = {
        title,
        date: parseDateFromTranscript(text),
        startTime: parseTimeFromTranscript(text),
        duration: 60,
      };
    } else if (text.includes('musica') || text.includes('música') || text.includes('spotify') || text.includes('reproduce')) {
      if (text.includes('artista')) {
        name = 'play_artist';
      } else {
        name = 'play_song';
      }
      entities = { query: transcript };
    } else if (text.includes('pausa')) {
      name = 'pause';
    } else if (text.includes('siguiente')) {
      name = 'next_track';
    } else if (text.includes('volumen')) {
      name = 'set_volume';
      const volumeMatch = text.match(/(\d{1,3})/);
      entities = { value: Number(volumeMatch?.[1] || '50') };
    } else if (text.includes('noticias') || text.includes('resumen de noticias') || text.includes('briefing')) {
      name = 'daily_briefing';
    } else if (text.includes('noticia de') || text.includes('noticias de')) {
      name = 'news_about_topic';
      entities = { topic: transcript.replace(/noticias? de/gi, '').trim() };
    }

    return {
      id: `int_${generateId()}`,
      ts: new Date(),
      name,
      entities,
      confidence: name === 'unknown' ? 0.4 : 0.86,
    };
  };

  const createDailyRecap = (): string => {
    const events = userData.agentEvents || [];
    const actions = userData.agentActions || [];
    const facts = userData.memoryFacts || [];
    const today = new Date().toDateString();

    const todayEvents = events.filter(e => new Date(e.ts).toDateString() === today).length;
    const todayActions = actions.filter(a => new Date(a.startedAt).toDateString() === today).length;
    const recentFacts = facts
      .filter(fact => new Date(fact.updatedAt).toDateString() === today)
      .slice(0, 3);

    return `Recap diario: ${todayEvents} eventos, ${todayActions} acciones y ${recentFacts.length} memorias nuevas. ${buildMemoryRecap(recentFacts)}`;
  };

  const minutesToClock = (minutesValue: number): string => {
    const hours = Math.floor(minutesValue / 60).toString().padStart(2, '0');
    const minutes = (minutesValue % 60).toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  const findCalendarEventByTitle = (title: string) => {
    const normalized = title.trim().toLowerCase();
    if (!normalized) return null;

    return (userData.timeBlocks || []).find(block => {
      const label = (block.label || '').trim().toLowerCase();
      return Boolean(block.date) && label.includes(normalized);
    }) || null;
  };

  const getCalendarEventById = (eventId: string) => {
    return (userData.timeBlocks || []).find(block => block.id === eventId) || null;
  };

  const summarizeCalendarEvent = (block: TimeBlock, fallbackTitle: string) => {
    return (block.label || fallbackTitle || 'Evento').trim();
  };

  const normalizeMusicTrack = (track: MusicTrack | null | undefined, fallbackSource: 'local' | 'spotify'): MusicTrack | null => {
    if (!track) return null;
    return {
      id: track.id || createDefaultMusicTrack(track.title, track.artist, track.source || fallbackSource).id,
      title: track.title || 'Pista sin titulo',
      artist: track.artist || 'Tabbie',
      source: track.source || fallbackSource,
    };
  };

  const getMusicState = (): MusicState => {
    const provider = userData.settings.musicProvider || 'local';
    const current = userData.musicState || createDefaultMusicState(provider);
    return {
      provider,
      playbackMode: current.playbackMode || (provider === 'spotify' ? 'fallback-local' : 'local'),
      isPlaying: Boolean(current.isPlaying),
      volume: Math.min(100, Math.max(0, Number(current.volume ?? 50))),
      currentTrack: normalizeMusicTrack(current.currentTrack, provider),
      queue: (current.queue || []).map(track => normalizeMusicTrack(track, provider)).filter(Boolean) as MusicTrack[],
      deviceName: current.deviceName || null,
      updatedAt: current.updatedAt ? new Date(current.updatedAt) : new Date(),
    };
  };

  const setMusicState = (nextState: MusicState | ((current: MusicState) => MusicState)) => {
    setUserData(prev => {
      const currentState = prev.musicState || createDefaultMusicState(prev.settings.musicProvider || 'local');
      const resolved = typeof nextState === 'function' ? nextState(currentState) : nextState;
      return {
        ...prev,
        musicState: {
          ...resolved,
          currentTrack: normalizeMusicTrack(resolved.currentTrack, resolved.provider),
          queue: (resolved.queue || []).map(track => normalizeMusicTrack(track, resolved.provider)).filter(Boolean) as MusicTrack[],
          updatedAt: new Date(),
        },
      };
    });
  };

  const resolveMusicEntities = (transcript: string, intent: AgentIntent) => {
    const query = String(intent.entities.query || intent.entities.title || transcript).trim();
    const artist = String(intent.entities.artist || intent.entities.name || '').trim();
    const volume = Number(intent.entities.value ?? intent.entities.volume ?? 50);
    return { query, artist, volume };
  };

  const buildLocalQueue = (primaryTrack: MusicTrack): MusicTrack[] => {
    const defaults = [
      createDefaultMusicTrack('Focus Loop', 'Tabbie Local'),
      createDefaultMusicTrack('Warm Signals', 'Tabbie Local'),
      createDefaultMusicTrack('Desk Sunset', 'Tabbie Local'),
    ];
    return [primaryTrack, ...defaults.filter(track => track.title !== primaryTrack.title)];
  };

  const createTrackFromIntent = (intent: AgentIntent, transcript: string): MusicTrack => {
    const { query, artist } = resolveMusicEntities(transcript, intent);
    const fallbackArtist = artist || (intent.name === 'play_artist' ? query : 'Tabbie Local');
    const title = intent.name === 'play_artist' ? `${query} Radio` : query;
    return createDefaultMusicTrack(title || 'Nueva pista', fallbackArtist || 'Tabbie Local', 'local');
  };

  const getNewsState = (): NewsState => {
    const provider = userData.settings.newsProvider || 'rss';
    const current = userData.newsState || createDefaultNewsState(provider);
    return {
      provider,
      lastFetchedAt: current.lastFetchedAt ? new Date(current.lastFetchedAt) : null,
      articles: current.articles || [],
      favoriteTopics: current.favoriteTopics || ['tecnologia', 'ciencia', 'negocios'],
      briefingMode: current.briefingMode || 'quick',
      lastSources: current.lastSources || [],
      updatedAt: current.updatedAt ? new Date(current.updatedAt) : new Date(),
    };
  };

  const setNewsState = (nextState: NewsState | ((current: NewsState) => NewsState)) => {
    setUserData(prev => {
      const currentState = prev.newsState || createDefaultNewsState(prev.settings.newsProvider || 'rss');
      const resolved = typeof nextState === 'function' ? nextState(currentState) : nextState;
      return {
        ...prev,
        newsState: {
          ...resolved,
          updatedAt: new Date(),
        },
      };
    });
  };

  const fetchNews = async (): Promise<void> => {
    const sessionId = activeSessionRef.current || startAgentSession();
    const traceId = `trc_${generateId()}`;

    setAgentRuntimeState('executing');

    const action = recordAgentAction({
      tool: 'news.fetch',
      status: 'started',
      args: { provider: userData.settings.newsProvider },
    });

    try {
      const fetchedArticles = await fetchRssArticles(getNewsState().favoriteTopics);

      setNewsState(prev => ({
        ...prev,
        articles: fetchedArticles,
        lastFetchedAt: new Date(),
        lastSources: [...new Set(fetchedArticles.map(article => article.source))],
      }));

      setUserData(prev => ({
        ...prev,
        agentActions: (prev.agentActions || []).map(a =>
          a.id === action.id
            ? { ...a, status: 'completed', completedAt: new Date(), result: { count: fetchedArticles.length } }
            : a
        ),
      }));

      dispatchAgentEvent({
        type: 'agent.action.completed',
        source: 'system',
        sessionId,
        traceId,
        payload: {
          actionId: action.id,
          tool: 'news.fetch',
          result: { count: fetchedArticles.length },
        },
      });

      setAgentRuntimeState('idle');
    } catch (error) {
      setUserData(prev => ({
        ...prev,
        agentActions: (prev.agentActions || []).map(a =>
          a.id === action.id
            ? { ...a, status: 'failed', completedAt: new Date(), error: { code: 'NEWS_FETCH_FAILED', message: 'Error al obtener noticias', retryable: true } }
            : a
        ),
      }));

      setAgentRuntimeState('error');
    }
  };

  const setNewsBriefingMode = (mode: 'quick' | 'full'): void => {
    setNewsState(prev => ({ ...prev, briefingMode: mode }));
  };

  const addFavoriteTopic = (topic: string): void => {
    setNewsState(prev => ({
      ...prev,
      favoriteTopics: [...new Set([...prev.favoriteTopics, topic.toLowerCase()])],
    }));
  };

  const removeFavoriteTopic = (topic: string): void => {
    setNewsState(prev => ({
      ...prev,
      favoriteTopics: prev.favoriteTopics.filter(t => t !== topic.toLowerCase()),
    }));
  };

  const generateNewsBriefing = (mode: 'quick' | 'full', topic?: string): string => {
    const news = getNewsState();
    let articles = news.articles;

    if (topic) {
      articles = articles.filter(a => a.category?.toLowerCase() === topic.toLowerCase() || a.title.toLowerCase().includes(topic.toLowerCase()));
    }

    if (articles.length === 0) {
      return 'No hay noticias disponibles. Intenta actualizar las noticias primero.';
    }

    const limit = mode === 'quick' ? 3 : 10;
    const selectedArticles = articles.slice(0, limit);

    const briefing = selectedArticles.map((article, index) => {
      return `${index + 1}. ${article.title} (${article.source}) - ${article.summary}\nFuente: ${article.url}`;
    }).join('\n');

    return `Resumen de noticias (${mode === 'quick' ? 'rapido' : 'completo'}):\n\n${briefing}\n\nFuentes disponibles: ${selectedArticles.map(a => `${a.source}: ${a.url}`).join(' | ')}`;
  };

  const runCalendarTool = async (intent: AgentIntent, sessionId: string, traceId: string): Promise<ToolExecutionResult> => {
    if (intent.name === 'create_event') {
      const date = String(intent.entities.date || new Date().toISOString().split('T')[0]);
      const startTime = Number(intent.entities.startTime || 9 * 60);
      const duration = Number(intent.entities.duration || 60);
      const title = String(intent.entities.title || 'Nuevo evento').trim();
      const result = queueCalendarAction({
        operation: 'create',
        intent: intent.name,
        title,
        date,
        startTime,
        duration,
        categoryId: selectedCategoryId || userData.categories[0]?.id || 'work',
        sessionId,
        traceId,
      });

      return {
        success: true,
        message: result.message,
        result: { pendingConfirmation: true, operation: 'create' },
      };
    }

    if (intent.name === 'move_event') {
      const title = String(intent.entities.title || '').trim();
      const eventBlock = findCalendarEventByTitle(title);
      if (!eventBlock) {
        return { success: false, message: 'No encontre ese evento para moverlo.' };
      }

      const date = String(intent.entities.date || eventBlock.date || new Date().toISOString().split('T')[0]);
      const startTime = Number(intent.entities.startTime || eventBlock.startTime);
      const duration = Math.max(15, eventBlock.endTime - eventBlock.startTime);
      const result = queueCalendarAction({
        operation: 'move',
        intent: intent.name,
        title: summarizeCalendarEvent(eventBlock, title),
        date,
        startTime,
        duration,
        categoryId: eventBlock.categoryId,
        eventId: eventBlock.id,
        sessionId,
        traceId,
      });

      return {
        success: true,
        message: result.message,
        result: { pendingConfirmation: true, operation: 'move' },
      };
    }

    if (intent.name === 'cancel_event') {
      const title = String(intent.entities.title || '').trim();
      const eventBlock = findCalendarEventByTitle(title);
      if (!eventBlock) {
        return { success: false, message: 'No encontre ese evento para cancelarlo.' };
      }

      const result = queueCalendarAction({
        operation: 'cancel',
        intent: intent.name,
        title: summarizeCalendarEvent(eventBlock, title),
        date: eventBlock.date || new Date().toISOString().split('T')[0],
        startTime: eventBlock.startTime,
        duration: Math.max(15, eventBlock.endTime - eventBlock.startTime),
        categoryId: eventBlock.categoryId,
        eventId: eventBlock.id,
        sessionId,
        traceId,
      });

      return {
        success: true,
        message: result.message,
        result: { pendingConfirmation: true, operation: 'cancel' },
      };
    }

    const action = recordAgentAction({
      tool: 'calendar.list_today',
      status: 'started',
    });

    const today = new Date().toISOString().split('T')[0];
    const useGoogleCalendar = userData.settings.calendarProvider === 'google' && userData.calendarConnection?.connected;
    let events = (userData.timeBlocks || [])
      .filter(block => block.date === today)
      .sort((a, b) => a.startTime - b.startTime);

    if (useGoogleCalendar) {
      try {
        const externalEvents = await listGoogleCalendarEvents(
          `${today}T00:00:00`,
          `${today}T23:59:59`
        );
        events = externalEvents.map(event => {
          const start = new Date(event.start);
          const end = new Date(event.end);
          return {
            id: event.id,
            categoryId: selectedCategoryId || userData.categories[0]?.id || 'work',
            dayOfWeek: start.getDay(),
            startTime: start.getHours() * 60 + start.getMinutes(),
            endTime: end.getHours() * 60 + end.getMinutes(),
            label: event.summary,
            isBusy: true,
            date: today,
          } satisfies TimeBlock;
        });
      } catch (error) {
        console.error('Google Calendar list_today fallback to local', error);
      }
    }

    const summary = events.length
      ? events.map(block => `${minutesToClock(block.startTime)} ${block.label || 'Evento'}`).join(', ')
      : 'No tienes eventos para hoy.';

    setUserData(prev => ({
      ...prev,
      agentActions: (prev.agentActions || []).map(a =>
        a.id === action.id
          ? { ...a, status: 'completed', completedAt: new Date(), result: { count: events.length } }
          : a
      ),
    }));

    return { success: true, message: summary, result: { count: events.length, provider: useGoogleCalendar ? 'google' : 'local' } };
  };

  const runMusicTool = async (intent: AgentIntent, transcript: string, sessionId: string, traceId: string): Promise<ToolExecutionResult> => {
    const action = recordAgentAction({
      tool: `music.${intent.name}`,
      status: 'started',
      args: intent.entities,
    });

    const musicProvider = userData.settings.musicProvider || 'local';
    const currentMusic = getMusicState();
    const resolvedEntities = resolveMusicEntities(transcript, intent);
    const spotifySession = loadSpotifySession();
    const spotifyEnabled = musicProvider === 'spotify' && Boolean(spotifySession);
    const fallbackMode = spotifyEnabled ? 'spotify' : musicProvider === 'spotify' ? 'fallback-local' : 'local';

    let responseMessage = '';
    let completedResult: Record<string, unknown> = { ok: true };
    let rememberedTrack: MusicTrack | null = null;

    if (intent.name === 'set_volume') {
      const volume = Math.max(0, Math.min(100, Math.round(resolvedEntities.volume)));
      if (spotifyEnabled) {
        try {
          await setSpotifyVolume(volume);
        } catch (error) {
          console.error('Spotify volume failed, using local fallback', error);
        }
      }
      setMusicState({
        ...currentMusic,
        provider: musicProvider,
        playbackMode: fallbackMode,
        volume,
        updatedAt: new Date(),
      });
      responseMessage = spotifyEnabled
        ? `Volumen ajustado a ${volume}% en Spotify.`
        : musicProvider === 'spotify'
        ? `Volumen ajustado a ${volume}%. No tengo Spotify conectado, pero mantengo el control local.`
        : `Volumen ajustado a ${volume}%.`;
      completedResult = { ok: true, volume };
    } else if (intent.name === 'pause') {
      if (!currentMusic.currentTrack && !currentMusic.isPlaying) {
        responseMessage = 'No hay reproduccion activa para pausar.';
        completedResult = { ok: false, reason: 'nothing-playing' };
      } else {
        if (spotifyEnabled) {
          try {
            await pauseSpotifyPlayback();
          } catch (error) {
            console.error('Spotify pause failed, using local fallback', error);
          }
        }
        setMusicState({
          ...currentMusic,
          provider: musicProvider,
          playbackMode: fallbackMode,
          isPlaying: false,
          updatedAt: new Date(),
        });
        responseMessage = spotifyEnabled ? 'Pausa activada en Spotify.' : 'Pausa activada.';
      }
    } else if (intent.name === 'next_track') {
      if (spotifyEnabled) {
        try {
          await nextSpotifyTrack();
          const playback = await getSpotifyPlaybackState();
          const nextTitle = playback?.item?.name || 'la siguiente pista';
          const nextArtist = playback?.item?.artists?.map(artist => artist.name).join(', ') || 'Spotify';
          setMusicState({
            provider: musicProvider,
            playbackMode: 'spotify',
            isPlaying: Boolean(playback?.is_playing ?? true),
            volume: playback?.device?.volume_percent ?? currentMusic.volume,
            currentTrack: createDefaultMusicTrack(nextTitle, nextArtist, 'spotify'),
            queue: currentMusic.queue,
            deviceName: playback?.device?.name || currentMusic.deviceName || null,
            updatedAt: new Date(),
          });
          responseMessage = `Siguiente pista en Spotify: ${nextTitle}.`;
          completedResult = { ok: true, track: nextTitle, artist: nextArtist };
        } catch (error) {
          console.error('Spotify next failed, using local fallback', error);
        }
      }

      if (!spotifyEnabled || !responseMessage) {
        const queue = currentMusic.queue.length > 1 ? currentMusic.queue : buildLocalQueue(currentMusic.currentTrack || createTrackFromIntent(intent, transcript));
        const [nextTrack, ...restQueue] = queue;
        if (!nextTrack) {
          responseMessage = 'No encontre una siguiente pista para reproducir.';
          completedResult = { ok: false, reason: 'empty-queue' };
        } else {
          setMusicState({
            provider: musicProvider,
            playbackMode: fallbackMode,
            isPlaying: true,
            volume: currentMusic.volume,
            currentTrack: nextTrack,
            queue: restQueue.length > 0 ? restQueue : buildLocalQueue(nextTrack).slice(1),
            deviceName: currentMusic.deviceName || null,
            updatedAt: new Date(),
          });
          responseMessage = musicProvider === 'spotify'
            ? `Siguiente pista local en cola: ${nextTrack.title}. No tengo Spotify conectado, asi que uso el reproductor local.`
            : `Siguiente pista: ${nextTrack.title}.`;
          completedResult = { ok: true, track: nextTrack.title };
        }
      }
    } else {
      if (spotifyEnabled) {
        try {
          const results = await searchSpotifyTracks(resolvedEntities.query);
          const firstTrack = results[0];
          if (firstTrack?.uri) {
            await playSpotifyUri(firstTrack.uri);
            const artistName = firstTrack.artists.map(artist => artist.name).join(', ');
            const playback = await getSpotifyPlaybackState();
            setMusicState({
              provider: musicProvider,
              playbackMode: 'spotify',
              isPlaying: true,
              volume: playback?.device?.volume_percent ?? currentMusic.volume,
              currentTrack: createDefaultMusicTrack(firstTrack.name, artistName, 'spotify'),
              queue: currentMusic.queue,
              deviceName: playback?.device?.name || null,
              updatedAt: new Date(),
            });
            responseMessage = `Reproduciendo ${firstTrack.name} de ${artistName} en Spotify.`;
            completedResult = { ok: true, track: firstTrack.name, artist: artistName };
          }
        } catch (error) {
          console.error('Spotify play failed, using local fallback', error);
        }
      }

      if (!completedResult.ok || !spotifyEnabled || !responseMessage) {
        const requestedTrack = createTrackFromIntent(intent, transcript);
        rememberedTrack = requestedTrack;
        const queue = buildLocalQueue(requestedTrack);
        setMusicState({
          provider: musicProvider,
          playbackMode: fallbackMode,
          isPlaying: true,
          volume: currentMusic.volume,
          currentTrack: requestedTrack,
          queue: queue.slice(1),
          deviceName: currentMusic.deviceName || null,
          updatedAt: new Date(),
        });

        responseMessage = musicProvider === 'spotify'
          ? `Spotify no esta conectado, pero reproduzco localmente ${requestedTrack.title} de ${requestedTrack.artist}.`
          : `Reproduciendo ${requestedTrack.title} de ${requestedTrack.artist}.`;
        completedResult = { ok: true, track: requestedTrack.title, artist: requestedTrack.artist };
      }

      createMemoryFact({
        kind: 'preference',
        content: rememberedTrack
          ? `${rememberedTrack.artist} - ${rememberedTrack.title}`
          : `${String(completedResult.artist || 'Spotify')} - ${String(completedResult.track || transcript)}`,
        confidence: 0.72,
        tags: ['voice', 'music', intent.name],
      });
    }

    setUserData(prev => ({
      ...prev,
      agentActions: (prev.agentActions || []).map(a =>
        a.id === action.id
          ? { ...a, status: completedResult.ok ? 'completed' : 'failed', completedAt: new Date(), result: completedResult, error: completedResult.ok ? undefined : { code: 'MUSIC_ACTION_FAILED', message: String(completedResult.reason || 'Music action failed'), retryable: false } }
          : a
      ),
    }));

    dispatchAgentEvent({
      type: completedResult.ok ? 'agent.action.completed' : 'agent.action.failed',
      source: 'system',
      sessionId,
      traceId,
      payload: {
        actionId: action.id,
        tool: `music.${intent.name}`,
        result: completedResult,
      },
    });

    return {
      success: Boolean(completedResult.ok),
      message: responseMessage,
      result: completedResult,
    };
  };

  const runNewsTool = async (intent: AgentIntent): Promise<ToolExecutionResult> => {
    const action = recordAgentAction({
      tool: `news.${intent.name}`,
      status: 'started',
      args: { mode: intent.entities.mode || 'quick', topic: intent.entities.topic },
    });

    const currentNews = getNewsState();
    if (currentNews.articles.length === 0 || !currentNews.lastFetchedAt) {
      await fetchNews();
    }

    const mode = (intent.entities.mode as 'quick' | 'full' || 'quick');
    const topic = intent.entities.topic as string | undefined;
    const briefing = generateNewsBriefing(mode, topic);

    setUserData(prev => ({
      ...prev,
      agentActions: (prev.agentActions || []).map(a =>
        a.id === action.id
          ? { ...a, status: 'completed', completedAt: new Date(), result: { mode, topic, length: briefing.length } }
          : a
      ),
    }));

    return {
      success: true,
      message: briefing,
      result: { mode, topic, length: briefing.length },
    };
  };

  const buildConnectorDefinitions = (): ConnectorDefinition[] => {
    return createDefaultConnectorDefinitions({
      runCalendarTool: (_args, context) => runCalendarTool(context.intent, context.sessionId, context.traceId),
      runMusicTool: (_args, context) => runMusicTool(context.intent, context.transcript, context.sessionId, context.traceId),
      runNewsTool: (_args, context) => runNewsTool(context.intent),
    });
  };

  const executeConnectorIntent = async (
    intent: AgentIntent,
    transcript: string,
    sessionId: string,
    traceId: string
  ): Promise<ToolExecutionResult | null> => {
    const connector = findConnectorForIntent(connectorRegistryRef.current, intent.name);
    if (!connector) {
      return null;
    }

    const tool = findToolByIntent(connector, intent.name);
    if (!tool) {
      return {
        success: false,
        message: `El conector ${connector.displayName} no publico la tool ${intent.name}.`,
      };
    }

    const permissionFailure = ensureToolPermissions(tool.permissions);
    if (permissionFailure) {
      return permissionFailure;
    }

    const result = await tool.execute(intent.entities, {
      intent,
      transcript,
      sessionId,
      traceId,
      userData,
      selectedCategoryId,
    });

    setConnectorHealth(collectConnectorHealth(connectorRegistryRef.current, userData));
    return result;
  };

  useEffect(() => {
    connectorRegistryRef.current = registerConnectorMap(buildConnectorDefinitions());
    setConnectorHealth(collectConnectorHealth(connectorRegistryRef.current, userData));
  }, [
    userData.calendarConnection,
    userData.settings.calendarProvider,
    userData.settings.calendarConnected,
    userData.settings.localFirst,
    userData.settings.musicProvider,
    userData.settings.newsProvider,
    userData.musicState?.playbackMode,
    userData.newsState?.lastFetchedAt,
  ]);

  useEffect(() => {
    const googleSession = loadGoogleCalendarSession();
    const spotifySession = loadSpotifySession();

    setUserData(prev => ({
      ...prev,
      calendarConnection: googleSession
        ? {
          provider: 'google',
          connected: true,
          email: googleSession.email || null,
          expiresAt: new Date(googleSession.expiresAt),
          lastSyncedAt: prev.calendarConnection?.lastSyncedAt || null,
        }
        : prev.calendarConnection || createDefaultCalendarConnection(prev.settings.calendarProvider || 'local'),
      speechState: prev.speechState || createDefaultSpeechState(prev.settings.sttProvider || 'browser'),
      musicState: prev.musicState
        ? {
          ...prev.musicState,
          playbackMode: prev.settings.musicProvider === 'spotify' && spotifySession ? prev.musicState.playbackMode === 'fallback-local' ? 'spotify' : prev.musicState.playbackMode : prev.musicState.playbackMode,
        }
        : createDefaultMusicState(prev.settings.musicProvider || 'local'),
    }));
  }, []);

  const findConflictingEvents = (date: string, startTime: number, endTime: number) => {
    return (userData.timeBlocks || []).filter(block => {
      if (block.date !== date) return false;
      return !(endTime <= block.startTime || startTime >= block.endTime);
    });
  };

  const suggestAlternativeSlots = (date: string, duration: number): Array<{ start: number; end: number }> => {
    const dayEvents = (userData.timeBlocks || [])
      .filter(block => block.date === date)
      .sort((a, b) => a.startTime - b.startTime);

    const suggestions: Array<{ start: number; end: number }> = [];
    const workStart = 8 * 60;
    const workEnd = 18 * 60;

    if (dayEvents.length === 0) {
      return [{ start: workStart, end: workStart + duration }];
    }

    let currentTime = workStart;
    for (const event of dayEvents) {
      if (currentTime + duration <= event.startTime) {
        suggestions.push({ start: currentTime, end: currentTime + duration });
        if (suggestions.length >= 3) break;
      }
      currentTime = Math.max(currentTime, event.endTime);
    }

    if (currentTime + duration <= workEnd && suggestions.length < 3) {
      suggestions.push({ start: currentTime, end: currentTime + duration });
    }

    return suggestions.length > 0 ? suggestions : [{ start: workStart, end: workStart + duration }];
  };

  const queueCalendarAction = ({
    operation,
    intent,
    title,
    date,
    startTime,
    duration,
    categoryId,
    eventId,
    sessionId,
    traceId,
  }: {
    operation: 'create' | 'move' | 'cancel';
    intent: Extract<AgentIntentName, 'create_event' | 'move_event' | 'cancel_event'>;
    title: string;
    date: string;
    startTime: number;
    duration: number;
    categoryId: string;
    eventId?: string;
    sessionId: string;
    traceId: string;
  }) => {
    if (pendingCalendarAction) {
      return { success: false, message: 'Ya tienes una operacion de calendario pendiente. Confirma o cancela la anterior primero.' };
    }

    const snapshot = [...(userData.timeBlocks || [])];
    const normalizedDuration = Math.max(15, duration);
    const endTime = startTime + normalizedDuration;

    const conflicts = operation === 'cancel'
      ? []
      : findConflictingEvents(date, startTime, endTime).filter(block => block.id !== eventId);

    const alternatives = operation === 'cancel'
      ? []
      : suggestAlternativeSlots(date, normalizedDuration)
        .filter(slot => slot.start !== startTime || slot.end !== endTime)
        .map(slot => ({ date, startTime: slot.start, endTime: slot.end }));

    const action = recordAgentAction({
      tool: `calendar.${operation}`,
      status: 'started',
      args: {
        title,
        date,
        startTime,
        duration: normalizedDuration,
        categoryId,
        eventId,
      },
    });

    const summary = operation === 'create'
      ? `Voy a crear ${title} el ${date} a las ${minutesToClock(startTime)}`
      : operation === 'move'
        ? `Voy a mover ${title} al ${date} a las ${minutesToClock(startTime)}`
        : `Voy a cancelar ${title}`;

    const pendingAction: PendingCalendarAction = {
      id: `cal_${generateId()}`,
      actionId: action.id,
      operation,
      intent,
      title,
      date,
      startTime,
      duration: normalizedDuration,
      categoryId,
      eventId,
      sessionId,
      traceId,
      summary,
      conflicts: conflicts.map(block => ({
        id: block.id,
        title: summarizeCalendarEvent(block, title),
        date: block.date || date,
        startTime: block.startTime,
        endTime: block.endTime,
      })),
      alternatives,
      snapshot,
    };

    setPendingCalendarAction(pendingAction);

    const conflictSummary = conflicts.length
      ? ` Conflicto detectado con ${conflicts.map(block => summarizeCalendarEvent(block, title)).join(', ')}.`
      : '';
    const alternativeSummary = alternatives.length
      ? ` Alternativas sugeridas: ${alternatives.map(slot => minutesToClock(slot.startTime)).join(', ')}.`
      : '';

    dispatchAgentEvent({
      type: 'agent.action.pending',
      source: 'system',
      sessionId,
      traceId,
      payload: {
        actionId: action.id,
        operation,
        summary,
        conflicts: pendingAction.conflicts,
        alternatives,
      },
    });

    return {
      success: false,
      message: `${summary}. Confirma para continuar.${conflictSummary}${alternativeSummary}`,
    };
  };

  const confirmPendingCalendarAction = async (alternativeIndex = 0) => {
    const pending = pendingCalendarAction;
    if (!pending) {
      return { success: false, message: 'No hay una operacion de calendario pendiente.' };
    }

    const sessionId = pending.sessionId || activeSessionRef.current || startAgentSession();
    const traceId = `trc_${generateId()}`;
    const chosenAlternative = pending.alternatives[alternativeIndex] || pending.alternatives[0] || null;
    const finalDate = pending.conflicts.length > 0 && chosenAlternative ? chosenAlternative.date : pending.date;
    const finalStartTime = pending.conflicts.length > 0 && chosenAlternative ? chosenAlternative.startTime : pending.startTime;
    const finalEndTime = pending.conflicts.length > 0 && chosenAlternative ? chosenAlternative.endTime : pending.startTime + pending.duration;

    setAgentRuntimeState('executing');

    let success = true;
    let resultMessage = '';
    let externalEventId = pending.eventId;
    const useGoogleCalendar = userData.settings.calendarProvider === 'google' && userData.calendarConnection?.connected;

    const toIsoDateTime = (date: string, minutesValue: number) => {
      const hours = Math.floor(minutesValue / 60).toString().padStart(2, '0');
      const minutes = (minutesValue % 60).toString().padStart(2, '0');
      return `${date}T${hours}:${minutes}:00`;
    };

    if (useGoogleCalendar) {
      try {
        if (pending.operation === 'create') {
          const created = await createGoogleCalendarEvent(
            pending.title,
            toIsoDateTime(finalDate, finalStartTime),
            toIsoDateTime(finalDate, finalEndTime)
          );
          externalEventId = created.id || externalEventId;
        } else if (pending.operation === 'move' && pending.eventId) {
          await updateGoogleCalendarEvent(
            pending.eventId,
            pending.title,
            toIsoDateTime(finalDate, finalStartTime),
            toIsoDateTime(finalDate, finalEndTime)
          );
        } else if (pending.operation === 'cancel' && pending.eventId) {
          await deleteGoogleCalendarEvent(pending.eventId);
        }
      } catch (error) {
        console.error('Google Calendar sync failed', error);
        resultMessage = `La accion local se aplico, pero Google Calendar no pudo sincronizarse. ${error instanceof Error ? error.message : ''}`.trim();
      }
    }

    setUserData(prev => {
      const previousSnapshot = [...(prev.timeBlocks || [])];
      const nextTimeBlocks = [...previousSnapshot];

      if (pending.operation === 'create') {
        const categoryId = pending.categoryId || selectedCategoryId || prev.categories[0]?.id || 'work';
        nextTimeBlocks.push({
          id: externalEventId || `tb_${generateId()}`,
          categoryId,
          dayOfWeek: new Date(`${finalDate}T00:00:00`).getDay(),
          startTime: finalStartTime,
          endTime: finalEndTime,
          label: pending.title,
          isBusy: true,
          date: finalDate,
        });

        resultMessage = resultMessage || (pending.conflicts.length > 0 && chosenAlternative
          ? `Evento creado en alternativa: ${pending.title} el ${finalDate} a las ${minutesToClock(finalStartTime)}.`
          : `Evento creado: ${pending.title} el ${finalDate} a las ${minutesToClock(finalStartTime)}.`);

        setLastCalendarRollback({
          summary: `${pending.title} el ${finalDate} a las ${minutesToClock(finalStartTime)}`,
          ts: new Date(),
          snapshot: previousSnapshot,
          actionId: pending.actionId,
        });
      } else if (pending.operation === 'move') {
        const eventIndex = nextTimeBlocks.findIndex(block => block.id === pending.eventId);
        if (eventIndex < 0) {
          success = false;
          resultMessage = 'No encontre el evento que querias mover.';
        } else {
          nextTimeBlocks[eventIndex] = {
            ...nextTimeBlocks[eventIndex],
            startTime: finalStartTime,
            endTime: finalEndTime,
            date: finalDate,
            dayOfWeek: new Date(`${finalDate}T00:00:00`).getDay(),
          };

          resultMessage = resultMessage || (pending.conflicts.length > 0 && chosenAlternative
            ? `Evento movido a la alternativa ${finalDate} a las ${minutesToClock(finalStartTime)}.`
            : `Evento movido a las ${minutesToClock(finalStartTime)} del ${finalDate}.`);

          setLastCalendarRollback({
            summary: `${pending.title} movido al ${finalDate} a las ${minutesToClock(finalStartTime)}`,
            ts: new Date(),
            snapshot: previousSnapshot,
            actionId: pending.actionId,
          });
        }
      } else {
        const nextBlocks = nextTimeBlocks.filter(block => block.id !== pending.eventId);
        if (nextBlocks.length === nextTimeBlocks.length) {
          success = false;
          resultMessage = 'No encontre el evento que querias cancelar.';
        } else {
          nextTimeBlocks.splice(0, nextTimeBlocks.length, ...nextBlocks);
          resultMessage = resultMessage || `Evento cancelado: ${pending.title}.`;

          setLastCalendarRollback({
            summary: `${pending.title} cancelado`,
            ts: new Date(),
            snapshot: previousSnapshot,
            actionId: pending.actionId,
          });
        }
      }

      return {
        ...prev,
        timeBlocks: success ? nextTimeBlocks : prev.timeBlocks,
        agentActions: (prev.agentActions || []).map(action =>
          action.id === pending.actionId
            ? success
              ? { ...action, status: 'completed', completedAt: new Date(), result: { ok: true, date: finalDate, startTime: finalStartTime, endTime: finalEndTime } }
              : { ...action, status: 'failed', completedAt: new Date(), error: { code: 'CALENDAR_CONFIRM_FAILED', message: resultMessage, retryable: false } }
            : action
        ),
      };
    });

    setPendingCalendarAction(null);

    if (!success) {
      setAgentRuntimeState('speaking');
      dispatchAgentEvent({
        type: 'agent.response.ready',
        source: 'system',
        sessionId,
        traceId,
        payload: { text: resultMessage },
      });
      setAgentRuntimeState('idle');
      return { success: false, message: resultMessage };
    }

    createMemoryFact({
      kind: 'schedule',
      content: pending.operation === 'cancel'
        ? `${pending.title} cancelado`
        : `${pending.title} el ${finalDate} a las ${minutesToClock(finalStartTime)}`,
      confidence: 0.84,
      tags: ['voice', 'calendar', pending.operation],
    });

    setAgentRuntimeState('speaking');
    dispatchAgentEvent({
      type: 'agent.response.ready',
      source: 'system',
      sessionId,
      traceId,
      payload: { text: resultMessage },
    });
    setAgentRuntimeState('idle');

    return { success: true, message: resultMessage };
  };

  const cancelPendingCalendarAction = () => {
    const pending = pendingCalendarAction;
    if (!pending) return;

    setUserData(prev => ({
      ...prev,
      agentActions: (prev.agentActions || []).map(action =>
        action.id === pending.actionId
          ? { ...action, status: 'failed', completedAt: new Date(), error: { code: 'USER_CANCELLED', message: 'La accion fue cancelada por el usuario', retryable: false } }
          : action
      ),
    }));

    setPendingCalendarAction(null);
    setAgentRuntimeState('idle');
  };

  const undoLastCalendarAction = () => {
    if (!lastCalendarRollback) return;

    const sessionId = activeSessionRef.current || startAgentSession();
    const traceId = `trc_${generateId()}`;
    const rollbackAction = recordAgentAction({
      tool: 'calendar.rollback',
      status: 'started',
      args: { actionId: lastCalendarRollback.actionId, summary: lastCalendarRollback.summary },
    });

    setUserData(prev => ({
      ...prev,
      timeBlocks: [...lastCalendarRollback.snapshot],
      agentActions: (prev.agentActions || []).map(action =>
        action.id === rollbackAction.id
          ? { ...action, status: 'completed', completedAt: new Date(), result: { ok: true } }
          : action
      ),
    }));

    dispatchAgentEvent({
      type: 'agent.response.ready',
      source: 'system',
      sessionId,
      traceId,
      payload: { text: `Rollback aplicado: ${lastCalendarRollback.summary}.` },
    });

    setLastCalendarRollback(null);
    setAgentRuntimeState('idle');
  };

  const processVoiceCommand: TodoContextType['processVoiceCommand'] = async (transcript: string, language = 'es', confidence = 0.9) => {
    const sessionId = activeSessionRef.current || startAgentSession();
    const traceId = `trc_${generateId()}`;
    const normalizedTranscript = transcript.toLowerCase().trim();
    updateSpeechState({ transcript, provider: userData.settings.sttProvider || 'browser', error: null });

    setAgentRuntimeState('listening');
    dispatchAgentEvent({
      type: 'agent.input.received',
      source: 'mic',
      sessionId,
      traceId,
      payload: { transcript, language, confidence },
    });

    setAgentRuntimeState('thinking');

    if (pendingCalendarAction && /(confirmar|confirma|aceptar|adelante|si|sí|ok)/i.test(normalizedTranscript)) {
      const confirmation = await confirmPendingCalendarAction();
      return { intent: pendingCalendarAction.intent, ...confirmation };
    }

    if (pendingCalendarAction && /(cancelar|cancela|descartar|anular|no)/i.test(normalizedTranscript)) {
      cancelPendingCalendarAction();
      dispatchAgentEvent({
        type: 'agent.response.ready',
        source: 'system',
        sessionId,
        traceId,
        payload: { text: 'Operacion de calendario cancelada.' },
      });
      setAgentRuntimeState('idle');
      return { intent: 'unknown' as AgentIntentName, success: true, message: 'Operacion de calendario cancelada' };
    }

    const relevantFacts = findRelevantMemoryFacts(userData.memoryFacts || [], transcript);
    if (/(que recuerdas|que sabes|recuerdas algo|mi contexto|mi memoria)/i.test(normalizedTranscript)) {
      const memoryResponse = relevantFacts.length > 0
        ? `Recuerdo esto: ${buildMemoryRecap(relevantFacts)}`
        : 'No encontre memoria relevante para esa consulta.';

      dispatchAgentEvent({
        type: 'agent.response.ready',
        source: 'system',
        sessionId,
        traceId,
        payload: { text: memoryResponse },
      });
      setAgentRuntimeState('idle');
      return { intent: 'unknown', success: relevantFacts.length > 0, message: memoryResponse };
    }

    const intent = parseIntent(transcript);
    dispatchAgentEvent({
      type: 'agent.intent.detected',
      source: 'system',
      sessionId,
      traceId,
      payload: { ...intent },
    });

    if (intent.name === 'create_note') {
      setAgentRuntimeState('executing');
      const action = recordAgentAction({
        tool: 'notes.create',
        status: 'started',
        args: { content: intent.entities.content },
      });

      const currentGlobal = userData.notes?.global || '';
      const content = String(intent.entities.content || transcript).trim();
      const memoryPrefix = relevantFacts.length > 0 ? `\nContexto relacionado: ${buildMemoryRecap(relevantFacts)}` : '';
      const nextLine = `- ${content}`;
      updateUserNotes('global', currentGlobal ? `${currentGlobal}\n${nextLine}${memoryPrefix}` : `${nextLine}${memoryPrefix}`);

      setUserData(prev => ({
        ...prev,
        agentActions: (prev.agentActions || []).map(a =>
          a.id === action.id
            ? { ...a, status: 'completed', completedAt: new Date(), result: { ok: true } }
            : a
        ),
      }));

      createMemoryFact({
        kind: 'task',
        content,
        confidence: 0.78,
        tags: ['voice', 'note'],
      });

      setAgentRuntimeState('speaking');
      dispatchAgentEvent({
        type: 'agent.response.ready',
        source: 'system',
        sessionId,
        traceId,
        payload: { text: 'Listo, guarde la nota.' },
      });
      setAgentRuntimeState('idle');

      return { intent: intent.name, success: true, message: 'Nota creada correctamente' };
    }

    if (intent.name === 'create_reminder') {
      setAgentRuntimeState('executing');
      const action = recordAgentAction({
        tool: 'reminder.create',
        status: 'started',
        args: { title: intent.entities.title },
      });

      const title = String(intent.entities.title || 'Nuevo recordatorio').trim();
      addTask(title, undefined, 'Creado por comando de voz');

      setUserData(prev => ({
        ...prev,
        agentActions: (prev.agentActions || []).map(a =>
          a.id === action.id
            ? { ...a, status: 'completed', completedAt: new Date(), result: { ok: true } }
            : a
        ),
      }));

      createMemoryFact({
        kind: 'task',
        content: title,
        confidence: 0.8,
        tags: ['voice', 'reminder'],
      });

      setAgentRuntimeState('speaking');
      dispatchAgentEvent({
        type: 'agent.response.ready',
        source: 'system',
        sessionId,
        traceId,
        payload: { text: 'Listo, cree el recordatorio.' },
      });
      setAgentRuntimeState('idle');

      return { intent: intent.name, success: true, message: 'Recordatorio creado correctamente' };
    }

    setAgentRuntimeState('executing');
    const connectorResult = await executeConnectorIntent(intent, transcript, sessionId, traceId);
    if (connectorResult) {
      setAgentRuntimeState('speaking');
      dispatchAgentEvent({
        type: 'agent.response.ready',
        source: 'system',
        sessionId,
        traceId,
        payload: { text: connectorResult.message, result: connectorResult.result || {} },
      });
      setAgentRuntimeState('idle');

      return {
        intent: intent.name,
        success: connectorResult.success,
        message: connectorResult.message,
      };
    }

    dispatchAgentEvent({
      type: 'agent.response.ready',
      source: 'system',
      sessionId,
      traceId,
      payload: { text: 'No entendi la instruccion. Prueba con crear nota, recordatorio o evento de calendario.' },
    });
    setAgentRuntimeState('idle');
    return { intent: intent.name, success: false, message: 'Intencion no soportada en este release' };
  };

  // Initialize pomodoro timer with persisted state
  const [pomodoroTimer, setPomodoroTimer] = useState(() => {
    const savedState = loadPomodoroState();
    if (savedState) {
      const safeTotalPausedTime = sanitizePausedSeconds(savedState.totalPausedTime);
      const restoredTimeLeft = savedState.isRunning && savedState.currentSession && savedState.startedAt
        ? computeTimeLeftSeconds({
          startedAt: savedState.startedAt,
          durationMinutes: savedState.currentSession.duration,
          totalPausedSeconds: safeTotalPausedTime,
          isRunning: savedState.isRunning,
          pausedAt: savedState.pausedAt ?? null,
        })
        : savedState.timeLeft;

      return {
        isRunning: savedState.isRunning,
        timeLeft: restoredTimeLeft,
        currentSession: savedState.currentSession,
        sessionType: savedState.sessionType,
        justCompleted: savedState.justCompleted,
        pausedAt: savedState.pausedAt ? new Date(savedState.pausedAt) : null,
        totalPausedTime: safeTotalPausedTime,
        overtimeAutoPaused: savedState.overtimeAutoPaused
          ? {
            sessionType: savedState.overtimeAutoPaused.sessionType,
            triggeredAt: new Date(savedState.overtimeAutoPaused.triggeredAt),
            overtimeSeconds: savedState.overtimeAutoPaused.overtimeSeconds,
          }
          : null,
      };
    }
    return {
      isRunning: false,
      timeLeft: 0,
      currentSession: null as PomodoroSession | null,
      sessionType: 'work' as 'work' | 'shortBreak' | 'longBreak',
      justCompleted: false,
      pausedAt: null as Date | null,
      totalPausedTime: 0,
      overtimeAutoPaused: null,
    };
  });

  // Helper function to get current task from userData
  const getCurrentTask = (): Task | null => {
    return currentTaskId ? userData.tasks.find(t => t.id === currentTaskId) || null : null;
  };

  // Restore current task ID from saved pomodoro state after userData is loaded
  useEffect(() => {
    const savedState = loadPomodoroState();
    if (savedState?.currentTaskId && !currentTaskId) {
      const task = userData.tasks.find(t => t.id === savedState.currentTaskId);
      if (task) {
        setCurrentTaskId(savedState.currentTaskId);
      }
    }
  }, [userData, currentTaskId]);

  // Listen for storage events to sync state across tabs
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'tabbie_pomodoro_state' && e.newValue) {
        try {
          const savedState = JSON.parse(e.newValue);
          // Only update if state is significantly different to avoid conflicts/loops
          // e.g. if running state changed, or time drifted by > 2 seconds
          setPomodoroTimer(prev => {
            const timeDiff = Math.abs(prev.timeLeft - savedState.timeLeft);
            const shouldUpdate =
              prev.isRunning !== savedState.isRunning ||
              prev.sessionType !== savedState.sessionType ||
              timeDiff > 2 ||
              prev.currentSession?.id !== savedState.currentSession?.id;

            if (shouldUpdate) {
              // Reconstruct the state
              const safeTotalPausedTime = typeof savedState.totalPausedTime === 'number'
                ? savedState.totalPausedTime
                : 0;

              return {
                isRunning: savedState.isRunning,
                timeLeft: savedState.timeLeft,
                currentSession: savedState.currentSession ? {
                  ...savedState.currentSession,
                  started: new Date(savedState.currentSession.started),
                  ended: savedState.currentSession.ended ? new Date(savedState.currentSession.ended) : undefined,
                } : null,
                sessionType: savedState.sessionType,
                justCompleted: savedState.justCompleted,
                pausedAt: savedState.pausedAt ? new Date(savedState.pausedAt) : null,
                totalPausedTime: safeTotalPausedTime,
                overtimeAutoPaused: savedState.overtimeAutoPaused
                  ? {
                    sessionType: savedState.overtimeAutoPaused.sessionType,
                    triggeredAt: new Date(savedState.overtimeAutoPaused.triggeredAt),
                    overtimeSeconds: savedState.overtimeAutoPaused.overtimeSeconds,
                  }
                  : null,
              };
            }
            return prev;
          });
        } catch (err) {
          console.error('Failed to parse synced pomodoro state', err);
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Debounced save to localStorage to prevent race conditions
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      saveUserData(userData);
    }, 100); // 100ms debounce

    return () => clearTimeout(timeoutId);
  }, [userData]);

  // Save pomodoro state whenever it changes
  useEffect(() => {
    if (isStoppingRef.current) return;

    const pomodoroState: PomodoroState = {
      isRunning: pomodoroTimer.isRunning,
      timeLeft: pomodoroTimer.timeLeft,
      currentSession: pomodoroTimer.currentSession,
      sessionType: pomodoroTimer.sessionType,
      justCompleted: pomodoroTimer.justCompleted,
      currentTaskId: currentTaskId,
      startedAt: pomodoroTimer.currentSession
        ? pomodoroTimer.currentSession.started.getTime()
        : null,
      pausedAt: pomodoroTimer.pausedAt ? pomodoroTimer.pausedAt.getTime() : null,
      totalPausedTime: sanitizePausedSeconds(pomodoroTimer.totalPausedTime),
      overtimeAutoPaused: pomodoroTimer.overtimeAutoPaused ? {
        ...pomodoroTimer.overtimeAutoPaused,
        triggeredAt: pomodoroTimer.overtimeAutoPaused.triggeredAt.getTime()
      } : null,
    };

    // Only save if there's an active session or if we're clearing the state
    if (pomodoroTimer.currentSession || pomodoroTimer.justCompleted) {
      savePomodoroState(pomodoroState);
    } else {
      clearPomodoroState();
    }
  }, [pomodoroTimer, currentTaskId]);

  // Update browser tab title during pomodoro sessions
  useEffect(() => {
    const currentTask = getCurrentTask();
    if (pomodoroTimer.currentSession && currentTask) {
      // Use the same time formatting logic as PomodoroPage for consistency
      const absSeconds = Math.abs(pomodoroTimer.timeLeft);
      const minutes = Math.floor(absSeconds / 60);
      const seconds = absSeconds % 60;
      const timeStr = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
      const formattedTime = pomodoroTimer.timeLeft < 0 ? `+${timeStr}` : timeStr;

      const emoji = pomodoroTimer.sessionType === 'work' ? '🍅' : '☕';
      const sessionName = pomodoroTimer.sessionType === 'work' ? 'Focus' : 'Break';

      document.title = `${emoji} ${formattedTime} - ${sessionName} | ${currentTask.title} | Tabbie`;
    } else {
      document.title = 'Tabbie Dashboard';
    }

    // Cleanup on unmount
    return () => {
      document.title = 'Tabbie Dashboard';
    };
  }, [pomodoroTimer.timeLeft, pomodoroTimer.sessionType, currentTaskId, pomodoroTimer.currentSession]);

  // Play notification sound - generic function for specific sound files
  const playNotificationSound = (soundFile: string = '/sound.mp3') => {
    // Check if sounds are enabled in settings
    if (userData.settings.pomodoroSound === false) {
      console.log('🔇 Sounds are disabled in settings');
      return;
    }

    try {
      console.log(`🔊 Attempting to play notification sound: ${soundFile}`);

      // Create audio context to ensure sound plays even when tab is not focused
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();

      // Load and decode the audio file
      fetch(soundFile)
        .then(response => response.arrayBuffer())
        .then(arrayBuffer => audioContext.decodeAudioData(arrayBuffer))
        .then(audioBuffer => {
          const source = audioContext.createBufferSource();
          const gainNode = audioContext.createGain();

          source.buffer = audioBuffer;
          source.connect(gainNode);
          gainNode.connect(audioContext.destination);

          gainNode.gain.setValueAtTime(0.7, audioContext.currentTime);

          source.start(audioContext.currentTime);
          console.log(`🔊 Sound played successfully: ${soundFile}`);
        })
        .catch(error => {
          console.log(`🔊 Could not load audio file ${soundFile}:`, error);
          // Fallback: try to play a simple beep
          console.log('🔊 Trying fallback beep sound...');
          try {
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);

            oscillator.frequency.value = 800;
            oscillator.type = 'sine';

            gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);

            oscillator.start(audioContext.currentTime);
            oscillator.stop(audioContext.currentTime + 0.5);
            console.log('🔊 Fallback beep played');
          } catch (fallbackError) {
            console.log('🔊 Fallback beep also failed:', fallbackError);
          }
        });
    } catch (error) {
      console.log('🔊 Could not play notification sound:', error);
    }
  };

  // Specific sound functions for different events
  const playPomodoroCompleteSound = () => playNotificationSound('/pomodoro_complete.mp3');
  const playBreakCompleteSound = () => playNotificationSound('/break_complete.mp3');
  const playTaskCompleteSound = () => playNotificationSound('/task_complete.wa.mp3');
  const playOvertimeReminderSound = () => playNotificationSound('/overtime_reminder.mp3');
  const playBreakOvertimeReminderSound = () => playNotificationSound('/break_complete_reminder.mp3');

  // Show browser notification
  const showNotification = (title: string, body: string, icon?: string) => {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: icon || '/favicon.ico',
        tag: 'pomodoro-notification'
      });
    } else if ('Notification' in window && Notification.permission !== 'denied') {
      Notification.requestPermission().then(permission => {
        if (permission === 'granted') {
          new Notification(title, {
            body,
            icon: icon || '/favicon.ico',
            tag: 'pomodoro-notification'
          });
        }
      });
    }
  };

  // Pomodoro timer countdown effect
  useEffect(() => {
    let interval: NodeJS.Timeout;
    let lastOvertimeNotification = 0; // Track last overtime notification time

    if (pomodoroTimer.isRunning && pomodoroTimer.currentSession) {
      interval = setInterval(() => {
        const now = Date.now();
        const safeTotalPausedTime = sanitizePausedSeconds(pomodoroTimer.totalPausedTime);
        const actualTimeLeft = computeTimeLeftSeconds({
          startedAt: pomodoroTimer.currentSession!.started,
          durationMinutes: pomodoroTimer.currentSession!.duration,
          totalPausedSeconds: safeTotalPausedTime,
          isRunning: true,
          now,
        });
        const safeActualTimeLeft = Number.isFinite(actualTimeLeft) ? actualTimeLeft : pomodoroTimer.timeLeft;

        setPomodoroTimer(prev => {
          // Safety check: If the timer is already stopped in the state, don't process this tick
          // This prevents race conditions where an interval fires after stopPomodoro() but before cleanup
          if (!prev.isRunning) return prev;

          const currentTask = getCurrentTask();

          if (safeActualTimeLeft <= 0 && prev.timeLeft > 0) {
            if (prev.sessionType === 'shortBreak') {
              playBreakCompleteSound();
              showNotification(
                '☕ Break Complete!',
                'Break time is over. Ready to get back to work?'
              );
            } else if (prev.sessionType === 'work') {
              playPomodoroCompleteSound();
              showNotification(
                '🍅 Pomodoro Complete!',
                `Great job! You completed a focus session${currentTask ? ` on "${currentTask.title}"` : ''}. You can continue working or take a break!`
              );
            }
          }

          const overtimeSeconds = Math.abs(safeActualTimeLeft);
          const hasExceededOvertimeThreshold = safeActualTimeLeft <= -900; // 15 minutes in seconds
          const isAlreadyAutoPaused = prev.overtimeAutoPaused !== null;
          const shouldAutoPause = hasExceededOvertimeThreshold && !isAlreadyAutoPaused;
          const shouldNotifyOvertime = safeActualTimeLeft < 0;
          const overtimeMinutes = Math.floor(overtimeSeconds / 60);
          const timeSinceLastNotification = now - lastOvertimeNotification;
          const isNotificationIntervalReached = overtimeMinutes > 0 && overtimeMinutes % 5 === 0 && timeSinceLastNotification > 4 * 60 * 1000;
          const isWorkSession = prev.sessionType === 'work';
          const isBreakSession = prev.sessionType === 'shortBreak';

          if (shouldAutoPause) {
            if (isWorkSession) {
              playOvertimeReminderSound();
            } else if (isBreakSession) {
              playBreakOvertimeReminderSound();
            }
            showNotification(
              isWorkSession ? '⏰ Focus Session Paused' : '⏰ Break Paused',
              `You have been ${isWorkSession ? 'working' : 'on break'} ${overtimeMinutes} minutes overtime. Are you still there?`
            );

            return {
              ...prev,
              isRunning: false,
              pausedAt: new Date(now),
              timeLeft: safeActualTimeLeft,
              overtimeAutoPaused: {
                sessionType: prev.sessionType,
                triggeredAt: new Date(now),
                overtimeSeconds,
              },
            };
          }

          if (shouldNotifyOvertime && isNotificationIntervalReached && !shouldAutoPause) {
            if (isWorkSession) {
              playOvertimeReminderSound();
              showNotification(
                '⏰ Still Working!',
                `You've been working for ${overtimeMinutes} minutes overtime. Consider taking a break!`
              );
            } else if (isBreakSession) {
              playBreakOvertimeReminderSound();
              showNotification(
                '⏰ Break Overdue!',
                `You've been on break for ${overtimeMinutes} minutes longer than planned. Ready to get back to work?`
              );
            }
            lastOvertimeNotification = now;
          }

          return {
            ...prev,
            timeLeft: safeActualTimeLeft,
            totalPausedTime: safeTotalPausedTime,
            overtimeAutoPaused: shouldNotifyOvertime ? prev.overtimeAutoPaused : null,
          };
        });
      }, 1000);
    }

    return () => clearInterval(interval);
  }, [pomodoroTimer.isRunning, pomodoroTimer.currentSession, pomodoroTimer.totalPausedTime, currentTaskId]);

  // Handle session recovery on page load
  useEffect(() => {
    const savedState = loadPomodoroState();
    if (savedState && savedState.currentSession) {
      // Check if the associated task is completed - if so, don't restore the session
      const associatedTask = userData.tasks.find(task => task.id === savedState.currentSession!.taskId);
      if (associatedTask && associatedTask.completed) {
        // Task is completed, don't restore the session
        console.log('Not restoring pomodoro session - associated task is completed:', associatedTask.title);
        clearPomodoroState();
        setPomodoroTimer(createSafePomodoroState());
        setCurrentTaskId(null);
        return;
      }

      // Recalculate time left based on actual elapsed time, accounting for paused time
      const safeTotalPausedTime = sanitizePausedSeconds(savedState.totalPausedTime);
      const actualTimeLeft = computeTimeLeftSeconds({
        startedAt: savedState.currentSession.started,
        durationMinutes: savedState.currentSession.duration,
        totalPausedSeconds: safeTotalPausedTime,
        isRunning: savedState.isRunning,
        pausedAt: savedState.pausedAt ?? null,
      });

      // Check if session is overdue
      if (actualTimeLeft < 0) {
        if (savedState.sessionType === 'work') {
          showNotification(
            '⏰ Session Overdue!',
            `Your pomodoro session has been running longer than planned. Consider taking a break!`
          );
        }
      }

      // Check if session has been running for too long (more than 2x the intended duration)
      const maxAllowedTime = savedState.currentSession.duration * 120; // twice duration in seconds
      if (actualTimeLeft < -maxAllowedTime) {
        // Session has been running for too long, auto-stop it
        showNotification(
          '⏰ Session Auto-Stopped',
          'Your pomodoro session was running for too long and has been automatically stopped.'
        );
        clearPomodoroState();
        setPomodoroTimer(createSafePomodoroState());
        setCurrentTaskId(null);
      } else {
        // Restore session with correct time and safe pause tracking
        setPomodoroTimer(createSafePomodoroState({
          isRunning: savedState.isRunning,
          timeLeft: savedState.isRunning ? actualTimeLeft : savedState.timeLeft,
          currentSession: savedState.currentSession,
          sessionType: savedState.sessionType,
          justCompleted: false,
          pausedAt: savedState.pausedAt ? new Date(savedState.pausedAt) : null,
          totalPausedTime: safeTotalPausedTime,
        }));

        // Also restore the current task ID
        if (savedState.currentTaskId) {
          setCurrentTaskId(savedState.currentTaskId);
        }
      }
    }
  }, [userData.tasks]);

  // Handle page visibility changes to pause/resume timer
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (pomodoroTimer.currentSession) {
        if (document.hidden) {
          // Page is hidden, but timer should continue running
          // Don't pause the timer, just let it continue
        } else {
          // Page is visible again, recalculate time for accuracy
          const safeTotalPausedTime = sanitizePausedSeconds(pomodoroTimer.totalPausedTime);
          const actualTimeLeft = computeTimeLeftSeconds({
            startedAt: pomodoroTimer.currentSession.started,
            durationMinutes: pomodoroTimer.currentSession.duration,
            totalPausedSeconds: safeTotalPausedTime,
            isRunning: pomodoroTimer.isRunning,
            pausedAt: pomodoroTimer.pausedAt,
          });

          // Only update if there's a significant difference to prevent unnecessary re-renders
          if (Math.abs(actualTimeLeft - pomodoroTimer.timeLeft) > 1) {
            setPomodoroTimer(prev => ({
              ...prev,
              timeLeft: actualTimeLeft,
            }));
          }
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [pomodoroTimer.isRunning, pomodoroTimer.currentSession, pomodoroTimer.timeLeft]);

  // Handle cross-tab synchronization
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'pomodoro_state') {
        const newState = loadPomodoroState();
        if (!newState) {
          // State was cleared in another tab
          setPomodoroTimer(createSafePomodoroState());
          setCurrentTaskId(null);
        } else {
          // State was updated in another tab
          // Only update if we are not currently running or if the new state is significantly different
          // to avoid jitter or overwriting local transient state
          setPomodoroTimer(prev => {
            // If we are running and the other tab says we are stopped, stop.
            if (prev.isRunning && !newState.isRunning) {
              return createSafePomodoroState(newState);
            }
            // If we are stopped and the other tab says we are running, start (sync).
            if (!prev.isRunning && newState.isRunning) {
              // Recalculate time left to be precise
              const safeTotalPausedTime = sanitizePausedSeconds(newState.totalPausedTime);
              const actualTimeLeft = computeTimeLeftSeconds({
                startedAt: newState.currentSession!.started,
                durationMinutes: newState.currentSession!.duration,
                totalPausedSeconds: safeTotalPausedTime,
                isRunning: newState.isRunning,
                pausedAt: newState.pausedAt ? new Date(newState.pausedAt) : null,
              });

              return {
                ...newState,
                timeLeft: actualTimeLeft,
                currentSession: newState.currentSession,
                pausedAt: newState.pausedAt ? new Date(newState.pausedAt) : null,
                overtimeAutoPaused: newState.overtimeAutoPaused ? {
                  ...newState.overtimeAutoPaused,
                  triggeredAt: new Date(newState.overtimeAutoPaused.triggeredAt)
                } : null
              };
            }
            return prev;
          });

          if (newState.currentTaskId) {
            setCurrentTaskId(newState.currentTaskId);
          }
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Handle window focus to sync timer state
  useEffect(() => {
    const handleFocus = () => {
      if (pomodoroTimer.currentSession) {
        const safeTotalPausedTime = sanitizePausedSeconds(pomodoroTimer.totalPausedTime);
        const actualTimeLeft = computeTimeLeftSeconds({
          startedAt: pomodoroTimer.currentSession.started,
          durationMinutes: pomodoroTimer.currentSession.duration,
          totalPausedSeconds: safeTotalPausedTime,
          isRunning: pomodoroTimer.isRunning,
          pausedAt: pomodoroTimer.pausedAt,
        });

        // Only update if there's a significant difference to prevent unnecessary re-renders
        if (Math.abs(actualTimeLeft - pomodoroTimer.timeLeft) > 1) {
          setPomodoroTimer(prev => ({
            ...prev,
            timeLeft: actualTimeLeft,
          }));
        }
      }
    };

    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [pomodoroTimer.currentSession, pomodoroTimer.isRunning, pomodoroTimer.timeLeft]);

  // Handle page unload to save state
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (pomodoroTimer.currentSession && !isStoppingRef.current) {
        // Force save the current state
        const safeTotalPausedTime = sanitizePausedSeconds(pomodoroTimer.totalPausedTime);

        const pomodoroState: PomodoroState = {
          isRunning: pomodoroTimer.isRunning,
          timeLeft: pomodoroTimer.timeLeft,
          currentSession: pomodoroTimer.currentSession,
          sessionType: pomodoroTimer.sessionType,
          justCompleted: pomodoroTimer.justCompleted,
          currentTaskId: currentTaskId,
          startedAt: pomodoroTimer.currentSession.started.getTime(),
          // Preserve original pausedAt if already paused; don't overwrite with now,
          // so we capture the full paused duration across tab closes
          pausedAt: !pomodoroTimer.isRunning
            ? (pomodoroTimer.pausedAt ? pomodoroTimer.pausedAt.getTime() : Date.now())
            : null,
          totalPausedTime: safeTotalPausedTime,
          overtimeAutoPaused: pomodoroTimer.overtimeAutoPaused ? {
            ...pomodoroTimer.overtimeAutoPaused,
            triggeredAt: pomodoroTimer.overtimeAutoPaused.triggeredAt.getTime()
          } : null,
        };
        savePomodoroState(pomodoroState);
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [pomodoroTimer, currentTaskId]);

  // Category methods
  const addCategory = (name: string, color: string, icon: string) => {
    const newCategory: Category = {
      id: generateId(),
      name,
      color,
      icon,
      created: new Date(),
    };

    setUserData(prev => ({
      ...prev,
      categories: [...prev.categories, newCategory],
    }));
  };

  const updateCategory = (categoryId: string, updates: Partial<Category>) => {
    setUserData(prev => ({
      ...prev,
      categories: prev.categories.map(cat =>
        cat.id === categoryId ? { ...cat, ...updates } : cat
      ),
    }));
  };

  const deleteCategory = (categoryId: string) => {
    setUserData(prev => ({
      ...prev,
      categories: prev.categories.filter(cat => cat.id !== categoryId),
      tasks: prev.tasks.filter(task => task.categoryId !== categoryId),
    }));
    if (selectedCategoryId === categoryId) {
      setSelectedCategoryId(null);
    }
  };

  const setSelectedCategory = (categoryId: string | null) => {
    setSelectedCategoryId(categoryId);
  };

  const resetCategoriesToDefault = () => {
    setUserData(prev => ({
      ...prev,
      categories: [...DEFAULT_CATEGORIES],
    }));
  };

  // Task methods
  const addTask = (title: string, categoryId?: string, description?: string, dueDate?: Date, estimatedPomodoros?: number, workspaceUrls?: string[]): string => {
    const taskId = generateId();
    const nextOrder = Math.max(...userData.tasks.map(t => t.order), 0) + 1;
    const newTask: Task = {
      id: taskId,
      title,
      description,
      categoryId,
      completed: false,
      priority: 'medium',
      created: new Date(),
      updated: new Date(),
      dueDate,
      pomodoroSessions: [],
      estimatedPomodoros: estimatedPomodoros || 3,
      order: nextOrder,
      workspaceUrls: workspaceUrls || [],
    };
    setUserData(prev => ({
      ...prev,
      tasks: [...prev.tasks, newTask],
    }));
    return taskId;
  };

  const updateTask = (taskId: string, updates: Partial<Task>) => {
    setUserData(prev => ({
      ...prev,
      tasks: prev.tasks.map(task =>
        task.id === taskId ? { ...task, ...updates, updated: new Date() } : task
      ),
    }));
  };

  const deleteTask = (taskId: string) => {
    setUserData(prev => ({
      ...prev,
      tasks: prev.tasks.filter(task => task.id !== taskId),
      pomodoroSessions: prev.pomodoroSessions.filter(session => session.taskId !== taskId),
    }));
    if (currentTaskId === taskId) {
      setCurrentTaskId(null);
      stopPomodoro();
    }
  };

  const toggleTaskComplete = (taskId: string) => {
    const task = userData.tasks.find(t => t.id === taskId);
    if (!task) return;

    if (!task.completed) {
      // Task is being completed - move to completedTasks
      const completedPomodoros = task.pomodoroSessions?.filter(s => s.completed && s.type === 'work').length || 0;

      const completedTask: CompletedTask = {
        id: task.id,
        title: task.title,
        description: task.description,
        categoryId: task.categoryId,
        priority: task.priority,
        dueDate: task.dueDate,
        created: task.created,
        completed: new Date(),
        pomodoroSessions: task.pomodoroSessions || [],
        estimatedPomodoros: task.estimatedPomodoros,
        totalPomodoros: completedPomodoros,
      };

      setUserData(prev => ({
        ...prev,
        tasks: prev.tasks.filter(t => t.id !== taskId),
        completedTasks: [...prev.completedTasks, completedTask],
      }));
    } else {
      // Task is being uncompleted - move back to tasks
      const completedTask = userData.completedTasks.find(t => t.id === taskId);
      if (completedTask) {
        const restoredTask: Task = {
          id: completedTask.id,
          title: completedTask.title,
          description: completedTask.description,
          categoryId: completedTask.categoryId,
          completed: false,
          priority: completedTask.priority,
          dueDate: completedTask.dueDate,
          created: completedTask.created,
          updated: new Date(),
          pomodoroSessions: completedTask.pomodoroSessions || [],
          estimatedPomodoros: completedTask.estimatedPomodoros,
          order: Math.max(...userData.tasks.map(t => t.order), 0) + 1,
        };

        setUserData(prev => ({
          ...prev,
          tasks: [...prev.tasks, restoredTask],
          completedTasks: prev.completedTasks.filter(t => t.id !== taskId),
        }));
      }
    }
  };

  const reorderTasks = (taskIds: string[]) => {
    setUserData(prev => ({
      ...prev,
      tasks: prev.tasks.map(task => {
        const newOrder = taskIds.indexOf(task.id);
        return newOrder >= 0 ? { ...task, order: newOrder, updated: new Date() } : task;
      }),
    }));
  };

  // Helper function to open workspace URLs
  const openWorkspaceUrls = (urls: string[]) => {
    if (!urls || urls.length === 0) return;

    console.log(`🔗 Opening ${urls.length} workspace URLs for focused work session...`);

    urls.forEach((url, index) => {
      try {
        // Add protocol if missing
        const formattedUrl = url.startsWith('http://') || url.startsWith('https://')
          ? url
          : `https://${url}`;

        // Small delay between opening tabs to avoid being blocked by popup blockers
        setTimeout(() => {
          const newTab = window.open(formattedUrl, '_blank');
          if (!newTab) {
            console.warn(`⚠️ Failed to open URL (popup blocked?): ${formattedUrl}`);
          } else {
            console.log(`✅ Opened workspace tab: ${formattedUrl}`);
          }
        }, index * 100); // 100ms delay between each tab
      } catch (error) {
        console.error(`❌ Error opening URL: ${url}`, error);
      }
    });
  };

  // Pomodoro methods
  const startPomodoro = async (task: Task) => {
    isStoppingRef.current = false;
    const session: PomodoroSession = {
      id: generateId(),
      taskId: task.id,
      started: new Date(),
      duration: userData.settings.workDuration,
      completed: false,
      type: 'work',
    };

    setCurrentTaskId(task.id);
    setPomodoroTimer({
      isRunning: true,
      timeLeft: userData.settings.workDuration * 60, // convert to seconds
      currentSession: session,
      sessionType: 'work',
      justCompleted: false,
      pausedAt: null, // Reset pausedAt when starting a new session
      totalPausedTime: 0,
      overtimeAutoPaused: null,
    });

    // Open workspace URLs if they exist
    if (task.workspaceUrls && task.workspaceUrls.length > 0) {
      openWorkspaceUrls(task.workspaceUrls);
    }

  };

  const pausePomodoro = () => {
    setPomodoroTimer(prev => ({
      ...prev,
      isRunning: false,
      pausedAt: new Date(), // Record when we paused
      timeLeft: computeTimeLeftSeconds({
        startedAt: prev.currentSession?.started ?? new Date(),
        durationMinutes: prev.currentSession?.duration ?? 0,
        totalPausedSeconds: sanitizePausedSeconds(prev.totalPausedTime),
        isRunning: false,
        pausedAt: new Date(),
      }),
    }));
  };

  // Helper function to safely reset pomodoro timer state
  const createSafePomodoroState = (overrides: any = {}) => {
    return {
      isRunning: false,
      timeLeft: 0,
      currentSession: null,
      sessionType: 'work' as 'work' | 'shortBreak' | 'longBreak',
      justCompleted: false,
      pausedAt: null,
      totalPausedTime: 0,
      ...overrides,
    };
  };

  const resumePomodoro = () => {
    setPomodoroTimer(prev => {
      if (prev.pausedAt && prev.currentSession) {
        // Calculate how long we were paused
        // Use precise seconds and ceil to avoid losing up to ~1s during resume
        const pauseDuration = Math.ceil((Date.now() - prev.pausedAt.getTime()) / 1000);

        // Record the pause interval
        const newPause = { start: prev.pausedAt, end: new Date() };
        const updatedSession = {
          ...prev.currentSession,
          pauses: [...(prev.currentSession.pauses || []), newPause]
        };

        // Ensure totalPausedTime is valid before adding to it
        const currentTotalPausedTime = sanitizePausedSeconds(prev.totalPausedTime);

        const newTotalPausedTime = currentTotalPausedTime + pauseDuration;

        // Only update totalPausedTime; do not shift the session start time
        // The ticking logic already subtracts totalPausedTime when computing elapsed time
        return {
          ...prev,
          isRunning: true,
          pausedAt: null,
          totalPausedTime: newTotalPausedTime,
          overtimeAutoPaused: null,
          currentSession: updatedSession,
        };
      }
      return prev;
    });
  };

  const stopPomodoro = async () => {
    console.log('🛑 stopPomodoro called');
    isStoppingRef.current = true;

    // Clear persisted state IMMEDIATELY to prevent resurrection by recovery effects
    // that might be triggered by userData updates below
    clearPomodoroState();

    if (pomodoroTimer.currentSession) {
      // Check if session was in overtime (timeLeft < 0)
      const isOvertime = pomodoroTimer.timeLeft < 0;

      // Handle final pause if we stop while paused
      let finalPauses = pomodoroTimer.currentSession.pauses || [];
      if (pomodoroTimer.pausedAt) {
        finalPauses = [...finalPauses, { start: pomodoroTimer.pausedAt, end: new Date() }];
      }

      // Save session - mark as completed if it was in overtime
      const session = {
        ...pomodoroTimer.currentSession,
        ended: new Date(),
        completed: isOvertime,
        pauses: finalPauses,
      };

      setUserData(prev => ({
        ...prev,
        pomodoroSessions: [...prev.pomodoroSessions, session],
      }));

      // If it was overtime (completed), also update the specific task
      if (isOvertime && pomodoroTimer.currentSession.taskId) {
        const currentTask = userData.tasks.find(t => t.id === pomodoroTimer.currentSession!.taskId);
        if (currentTask) {
          updateTask(currentTask.id, {
            pomodoroSessions: [...currentTask.pomodoroSessions, session]
          });
        }
      }
    }

    setPomodoroTimer(createSafePomodoroState());
    setCurrentTaskId(null);

    // Force clear again after a short delay to ensure it overwrites any race-condition saves
    setTimeout(() => {
      console.log('🛑 stopPomodoro delayed clear');
      clearPomodoroState();
    }, 100);

    // Reset stopping ref after a delay to allow for potential immediate page reloads/closes
    setTimeout(() => {
      isStoppingRef.current = false;
    }, 2000);
  };

  const startNextSession = async () => {
    const currentTask = getCurrentTask();
    if (!currentTask) return;

    const completedWorkSessions = currentTask.pomodoroSessions?.filter(s => s.completed && s.type === 'work').length || 0;
    const estimatedSessions = currentTask.estimatedPomodoros || 3;

    // Check if we should continue with more pomodoros (allow exceeding estimated count)
    const shouldContinue = completedWorkSessions < estimatedSessions ||
      (pomodoroTimer.sessionType === 'work' && completedWorkSessions === estimatedSessions);

    if (pomodoroTimer.sessionType === 'work' && shouldContinue) {
      // Start break after work session
      const breakSession: PomodoroSession = {
        id: generateId(),
        taskId: currentTask.id,
        started: new Date(),
        duration: userData.settings.shortBreakDuration,
        completed: false,
        type: 'shortBreak',
      };

      setPomodoroTimer(createSafePomodoroState({
        isRunning: true,
        timeLeft: userData.settings.shortBreakDuration * 60,
        currentSession: breakSession,
        sessionType: 'shortBreak',
        justCompleted: false,
        overtimeAutoPaused: null,
      }));

      // Save state immediately for better recovery
      savePomodoroState({
        isRunning: true,
        timeLeft: userData.settings.shortBreakDuration * 60,
        currentSession: breakSession,
        sessionType: 'shortBreak',
        justCompleted: false,
        currentTaskId: currentTask.id,
        startedAt: Date.now(),
        pausedAt: null,
        totalPausedTime: 0,
        overtimeAutoPaused: null,
      });

    } else if (pomodoroTimer.sessionType === 'shortBreak') {
      // Start next work session after break
      const workSession: PomodoroSession = {
        id: generateId(),
        taskId: currentTask.id,
        started: new Date(),
        duration: userData.settings.workDuration,
        completed: false,
        type: 'work',
      };

      setPomodoroTimer(createSafePomodoroState({
        isRunning: true,
        timeLeft: userData.settings.workDuration * 60,
        currentSession: workSession,
        sessionType: 'work',
        justCompleted: false,
        overtimeAutoPaused: null,
      }));

      // Save state immediately for better recovery
      savePomodoroState({
        isRunning: true,
        timeLeft: userData.settings.workDuration * 60,
        currentSession: workSession,
        sessionType: 'work',
        justCompleted: false,
        currentTaskId: currentTask.id,
        startedAt: Date.now(),
        pausedAt: null,
        totalPausedTime: 0,
        overtimeAutoPaused: null,
      });

    } else {
      // Task is completed or user chose to stop
      setPomodoroTimer({
        isRunning: false,
        timeLeft: 0,
        currentSession: null,
        sessionType: 'work',
        justCompleted: false,
        pausedAt: null,
        totalPausedTime: 0,
        overtimeAutoPaused: null,
      });
      setCurrentTaskId(null);
      clearPomodoroState();
    }
  };

  const completePomodoro = () => {
    if (pomodoroTimer.currentSession) {
      // Handle final pause if we complete while paused (unlikely but possible)
      let finalPauses = pomodoroTimer.currentSession.pauses || [];
      if (pomodoroTimer.pausedAt) {
        finalPauses = [...finalPauses, { start: pomodoroTimer.pausedAt, end: new Date() }];
      }

      // Save completed session
      const completedSession = {
        ...pomodoroTimer.currentSession,
        ended: new Date(),
        pauses: finalPauses,
        completed: true,
      };

      setUserData(prev => ({
        ...prev,
        pomodoroSessions: [...prev.pomodoroSessions, completedSession],
      }));

      // Update task with completed session
      const currentTask = getCurrentTask();
      if (currentTask) {
        updateTask(currentTask.id, {
          pomodoroSessions: [...currentTask.pomodoroSessions, completedSession],
        });
      }


      // Check if this was the last session
      const completedWorkSessions = (currentTask?.pomodoroSessions?.filter(s => s.completed && s.type === 'work').length || 0) +
        (pomodoroTimer.sessionType === 'work' ? 1 : 0);
      const isLastSession = completedWorkSessions >= (currentTask?.estimatedPomodoros || 3);

      if (isLastSession) {
        // Task completed!
        playTaskCompleteSound();
        showNotification(
          '🎉 Task Complete!',
          `Congratulations! You completed all pomodoros for "${currentTask?.title}"`
        );

        setPomodoroTimer({
          isRunning: false,
          timeLeft: 0,
          currentSession: null,
          sessionType: 'work',
          justCompleted: true,
          pausedAt: null,
          totalPausedTime: 0,
          overtimeAutoPaused: null,
        });
        // Don't clear currentTask yet, keep it for display
        // Clear persisted state after a delay to allow completion screen to show
        setTimeout(() => {
          clearPomodoroState();
        }, 5000);
      } else {
        // Set to completed state - NO AUTO-START, user must manually continue
        // Keep the sessionType as the completed session type for proper UI display
        setPomodoroTimer(prev => ({
          ...prev,
          isRunning: false,
          timeLeft: 0,
          justCompleted: true,
          pausedAt: null,
          totalPausedTime: 0,
          overtimeAutoPaused: null,
        }));
      }
    }
  };

  const completeWorkSession = async () => {
    const currentTask = getCurrentTask();
    if (pomodoroTimer.sessionType === 'work' && pomodoroTimer.currentSession && currentTask) {
      // Complete the current work session
      completePomodoro();

      // Start the break session immediately
      const breakSession: PomodoroSession = {
        id: generateId(),
        taskId: currentTask.id,
        started: new Date(),
        duration: userData.settings.shortBreakDuration,
        completed: false,
        type: 'shortBreak',
      };

      setPomodoroTimer({
        isRunning: true,
        timeLeft: userData.settings.shortBreakDuration * 60,
        currentSession: breakSession,
        sessionType: 'shortBreak',
        justCompleted: false,
        pausedAt: null,
        totalPausedTime: 0,
        overtimeAutoPaused: null,
      });

    }
  };

  const skipBreak = () => {
    const currentTask = getCurrentTask();
    if (pomodoroTimer.sessionType === 'shortBreak' && currentTask) {
      // Mark current break session as completed
      if (pomodoroTimer.currentSession) {
        const completedSession = {
          ...pomodoroTimer.currentSession,
          ended: new Date(),
          completed: true,
        };

        setUserData(prev => ({
          ...prev,
          pomodoroSessions: [...prev.pomodoroSessions, completedSession],
        }));

        updateTask(currentTask.id, {
          pomodoroSessions: [...currentTask.pomodoroSessions, completedSession],
        });
      }

      // Start next work session immediately
      const completedWorkSessions = currentTask.pomodoroSessions?.filter(s => s.completed && s.type === 'work').length || 0;
      const isLastSession = completedWorkSessions >= (currentTask.estimatedPomodoros || 3);

      if (isLastSession) {
        // Task completed!
        playTaskCompleteSound();
        showNotification(
          '🎉 Task Complete!',
          `Congratulations! You completed all pomodoros for "${currentTask.title}"`
        );

        setPomodoroTimer({
          isRunning: false,
          timeLeft: 0,
          currentSession: null,
          sessionType: 'work',
          justCompleted: true,
          pausedAt: null,
          totalPausedTime: 0,
          overtimeAutoPaused: null,
        });
        setTimeout(() => {
          clearPomodoroState();
        }, 5000);
      } else {
        // Start next work session
        const workSession: PomodoroSession = {
          id: generateId(),
          taskId: currentTask.id,
          started: new Date(),
          duration: userData.settings.workDuration,
          completed: false,
          type: 'work',
        };

        setPomodoroTimer({
          isRunning: true,
          timeLeft: userData.settings.workDuration * 60,
          currentSession: workSession,
          sessionType: 'work',
          justCompleted: false,
          pausedAt: null,
          totalPausedTime: 0,
          overtimeAutoPaused: null,
        });
      }
    }
  };

  const debugSetTimerTo10Seconds = () => {
    if (pomodoroTimer.currentSession) {
      const now = new Date();
      const totalDurationSeconds = pomodoroTimer.currentSession.duration * 60;
      const newStartedAt = new Date(now.getTime() - (totalDurationSeconds - 10) * 1000);

      setPomodoroTimer(prev => ({
        ...prev,
        currentSession: {
          ...prev.currentSession!,
          started: newStartedAt,
        },
        timeLeft: 10,
        isRunning: true,
        pausedAt: null,
        overtimeAutoPaused: null,
      }));

      showNotification('🔧 Debug Mode', 'Timer set to 10 seconds for testing');
    }
  };

  const debugSetTimerTo14m45Overtime = () => {
    if (pomodoroTimer.currentSession) {
      const now = Date.now();
      const targetTimeLeft = -885; // -14 minutes 45 seconds
      const totalDurationSeconds = pomodoroTimer.currentSession.duration * 60;
      const elapsedSeconds = totalDurationSeconds - targetTimeLeft;
      const newStartedAt = new Date(now - elapsedSeconds * 1000);

      setPomodoroTimer(prev => ({
        ...prev,
        currentSession: prev.currentSession
          ? {
            ...prev.currentSession,
            started: newStartedAt,
          }
          : null,
        timeLeft: targetTimeLeft,
        isRunning: true,
        pausedAt: null,
        overtimeAutoPaused: null,
      }));

      showNotification('🔧 Debug Mode', 'Timer set to 14:45 overtime for testing');
    }
  };

  const debugStart30SecondTimer = () => {
    const debugTask: Task = {
      id: 'debug-test-' + Date.now(),
      title: 'Debug Test (0:30)',
      description: 'Test timer for debugging animations',
      completed: false,
      categoryId: 'work',
      estimatedPomodoros: 1,
      pomodoroSessions: [],
      created: new Date(),
      priority: 'medium',
      updated: new Date(),
      order: 0,
    };

    const session: PomodoroSession = {
      id: generateId(),
      taskId: debugTask.id,
      started: new Date(),
      duration: 0.5, // 30 seconds
      completed: false,
      type: 'work',
    };

    setCurrentTaskId(debugTask.id);
    setPomodoroTimer({
      isRunning: true,
      timeLeft: 30, // 30 seconds
      currentSession: session,
      sessionType: 'work',
      justCompleted: false,
      pausedAt: null,
      totalPausedTime: 0,
      overtimeAutoPaused: null,
    });

    showNotification('🔧 Debug Mode', 'Started 30-second test timer');
  };

  const debugAdd23Minutes = () => {
    if (pomodoroTimer.currentSession) {
      setPomodoroTimer(prev => ({
        ...prev,
        timeLeft: prev.timeLeft - (23 * 60), // Subtract 23 minutes (1380 seconds)
      }));

      showNotification('🐛 Debug -23min', 'Subtracted 23 minutes from timer');
    }
  };

  const updateUserNotes = (type: 'global' | 'category', content: string, categoryId?: string) => {
    setUserData(prev => {
      const currentNotes = prev.notes || { global: '', categories: {} };

      if (type === 'global') {
        return {
          ...prev,
          notes: {
            ...currentNotes,
            global: content
          }
        };
      } else if (type === 'category' && categoryId) {
        return {
          ...prev,
          notes: {
            ...currentNotes,
            categories: {
              ...currentNotes.categories,
              [categoryId]: content
            }
          }
        };
      }

      return prev;
    });
  };

  const addTimeBlock = (categoryId: string, dayOfWeek: number, startTime: number, endTime: number, taskId?: string, label?: string, isBusy?: boolean, date?: string) => {
    const newBlock: TimeBlock = {
      id: generateId(),
      categoryId,
      dayOfWeek,
      startTime,
      endTime,
      taskId,
      label,
      isBusy,
      date,
    };
    setUserData(prev => ({
      ...prev,
      timeBlocks: [...(prev.timeBlocks || []), newBlock]
    }));
  };

  const updateTimeBlock = (id: string, updates: Partial<TimeBlock>) => {
    setUserData(prev => ({
      ...prev,
      timeBlocks: (prev.timeBlocks || []).map(block =>
        block.id === id ? { ...block, ...updates } : block
      )
    }));
  };

  const deleteTimeBlock = (id: string) => {
    setUserData(prev => ({
      ...prev,
      timeBlocks: (prev.timeBlocks || []).filter(block => block.id !== id)
    }));
  };

  const value: TodoContextType = {
    userData,
    agentState,
    selectedCategoryId,
    currentTaskId,
    currentTask: getCurrentTask(),
    pomodoroTimer,
    pendingCalendarAction,
    lastCalendarAction: lastCalendarRollback ? { summary: lastCalendarRollback.summary, ts: lastCalendarRollback.ts } : null,
    musicState: userData.musicState || getMusicState(),
    newsState: userData.newsState || getNewsState(),
    speechState: userData.speechState || createDefaultSpeechState(userData.settings.sttProvider || 'browser'),
    calendarConnection: userData.calendarConnection || createDefaultCalendarConnection(userData.settings.calendarProvider || 'local'),
    connectorHealth: userData.connectorHealth || [],

    addCategory,
    updateCategory,
    deleteCategory,
    setSelectedCategory,
    resetCategoriesToDefault,

    addTask,
    updateTask,
    deleteTask,
    toggleTaskComplete,
    reorderTasks,

    startPomodoro,
    pausePomodoro,
    resumePomodoro,
    stopPomodoro,
    completePomodoro,
    completeWorkSession,
    startNextSession,
    skipBreak,
    debugSetTimerTo10Seconds,
    debugSetTimerTo14m45Overtime,
    debugStart30SecondTimer,
    debugAdd23Minutes,

    updateUserNotes,

    requestCalendarMove: (eventId: string, proposedStartTime: number, proposedDate?: string) => {
      const sessionId = activeSessionRef.current || startAgentSession();
      const traceId = `trc_${generateId()}`;
      const eventBlock = getCalendarEventById(eventId);

      if (!eventBlock) {
        return { success: false, message: 'No encontre el evento que querias mover.' };
      }

      return queueCalendarAction({
        operation: 'move',
        intent: 'move_event',
        title: summarizeCalendarEvent(eventBlock, 'Evento'),
        date: proposedDate || eventBlock.date || new Date().toISOString().split('T')[0],
        startTime: proposedStartTime,
        duration: Math.max(15, eventBlock.endTime - eventBlock.startTime),
        categoryId: eventBlock.categoryId,
        eventId,
        sessionId,
        traceId,
      });
    },
    requestCalendarCancel: (eventId: string) => {
      const sessionId = activeSessionRef.current || startAgentSession();
      const traceId = `trc_${generateId()}`;
      const eventBlock = getCalendarEventById(eventId);

      if (!eventBlock) {
        return { success: false, message: 'No encontre el evento que querias cancelar.' };
      }

      return queueCalendarAction({
        operation: 'cancel',
        intent: 'cancel_event',
        title: summarizeCalendarEvent(eventBlock, 'Evento'),
        date: eventBlock.date || new Date().toISOString().split('T')[0],
        startTime: eventBlock.startTime,
        duration: Math.max(15, eventBlock.endTime - eventBlock.startTime),
        categoryId: eventBlock.categoryId,
        eventId,
        sessionId,
        traceId,
      });
    },
    confirmPendingCalendarAction,
    cancelPendingCalendarAction,
    undoLastCalendarAction,
    refreshConnectorHealth,
    connectGoogleCalendar,
    connectSpotify,
    updateSpeechState,
    deleteMemoryFact,

    fetchNews,
    setNewsBriefingMode,
    addFavoriteTopic,
    removeFavoriteTopic,

    startAgentSession,
    endAgentSession,
    dispatchAgentEvent,
    recordAgentAction,
    processVoiceCommand,
    createMemoryFact,
    createDailyRecap,

    addTimeBlock,
    updateTimeBlock,
    deleteTimeBlock,
  };

  return <TodoContext.Provider value={value} > {children}</TodoContext.Provider >;
}; 
