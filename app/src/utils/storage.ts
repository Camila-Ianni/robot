import type { UserData, Category, Task, PomodoroSession, CompletedTask, AgentState, AgentEvent, AgentAction, MemoryFact, MusicState, MusicTrack, CalendarConnectionState, SpeechCaptureState } from '@/types/todo';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '@/types/todo';
import { computeTimeLeftSeconds, sanitizePausedSeconds } from '@/utils/pomodoroTime';

const STORAGE_KEY = 'tabbie_user_data';
const POMODORO_STATE_KEY = 'tabbie_pomodoro_state';
const AGENT_STATE_KEY = 'tabbie_agent_state';
const AGENT_EVENTS_KEY = 'tabbie_agent_events';
const AGENT_ACTIONS_KEY = 'tabbie_agent_actions';
const MEMORY_FACTS_KEY = 'tabbie_memory_facts';
const CURRENT_SCHEMA_VERSION = 5;

// Helper function to revive Date objects from JSON
const reviveDate = (_key: string, value: unknown) => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z$/.test(value)) {
    return new Date(value);
  }
  return value;
};

// Pomodoro state interface for persistence
export interface PomodoroState {
  isRunning: boolean;
  timeLeft: number; // in seconds
  currentSession: PomodoroSession | null;
  sessionType: 'work' | 'shortBreak' | 'longBreak';
  justCompleted: boolean;
  currentTaskId: string | null;
  startedAt: number | null; // timestamp when session started
  pausedAt: number | null; // timestamp when session was paused
  totalPausedTime: number; // total time paused in seconds
  overtimeAutoPaused: {
    sessionType: 'work' | 'shortBreak' | 'longBreak';
    triggeredAt: number;
    overtimeSeconds: number;
  } | null;
}

// Persistent Event Queue Implementation

interface EventQueueItem {
  id: string; // Unique identifier for deduplication
  event: AgentEvent;
  retryCount: number;
  lastAttempt: number; // Timestamp of the last retry attempt
}

const EVENT_QUEUE_KEY = 'tabbie_event_queue';
const MAX_RETRIES = 3;
const RETRY_BACKOFF = 5000; // 5 seconds

// Load the event queue from localStorage
export const loadEventQueue = (): EventQueueItem[] => {
  try {
    const storedQueue = localStorage.getItem(EVENT_QUEUE_KEY);
    if (!storedQueue) return [];
    return JSON.parse(storedQueue, reviveDate) as EventQueueItem[];
  } catch (error) {
    console.error('Error loading event queue:', error);
    return [];
  }
};

// Save the event queue to localStorage
export const saveEventQueue = (queue: EventQueueItem[]): void => {
  try {
    localStorage.setItem(EVENT_QUEUE_KEY, JSON.stringify(queue));
  } catch (error) {
    console.error('Error saving event queue:', error);
  }
};

// Add an event to the queue
export const enqueueEvent = (event: AgentEvent): void => {
  const queue = loadEventQueue();
  if (queue.some(item => item.id === event.id)) {
    console.warn('Event already in queue, skipping:', event.id);
    return; // Deduplication
  }
  queue.push({ id: event.id, event, retryCount: 0, lastAttempt: 0 });
  saveEventQueue(queue);
};

// Process the event queue
export const processEventQueue = async (dispatch: (event: AgentEvent) => Promise<boolean>): Promise<void> => {
  const queue = loadEventQueue();
  const now = Date.now();

  const updatedQueue = await Promise.all(
    queue.map(async item => {
      if (item.retryCount >= MAX_RETRIES) {
        console.error('Max retries reached for event, removing:', item.id);
        return null; // Remove from queue
      }

      if (now - item.lastAttempt < RETRY_BACKOFF) {
        return item; // Skip if backoff time hasn't passed
      }

      const success = await dispatch(item.event);
      if (success) {
        console.log('Event processed successfully, removing from queue:', item.id);
        return null; // Remove from queue
      }

      console.warn('Event processing failed, retrying:', item.id);
      return { ...item, retryCount: item.retryCount + 1, lastAttempt: now };
    })
  );

  // Save the updated queue, filtering out nulls (processed events)
  saveEventQueue(updatedQueue.filter(Boolean) as EventQueueItem[]);
};

const createDefaultAgentState = (): AgentState => ({
  state: 'idle',
  currentSessionId: null,
  lastEventId: null,
  updatedAt: new Date(),
});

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
  deviceName: null,
  updatedAt: new Date(),
});

const createDefaultCalendarConnection = (provider: 'local' | 'google' = 'local'): CalendarConnectionState => ({
  provider,
  connected: false,
  email: null,
  expiresAt: null,
  lastSyncedAt: null,
});

const createDefaultSpeechState = (provider: 'local' | 'browser' | 'cloud' = 'browser'): SpeechCaptureState => ({
  provider,
  isSupported: typeof window !== 'undefined',
  isListening: false,
  transcript: '',
  error: null,
  updatedAt: new Date(),
});

const migrateUserData = (input: UserData): UserData => {
  const schemaVersion = input.schemaVersion ?? 1;

  if (schemaVersion >= CURRENT_SCHEMA_VERSION) {
    return input;
  }

  return {
    ...input,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    agentState: input.agentState || createDefaultAgentState(),
    agentEvents: input.agentEvents || [],
    agentActions: input.agentActions || [],
    memoryFacts: input.memoryFacts || [],
    connectorHealth: input.connectorHealth || [],
    calendarConnection: input.calendarConnection || createDefaultCalendarConnection(input.settings?.calendarProvider || 'local'),
    musicState: input.musicState || createDefaultMusicState(input.settings?.musicProvider || 'local'),
    speechState: input.speechState || createDefaultSpeechState(input.settings?.sttProvider || 'browser'),
    settings: {
      ...DEFAULT_SETTINGS,
      ...input.settings,
      agentMode: input.settings?.agentMode ?? true,
      sttProvider: input.settings?.sttProvider ?? 'browser',
      localFirst: input.settings?.localFirst ?? true,
      calendarProvider: input.settings?.calendarProvider ?? 'local',
      calendarConnected: input.settings?.calendarConnected ?? false,
      musicProvider: input.settings?.musicProvider ?? 'local',
      newsProvider: input.settings?.newsProvider ?? 'rss',
    },
  };
};

export const loadAgentState = (): AgentState => {
  try {
    const storedState = localStorage.getItem(AGENT_STATE_KEY);
    if (storedState) {
      const parsed = JSON.parse(storedState, reviveDate) as AgentState;
      return {
        state: parsed.state || 'idle',
        currentSessionId: parsed.currentSessionId ?? null,
        lastEventId: parsed.lastEventId ?? null,
        updatedAt: parsed.updatedAt ? new Date(parsed.updatedAt) : new Date(),
      };
    }
  } catch (error) {
    console.error('Error loading agent state:', error);
  }

  return createDefaultAgentState();
};

export const saveAgentState = (state: AgentState): void => {
  try {
    localStorage.setItem(AGENT_STATE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error('Error saving agent state:', error);
  }
};

export const clearAgentState = (): void => {
  try {
    localStorage.removeItem(AGENT_STATE_KEY);
  } catch (error) {
    console.error('Error clearing agent state:', error);
  }
};

export const loadAgentEvents = (): AgentEvent[] => {
  try {
    const stored = localStorage.getItem(AGENT_EVENTS_KEY);
    if (!stored) return [];
    return JSON.parse(stored, reviveDate) as AgentEvent[];
  } catch (error) {
    console.error('Error loading agent events:', error);
    return [];
  }
};

export const saveAgentEvents = (events: AgentEvent[]): void => {
  try {
    localStorage.setItem(AGENT_EVENTS_KEY, JSON.stringify(events));
  } catch (error) {
    console.error('Error saving agent events:', error);
  }
};

export const loadAgentActions = (): AgentAction[] => {
  try {
    const stored = localStorage.getItem(AGENT_ACTIONS_KEY);
    if (!stored) return [];
    return JSON.parse(stored, reviveDate) as AgentAction[];
  } catch (error) {
    console.error('Error loading agent actions:', error);
    return [];
  }
};

export const saveAgentActions = (actions: AgentAction[]): void => {
  try {
    localStorage.setItem(AGENT_ACTIONS_KEY, JSON.stringify(actions));
  } catch (error) {
    console.error('Error saving agent actions:', error);
  }
};

export const loadMemoryFacts = (): MemoryFact[] => {
  try {
    const stored = localStorage.getItem(MEMORY_FACTS_KEY);
    if (!stored) return [];
    return JSON.parse(stored, reviveDate) as MemoryFact[];
  } catch (error) {
    console.error('Error loading memory facts:', error);
    return [];
  }
};

export const saveMemoryFacts = (facts: MemoryFact[]): void => {
  try {
    localStorage.setItem(MEMORY_FACTS_KEY, JSON.stringify(facts));
  } catch (error) {
    console.error('Error saving memory facts:', error);
  }
};

// Load pomodoro state from localStorage
export const loadPomodoroState = (): PomodoroState | null => {
  try {
    const storedState = localStorage.getItem(POMODORO_STATE_KEY);
    if (storedState) {
      const parsed = JSON.parse(storedState, reviveDate) as PomodoroState;

      // Ensure totalPausedTime is always a number
      const safeTotalPausedTime = sanitizePausedSeconds(parsed.totalPausedTime);

      // If there's a running session, calculate the actual time left
      if (parsed.isRunning && parsed.startedAt && parsed.currentSession) {
        const actualTimeLeft = computeTimeLeftSeconds({
          startedAt: parsed.startedAt,
          durationMinutes: parsed.currentSession.duration,
          totalPausedSeconds: safeTotalPausedTime,
          isRunning: parsed.isRunning,
        });

        return {
          ...parsed,
          timeLeft: actualTimeLeft,
          totalPausedTime: safeTotalPausedTime,
        };
      }

      // If session was paused, restore the paused time
      if (!parsed.isRunning && parsed.pausedAt && parsed.currentSession) {
        return {
          ...parsed,
          totalPausedTime: safeTotalPausedTime,
        };
      }

      return {
        ...parsed,
        totalPausedTime: safeTotalPausedTime,
        overtimeAutoPaused: parsed.overtimeAutoPaused
          ? {
            ...parsed.overtimeAutoPaused,
            triggeredAt: new Date(parsed.overtimeAutoPaused.triggeredAt).getTime(),
          }
          : null,
      };
    }
  } catch (error) {
    console.error('Error loading pomodoro state:', error);
  }

  return null;
};

// Save pomodoro state to localStorage
export const savePomodoroState = (state: PomodoroState): void => {
  try {
    localStorage.setItem(POMODORO_STATE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error('Error saving pomodoro state:', error);
  }
};

// Clear pomodoro state from localStorage
export const clearPomodoroState = (): void => {
  try {
    localStorage.removeItem(POMODORO_STATE_KEY);
  } catch (error) {
    console.error('Error clearing pomodoro state:', error);
  }
};

// Debug function to check persistence state
export const debugPomodoroState = (): void => {
  const savedState = loadPomodoroState();
  const userData = loadUserData();

  console.log('=== Pomodoro State Debug ===');
  console.log('Saved pomodoro state:', savedState);
  console.log('User data tasks:', userData.tasks.length);
  console.log('User data pomodoro sessions:', userData.pomodoroSessions.length);
  console.log('===========================');
};

// Load user data from local storage
export const loadUserData = (): UserData => {
  try {
    const storedData = localStorage.getItem(STORAGE_KEY);
    if (storedData) {
      const parsed = JSON.parse(storedData, reviveDate) as UserData;

      // Ensure all required fields exist with defaults
      const tasks = (parsed.tasks || []).map((task, index) => ({
        ...task,
        // Add order field if it doesn't exist (migration)
        order: task.order !== undefined ? task.order : index,
      }));

      // Validate and migrate categories
      let categories = parsed.categories || DEFAULT_CATEGORIES;

      // Ensure categories have all required fields
      categories = categories.map(category => ({
        id: category.id || generateId(),
        name: category.name || 'Unnamed Category',
        color: category.color || '#6B7280',
        icon: category.icon || '📁',
        created: category.created || new Date(),
      }));

      // Remove duplicate categories by ID
      const uniqueCategories = categories.filter((category, index, self) =>
        index === self.findIndex(c => c.id === category.id)
      );

      // Ensure at least one category exists
      if (uniqueCategories.length === 0) {
        categories = DEFAULT_CATEGORIES;
      }

      // Migrate tasks with invalid category IDs to default category
      const validCategoryIds = new Set(uniqueCategories.map(c => c.id));
      const migratedTasks = tasks.map(task => {
        if (task.categoryId && !validCategoryIds.has(task.categoryId)) {
          console.warn(`Task "${task.title}" had invalid category ID "${task.categoryId}", migrating to default category`);
          return { ...task, categoryId: uniqueCategories[0].id };
        }
        return task;
      });


      const migrated = migrateUserData({
        schemaVersion: parsed.schemaVersion,
        categories: uniqueCategories,
        tasks: migratedTasks,
        completedTasks: parsed.completedTasks || [],
        pomodoroSessions: parsed.pomodoroSessions || [],
        agentState: parsed.agentState || loadAgentState(),
        agentEvents: parsed.agentEvents || loadAgentEvents(),
        agentActions: parsed.agentActions || loadAgentActions(),
        memoryFacts: parsed.memoryFacts || loadMemoryFacts(),
        connectorHealth: parsed.connectorHealth || [],
        calendarConnection: parsed.calendarConnection || createDefaultCalendarConnection(parsed.settings?.calendarProvider || 'local'),
        musicState: parsed.musicState || createDefaultMusicState(parsed.settings?.musicProvider || 'local'),
        speechState: parsed.speechState || createDefaultSpeechState(parsed.settings?.sttProvider || 'browser'),
        notes: parsed.notes || { global: '', categories: {} },
        settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
        timeBlocks: parsed.timeBlocks || [],
      });

      return migrated;
    }
  } catch (error) {
    console.error('Error loading user data:', error);
  }

  // Return default data if nothing stored or error occurred
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    categories: DEFAULT_CATEGORIES,
    tasks: [],
    completedTasks: [],
    pomodoroSessions: [],
    agentState: loadAgentState(),
    agentEvents: [],
    agentActions: [],
    memoryFacts: [],
    connectorHealth: [],
    calendarConnection: createDefaultCalendarConnection(DEFAULT_SETTINGS.calendarProvider),
    musicState: createDefaultMusicState(DEFAULT_SETTINGS.musicProvider),
    speechState: createDefaultSpeechState(DEFAULT_SETTINGS.sttProvider),
    notes: { global: '', categories: {} },
    settings: DEFAULT_SETTINGS,
    timeBlocks: [],
  };
};

// Save user data to local storage
export const saveUserData = (userData: UserData): void => {
  try {
    const dataToSave: UserData = {
      ...userData,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToSave));
    if (userData.agentState) {
      saveAgentState(userData.agentState);
    }
    if (userData.agentEvents) {
      saveAgentEvents(userData.agentEvents);
    }
    if (userData.agentActions) {
      saveAgentActions(userData.agentActions);
    }
    if (userData.memoryFacts) {
      saveMemoryFacts(userData.memoryFacts);
    }
  } catch (error) {
    console.error('Error saving user data:', error);
  }
};

// Helper functions for managing specific data
export const saveCategory = (category: Category): void => {
  const userData = loadUserData();
  const existingIndex = userData.categories.findIndex(c => c.id === category.id);

  // Ensure category has all required fields
  const validatedCategory: Category = {
    id: category.id || generateId(),
    name: category.name || 'Unnamed Category',
    color: category.color || '#6B7280',
    icon: category.icon || '📁',
    created: category.created || new Date(),
  };

  if (existingIndex >= 0) {
    userData.categories[existingIndex] = validatedCategory;
  } else {
    userData.categories.push(validatedCategory);
  }

  saveUserData(userData);
};

export const deleteCategory = (categoryId: string): void => {
  const userData = loadUserData();
  userData.categories = userData.categories.filter(c => c.id !== categoryId);
  // Also delete tasks in this category
  userData.tasks = userData.tasks.filter(t => t.categoryId !== categoryId);
  saveUserData(userData);
};

export const saveTask = (task: Task): void => {
  const userData = loadUserData();
  const existingIndex = userData.tasks.findIndex(t => t.id === task.id);

  if (existingIndex >= 0) {
    userData.tasks[existingIndex] = { ...task, updated: new Date() };
  } else {
    userData.tasks.push(task);
  }

  saveUserData(userData);
};

export const deleteTask = (taskId: string): void => {
  const userData = loadUserData();
  userData.tasks = userData.tasks.filter(t => t.id !== taskId);
  userData.pomodoroSessions = userData.pomodoroSessions.filter(p => p.taskId !== taskId);
  saveUserData(userData);
};

export const savePomodoroSession = (session: PomodoroSession): void => {
  const userData = loadUserData();
  const existingIndex = userData.pomodoroSessions.findIndex(p => p.id === session.id);

  if (existingIndex >= 0) {
    userData.pomodoroSessions[existingIndex] = session;
  } else {
    userData.pomodoroSessions.push(session);
  }

  saveUserData(userData);
};

export const updateSettings = (settings: Partial<UserData['settings']>): void => {
  const userData = loadUserData();
  userData.settings = { ...userData.settings, ...settings };
  saveUserData(userData);
};

export const saveCompletedTask = (completedTask: CompletedTask): void => {
  const userData = loadUserData();
  const existingIndex = userData.completedTasks.findIndex(t => t.id === completedTask.id);

  if (existingIndex >= 0) {
    userData.completedTasks[existingIndex] = completedTask;
  } else {
    userData.completedTasks.push(completedTask);
  }

  saveUserData(userData);
};

// Generate unique IDs
export const generateId = (): string => {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
};



