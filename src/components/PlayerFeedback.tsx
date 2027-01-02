import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Inbox,
  LogIn,
  LogOut,
  MessageSquareText,
  RefreshCw,
  Search,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  FEEDBACK_LIMITS,
  diagnostic,
  enabled,
  submitFeedback,
  topics,
  type FeedbackEntry,
  type FeedbackStatus,
  type FeedbackUser,
} from '../feedback';
import type { Design } from '../design';
import type { GameStats } from '../types';
import './playerFeedback.css';

type Props = { stats: GameStats | null; design: Design; close: () => void };
type View = 'write' | 'inbox';
type StatusFilter = 'all' | FeedbackStatus;
let cooldown = 0;

const STATUS_LABEL: Record<FeedbackStatus, string> = {
  pending: 'Offen',
  reviewed: 'In Prüfung',
  done: 'Erledigt',
};

function parseErrorCode(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'permission-denied';
  }
  if (raw.includes('operation-not-allowed') || raw.includes('admin-restricted-operation')) {
    return 'anonymous-disabled';
  }
  if (raw.includes('popup-closed-by-user')) return 'popup-closed';
  if (raw.includes('popup-blocked')) return 'popup-blocked';
  if (raw.includes('Quota exceeded') || (error as { code?: string })?.code === 'resource-exhausted') {
    return 'quota-exceeded';
  }
  return (error as { code?: string })?.code ?? '';
}

function formatEntryText(entry: FeedbackEntry): string {
  return [
    `[RN-${entry.id.slice(0, 8)}] ${entry.topic} · ${STATUS_LABEL[entry.status]}${entry.rating > 0 ? ` · ${entry.rating}/5 ★` : ''}`,
    entry.message,
    entry.context ? `Kontext: ${entry.context}` : '',
    entry.contact ? `Rückfrage: ${entry.contact}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function PlayerFeedback({ stats, design, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<View>('write');
  const [user, setUser] = useState<FeedbackUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [rating, rate] = useState(0);
  const [topic, choose] = useState<string>(topics[0]);
  const [message, write] = useState('');
  const [include, setInclude] = useState(false);
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [notice, setNotice] = useState('');
  const [expanded, expand] = useState(false);

  // Admin inbox state
  const [entries, setEntries] = useState<FeedbackEntry[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState('');
  const [inboxNotice, setInboxNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const context = include ? diagnostic(stats, design, navigator.userAgent) : '';

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    if (!enabled) {
      setAuthReady(true);
      return;
    }
    let unsubscribe: (() => void) | undefined;
    let active = true;
    import('../feedbackFirebase')
      .then((mod) => {
        if (!active) return;
        unsubscribe = mod.subscribeFeedbackAuth(
          (nextUser) => {
            if (!active) return;
            setUser(nextUser);
            setAuthReady(true);
          },
          () => {
            if (active) {
              setAuthReady(true);
              setNotice('Kein Zugriff auf den Entwickler-Eingang. Google-Konto und Freigabe prüfen.');
            }
          },
        );
      })
      .catch(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const loadInbox = async () => {
    setInboxLoading(true);
    setInboxError('');
    setInboxNotice('');
    setConfirmDeleteId(null);
    try {
      const { listFeedbackEntries } = await import('../feedbackFirebase');
      setEntries(await listFeedbackEntries());
    } catch (error) {
      const code = parseErrorCode(error);
      setInboxError(
        code === 'quota-exceeded'
          ? 'Das tägliche Datenbank-Kontingent wurde erreicht.'
          : 'Eingang konnte nicht geladen werden.',
      );
    } finally {
      setInboxLoading(false);
    }
  };

  useEffect(() => {
    if (view === 'inbox' && user) {
      void loadInbox();
    } else if (!user) {
      setEntries([]);
      setView('write');
      setConfirmDeleteId(null);
    }
  }, [view, user?.uid]);

  const counts = useMemo(() => {
    const next = { all: entries.length, pending: 0, reviewed: 0, done: 0 };
    let ratingSum = 0;
    let ratingCount = 0;
    for (const entry of entries) {
      next[entry.status]++;
      if (entry.rating > 0) {
        ratingSum += entry.rating;
        ratingCount++;
      }
    }
    return {
      ...next,
      avgRating: ratingCount > 0 ? (ratingSum / ratingCount).toFixed(1).replace('.', ',') : '–',
    };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
      if (topicFilter !== 'all' && entry.topic !== topicFilter) return false;
      if (!q) return true;
      const haystack = [
        `rn-${entry.id.slice(0, 8)}`,
        entry.topic,
        entry.message,
        entry.context,
        entry.contact,
        entry.authorName,
        entry.authorEmail,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, statusFilter, topicFilter, searchQuery]);

  async function handleSignIn() {
    if (busy || !enabled) return;
    setBusy(true);
    setNotice('');
    try {
      const { signInForFeedback } = await import('../feedbackFirebase');
      await signInForFeedback();
    } catch (error) {
      const code = parseErrorCode(error);
      setNotice(
        code === 'popup-closed'
          ? 'Anmeldung abgebrochen.'
          : code === 'popup-blocked'
            ? 'Das Anmeldefenster wurde vom Browser blockiert.'
            : 'Anmeldung fehlgeschlagen. Bitte erneut versuchen.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    setNotice('');
    try {
      const { signOutFeedback } = await import('../feedbackFirebase');
      await signOutFeedback();
      setUser(null);
      setEntries([]);
      setView('write');
    } finally {
      setBusy(false);
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !enabled) return;
    if (cooldown > Date.now()) {
      return setNotice('Bitte noch ' + Math.ceil((cooldown - Date.now()) / 1000) + ' Sekunden warten.');
    }
    if (!navigator.onLine) {
      return setNotice('Keine Verbindung. Dein Text bleibt hier, bis du das Fenster schließt.');
    }
    setBusy(true);
    setNotice('');
    try {
      const id = await submitFeedback({
        rating,
        topic,
        message: message.trim(),
        contact: contact.trim(),
        context,
      });
      cooldown = Date.now() + 60000;
      setReceipt(id);
    } catch (error) {
      const code = parseErrorCode(error);
      setNotice(
        code === 'permission-denied'
          ? 'Versand abgelehnt. Bitte eine Minute warten oder den Text kopieren.'
          : code === 'anonymous-disabled'
            ? 'Anonymer Versand ist in der Firebase-Konsole noch nicht aktiviert (Authentication → Anmeldemethode → Anonym). Bitte den Text kopieren.'
            : code === 'quota-exceeded'
              ? 'Das tägliche Datenbank-Kontingent wurde erreicht. Bitte Text kopieren.'
              : 'Versand nicht bestätigt. Bitte später erneut versuchen oder den Text kopieren.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleStatus(id: string, status: FeedbackStatus) {
    setInboxError('');
    setInboxNotice('');
    try {
      const { updateFeedbackStatus } = await import('../feedbackFirebase');
      await updateFeedbackStatus(id, status);
      setEntries((prev) => prev.map((entry) => (entry.id === id ? { ...entry, status } : entry)));
    } catch {
      setInboxError('Status konnte nicht gespeichert werden.');
    }
  }

  async function handleDelete(id: string) {
    setInboxError('');
    setInboxNotice('');
    try {
      const { deleteFeedbackEntry } = await import('../feedbackFirebase');
      await deleteFeedbackEntry(id);
      setEntries((prev) => prev.filter((entry) => entry.id !== id));
      setConfirmDeleteId(null);
      setInboxNotice(`Meldung RN-${id.slice(0, 8)} gelöscht.`);
    } catch {
      setInboxError('Eintrag konnte nicht gelöscht werden.');
    }
  }

  async function handleCopyInbox() {
    if (!filteredEntries.length) return;
    const text = filteredEntries.map(formatEntryText).join('\n\n---\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setInboxNotice(`${filteredEntries.length} ${filteredEntries.length === 1 ? 'Meldung' : 'Meldungen'} kopiert.`);
    } catch {
      setInboxError('Zwischenablage nicht verfügbar.');
    }
  }

  function handleExportJson() {
    if (!filteredEntries.length) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      count: filteredEntries.length,
      entries: filteredEntries.map((entry) => ({
        id: entry.id,
        ref: `RN-${entry.id.slice(0, 8)}`,
        topic: entry.topic,
        rating: entry.rating,
        status: entry.status,
        message: entry.message,
        contact: entry.contact,
        context: entry.context,
        version: entry.version,
        author: entry.authorName || entry.authorEmail || 'Anonym',
        delivery: entry.delivery,
        createdAt: entry.createdAt ? entry.createdAt.toISOString() : null,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rurnova-feedback-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setInboxNotice(`${filteredEntries.length} ${filteredEntries.length === 1 ? 'Meldung' : 'Meldungen'} exportiert.`);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(
        [topic, rating ? rating + '/5' : '', message, context, contact].filter(Boolean).join('\n'),
      );
      setNotice('Feedback in die Zwischenablage kopiert.');
    } catch {
      setNotice('Zwischenablage nicht verfügbar. Bitte den Text direkt im Feld markieren.');
    }
  }

  const hasFilters = statusFilter !== 'all' || topicFilter !== 'all' || searchQuery.trim().length > 0;

  return (
    <dialog
      ref={ref}
      className="player-feedback"
      aria-labelledby="feedback-heading"
      data-expanded={expanded}
      data-view={view}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch' || (e.target as HTMLElement).closest('button')) return;
          const start = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.onpointerup = (end) => {
            if (Math.abs(end.clientY - start) > 24) expand(end.clientY < start);
          };
        }}
      >
        <MessageSquareText aria-hidden />
        <h2 id="feedback-heading">Feedback geben</h2>
        <button type="button" title="Feedback schließen" onClick={close} disabled={busy}>
          <X />
        </button>
      </header>

      {enabled && user && (
        <div className="feedback-tabs" role="tablist" aria-label="Feedback-Ansicht">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'write'}
            onClick={() => setView('write')}
          >
            <MessageSquareText aria-hidden /> Senden
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'inbox'}
            onClick={() => setView('inbox')}
          >
            <Inbox aria-hidden /> Eingang{counts.pending ? ` (${counts.pending})` : counts.all ? ` (${counts.all})` : ''}
          </button>
        </div>
      )}

      {view === 'inbox' && user ? (
        <div className="feedback-inbox">
          <div className="feedback-inbox-bar">
            <span>{user.email}</span>
            <div>
              <button
                type="button"
                title="Gefilterte Meldungen kopieren"
                aria-label="Gefilterte Meldungen kopieren"
                onClick={() => void handleCopyInbox()}
                disabled={!filteredEntries.length}
              >
                <Copy aria-hidden />
              </button>
              <button
                type="button"
                title="Als JSON exportieren"
                aria-label="Als JSON exportieren"
                onClick={handleExportJson}
                disabled={!filteredEntries.length}
              >
                <Download aria-hidden />
              </button>
              <button
                type="button"
                title="Aktualisieren"
                aria-label="Aktualisieren"
                onClick={() => void loadInbox()}
                disabled={inboxLoading}
              >
                <RefreshCw aria-hidden />
              </button>
              <button
                type="button"
                title="Abmelden"
                aria-label="Abmelden"
                onClick={() => void handleSignOut()}
                disabled={busy}
              >
                <LogOut aria-hidden />
              </button>
            </div>
          </div>

          <div className="feedback-summary" aria-label="Übersicht">
            <div>
              <strong>{counts.pending}</strong>
              <span>Offen</span>
            </div>
            <div>
              <strong>{counts.all}</strong>
              <span>Gesamt</span>
            </div>
            <div>
              <strong>{counts.avgRating}</strong>
              <span>Ø Sterne</span>
            </div>
          </div>

          <div className="feedback-filters">
            <div className="feedback-status-pills" role="group" aria-label="Status filtern">
              {(['all', 'pending', 'reviewed', 'done'] as StatusFilter[]).map((key) => {
                const label = key === 'all' ? 'Alle' : STATUS_LABEL[key];
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={statusFilter === key}
                    onClick={() => setStatusFilter(key)}
                  >
                    {label} <b>{counts[key]}</b>
                  </button>
                );
              })}
            </div>
            <div className="feedback-filter-row">
              <label className="feedback-search">
                <Search aria-hidden />
                <input
                  type="search"
                  placeholder="Suchen (Text, RN-Nr., Kontext)…"
                  aria-label="Meldungen durchsuchen"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </label>
              <select
                aria-label="Kategorie filtern"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
              >
                <option value="all">Alle Kategorien</option>
                {topics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {inboxError && <p role="status">{inboxError}</p>}
          {inboxNotice && <p role="status" className="feedback-ok">{inboxNotice}</p>}
          {inboxLoading ? (
            <p className="feedback-empty">Meldungen werden geladen …</p>
          ) : filteredEntries.length === 0 ? (
            <div className="feedback-empty">
              <p>{entries.length === 0 ? 'Noch keine Meldungen im Eingang.' : 'Keine Meldungen für diesen Filter.'}</p>
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setTopicFilter('all');
                    setSearchQuery('');
                  }}
                >
                  Filter zurücksetzen
                </button>
              )}
            </div>
          ) : (
            <ul className="feedback-list">
              {filteredEntries.map((entry) => (
                <li key={entry.id} data-status={entry.status}>
                  <div className="feedback-entry-top">
                    <strong>{entry.topic}</strong>
                    <span>
                      RN-{entry.id.slice(0, 8)}
                      {entry.rating > 0 ? ` · ${entry.rating}/5 ★` : ''}
                    </span>
                  </div>
                  <p className="feedback-entry-msg">{entry.message}</p>
                  <div className="feedback-entry-meta">
                    <span>{entry.authorName || entry.authorEmail || 'Anonym'}</span>
                    <span>{entry.delivery}</span>
                    {entry.createdAt && (
                      <span>
                        {entry.createdAt.toLocaleString('de-DE', {
                          day: '2-digit',
                          month: '2-digit',
                          year: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                  </div>
                  {entry.context && <p className="feedback-entry-ctx">{entry.context}</p>}
                  {entry.contact && <p className="feedback-entry-ctx">Rückfrage: {entry.contact}</p>}
                  <div className="feedback-entry-actions">
                    <select
                      aria-label={`Status für RN-${entry.id.slice(0, 8)}`}
                      value={entry.status}
                      onChange={(e) => void handleStatus(entry.id, e.target.value as FeedbackStatus)}
                    >
                      {(Object.keys(STATUS_LABEL) as FeedbackStatus[]).map((status) => (
                        <option key={status} value={status}>
                          {STATUS_LABEL[status]}
                        </option>
                      ))}
                    </select>
                    {confirmDeleteId === entry.id ? (
                      <div className="feedback-confirm-del">
                        <button
                          type="button"
                          className="danger"
                          onClick={() => void handleDelete(entry.id)}
                        >
                          Löschen
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteId(null)}>
                          Abbrechen
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        title="Meldung löschen"
                        aria-label="Meldung löschen"
                        onClick={() => setConfirmDeleteId(entry.id)}
                      >
                        <Trash2 aria-hidden />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : receipt ? (
        <div className="feedback-sent" role="status">
          <CheckCircle2 />
          <h3>Danke für dein Feedback!</h3>
          <p>In RurNova eingegangen · RN-{receipt}</p>
          <button
            type="button"
            className="rur-primary"
            onClick={() => {
              setReceipt('');
              write('');
              rate(0);
              close();
            }}
          >
            Fertig
          </button>
        </div>
      ) : (
        <form onSubmit={send}>
          {enabled && authReady && user && (
            <div className="feedback-auth">
              <span>Angemeldet: {user.email}</span>
              <button type="button" onClick={() => void handleSignOut()} disabled={busy}>
                <LogOut aria-hidden /> Abmelden
              </button>
            </div>
          )}

          <fieldset disabled={busy}>
            <legend>Wie gefällt dir RurNova?</legend>
            <div className="feedback-stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={rating === n}
                  title={n === 1 ? '1 Stern' : n + ' Sterne'}
                  onClick={() => rate(rating === n ? 0 : n)}
                >
                  <Star fill={rating >= n ? 'currentColor' : 'none'} />
                </button>
              ))}
            </div>
            <label>
              Kategorie
              <select value={topic} onChange={(e) => choose(e.target.value)}>
                {topics.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Deine Nachricht{' '}
              <span>
                {message.length}/{FEEDBACK_LIMITS.messageMax}
              </span>
              <textarea
                value={message}
                minLength={FEEDBACK_LIMITS.messageMin}
                maxLength={FEEDBACK_LIMITS.messageMax}
                required
                rows={4}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <label className="feedback-check">
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => setInclude(e.target.checked)}
              />
              Spielinformationen mitsenden
            </label>
            {include && <p>{context}</p>}
            <label>
              E-Mail für Rückfragen (optional)
              <input
                type="email"
                autoComplete="email"
                maxLength={FEEDBACK_LIMITS.contactMax}
                pattern="[^@\s]+@[^@\s]+[.][^@\s]+"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
              />
            </label>
          </fieldset>
          <p>
            {enabled
              ? 'Firebase speichert deine Angaben, Spielversion und eine anonyme Kennung. Der Entwickler erhält den Inhalt einschließlich optionaler E-Mail per Telegram oder ersatzweise per E-Mail. Dein Google-Konto und dein Spielstand werden nicht mitgesendet.'
              : 'Der Versand ist noch nicht eingerichtet. Du kannst dein Feedback kopieren.'}
          </p>
          {notice && <p role="status">{notice}</p>}
          <footer>
            {(!enabled || notice) && (
              <button type="button" onClick={copy} disabled={!message.trim() || busy}>
                <Copy /> Kopieren
              </button>
            )}
            {enabled && (
              <button
                className="rur-primary"
                disabled={busy || message.trim().length < FEEDBACK_LIMITS.messageMin}
              >
                <Send /> {busy ? 'Wird gesendet …' : 'Feedback senden'}
              </button>
            )}
          </footer>
          {enabled && authReady && !user && (
            <div className="feedback-admin-row">
              <button type="button" onClick={() => void handleSignIn()} disabled={busy}>
                <LogIn aria-hidden /> Entwickler-Eingang (Google)
              </button>
            </div>
          )}
        </form>
      )}
    </dialog>
  );
}
