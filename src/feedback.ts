/// <reference types="vite/client" />
import type { GameStats } from './types';
import { designs, type Design } from './design';

export const topics = ['Fehler melden', 'Verbesserungsvorschlag', 'Balancing', 'Grafik und Performance', 'Bedienung', 'Sonstiges'];
const env = import.meta.env;
export const config = {
  apiKey: env.VITE_FEEDBACK_API_KEY?.trim(),
  appId: env.VITE_FEEDBACK_APP_ID?.trim(),
  projectId: env.VITE_FEEDBACK_PROJECT_ID?.trim(),
};
export const siteKey = env.VITE_FEEDBACK_SITE_KEY?.trim();
export const enabled = !!(config.apiKey && config.appId && config.projectId && siteKey);

export function diagnostic(stats: GameStats | null, design: Design, ua: string) {
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' :
    /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Sonstige';
  const browser = /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' :
    /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Sonstige';
  return [
    designs[design].title, os + ' / ' + browser,
    stats ? [stats.difficulty, stats.gamePhase === 'playing' ? 'Q' + (stats.season + 1) + ' ' + stats.year : 'Ende 2040',
      stats.budget + ' €', 'Gewässergüte ' + stats.globalWrrl + ' %'].join(' · ') : 'Startmenü',
  ].join(' · ');
}

export interface Feedback {
  topic: string;
  rating: number;
  message: string;
  contact: string;
  context: string;
}

export async function submitFeedback(data: Feedback) {
  if (!enabled) throw new Error('not-configured');
  const { deliver } = await import('./feedbackFirebase');
  return deliver({ ...data, version: (env.VITE_GAME_VERSION || '2.1').slice(0, 40) });
}
