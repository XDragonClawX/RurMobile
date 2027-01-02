import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  Copy,
  Download,
  MessageSquarePlus,
  Send,
  Trash2,
  X,
} from 'lucide-react';

export type FeedbackCategory = 'bug' | 'visual' | 'balance' | 'text' | 'idea';

export interface FeedbackContext {
  source?: string;
  round?: number;
  year?: number;
  season?: string;
  difficulty?: string;
  design?: string;
  overlay?: string;
  wrrl?: number;
  ffh?: number;
  budget?: number;
  waterLevel?: number;
  reservoir?: number;
  factoryMode?: string;
  tile?: string;
  building?: string;
  lastEvent?: string;
  viewport?: string;
}

const CATEGORIES: { id: FeedbackCategory; label: string }[] = [
  { id: 'bug', label: 'Fehler / Bug' },
  { id: 'visual', label: 'Optik / Karte' },
  { id: 'balance', label: 'Balance / Regeln' },
  { id: 'text', label: 'Text / Verständnis' },
  { id: 'idea', label: 'Idee' },
];

const CATEGORY_LABEL: Record<FeedbackCategory, string> = {
  bug: 'Fehler / Bug',
  visual: 'Optik / Karte',
  balance: 'Balance / Regeln',
  text: 'Text / Verständnis',
  idea: 'Idee',
};

function requestMapScreenshot(): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 600);
    window.dispatchEvent(
      new CustomEvent('rurnova-capture', {
        detail: {
          done(dataUrl: string | null) {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            resolve(dataUrl);
          },
        },
      }),
    );
  });
}

function formatPlainReport(
  category: FeedbackCategory,
  message: string,
  contact: string,
  includeContext: boolean,
  context: FeedbackContext,
) {
  const lines = [
    `RurNova Feedback · ${CATEGORY_LABEL[category]}`,
    '---',
    message.trim(),
  ];
  if (contact.trim()) lines.push('', `Kontakt: ${contact.trim()}`);
  if (includeContext) {
    lines.push(
      '',
      'Spielkontext:',
      ...(context.source ? [`• Ort: ${context.source}`] : []),
      ...(context.source ? [`• Ort: ${context.source}`] : []),
      `• Runde ${context.round ?? '?'} · ${context.season ?? ''} ${context.year ?? ''} (${context.difficulty ?? '-'})`.trim(),
      `• WRRL ${context.wrrl ?? '?'} % · FFH ${context.ffh ?? '?'} % · Budget ${context.budget ?? '?'} €`,
      `• Pegel ${context.waterLevel ?? '?'} % · Stausee ${context.reservoir ?? '?'} % · Fabrik: ${context.factoryMode ?? '-'}`,
      ...(context.tile ? [`• Feld: ${context.tile}${context.building ? ` · ${context.building}` : ''}`] : []),
      ...(context.design ? [`• Ansicht: ${context.design} · Overlay ${context.overlay ?? 'none'}`] : []),
      ...(context.lastEvent ? [`• Letztes Ereignis: ${context.lastEvent}`] : []),
      ...(context.viewport ? [`• Bildschirm: ${context.viewport}`] : []),
    );
  }
  return lines.join('\n');
}

export function FeedbackModal({
  context,
  onClose,
}: {
  context: FeedbackContext;
  onClose: () => void;
}) {
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [website, setWebsite] = useState('');
  const [includeContext, setIncludeContext] = useState(true);
  const [showContext, setShowContext] = useState(false);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notConfigured, setNotConfigured] = useState(false);
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [serverMode, setServerMode] = useState<'unknown' | 'webhook' | 'github' | 'none'>('unknown');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const closingRef = useRef(false);

  const dismiss = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    onClose();
  };

  useLayoutEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    el.showModal();
    textRef.current?.focus();
    return () => {
      closingRef.current = true;
      if (el.open) el.close();
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/feedback/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data?.mode === 'webhook' || data?.mode === 'github' || data?.mode === 'none') {
          setServerMode(data.mode);
          if (data.mode === 'none') setNotConfigured(true);
        }
      })
      .catch(() => {
        if (active) setServerMode('unknown');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCapture = async () => {
    setCapturing(true);
    setError(null);
    const dataUrl = await requestMapScreenshot();
    setCapturing(false);
    if (!dataUrl) {
      setError('Aktuell ist keine 3D-Kartenansicht für das Foto geöffnet.');
      return;
    }
    setScreenshot(dataUrl);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 3) {
      setError('Bitte schreibe mindestens eine kurze Anmerkung.');
      textRef.current?.focus();
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          message: trimmed,
          contact: contact.trim(),
          includeContext,
          context: includeContext ? context : undefined,
          screenshot: screenshot ?? undefined,
          website,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; configured?: boolean; error?: string }
        | null;
      if (res.status === 503 && data?.configured === false) {
        setNotConfigured(true);
        setError('Der Direktversand ist noch nicht eingerichtet. Nutze bitte „Kopieren“ oder „Speichern“.');
        return;
      }
      if (!res.ok || !data?.ok) {
        setError(data?.error ?? 'Die Rückmeldung konnte nicht gesendet werden.');
        return;
      }
      setSent(true);
    } catch {
      setError('Verbindung fehlgeschlagen. Du kannst den Bericht unten kopieren oder speichern.');
    } finally {
      setSending(false);
    }
  };

  const handleCopy = async () => {
    const text = formatPlainReport(category, message, contact, includeContext, context);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setError('Kopieren wurde vom Browser blockiert.');
    }
  };

  const handleDownload = () => {
    const payload = {
      app: 'RurNova',
      category,
      categoryLabel: CATEGORY_LABEL[category],
      message: message.trim(),
      contact: contact.trim() || undefined,
      context: includeContext ? context : undefined,
      hasScreenshot: Boolean(screenshot),
      createdAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rurnova-feedback-r${context.round ?? 0}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <dialog
      ref={dialogRef}
      className="rur-fb-dialog"
      aria-labelledby="rur-fb-title"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
      }}
      onClose={() => {
        if (!closingRef.current) dismiss();
      }}
      onMouseDown={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const outside =
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom;
        if (outside) dismiss();
      }}
    >
      <div className="rur-fb-card">
        <div className="rur-fb-head">
          <div className="rur-fb-heading">
            <MessageSquarePlus size={20} aria-hidden />
            <h2 id="rur-fb-title">Feedback senden</h2>
          </div>
          <button type="button" className="rur-fb-close" onClick={dismiss} aria-label="Schließen">
            <X size={18} />
          </button>
        </div>

        {sent ? (
          <div className="rur-fb-done">
            <span className="rur-fb-check" aria-hidden>
              <Check size={24} />
            </span>
            <h3>Danke für deine Rückmeldung!</h3>
            <p>Dein Hinweis wurde inklusive der gewählten Angaben erfolgreich weitergeleitet.</p>
            <button type="button" className="rur-fb-primary" onClick={dismiss}>
              Zurück ins Spiel
            </button>
          </div>
        ) : (
          <form className="rur-fb-body" onSubmit={handleSubmit}>
            <div className="rur-fb-cats" role="radiogroup" aria-label="Kategorie">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="radio"
                  aria-checked={category === cat.id}
                  className={category === cat.id ? 'active' : undefined}
                  onClick={() => setCategory(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <label className="rur-fb-field">
              <span>
                Anmerkung <small>({message.length}/1500)</small>
              </span>
              <textarea
                ref={textRef}
                rows={4}
                maxLength={1500}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Was ist dir aufgefallen, unklar oder verbesserungswürdig?"
              />
            </label>

            <label className="rur-fb-field">
              <span>
                Name / Kontakt <small>(optional)</small>
              </span>
              <input
                type="text"
                maxLength={120}
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Für Rückfragen"
              />
            </label>

            {/* Hidden spam honeypot field */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="rur-fb-hp"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />

            <div className="rur-fb-meta">
              <label className="rur-fb-toggle">
                <input
                  type="checkbox"
                  checked={includeContext}
                  onChange={(e) => setIncludeContext(e.target.checked)}
                />
                <span>Aktuelle Spielinfos mitsenden</span>
              </label>
              <button
                type="button"
                className="rur-fb-link"
                aria-expanded={showContext}
                onClick={() => setShowContext((v) => !v)}
              >
                {showContext ? 'Ausblenden' : 'Vorschau'}
                <ChevronDown size={14} className={showContext ? 'open' : undefined} />
              </button>
            </div>

            {showContext && (
              <div className="rur-fb-ctx">
                {context.source && <span>Ort: {context.source}</span>}
                <span>
                  Runde {context.round ?? '?'} · {context.season ?? ''} {context.year ?? ''} (
                  {context.difficulty ?? '-'})
                </span>
                <span>
                  WRRL {context.wrrl ?? '?'} % · FFH {context.ffh ?? '?'} % · Budget {context.budget ?? '?'} €
                </span>
                <span>
                  Pegel {context.waterLevel ?? '?'} % · Stausee {context.reservoir ?? '?'} % ·{' '}
                  {context.factoryMode ?? '-'}
                </span>
                {context.tile && (
                  <span>
                    Feld: {context.tile}
                    {context.building ? ` · ${context.building}` : ''}
                  </span>
                )}
              </div>
            )}

            <div className="rur-fb-shot">
              {screenshot ? (
                <div className="rur-fb-shot-preview">
                  <img src={screenshot} alt="Vorschau der aktuellen Kartenansicht" />
                  <button
                    type="button"
                    className="rur-fb-link"
                    onClick={() => setScreenshot(null)}
                  >
                    <Trash2 size={14} /> Foto entfernen
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="rur-fb-secondary"
                  disabled={capturing}
                  onClick={handleCapture}
                >
                  <Camera size={15} />
                  {capturing ? 'Foto wird aufgenommen…' : 'Aktuelle Karte anhängen (optional)'}
                </button>
              )}
            </div>

            {notConfigured && serverMode === 'none' && (
              <p className="rur-fb-note">
                Hinweis: Ein Webhook oder GitHub-Ziel ist auf dem Server noch nicht hinterlegt. Du kannst deine
                Anmerkung hier kopieren oder als Datei speichern.
              </p>
            )}

            {error && (
              <p className="rur-fb-error" role="alert">
                {error}
              </p>
            )}

            <div className="rur-fb-actions">
              <div className="rur-fb-alt">
                <button type="button" className="rur-fb-iconbtn" onClick={handleCopy} title="Als Text kopieren">
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copied ? 'Kopiert' : 'Kopieren'}</span>
                </button>
                <button type="button" className="rur-fb-iconbtn" onClick={handleDownload} title="Als JSON speichern">
                  <Download size={15} />
                  <span>JSON</span>
                </button>
              </div>
              <button type="submit" className="rur-fb-primary" disabled={sending || message.trim().length < 3}>
                <Send size={15} />
                {sending ? 'Wird gesendet…' : 'Absenden'}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
