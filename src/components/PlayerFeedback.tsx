import React, { useLayoutEffect, useRef, useState } from 'react';
import { CheckCircle2, Copy, MessageSquareText, Send, Star, X } from 'lucide-react';
import { diagnostic, enabled, submitFeedback, topics } from '../feedback';
import type { Design } from '../design';
import type { GameStats } from '../types';
import './playerFeedback.css';

type Props = { stats: GameStats | null; design: Design; close: () => void };
let cooldown = 0;

export function PlayerFeedback({ stats, design, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [rating, rate] = useState(0);
  const [topic, choose] = useState(topics[0]);
  const [message, write] = useState('');
  const [include, setInclude] = useState(false);
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [notice, setNotice] = useState('');
  const [expanded, expand] = useState(false);
  const context = include ? diagnostic(stats, design, navigator.userAgent) : '';
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !enabled) return;
    if (cooldown > Date.now()) return setNotice('Bitte noch ' + Math.ceil((cooldown - Date.now()) / 1000) + ' Sekunden warten.');
    if (!navigator.onLine) return setNotice('Keine Verbindung. Dein Text bleibt hier, bis du das Fenster schließt.');
    setBusy(true);
    setNotice('');
    try {
      const id = await submitFeedback({ rating, topic, message: message.trim(), contact: contact.trim(), context });
      cooldown = Date.now() + 60000;
      setReceipt(id);
    } catch (error) {
      const denied = (error as { code?: string }).code === 'permission-denied';
      setNotice(denied ? 'Versand abgelehnt. Bitte eine Minute warten oder den Text kopieren.'
        : 'Versand nicht bestätigt. Bitte später erneut versuchen oder den Text kopieren.');
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText([topic, rating ? rating + '/5' : '', message, context, contact].filter(Boolean).join('\n'));
      setNotice('Feedback in die Zwischenablage kopiert.');
    } catch {
      setNotice('Zwischenablage nicht verfügbar. Bitte den Text direkt im Feld markieren.');
    }
  }
  return <dialog ref={ref} className="player-feedback" aria-labelledby="feedback-heading"
    data-expanded={expanded} onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <header onPointerDown={e => {
      if (e.pointerType !== 'touch' || (e.target as HTMLElement).closest('button')) return;
      const start = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.onpointerup = end => {
        if (Math.abs(end.clientY - start) > 24) expand(end.clientY < start);
      };
    }}>
      <MessageSquareText aria-hidden />
      <h2 id="feedback-heading">Feedback geben</h2>
      <button title="Feedback schließen" onClick={close} disabled={busy}><X /></button>
    </header>
    {receipt ? <div className="feedback-sent" role="status">
      <CheckCircle2 /><h3>Danke für dein Feedback!</h3>
      <p>In RurNova eingegangen · RN-{receipt}</p>
      <button className="rur-primary" onClick={close}>Fertig</button>
    </div> : <form onSubmit={send}>
      <fieldset disabled={busy}>
        <legend>Wie gefällt dir RurNova?</legend>
        <div className="feedback-stars">
          {[1,2,3,4,5].map(n => <button key={n} type="button" aria-pressed={rating === n}
            title={n === 1 ? '1 Stern' : n + ' Sterne'} onClick={() => rate(rating === n ? 0 : n)}>
            <Star fill={rating >= n ? 'currentColor' : 'none'} />
          </button>)}
        </div>
        <label>Kategorie
          <select value={topic} onChange={e => choose(e.target.value)}>
            {topics.map(t => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label>Deine Nachricht <span>{message.length}/1000</span>
          <textarea value={message} minLength={3} maxLength={1000} required rows={4} onChange={e => write(e.target.value)} />
        </label>
        <label className="feedback-check">
          <input type="checkbox" checked={include} onChange={e => setInclude(e.target.checked)} />
          Spielinformationen mitsenden
        </label>
        {include && <p>{context}</p>}
        <label>E-Mail für Rückfragen (optional)
          <input type="email" autoComplete="email" maxLength={160} pattern="[^@\s]+@[^@\s]+[.][^@\s]+" value={contact} onChange={e => setContact(e.target.value)} />
        </label>
      </fieldset>
      <p>{enabled ? 'Deine Angaben und die Spielversion werden bei Google Firebase gespeichert. Der Entwickler erhält sie per Telegram oder bei Ausfall per E-Mail. Kein Spielstand wird übertragen.'
        : 'Der Versand ist noch nicht eingerichtet. Du kannst dein Feedback kopieren.'}</p>
      {notice && <p role="status">{notice}</p>}
      <footer>
        {(!enabled || notice) && <button type="button" onClick={copy} disabled={!message.trim() || busy}><Copy /> Kopieren</button>}
        {enabled && <button className="rur-primary" disabled={busy || message.trim().length < 3}><Send /> {busy ? 'Wird gesendet …' : 'Feedback senden'}</button>}
      </footer>
    </form>}
  </dialog>;
}
