export interface Category {
  id: string;
  name: string;
  color: string;
  icon: string;
  created: Date;
}

export interface TimeBlock {
  id: string;
  categoryId: string;
  dayOfWeek: number; // 0=Sunday, 1=Monday, ... 6=Saturday
  startTime: number; // Minutes from midnight (0-1439)
  endTime: number;   // Minutes from midnight
  taskId?: string;      // Link to a specific task
  label?: string;       // Custom label for busy blocks (e.g., "Gym")
  isBusy?: boolean;     // If true, this block is fixed/busy
  date?: string;        // ISO string 'YYYY-MM-DD' for specific date (if not recurring)
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  categoryId?: string;
  completed: boolean;
  priority: 'low' | 'medium' | 'high';
  dueDate?: Date;
  created: Date;
  updated: Date;
  pomodoroSessions: PomodoroSession[];
  estimatedPomodoros?: number;
  order: number;
  workspaceUrls?: string[]; // URLs to open when starting Pomodoro for this task

  // Scheduling
  scheduledDate?: string; // ISO string 'YYYY-MM-DD' for the day this task is scheduled
  scheduledTime?: number; // Start time in minutes from midnight
  duration?: number; // Duration in minutes
}

export interface CompletedTask {
  id: string;
  title: string;
  description?: string;
  categoryId?: string;
  priority: 'low' | 'medium' | 'high';
  dueDate?: Date;
  created: Date;
  completed: Date;
  pomodoroSessions: PomodoroSession[];
  estimatedPomodoros?: number;
  totalPomodoros: number; // actual completed pomodoros
}

export interface PomodoroSession {
  id: string;
  taskId: string;
  started: Date;
  ended?: Date;
  duration: number; // in minutes, typically 25
  completed: boolean; // true if full session completed
  type: 'work' | 'shortBreak' | 'longBreak';
  pauses?: { start: Date; end: Date }[]; // Track pause intervals
}

export interface Notes {
  global: string; // All notes content
  categories: { [categoryId: string]: string }; // Notes per category
}

export type AgentRuntimeState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'executing'
  | 'speaking'
  | 'celebrating'
  | 'error'
  | 'offline';

export type AgentIntentName =
  | 'unknown'
  | 'create_note'
  | 'create_reminder'
  | 'create_event'
  | 'move_event'
  | 'list_today'
  | 'cancel_event'
  | 'play_song'
  | 'play_artist'
  | 'pause'
  | 'next_track'
  | 'set_volume'
  | 'daily_briefing'
  | 'news_about_topic';

export interface VoiceInput {
  id: string;
  ts: Date;
  transcript: string;
  language: string;
  confidence: number;
}

export interface AgentIntent {
  id: string;
  ts: Date;
  name: AgentIntentName;
  entities: Record<string, unknown>;
  confidence: number;
}

export interface CalendarConflict {
  id: string;
  title: string;
  date: string;
  startTime: number;
  endTime: number;
}

export interface CalendarAlternativeSlot {
  date: string;
  startTime: number;
  endTime: number;
}

export interface PendingCalendarAction {
  id: string;
  actionId: string;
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
  summary: string;
  conflicts: CalendarConflict[];
  alternatives: CalendarAlternativeSlot[];
  snapshot: TimeBlock[];
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  source: 'local' | 'spotify';
}

export interface MusicState {
  provider: 'local' | 'spotify';
  playbackMode: 'local' | 'spotify' | 'fallback-local';
  isPlaying: boolean;
  volume: number;
  currentTrack: MusicTrack | null;
  queue: MusicTrack[];
  deviceName?: string | null;
  updatedAt: Date;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: Date;
  category?: string;
  imageUrl?: string;
}

export interface NewsState {
  provider: 'rss' | 'api';
  lastFetchedAt: Date | null;
  articles: NewsArticle[];
  favoriteTopics: string[];
  briefingMode: 'quick' | 'full'; // quick=1min, full=5min
  lastSources?: string[];
  updatedAt: Date;
}

export interface CalendarConnectionState {
  provider: 'local' | 'google';
  connected: boolean;
  email?: string | null;
  expiresAt?: Date | null;
  lastSyncedAt?: Date | null;
}

export interface SpeechCaptureState {
  provider: 'local' | 'browser' | 'cloud';
  isSupported: boolean;
  isListening: boolean;
  transcript: string;
  error?: string | null;
  updatedAt: Date;
}

export interface ConnectorToolArgsDefinition {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'object';
  required?: boolean;
  description?: string;
}

export interface AgentEvent {
  id: string;
  type: string;
  ts: Date;
  source: 'ui' | 'mic' | 'omi' | 'robot' | 'system';
  sessionId: string;
  traceId: string;
  payload: Record<string, unknown>;
}

export interface AgentAction {
  id: string;
  tool: string;
  status: 'started' | 'completed' | 'failed';
  startedAt: Date;
  completedAt?: Date;
  args?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: {
    code: string;
    message: string;
    retryable?: boolean;
  };
}

export type ConnectorPermission =
  | 'calendar.read'
  | 'calendar.write'
  | 'music.control'
  | 'news.read';

export type ConnectorHealthStatus = 'healthy' | 'degraded' | 'offline';

export interface ConnectorToolDefinition {
  name: string;
  args: ConnectorToolArgsDefinition[];
  description: string;
  permissions: ConnectorPermission[];
}

export interface ConnectorHealthSnapshot {
  connectorId: string;
  displayName: string;
  description: string;
  status: ConnectorHealthStatus;
  message: string;
  checkedAt: Date;
  toolNames: string[];
  permissions: ConnectorPermission[];
}

export interface MemoryFact {
  id: string;
  kind: 'preference' | 'contact' | 'project' | 'task' | 'schedule' | 'other';
  content: string;
  confidence: number;
  tags: string[];
  updatedAt: Date;
}

export interface AgentState {
  state: AgentRuntimeState;
  currentSessionId: string | null;
  lastEventId: string | null;
  updatedAt: Date;
}

export interface UserData {
  schemaVersion?: number;
  categories: Category[];
  tasks: Task[];
  completedTasks: CompletedTask[];
  pomodoroSessions: PomodoroSession[];
  agentState?: AgentState;
  agentEvents?: AgentEvent[];
  agentActions?: AgentAction[];
  memoryFacts?: MemoryFact[];
  connectorHealth?: ConnectorHealthSnapshot[];
  calendarConnection?: CalendarConnectionState;
  musicState?: MusicState;
  newsState?: NewsState;
  speechState?: SpeechCaptureState;
  timeBlocks: TimeBlock[]; // Weekly schedule templates
  notes?: Notes; // User notes
  settings: {
    agentMode?: boolean;
    sttProvider?: 'local' | 'browser' | 'cloud';
    localFirst?: boolean;
    calendarProvider?: 'local' | 'google';
    calendarConnected?: boolean;
    musicProvider?: 'local' | 'spotify';
    newsProvider?: 'rss' | 'api';
    workDuration: number; // minutes
    shortBreakDuration: number; // minutes
    longBreakDuration: number; // minutes
    sessionsUntilLongBreak: number;
    autoStartBreaks: boolean;
    autoStartPomodoros: boolean;
    theme?: 'clean' | 'retro'; // UI theme preference
    themeMode?: 'light' | 'dark' | 'auto'; // Color mode: manual light, manual dark, or time-based auto
    pomodoroSound?: boolean; // Play sound when pomodoro ends
  };
}

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'work',
    name: 'Work',
    color: '#3B82F6',
    icon: '💼',
    created: new Date(),
  },
  {
    id: 'coding',
    name: 'Coding',
    color: '#10B981',
    icon: '💻',
    created: new Date(),
  },
  {
    id: 'hobby',
    name: 'Hobby',
    color: '#F59E0B',
    icon: '🎨',
    created: new Date(),
  },
  {
    id: 'personal',
    name: 'Personal',
    color: '#EF4444',
    icon: '🏠',
    created: new Date(),
  },
];

export const DEFAULT_SETTINGS = {
  agentMode: true,
  sttProvider: 'browser' as 'local' | 'browser' | 'cloud',
  localFirst: true,
  calendarProvider: 'local' as 'local' | 'google',
  calendarConnected: false,
  musicProvider: 'local' as 'local' | 'spotify',
  newsProvider: 'rss' as 'rss' | 'api',
  workDuration: 30,
  shortBreakDuration: 5,
  longBreakDuration: 10,
  sessionsUntilLongBreak: 4,
  autoStartBreaks: false,
  autoStartPomodoros: false,
  theme: 'clean' as 'clean' | 'retro',
  themeMode: 'auto' as 'light' | 'dark' | 'auto',
  pomodoroSound: true,
};
