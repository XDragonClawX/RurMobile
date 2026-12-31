/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Marlene } from './Marlene';
import { SalmonCascade } from './SalmonCascade';

export interface GameNotificationDetail {
  label: string;
  value: string;
  changeType?: 'positive' | 'negative' | 'neutral';
}

export interface GameNotification {
  type: 'build' | 'card' | 'research' | 'mode' | 'season' | 'event' | 'call';
  title: string;
  subtitle?: string;
  icon: string;
  badgeText?: string;
  badgeStyle?: string;
  details: GameNotificationDetail[];
  breakdown?: GameNotificationDetail[];
  /** What Marlene Esser says about it. */
  call?: string;
  flavorText?: string;
  synergies?: string[];
  requiresConfirmation?: boolean;
}

interface GameFeedbackOverlayProps {
  notification: GameNotification | null;
  onClose: () => void;
  onConfirm?: () => void;
  onCancel?: () => void;
  /** Explains the dialog during the introduction. */
  hint?: string;
}

export const GameFeedbackOverlay: React.FC<GameFeedbackOverlayProps> = ({
  notification,
  onClose,
  onConfirm,
  onCancel,
  hint,
}) => {
  const ref = React.useRef<HTMLDialogElement>(null);
  const building = notification?.type === 'build';
  const [expanded, setExpanded] = React.useState(false);
  // The key press that opens the preview still travels up to the document. It must not confirm as well.
  const shownAt = React.useRef(0);
  React.useEffect(() => {
    shownAt.current = performance.now();
  }, [building, notification?.subtitle]);
  React.useEffect(() => {
    if (!building) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel?.();
      } else if (
        event.key === 'Enter' &&
        !event.repeat &&
        event.timeStamp > shownAt.current &&
        notification?.requiresConfirmation &&
        !(event.target instanceof HTMLButtonElement) &&
        !(event.target instanceof HTMLAnchorElement)
      ) {
        event.preventDefault();
        onConfirm?.();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [building, notification?.requiresConfirmation, onCancel, onConfirm]);
  React.useEffect(() => {
    // The map stays interactive while comparing sites. Other decisions remain modal.
    if (building) return;
    setExpanded(false);
    const dialog = ref.current;
    if (notification) dialog?.showModal();
    // Opening focuses the first control and would scroll a long report down to it.
    dialog?.scrollTo(0, 0);
    return () => dialog?.close();
  }, [building, notification]);
  if (!notification) return null;
  const n = notification;
  const renderLine = (d: GameNotificationDetail) => (
    <div key={d.label} className="rur-line">
      <span>{d.label}</span>
      <b>{d.value}</b>
    </div>
  );
  return (
    <dialog
      key={n.type}
      ref={ref}
      open={building || undefined}
      className="rur-dialog"
      data-feedback={n.type}
      aria-labelledby="feedback-title"
      onCancel={n.requiresConfirmation ? onCancel : onClose}
    >
      {building ? (
        <div className="site-summary">
          <div aria-live="polite" aria-atomic="true">
            <h2 id="feedback-title">{n.title}</h2>
            <p>{n.subtitle} · <strong>{n.details[0].value}</strong></p>
          </div>
          <button
            className="site-toggle"
            title={expanded ? 'Details ausblenden' : 'Details anzeigen'}
            aria-expanded={expanded}
            aria-controls="site-effects"
            onClick={() => setExpanded(!expanded)}
          >
            Details {expanded ? <ChevronDown /> : <ChevronUp />}
          </button>
        </div>
      ) : (
        <>
          <h2 id="feedback-title">{n.title}</h2>
          <p>{n.subtitle}</p>
        </>
      )}
      {building && n.synergies && n.synergies.length > 0 && (
        <ul className="rur-synergies" aria-label="Aktive Synergien">
          {n.synergies.map((label) => (
            <li key={label} className="rur-synergy-chip">
              {label}
            </li>
          ))}
        </ul>
      )}
      {hint && <p className="tour-hint">{hint}</p>}
      {n.type === 'call' && n.title === 'Der Lachs ist da' && (
        <SalmonCascade
          unlocked
          continuity={100}
          variant="featured"
          caption="Die Atlantischen Lachse springen wieder über die Rur-Kaskaden"
        />
      )}
      {n.call && <Marlene text={n.call} />}
      {building ? (
        <div id="site-effects" key={n.subtitle} data-expanded={expanded}>
          {n.details.map(renderLine)}
          {n.flavorText && <p>{n.flavorText}</p>}
        </div>
      ) : n.details.map(renderLine)}
      {n.breakdown && (
        <details>
          <summary>Budget im Detail</summary>
          {n.breakdown.map(renderLine)}
        </details>
      )}
      {!building && n.flavorText && <p style={{ marginTop: 18 }}>{n.flavorText}</p>}
      <footer>
        {n.requiresConfirmation && <button onClick={onCancel}>Abbrechen</button>}
        <button className="rur-primary" onClick={n.requiresConfirmation ? onConfirm : onClose}>
          {n.requiresConfirmation ? (n.type === 'build' ? 'Errichten' : 'Bestätigen') : 'Weiter'}
        </button>
      </footer>
    </dialog>
  );
};
