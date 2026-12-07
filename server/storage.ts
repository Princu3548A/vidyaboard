import fs from 'fs';
import path from 'path';
import type {
  ChapterProgress,
  LessonHistoryItem,
  ProviderConfigStatus,
  SavedSessionState,
} from '../shared/types';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const PROVIDER_PATH = path.join(DATA_DIR, 'provider-config.json');

export interface SavedNote {
  id: string;
  title: string;
  subject: string;
  content: string;
  createdAt: string;
}

export interface PersistedStore {
  progress: Record<string, ChapterProgress>;
  history: LessonHistoryItem[];
  notes: SavedNote[];
  activeSession: SavedSessionState | null;
}

export interface InternalProviderConfig {
  provider: 'builtin' | 'openrouter' | 'groq' | 'gemini';
  model: string;
  fallbackModels: string[];
  apiKey: string;
}

const DEFAULT_STORE: PersistedStore = {
  progress: {},
  history: [],
  notes: [],
  activeSession: null,
};

const DEFAULT_PROVIDER: InternalProviderConfig = {
  provider: (process.env.AI_PROVIDER as InternalProviderConfig['provider']) || 'builtin',
  model: process.env.AI_MODEL || 'meta-llama/llama-3.3-70b-instruct:free',
  fallbackModels: [
    'google/gemma-3-27b-it:free',
    'qwen/qwen3-14b:free',
    'mistralai/mistral-small-3.1-24b-instruct:free',
  ],
  apiKey: process.env.OPENROUTER_API_KEY || process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY || '',
};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, data: unknown) {
  ensureDataDir();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

export function getStore(): PersistedStore {
  return readJsonSafe<PersistedStore>(STORE_PATH, DEFAULT_STORE);
}

export function saveProgress(item: ChapterProgress): PersistedStore {
  const store = getStore();
  const existing = store.progress[item.chapterId];
  const mergedWeak = Array.from(
    new Set([...(existing?.weakTopics || []), ...item.weakTopics]),
  ).slice(0, 10);

  store.progress[item.chapterId] = {
    ...item,
    bestScore: Math.max(existing?.bestScore || 0, item.bestScore),
    quizAttempts: (existing?.quizAttempts || 0) + item.quizAttempts,
    weakTopics: mergedWeak,
    lastStudiedAt: new Date().toISOString(),
  };
  writeJsonAtomic(STORE_PATH, store);
  return store;
}

export function addHistoryItem(item: LessonHistoryItem): PersistedStore {
  const store = getStore();
  store.history = [item, ...store.history.filter((h) => h.id !== item.id)].slice(0, 30);
  writeJsonAtomic(STORE_PATH, store);
  return store;
}

export function saveNoteItem(note: SavedNote): PersistedStore {
  const store = getStore();
  store.notes = [note, ...store.notes.filter((n) => n.id !== note.id)].slice(0, 50);
  writeJsonAtomic(STORE_PATH, store);
  return store;
}

export function saveSessionState(session: SavedSessionState): PersistedStore {
  const store = getStore();
  store.activeSession = session;
  writeJsonAtomic(STORE_PATH, store);
  return store;
}

export function clearSessionState(): PersistedStore {
  const store = getStore();
  store.activeSession = null;
  writeJsonAtomic(STORE_PATH, store);
  return store;
}

export function getProviderConfigInternal(): InternalProviderConfig {
  return readJsonSafe<InternalProviderConfig>(PROVIDER_PATH, DEFAULT_PROVIDER);
}

export function getProviderConfigStatus(): ProviderConfigStatus {
  const cfg = getProviderConfigInternal();
  const key = cfg.apiKey || '';
  const masked =
    key.length > 8
      ? `${key.slice(0, 4)}••••${key.slice(-4)}`
      : key.length > 0
        ? '••••'
        : '';

  return {
    provider: cfg.provider,
    model: cfg.model,
    fallbackModels: cfg.fallbackModels,
    hasApiKey: key.length > 0,
    maskedKey: masked,
  };
}

export function updateProviderConfig(update: {
  provider: 'builtin' | 'openrouter' | 'groq' | 'gemini';
  model?: string;
  fallbackModels?: string[];
  apiKey?: string;
}): ProviderConfigStatus {
  const current = getProviderConfigInternal();
  const next: InternalProviderConfig = {
    provider: update.provider,
    model: update.model?.trim() || current.model,
    fallbackModels:
      update.fallbackModels && update.fallbackModels.length > 0
        ? update.fallbackModels
        : current.fallbackModels,
    apiKey:
      typeof update.apiKey === 'string' && update.apiKey.trim().length > 0
        ? update.apiKey.trim()
        : update.apiKey === ''
          ? ''
          : current.apiKey,
  };
  writeJsonAtomic(PROVIDER_PATH, next);
  return getProviderConfigStatus();
}
