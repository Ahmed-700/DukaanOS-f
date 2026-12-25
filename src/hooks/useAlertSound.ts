import { useCallback } from 'react';

const SRC = '/sounds/dukaanos-alert.wav';
let audioEl: HTMLAudioElement | null = null;
let ctx: AudioContext | null = null;
let unlocked = false;

/**
 * Browsers block audio until a user gesture. Call once from any tap (AppShell does this) so
 * later alerts can chime. Uses the bundled WAV; falls back to a synthesised Web Audio chime.
 */
export function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  try {
    audioEl ??= new Audio(SRC);
    audioEl.preload = 'auto';
    audioEl.load();
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AC) {
      ctx ??= new AC();
      void ctx.resume();
    }
  } catch {
    /* ignore */
  }
}

function synthChime() {
  if (!ctx) return;
  const now = ctx.currentTime;
  [783.99, 1174.66, 1567.98].forEach((f, i) => {
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    const t = now + i * 0.11;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.22, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(t);
    osc.stop(t + 0.75);
  });
}

export async function playAlertChime() {
  if (document.visibilityState !== 'visible') return; // background: the OS notification handles sound
  try {
    audioEl ??= new Audio(SRC);
    audioEl.currentTime = 0;
    await audioEl.play();
  } catch {
    synthChime();
  }
  navigator.vibrate?.([60, 40, 60]);
}

export function useAlertSound() {
  return useCallback(() => void playAlertChime(), []);
}
