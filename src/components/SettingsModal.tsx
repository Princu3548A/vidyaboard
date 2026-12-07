import React, { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, X } from 'lucide-react';
import type { ProviderConfigStatus } from '../../shared/types';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  darkMode: boolean;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose, darkMode }) => {
  const [status, setStatus] = useState<ProviderConfigStatus | null>(null);
  const [provider, setProvider] = useState<'builtin' | 'openrouter' | 'groq' | 'gemini'>('builtin');
  const [model, setModel] = useState('meta-llama/llama-3.3-70b-instruct:free');
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const DEFAULT_MODELS: Record<typeof provider, string> = {
    builtin: 'offline-starter',
    openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
    groq: 'llama-3.3-70b-versatile',
    gemini: 'gemini-2.5-flash',
  };

  useEffect(() => {
    if (!open) return;
    fetch('/api/settings/provider')
      .then((r) => r.json())
      .then((d: ProviderConfigStatus) => {
        setStatus(d);
        setProvider(d.provider);
        setModel(d.model);
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setTestResult(null);
    try {
      const resp = await fetch('/api/settings/provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          model,
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        }),
      });
      const updated = (await resp.json()) as ProviderConfigStatus;
      setStatus(updated);
      setApiKey('');
      setSavedMsg('Saved securely on backend!');

      if (provider !== 'builtin') {
        setTesting(true);
        const testResp = await fetch('/api/settings/test', { method: 'POST' });
        const testData = (await testResp.json()) as {
          ok: boolean;
          providerUsed: string;
          latencyMs: number;
          error?: string;
        };
        setTestResult(
          testData.ok
            ? { ok: true, text: `Connected to ${testData.providerUsed} (${testData.latencyMs}ms)` }
            : { ok: false, text: testData.error || 'API key test failed' },
        );
      }
    } catch {
      setSavedMsg('Failed to save settings.');
    } finally {
      setSaving(false);
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div
        className={`w-full max-w-lg rounded-2xl border p-6 shadow-xl ${
          darkMode
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-cyan-500" />
            <h2 className="text-lg font-semibold">AI Provider & Model Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          className={`mb-4 flex items-start gap-2.5 rounded-xl p-3 text-xs ${
            darkMode ? 'bg-emerald-950/50 text-emerald-300' : 'bg-emerald-50 text-emerald-800'
          }`}
        >
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>Free Personal Mode:</strong> VidyaBoard works out-of-the-box with its built-in
            Class 10 CBSE Pedagogical Engine, or you can connect your own free OpenRouter / Groq /
            Gemini API key. Keys are stored only on your local backend and never sent to the browser.
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">AI Provider</label>
            <select
              value={provider}
              onChange={(e) => {
                const next = e.target.value as typeof provider;
                setProvider(next);
                setModel(DEFAULT_MODELS[next]);
                setTestResult(null);
              }}
              className={`w-full rounded-xl border px-3 py-2 text-sm ${
                darkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-100'
                  : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            >
              <option value="builtin">Built-in CBSE Pedagogical Engine (Offline / Zero-Key)</option>
              <option value="openrouter">OpenRouter (Free Models + Automatic Fallback)</option>
              <option value="groq">Groq (Fast Free Inference)</option>
              <option value="gemini">Google Gemini API</option>
            </select>
          </div>

          {provider !== 'builtin' && (
            <>
              <div>
                <label className="block text-sm font-medium mb-1">Primary Model</label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="meta-llama/llama-3.3-70b-instruct:free"
                  className={`w-full rounded-xl border px-3 py-2 text-sm ${
                    darkMode
                      ? 'bg-slate-800 border-slate-700 text-slate-100'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
                <p className="text-xs text-slate-500 mt-1">
                  Automatic fallback models are enabled if rate-limited or unavailable.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  API Key {status?.hasApiKey ? `(Configured: ${status.maskedKey})` : ''}
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={status?.hasApiKey ? 'Enter new key to replace existing' : 'Paste API key...'}
                  className={`w-full rounded-xl border px-3 py-2 text-sm ${
                    darkMode
                      ? 'bg-slate-800 border-slate-700 text-slate-100'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>
            </>
          )}

          {savedMsg && <p className="text-xs font-medium text-cyan-600 dark:text-cyan-400">{savedMsg}</p>}
          {testResult && (
            <p
              className={`text-xs font-medium rounded-lg p-2 ${
                testResult.ok
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
              }`}
            >
              {testResult.text}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving || testing}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-cyan-600 text-white hover:bg-cyan-500 disabled:opacity-50"
            >
              {testing ? 'Testing Key...' : saving ? 'Saving...' : 'Save & Test Key'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
