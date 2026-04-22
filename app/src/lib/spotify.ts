export interface SpotifySession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

const STORAGE_KEY = 'tabbie_spotify_session';
const VERIFIER_KEY = 'tabbie_spotify_pkce_verifier';
const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'streaming',
];

const encode = (value: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(value)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const createVerifier = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(48)))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');

const createChallenge = async (verifier: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return encode(digest);
};

export const loadSpotifySession = (): SpotifySession | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) as SpotifySession : null;
  } catch {
    return null;
  }
};

export const saveSpotifySession = (session: SpotifySession | null) => {
  if (!session) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
};

export const isSpotifyAvailable = () => Boolean(import.meta.env.VITE_SPOTIFY_CLIENT_ID);

export const beginSpotifyAuth = async () => {
  const clientId = import.meta.env.VITE_SPOTIFY_CLIENT_ID;
  if (!clientId) {
    throw new Error('Spotify no esta configurado en este entorno.');
  }

  const verifier = createVerifier();
  localStorage.setItem(VERIFIER_KEY, verifier);
  const challenge = await createChallenge(verifier);
  const redirectUri = `${window.location.origin}${window.location.pathname}`;

  const url = new URL('https://accounts.spotify.com/authorize');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('scope', SCOPES.join(' '));

  window.location.assign(url.toString());
};

export const maybeCompleteSpotifyAuth = async () => {
  const code = new URLSearchParams(window.location.search).get('code');
  if (!code) return null;

  const clientId = import.meta.env.VITE_SPOTIFY_CLIENT_ID;
  const verifier = localStorage.getItem(VERIFIER_KEY);
  if (!clientId || !verifier) {
    throw new Error('Falta el verifier PKCE de Spotify.');
  }

  const redirectUri = `${window.location.origin}${window.location.pathname}`;
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }),
  });

  if (!response.ok) {
    throw new Error('No se pudo completar la autenticacion de Spotify.');
  }

  const payload = await response.json() as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };

  const session = {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token,
    expiresAt: Date.now() + payload.expires_in * 1000,
  };

  saveSpotifySession(session);
  localStorage.removeItem(VERIFIER_KEY);
  window.history.replaceState({}, document.title, window.location.pathname);
  return session;
};

const refreshSpotifySession = async (session: SpotifySession) => {
  const clientId = import.meta.env.VITE_SPOTIFY_CLIENT_ID;
  if (!clientId) {
    throw new Error('Spotify no esta configurado en este entorno.');
  }

  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
    }),
  });

  if (!response.ok) {
    throw new Error('No se pudo refrescar el token de Spotify.');
  }

  const payload = await response.json() as {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
  };

  const next = {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token || session.refreshToken,
    expiresAt: Date.now() + payload.expires_in * 1000,
  };

  saveSpotifySession(next);
  return next;
};

const ensureSpotifySession = async () => {
  const session = loadSpotifySession();
  if (!session) {
    throw new Error('Spotify no esta autenticado.');
  }

  if (session.expiresAt > Date.now() + 30_000) {
    return session;
  }

  return refreshSpotifySession(session);
};

const spotifyRequest = async <T>(path: string, init: RequestInit = {}) => {
  const session = await ensureSpotifySession();
  const response = await fetch(`https://api.spotify.com/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (!response.ok && response.status !== 204) {
    throw new Error(`Spotify API fallo con status ${response.status}.`);
  }

  if (response.status === 204) {
    return null as T;
  }

  return response.json() as Promise<T>;
};

export const searchSpotifyTracks = async (query: string) => {
  const payload = await spotifyRequest<{ tracks?: { items?: Array<{ uri: string; name: string; artists: Array<{ name: string }> }> } }>(
    `/search?type=track&limit=5&q=${encodeURIComponent(query)}`
  );
  return payload.tracks?.items || [];
};

export const getSpotifyPlaybackState = async () => {
  return spotifyRequest<{ is_playing?: boolean; device?: { name?: string; volume_percent?: number }; item?: { name?: string; artists?: Array<{ name: string }> } }>(
    '/me/player'
  );
};

export const playSpotifyUri = async (uri: string) => {
  await spotifyRequest('/me/player/play', {
    method: 'PUT',
    body: JSON.stringify({ uris: [uri] }),
  });
};

export const pauseSpotifyPlayback = async () => {
  await spotifyRequest('/me/player/pause', { method: 'PUT' });
};

export const nextSpotifyTrack = async () => {
  await spotifyRequest('/me/player/next', { method: 'POST' });
};

export const setSpotifyVolume = async (volumePercent: number) => {
  await spotifyRequest(`/me/player/volume?volume_percent=${volumePercent}`, { method: 'PUT' });
};
