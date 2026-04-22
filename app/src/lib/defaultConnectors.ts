import type { ConnectorHealthSnapshot, ConnectorPermission } from '@/types/todo';
import type { ConnectorDefinition } from '@/lib/connectors';

type RuntimeCallbacks = {
  runCalendarTool: ConnectorDefinition['tools'][number]['execute'];
  runMusicTool: ConnectorDefinition['tools'][number]['execute'];
  runNewsTool: ConnectorDefinition['tools'][number]['execute'];
};

const buildHealth = ({
  connectorId,
  displayName,
  description,
  status,
  message,
  toolNames,
  permissions,
}: Omit<ConnectorHealthSnapshot, 'checkedAt'>): ConnectorHealthSnapshot => ({
  connectorId,
  displayName,
  description,
  status,
  message,
  checkedAt: new Date(),
  toolNames,
  permissions,
});

const arg = (
  name: string,
  type: 'string' | 'number' | 'boolean' | 'object',
  required = false,
  description?: string
) => ({ name, type, required, description });

export const createDefaultConnectorDefinitions = (
  callbacks: RuntimeCallbacks
): ConnectorDefinition[] => {
  const calendarPermissions: ConnectorPermission[] = ['calendar.read', 'calendar.write'];
  const musicPermissions: ConnectorPermission[] = ['music.control'];
  const newsPermissions: ConnectorPermission[] = ['news.read'];

  return [
    {
      id: 'calendar',
      displayName: 'Calendar Connector',
      description: 'Agenda local-first con Google Calendar opcional.',
      intents: ['create_event', 'move_event', 'list_today', 'cancel_event'],
      tools: [
        {
          name: 'create_event',
          args: [arg('title', 'string', true), arg('date', 'string', true), arg('startTime', 'number', true), arg('duration', 'number', true)],
          description: 'Crear eventos',
          permissions: ['calendar.write'],
          execute: callbacks.runCalendarTool,
        },
        {
          name: 'move_event',
          args: [arg('title', 'string', true), arg('date', 'string', true), arg('startTime', 'number', true)],
          description: 'Mover eventos',
          permissions: ['calendar.write'],
          execute: callbacks.runCalendarTool,
        },
        {
          name: 'list_today',
          args: [arg('date', 'string', false)],
          description: 'Listar agenda diaria',
          permissions: ['calendar.read'],
          execute: callbacks.runCalendarTool,
        },
        {
          name: 'cancel_event',
          args: [arg('title', 'string', true)],
          description: 'Cancelar eventos',
          permissions: ['calendar.write'],
          execute: callbacks.runCalendarTool,
        },
      ],
      healthCheck: currentUserData => buildHealth({
        connectorId: 'calendar',
        displayName: 'Calendar Connector',
        description: 'Agenda local-first con Google Calendar opcional.',
        status: currentUserData.settings.calendarProvider === 'google' && !currentUserData.calendarConnection?.connected ? 'degraded' : 'healthy',
        message: currentUserData.settings.calendarProvider === 'google'
          ? currentUserData.calendarConnection?.connected
            ? `Google Calendar conectado${currentUserData.calendarConnection.email ? ` como ${currentUserData.calendarConnection.email}` : ''}.`
            : 'Google Calendar seleccionado, pero sin OAuth activo.'
          : 'Proveedor local activo.',
        toolNames: ['create_event', 'move_event', 'list_today', 'cancel_event'],
        permissions: calendarPermissions,
      }),
    },
    {
      id: 'music',
      displayName: 'Music Connector',
      description: 'Controla reproduccion Spotify con fallback local.',
      intents: ['play_song', 'play_artist', 'pause', 'next_track', 'set_volume'],
      tools: [
        {
          name: 'play_song',
          args: [arg('query', 'string', true)],
          description: 'Reproducir pista',
          permissions: musicPermissions,
          execute: callbacks.runMusicTool,
        },
        {
          name: 'play_artist',
          args: [arg('query', 'string', true)],
          description: 'Reproducir artista',
          permissions: musicPermissions,
          execute: callbacks.runMusicTool,
        },
        {
          name: 'pause',
          args: [],
          description: 'Pausar reproduccion',
          permissions: musicPermissions,
          execute: callbacks.runMusicTool,
        },
        {
          name: 'next_track',
          args: [],
          description: 'Siguiente pista',
          permissions: musicPermissions,
          execute: callbacks.runMusicTool,
        },
        {
          name: 'set_volume',
          args: [arg('value', 'number', true)],
          description: 'Ajustar volumen',
          permissions: musicPermissions,
          execute: callbacks.runMusicTool,
        },
      ],
      healthCheck: currentUserData => buildHealth({
        connectorId: 'music',
        displayName: 'Music Connector',
        description: 'Controla reproduccion Spotify con fallback local.',
        status: currentUserData.settings.musicProvider === 'spotify' && currentUserData.musicState?.playbackMode !== 'spotify' ? 'degraded' : 'healthy',
        message: currentUserData.settings.musicProvider === 'spotify'
          ? currentUserData.musicState?.playbackMode === 'spotify'
            ? `Spotify activo${currentUserData.musicState.deviceName ? ` en ${currentUserData.musicState.deviceName}` : ''}.`
            : 'Spotify seleccionado, pero reproduciendo en fallback local.'
          : 'Proveedor local activo.',
        toolNames: ['play_song', 'play_artist', 'pause', 'next_track', 'set_volume'],
        permissions: musicPermissions,
      }),
    },
    {
      id: 'news',
      displayName: 'News Connector',
      description: 'Construye briefings y consultas por tema sobre feeds RSS reales.',
      intents: ['daily_briefing', 'news_about_topic'],
      tools: [
        {
          name: 'daily_briefing',
          args: [arg('mode', 'string', false)],
          description: 'Resumen diario',
          permissions: newsPermissions,
          execute: callbacks.runNewsTool,
        },
        {
          name: 'news_about_topic',
          args: [arg('topic', 'string', true), arg('mode', 'string', false)],
          description: 'Noticias por tema',
          permissions: newsPermissions,
          execute: callbacks.runNewsTool,
        },
      ],
      healthCheck: currentUserData => buildHealth({
        connectorId: 'news',
        displayName: 'News Connector',
        description: 'Construye briefings y consultas por tema sobre feeds RSS reales.',
        status: currentUserData.newsState?.lastFetchedAt ? 'healthy' : 'degraded',
        message: currentUserData.newsState?.lastFetchedAt
          ? `Ultima actualizacion: ${new Date(currentUserData.newsState.lastFetchedAt).toLocaleString()}.`
          : `Proveedor activo: ${currentUserData.settings.newsProvider || 'rss'}. Aun sin sincronizar.`,
        toolNames: ['daily_briefing', 'news_about_topic'],
        permissions: newsPermissions,
      }),
    },
  ];
};
