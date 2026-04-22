import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Wifi, WifiOff, CheckCircle, RefreshCw, Play, Square, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useTabbieSync } from '@/contexts/TabbieContext';

// ============================================================
// SERVO CONSTANTS
// ============================================================
const SERVO_LEFT = 15;
const SERVO_CENTER = 90;
const SERVO_RIGHT = 165;

// ============================================================
// MOCHI SOUND ENGINE (Web Audio API - port of Mochi firmware)
// Format: "NOTE DURATION GAP NOTE DURATION GAP ..."
// NOTE: C4, D5, AS4, etc. | DURATION: ms | GAP: ms silence after
// ============================================================
const NOTE_FREQS: Record<string, number> = {
  C4: 261.63, CS4: 277.18, D4: 293.66, DS4: 311.13, E4: 329.63,
  F4: 349.23, FS4: 369.99, G4: 392.00, GS4: 415.30, A4: 440.00,
  AS4: 466.16, B4: 493.88,
  C5: 523.25, CS5: 554.37, D5: 587.33, DS5: 622.25, E5: 659.25,
  F5: 698.46, FS5: 739.99, G5: 783.99, GS5: 830.61, A5: 880.00,
  AS5: 932.33, B5: 987.77,
  C6: 1046.50, D6: 1174.66, E6: 1318.51, G6: 1567.98,
};

function parseMochiSound(soundStr: string): Array<{ freq: number; dur: number; gap: number }> {
  const tokens = soundStr.trim().split(/\s+/);
  const notes: Array<{ freq: number; dur: number; gap: number }> = [];
  for (let i = 0; i < tokens.length; i += 3) {
    const note = tokens[i];
    const dur = parseInt(tokens[i + 1] || '100', 10);
    const gap = parseInt(tokens[i + 2] || '0', 10);
    const freq = NOTE_FREQS[note] ?? 0;
    if (freq > 0) notes.push({ freq, dur, gap });
  }
  return notes;
}

async function playMochiSound(soundStr: string): Promise<void> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  const ctx = new AudioCtx();
  const notes = parseMochiSound(soundStr);
  let t = ctx.currentTime;
  for (const { freq, dur, gap } of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur / 1000);
    osc.start(t);
    osc.stop(t + dur / 1000);
    t += (dur + gap) / 1000;
  }
  const waitMs = (t - ctx.currentTime) * 1000 + 100;
  return new Promise(resolve => setTimeout(resolve, waitMs));
}

// ============================================================
// MOCHI SOUNDS CATALOG (from Mochi firmware)
// ============================================================
const MOCHI_SOUNDS: Record<string, { label: string; sound: string }> = {
  ping:    { label: 'Ping',    sound: 'D5 120 0' },
  bounce:  { label: 'Bounce',  sound: 'C5 50 0 E5 50 0 C5 50 0' },
  alert:   { label: 'Alert',   sound: 'F4 100 0' },
  ding:    { label: 'Ding',    sound: 'C5 100 0' },
  pop:     { label: 'Pop',     sound: 'G4 80 0' },
  chime:   { label: 'Chime',   sound: 'E5 70 0 G5 70 0' },
  tick:    { label: 'Tick',    sound: 'A4 50 0' },
  wosh:    { label: 'Wosh',    sound: 'C5 50 0 E5 50 0 G5 50 0' },
  click:   { label: 'Click',   sound: 'C4 60 0' },
  mario:   { label: 'Mario',   sound: 'E5 100 20 E5 100 20 E5 100 60 C5 100 20 E5 100 60 G5 100 100 G4 100 100 C5 100 20 G4 100 60 E4 100 20 A4 100 20 B4 100 20 AS4 100 20 A4 100 60 G4 100 40 E5 100 20 G5 100 20 A5 100 20 F5 100 20 G5 100 20 E5 100 20 C5 100 20 D5 100 20 B4 100 100' },
  nokia:   { label: 'Nokia',   sound: 'E5 125 10 D5 125 10 FS4 125 10 GS4 125 10 CS5 125 10 B4 125 10 D4 125 10 E4 125 10 B4 125 10 AS4 125 10' },
  epic:    { label: 'Epic',    sound: 'C5 150 20 G4 150 20 C5 150 20 E5 150 20 G5 200 50 C6 250 50 G5 150 20 E5 150 20 C5 300 50' },
  mystery: { label: 'Mystery', sound: 'D4 100 20 F4 100 20 AS4 100 20 D5 100 20 C5 100 20 AS4 100 20 F4 100 20 D4 200 50' },
  tetete:  { label: 'Tè te te', sound: 'C5 200 50 D5 200 50 E5 200 50 F5 200 50 G5 400 100 G5 200 50 F5 200 50 E5 200 50 D5 200 50 C5 400 100' },
};

// ============================================================
// MOCHI ANIMATIONS CATALOG (67 PNGs in /mochi/)
// ============================================================
const MOCHI_GIFS: Record<string, string> = {
  'Gundam': 'Gundam.png',
  'Tanjiro': 'Tanjiro.png',
  'Pretentious': 'Pretentious.png',
  'Purple Flame': 'Purple Flame.png',
  'Titan': 'Titan.png',
  'Bee': 'Bee.png',
  'Crying Smile': 'Crying Smile.png',
  'Crying': 'Crying.png',
  'Awkward Laugh': 'Awkward Laugh.png',
  'Rotation': 'Rotation.png',
  'Spray Paint': 'Spray Paint.png',
  'Dasai': 'Dasai.png',
  'Default': 'Default.png',
  'Nezuko': 'Nezuko.png',
  'Road Rage': 'Road Rage.png',
  'Headlights': 'Headlights.png',
  'Cursed Smile': 'Cursed Smile.png',
  'Glitch': 'Glitch.png',
  'GTR Rain': 'GTR Rain.png',
  'Distracted': 'Distracted.png',
  'Cookie': 'Cookie.png',
  'Angry': 'Angry.png',
  'Banana': 'Banana.png',
  'Laugh': 'Laugh.png',
  'Sneeze': 'Sneeze.png',
  'Big Sneeze': 'Big Sneeze.png',
  'Smirk': 'Smirk.png',
  'Title': 'Title.png',
  'Keep it up': 'Keep it up.png',
  'Raspberry': 'Raspberry.png',
  'Love': 'Love.png',
  'Dumb Love': 'Dumb Love.png',
  'Neon Sign': 'Neon Sign.png',
  'MECHA DOC': 'MECHA DOC.png',
  'Music': 'Music.png',
  'Neon': 'Neon.png',
  'Pinky': 'Pinky.png',
  'Distracted 2': 'Distracted 2.png',
  'Look down': 'Look down.png',
  'Police': 'Police.png',
  'Pong': 'Pong.png',
  'Sakura': 'Sakura.png',
  'Blade': 'Blade.png',
  'Accel': 'Accel.png',
  'Sleepy': 'Sleepy.png',
  'Smile': 'Smile.png',
  'Revs': 'Revs.png',
  'Stars': 'Stars.png',
  'Hadouken Miss': 'Hadouken Miss.png',
  'Hadouken Hit': 'Hadouken Hit.png',
  'Sushi': 'Sushi.png',
  'Turbo': 'Turbo.png',
  'Tsurikawa': 'Tsurikawa.png',
  'Breaking': 'Breaking.png',
  'Upside down': 'Upside down.png',
  'UwU': 'UwU.png',
  'Equip': 'Equip.png',
  'Nose Smoke': 'Nose Smoke.png',
  'Nose Fire': 'Nose Fire.png',
  'Speed 2': 'Speed 2.png',
  'Yelling': 'Yelling.png',
  'Car': 'Car.png',
  'Intro 3': 'Intro 3.png',
  'LB': 'LB.png',
  'LB Intro': 'LB Intro.png',
  'LB Star': 'LB Star.png',
  'Speed 3': 'Speed 3.png',
};

// ============================================================
// SERVO PATTERNS
// ============================================================
const servoPatterns = {
  idle: {
    name: 'Idle',
    description: 'Every 4th loop',
    animationName: 'idle',
    keyframes: [
      { frame: 1, position: SERVO_CENTER, label: 'center' },
      { frame: 25, position: SERVO_LEFT, label: 'left' },
      { frame: 50, position: SERVO_CENTER, label: 'center' },
      { frame: 75, position: SERVO_RIGHT, label: 'right' },
      { frame: 90, position: SERVO_CENTER, label: 'center' },
    ],
    totalFrames: 97,
    fps: 12,
  },
  focus: {
    name: 'Focus',
    description: 'At 50% timer only',
    animationName: 'focus',
    keyframes: [
      { frame: 1, position: SERVO_CENTER, label: 'center' },
      { frame: 30, position: SERVO_LEFT + 15, label: 'slight left' },
      { frame: 50, position: SERVO_CENTER, label: 'center' },
    ],
    totalFrames: 65,
    fps: 8,
  },
  break: {
    name: 'Break',
    description: 'Every loop',
    animationName: 'break',
    keyframes: [
      { frame: 1, position: SERVO_CENTER, label: 'center' },
      { frame: 40, position: SERVO_LEFT, label: 'left' },
      { frame: 50, position: SERVO_RIGHT, label: 'right' },
      { frame: 60, position: SERVO_CENTER, label: 'center' },
    ],
    totalFrames: 65,
    fps: 8,
  },
  love: {
    name: 'Love/Complete',
    description: 'Celebratory wiggle',
    animationName: 'love',
    keyframes: [
      { frame: 5, position: SERVO_LEFT, label: 'left' },
      { frame: 15, position: SERVO_RIGHT, label: 'right' },
      { frame: 25, position: SERVO_LEFT, label: 'left' },
      { frame: 35, position: SERVO_RIGHT, label: 'right' },
      { frame: 45, position: SERVO_CENTER, label: 'center' },
    ],
    totalFrames: 65,
    fps: 8,
  },
  paused: {
    name: 'Paused (Angry)',
    description: 'Every 30 seconds',
    animationName: 'paused',
    keyframes: [
      { frame: 1, position: SERVO_CENTER, label: 'center' },
      { frame: 10, position: SERVO_LEFT, label: 'left' },
      { frame: 20, position: SERVO_RIGHT, label: 'right' },
      { frame: 30, position: SERVO_LEFT, label: 'left' },
      { frame: 40, position: SERVO_CENTER, label: 'center' },
    ],
    totalFrames: 45,
    fps: 10,
  },
  startup: {
    name: 'Startup',
    description: 'Once on boot',
    animationName: 'idle',
    keyframes: [
      { frame: 1, position: SERVO_CENTER, label: 'center' },
      { frame: 15, position: SERVO_LEFT, label: 'left' },
      { frame: 30, position: SERVO_RIGHT, label: 'right' },
      { frame: 45, position: SERVO_CENTER, label: 'center' },
    ],
    totalFrames: 53,
    fps: 8,
  },
};

interface TabbiePageProps {
  onPageChange?: (page: 'dashboard' | 'yourtabbie' | 'tasks' | 'reminders' | 'events' | 'notifications' | 'pomodoro' | 'calendar' | 'activity' | 'timetracking' | 'settings' | 'notes') => void;
  theme?: 'clean' | 'retro';
}

const TabbiePage: React.FC<TabbiePageProps> = ({ theme = 'clean' }) => {
  const {
    isConnected,
    isConnecting,
    tabbieStatus,
    connectionError,
    customIP,
    checkConnection,
    setCustomIP: setCustomIPContext,
    activityState,
    disconnect,
    sendAnimation,
    sendSound,
  } = useTabbieSync();

  const [localIP, setLocalIP] = React.useState(customIP);
  const [isResetting, setIsResetting] = React.useState(false);

  // ---- Servo Simulator ----
  const [selectedPattern, setSelectedPattern] = useState<keyof typeof servoPatterns>('idle');
  const [isPlaying, setIsPlaying] = useState(false);
  const [frame, setFrame] = useState(0);
  const [servoAngle, setServoAngle] = useState(SERVO_CENTER);
  const [activeKeyframeIndex, setActiveKeyframeIndex] = useState(-1);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ---- Mochi Gallery ----
  const [mochiSearch, setMochiSearch] = useState('');
  const [selectedMochi, setSelectedMochi] = useState<string | null>(null);
  const [mochiTab, setMochiTab] = useState<'gallery' | 'sounds'>('gallery');

  // ---- Mochi Sounds ----
  const [soundMuted, setSoundMuted] = useState(false);
  const [playingSound, setPlayingSound] = useState<string | null>(null);

  const handleResetWiFi = async () => {
    if (!confirm('This will clear WiFi settings and restart Tabbie in setup mode. Continue?')) return;
    setIsResetting(true);
    try {
      await fetch(`http://${customIP}/api/reset`, { method: 'POST' });
      disconnect();
    } catch {
      disconnect();
    }
    setIsResetting(false);
  };

  React.useEffect(() => {
    setLocalIP(customIP);
  }, [customIP]);

  // ---- Servo animation loop ----
  useEffect(() => {
    if (!isPlaying) return;
    const pattern = servoPatterns[selectedPattern];
    const msPerFrame = 1000 / pattern.fps;
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => {
      setFrame(prevFrame => {
        const nextFrame = prevFrame + 1;
        const keyframeIdx = pattern.keyframes.findIndex(kf => kf.frame === nextFrame);
        if (keyframeIdx !== -1) {
          setServoAngle(pattern.keyframes[keyframeIdx].position);
          setActiveKeyframeIndex(keyframeIdx);
        }
        if (nextFrame >= pattern.totalFrames) {
          setActiveKeyframeIndex(-1);
          return 0;
        }
        return nextFrame;
      });
    }, msPerFrame);
    return () => {
      if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
    };
  }, [isPlaying, selectedPattern]);

  const startSimulation = () => {
    setFrame(0); setServoAngle(SERVO_CENTER); setActiveKeyframeIndex(-1); setIsPlaying(true);
  };
  const stopSimulation = () => {
    setIsPlaying(false);
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
  };
  const resetSimulation = () => {
    stopSimulation(); setFrame(0); setServoAngle(SERVO_CENTER); setActiveKeyframeIndex(-1);
  };
  const playAndSendToTabbie = () => {
    startSimulation();
    if (isConnected) {
      const pattern = servoPatterns[selectedPattern];
      sendAnimation(pattern.animationName, `Testing ${selectedPattern}`);
    }
  };

  const sendServoPosition = async (position: number | string) => {
    if (!isConnected) return;
    try {
      await fetch(`http://${customIP}/api/servo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ position }),
      });
      const angle = typeof position === 'string'
        ? (position === 'left' ? SERVO_LEFT : position === 'right' ? SERVO_RIGHT : SERVO_CENTER)
        : position;
      setServoAngle(angle);
    } catch { /* ignore */ }
  };

  const formatUptime = (uptime: number) => {
    const seconds = Math.floor(uptime / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
    return `${seconds}s`;
  };

  // ---- Mochi Gallery ----
  const filteredMochi = Object.entries(MOCHI_GIFS).filter(([name]) =>
    name.toLowerCase().includes(mochiSearch.toLowerCase())
  );

  const handleMochiSelect = useCallback((name: string) => {
    setSelectedMochi(name);
    if (isConnected) {
      sendAnimation('idle', `Mochi: ${name}`);
    }
  }, [isConnected, sendAnimation]);

  // ---- Mochi Sounds ----
  const handlePlaySound = useCallback(async (key: string) => {
    if (soundMuted) return;
    setPlayingSound(key);
    const { sound } = MOCHI_SOUNDS[key];
    await playMochiSound(sound);
    if (isConnected && sendSound) {
      sendSound(sound);
    }
    setPlayingSound(null);
  }, [soundMuted, isConnected, sendSound]);

  const cardClass = theme === 'retro'
    ? 'border-2 border-black rounded-2xl shadow-[4px_4px_0_0_rgba(0,0,0,0.3)]'
    : '';

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="bg-card border-b">
        <div className="max-w-6xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
                🤖 Tabbie
                {isConnected ? <Wifi className="h-5 w-5 text-green-500" /> : <WifiOff className="h-5 w-5 text-red-500" />}
              </h1>
              <p className="text-muted-foreground text-sm">{isConnected ? 'Connected' : 'Not connected'}</p>
            </div>
            {isConnected && (
              <Button onClick={checkConnection} disabled={isConnecting} variant="outline" size="sm">
                <RefreshCw className={`h-4 w-4 mr-2 ${isConnecting ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-6 py-8 space-y-6">

        {/* Not Connected */}
        {!isConnected && (
          <Card className={cardClass}>
            <CardHeader className="pb-4">
              <CardTitle className="text-lg">Connect to Tabbie</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Press the <strong>BOOT button</strong> on your Tabbie to see the IP address, then enter it below.
              </p>
              <div className="flex gap-2">
                <Input
                  placeholder="tabbie.local or IP address"
                  value={localIP}
                  onChange={(e) => setLocalIP(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { setCustomIPContext(localIP); checkConnection(); }
                  }}
                  className="flex-1"
                />
                <Button onClick={() => { setCustomIPContext(localIP); checkConnection(); }} disabled={isConnecting}>
                  {isConnecting ? 'Connecting...' : 'Connect'}
                </Button>
              </div>
              {connectionError && <p className="text-sm text-red-600 dark:text-red-400">{connectionError}</p>}
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">First time setup?</summary>
                <div className="mt-2 pl-4 border-l-2 border-muted space-y-1 text-muted-foreground">
                  <p>1. Connect to <strong>"Tabbie-Setup"</strong> WiFi</p>
                  <p>2. Open <strong>192.168.4.1</strong> in browser</p>
                  <p>3. Select your WiFi and enter password</p>
                  <p>4. Tabbie will connect and show its IP</p>
                </div>
              </details>
            </CardContent>
          </Card>
        )}

        {/* Connected status */}
        {isConnected && tabbieStatus && (
          <Card className={cardClass}>
            <CardHeader className="pb-4">
              <CardTitle className="text-lg flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-green-500" />
                Connected
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-xs text-muted-foreground">State</div>
                  <div className="font-medium">
                    {activityState === 'focus' && <span className="text-red-500">🍅 Focus</span>}
                    {activityState === 'break' && <span className="text-green-500">☕ Break</span>}
                    {activityState === 'complete' && <span className="text-blue-500">✅ Complete</span>}
                    {activityState === 'paused' && <span className="text-orange-500">⏸️ Paused</span>}
                    {activityState === 'idle' && <span className="text-gray-500">💤 Idle</span>}
                    {activityState === 'music' && <span className="text-purple-500">🎵 Music</span>}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">IP</div>
                  <div className="font-medium font-mono text-sm">{tabbieStatus.ip}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Uptime</div>
                  <div className="font-medium">{formatUptime(tabbieStatus.uptime)}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Animation</div>
                  <div className="font-medium capitalize">{tabbieStatus.animation}</div>
                </div>
              </div>
              {tabbieStatus.task && (
                <div className="mt-4 p-2 bg-muted rounded text-sm">
                  <span className="text-muted-foreground">Task:</span> {tabbieStatus.task}
                </div>
              )}
              <div className="mt-4 pt-4 border-t">
                <Button variant="ghost" size="sm" onClick={handleResetWiFi} disabled={isResetting}
                  className="text-muted-foreground hover:text-destructive">
                  {isResetting ? 'Resetting...' : 'Reset WiFi'}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ============================================================
            MOCHI SECTION
        ============================================================ */}
        <Card className={cardClass}>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              😊 Mochi Expressions
              <span className="text-xs font-normal text-muted-foreground ml-1">from themochi.huykhong.com</span>
            </CardTitle>
            <div className="flex gap-2 mt-2">
              <button
                onClick={() => setMochiTab('gallery')}
                className={`px-3 py-1 rounded text-sm font-medium transition-colors ${mochiTab === 'gallery' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
              >
                🖼️ Gallery ({Object.keys(MOCHI_GIFS).length})
              </button>
              <button
                onClick={() => setMochiTab('sounds')}
                className={`px-3 py-1 rounded text-sm font-medium transition-colors ${mochiTab === 'sounds' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
              >
                🔊 Sounds ({Object.keys(MOCHI_SOUNDS).length})
              </button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">

            {/* Gallery Tab */}
            {mochiTab === 'gallery' && (
              <>
                <Input
                  placeholder="Search expressions..."
                  value={mochiSearch}
                  onChange={(e) => setMochiSearch(e.target.value)}
                  className="w-full"
                />
                {selectedMochi && (
                  <div className="flex items-center gap-3 p-3 bg-muted rounded-lg">
                    <img
                      src={`/mochi/${encodeURIComponent(MOCHI_GIFS[selectedMochi])}`}
                      alt={selectedMochi}
                      className="w-16 h-16 object-contain rounded"
                    />
                    <div>
                      <div className="font-medium">{selectedMochi}</div>
                      <div className="text-xs text-muted-foreground">
                        {isConnected ? '✓ Sent to Tabbie' : 'Preview only (not connected)'}
                      </div>
                    </div>
                    <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setSelectedMochi(null)}>✕</Button>
                  </div>
                )}
                <div className="grid grid-cols-4 gap-2 max-h-80 overflow-y-auto pr-1">
                  {filteredMochi.map(([name, file]) => (
                    <button
                      key={name}
                      onClick={() => handleMochiSelect(name)}
                      className={`flex flex-col items-center gap-1 p-2 rounded-lg border transition-all hover:border-primary hover:bg-primary/5
                        ${selectedMochi === name ? 'border-primary bg-primary/10 ring-2 ring-primary ring-offset-1' : 'border-transparent bg-muted/50'}`}
                      title={name}
                    >
                      <img
                        src={`/mochi/${encodeURIComponent(file)}`}
                        alt={name}
                        className="w-12 h-12 object-contain"
                        loading="lazy"
                      />
                      <span className="text-xs text-center leading-tight line-clamp-2">{name}</span>
                    </button>
                  ))}
                  {filteredMochi.length === 0 && (
                    <div className="col-span-4 text-center text-muted-foreground py-8">No expressions found</div>
                  )}
                </div>
                <p className="text-xs text-muted-foreground text-center">
                  Reference previews from Mochi. Tabbie uses its own OLED animations.
                </p>
              </>
            )}

            {/* Sounds Tab */}
            {mochiTab === 'sounds' && (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    Mochi-style sounds via Web Audio API{isConnected && sendSound ? ' + Tabbie buzzer' : ''}
                  </p>
                  <button
                    onClick={() => setSoundMuted(m => !m)}
                    className="p-1.5 rounded hover:bg-muted transition-colors"
                    title={soundMuted ? 'Unmute' : 'Mute'}
                  >
                    {soundMuted ? <VolumeX className="h-4 w-4 text-muted-foreground" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {Object.entries(MOCHI_SOUNDS).map(([key, { label }]) => (
                    <button
                      key={key}
                      onClick={() => handlePlaySound(key)}
                      disabled={soundMuted || playingSound !== null}
                      className={`px-3 py-2 rounded-lg border text-sm font-medium transition-all
                        ${playingSound === key
                          ? 'bg-primary text-primary-foreground border-primary animate-pulse'
                          : 'bg-muted/50 border-transparent hover:border-primary hover:bg-primary/5'
                        }
                        disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                      {playingSound === key ? '▶ ' : ''}{label}
                    </button>
                  ))}
                </div>
                {isConnected && !sendSound && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    ⚠️ Tabbie firmware needs buzzer support on GPIO 25 to play sounds on device.
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* ============================================================
            SERVO SIMULATION
        ============================================================ */}
        <Card className={cardClass}>
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">🎮 Servo Movement Simulator</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Pattern Selector */}
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(servoPatterns) as Array<keyof typeof servoPatterns>).map((key) => (
                <button
                  key={key}
                  onClick={() => { setSelectedPattern(key); resetSimulation(); }}
                  className={`p-2 rounded-lg border text-sm font-medium transition-all
                    ${selectedPattern === key
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted/50 border-transparent hover:border-primary hover:bg-primary/5'
                    }`}
                >
                  {servoPatterns[key].name}
                </button>
              ))}
            </div>

            {/* Servo Visual */}
            <div className="flex flex-col items-center gap-3">
              <div className="text-xs text-muted-foreground">{servoPatterns[selectedPattern].description}</div>
              <div className="relative w-48 h-24">
                <svg viewBox="0 0 200 100" className="w-full h-full">
                  <path d="M 10 90 A 90 90 0 0 1 190 90" fill="none" stroke="hsl(var(--muted))" strokeWidth="8" strokeLinecap="round" />
                  <path d="M 10 90 A 90 90 0 0 1 190 90" fill="none" stroke="hsl(var(--primary))" strokeWidth="8" strokeLinecap="round"
                    strokeDasharray={`${((servoAngle - SERVO_LEFT) / (SERVO_RIGHT - SERVO_LEFT)) * 283} 283`} />
                  {(() => {
                    const angle = ((servoAngle - SERVO_LEFT) / (SERVO_RIGHT - SERVO_LEFT)) * 180 - 90;
                    const rad = (angle * Math.PI) / 180;
                    const x2 = 100 + 70 * Math.cos(rad);
                    const y2 = 90 + 70 * Math.sin(rad);
                    return <line x1="100" y1="90" x2={x2} y2={y2} stroke="hsl(var(--primary))" strokeWidth="3" strokeLinecap="round" />;
                  })()}
                  <circle cx="100" cy="90" r="6" fill="hsl(var(--primary))" />
                  <text x="10" y="100" fontSize="10" fill="hsl(var(--muted-foreground))">L</text>
                  <text x="92" y="12" fontSize="10" fill="hsl(var(--muted-foreground))">C</text>
                  <text x="182" y="100" fontSize="10" fill="hsl(var(--muted-foreground))">R</text>
                </svg>
              </div>
              <div className="text-sm font-mono font-bold">{servoAngle}°</div>

              <div className="w-full space-y-2">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Frame {frame}</span>
                  <span>{servoPatterns[selectedPattern].fps} fps</span>
                  <span>{servoPatterns[selectedPattern].totalFrames} total</span>
                </div>
                <div className="relative h-2 bg-muted rounded-full overflow-hidden">
                  <div className="h-full bg-primary rounded-full transition-all"
                    style={{ width: `${(frame / servoPatterns[selectedPattern].totalFrames) * 100}%` }} />
                </div>
                <div className="relative h-4">
                  {servoPatterns[selectedPattern].keyframes.map((kf, i) => (
                    <div
                      key={i}
                      className={`absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 cursor-pointer
                        ${activeKeyframeIndex === i
                          ? 'bg-primary border-primary scale-125'
                          : frame >= kf.frame
                            ? 'bg-primary/60 border-primary/60'
                            : 'bg-background border-muted-foreground/50'
                        }`}
                      style={{ left: `calc(${(kf.frame / servoPatterns[selectedPattern].totalFrames) * 100}% - 8px)` }}
                      title={`Frame ${kf.frame}: ${kf.label} (${kf.position}°)`}
                      onClick={() => { setFrame(kf.frame); setServoAngle(kf.position); setActiveKeyframeIndex(i); }}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {servoPatterns[selectedPattern].keyframes.map((kf, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        setFrame(kf.frame); setServoAngle(kf.position); setActiveKeyframeIndex(i);
                        if (isConnected) sendServoPosition(kf.position);
                      }}
                      className={`px-2 py-1 rounded text-xs transition-colors
                        ${activeKeyframeIndex === i
                          ? 'bg-primary text-primary-foreground ring-2 ring-primary ring-offset-1'
                          : frame >= kf.frame
                            ? 'bg-primary/20 text-foreground'
                            : 'bg-muted text-muted-foreground hover:bg-muted/80'
                        }`}
                    >
                      F{kf.frame}: {kf.label} ({kf.position}°)
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={isPlaying ? stopSimulation : playAndSendToTabbie}
                variant={isPlaying ? 'destructive' : 'default'} className="flex-1">
                {isPlaying ? <><Square className="h-4 w-4 mr-2" />Stop</> : <><Play className="h-4 w-4 mr-2" />{isConnected ? 'Play & Send to Tabbie' : 'Play Preview'}</>}
              </Button>
              <Button onClick={resetSimulation} variant="outline" disabled={isPlaying} title="Reset">
                <RotateCcw className="h-4 w-4" />
              </Button>
            </div>

            <div className={`text-xs text-center py-2 px-3 rounded ${isConnected ? 'bg-green-500/10 text-green-600' : 'bg-muted text-muted-foreground'}`}>
              {isConnected ? `✓ Connected to Tabbie (${customIP}) - animations will sync` : 'Not connected - preview only mode'}
            </div>

            {isConnected && (
              <div className="pt-4 border-t space-y-3">
                <div className="text-sm font-medium">Direct Servo Control</div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" className="flex-1" onClick={() => sendServoPosition('left')}>
                    ← Left ({SERVO_LEFT}°)
                  </Button>
                  <Button variant="outline" size="sm" className="flex-1" onClick={() => sendServoPosition('center')}>
                    Center ({SERVO_CENTER}°)
                  </Button>
                  <Button variant="outline" size="sm" className="flex-1" onClick={() => sendServoPosition('right')}>
                    Right ({SERVO_RIGHT}°) →
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

      </div>
    </div>
  );
};

export default TabbiePage;
