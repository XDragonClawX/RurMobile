/// <reference types="vite/client" />
import firebaseConfig from '../firebase-applet-config.json';
import type { GameStats } from './types';
import { designs, type Design } from './design';

export const topics = [
  'Fehler melden',
  'Verbesserungsvorschlag',
  'Balancing',
  'Grafik und Performance',
  'Bedienung',
  'Sonstiges',
] as const;

export type FeedbackStatus = 'pending' | 'reviewed' | 'done';

export const FEEDBACK_LIMITS = {
  messageMin: 3,
  messageMax: 1000,
  contactMax: 160,
  contextMax: 300,
  versionMax: 40,
} as const;
export const CONTACT_PATTERN = /^$|^[^@\s]+@[^@\s]+[.][^@\s]+$/;

const env = import.meta.env;

export const config = {
  apiKey: env.VITE_FEEDBACK_API_KEY?.trim() || firebaseConfig.apiKey,
  appId: env.VITE_FEEDBACK_APP_ID?.trim() || firebaseConfig.appId,
  projectId: env.VITE_FEEDBACK_PROJECT_ID?.trim() || firebaseConfig.projectId,
  authDomain: env.VITE_FEEDBACK_AUTH_DOMAIN?.trim() || firebaseConfig.authDomain,
  firestoreDatabaseId: env.VITE_FEEDBACK_DATABASE_ID?.trim() || firebaseConfig.firestoreDatabaseId,
};

export const siteKey = env.VITE_FEEDBACK_SITE_KEY?.trim() || firebaseConfig.recaptchaSiteKey?.trim();

export const enabled = !!(config.apiKey && config.appId && config.projectId && config.firestoreDatabaseId);

export function diagnostic(stats: GameStats | null, design: Design, ua: string) {
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Sonstige';
  const browser = /Edg/.test(ua)
    ? 'Edge'
    : /Firefox|FxiOS/.test(ua)
      ? 'Firefox'
      : /Chrome|CriOS/.test(ua)
        ? 'Chrome'
        : /Safari/.test(ua)
          ? 'Safari'
          : 'Sonstige';
  return [
    designs[design].title,
    os + ' / ' + browser,
    stats
      ? [
          stats.difficulty,
          stats.gamePhase === 'playing' ? 'Q' + (stats.season + 1) + ' ' + stats.year : 'Ende 2040',
          stats.budget + ' €',
          'Gewässergüte ' + stats.globalWrrl + ' %',
        ].join(' · ')
      : 'Startmenü',
  ]
    .join(' · ')
    .slice(0, FEEDBACK_LIMITS.contextMax);
}

export interface Feedback {
  topic: string;
  rating: number;
  message: string;
  contact: string;
  context: string;
}

export interface FeedbackUser {
  uid: string;
  email: string;
}

export interface FeedbackEntry extends Feedback {
  id: string;
  version: string;
  authorEmail: string;
  authorName: string;
  status: FeedbackStatus;
  delivery: string;
  createdAt: Date | null;
}

export async function submitFeedback(data: Feedback) {
  if (!enabled) throw new Error('not-configured');
  const { deliver } = await import('./feedbackFirebase');
  return deliver({
    ...data,
    version: (env.VITE_GAME_VERSION || '2.1').slice(0, FEEDBACK_LIMITS.versionMax),
  });
}
