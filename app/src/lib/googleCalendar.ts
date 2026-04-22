export interface GoogleCalendarSession {
  accessToken: string;
  expiresAt: number;
  email?: string | null;
}

const STORAGE_KEY = 'tabbie_google_calendar_session';
const SCOPES = 'https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/calendar.events';

export const loadGoogleCalendarSession = (): GoogleCalendarSession | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GoogleCalendarSession;
    if (!parsed.accessToken || !parsed.expiresAt) return null;
    return parsed;
  } catch {
    return null;
  }
};

export const saveGoogleCalendarSession = (session: GoogleCalendarSession | null) => {
  if (!session) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
};

export const isGoogleCalendarAvailable = () =>
  Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID) && Boolean(window.google?.accounts?.oauth2);

export const requestGoogleCalendarAccess = async (): Promise<GoogleCalendarSession> => {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const oauth2 = window.google?.accounts?.oauth2;
  if (!clientId || !oauth2) {
    throw new Error('Google Calendar OAuth no esta configurado en este entorno.');
  }

  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES,
      callback: async tokenResponse => {
        if (!tokenResponse.access_token || !tokenResponse.expires_in) {
          reject(new Error('Google Calendar no devolvio un token valido.'));
          return;
        }

        const profileResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
        });

        const profile = profileResponse.ok ? await profileResponse.json() as { email?: string } : {};
        const session = {
          accessToken: tokenResponse.access_token,
          expiresAt: Date.now() + (tokenResponse.expires_in * 1000),
          email: profile.email || null,
        };

        saveGoogleCalendarSession(session);
        resolve(session);
      },
      error_callback: error => reject(new Error(error.message || 'No se pudo iniciar OAuth de Google Calendar.')),
    });

    client.requestAccessToken({ prompt: 'consent' });
  });
};

const ensureSession = async () => {
  const current = loadGoogleCalendarSession();
  if (current && current.expiresAt > Date.now() + 30_000) {
    return current;
  }

  return requestGoogleCalendarAccess();
};

const request = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  const session = await ensureSession();
  const response = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.accessToken}`,
      ...(init.headers || {}),
    },
  });

  if (!response.ok) {
    throw new Error(`Google Calendar API fallo con status ${response.status}.`);
  }

  return response.json() as Promise<T>;
};

export interface ExternalCalendarEvent {
  id: string;
  summary: string;
  start: string;
  end: string;
}

export const listGoogleCalendarEvents = async (timeMin: string, timeMax: string) => {
  const payload = await request<{ items?: Array<{ id: string; summary?: string; start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string } }> }>(
    `/calendars/primary/events?singleEvents=true&orderBy=startTime&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`
  );

  return (payload.items || []).map(event => ({
    id: event.id,
    summary: event.summary || 'Evento',
    start: event.start?.dateTime || `${event.start?.date || timeMin}T09:00:00`,
    end: event.end?.dateTime || `${event.end?.date || timeMax}T10:00:00`,
  } satisfies ExternalCalendarEvent));
};

export const createGoogleCalendarEvent = async (summary: string, start: string, end: string) => {
  return request<{ id: string }>(`/calendars/primary/events`, {
    method: 'POST',
    body: JSON.stringify({
      summary,
      start: { dateTime: start },
      end: { dateTime: end },
    }),
  });
};

export const updateGoogleCalendarEvent = async (eventId: string, summary: string, start: string, end: string) => {
  return request<{ id: string }>(`/calendars/primary/events/${eventId}`, {
    method: 'PUT',
    body: JSON.stringify({
      summary,
      start: { dateTime: start },
      end: { dateTime: end },
    }),
  });
};

export const deleteGoogleCalendarEvent = async (eventId: string) => {
  const session = await ensureSession();
  const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${eventId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error(`No se pudo borrar el evento ${eventId}.`);
  }
};
