/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

export interface GameNotificationDetail {
  label: string;
  value: string;
  changeType?: 'positive' | 'negative' | 'neutral';
}

export interface GameNotification {
  type: 'build' | 'card' | 'research' | 'mode' | 'season' | 'event';
  title: string;
  subtitle?: string;
  icon: string;
  badgeText?: string;
  badgeStyle?: string;
  details: GameNotificationDetail[];
  breakdown?: GameNotificationDetail[];
  flavorText?: string;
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
  React.useEffect(() => {
    const dialog = ref.current;
    if (notification) dialog?.showModal();
    return () => dialog?.close();
  }, [notification]);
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
      ref={ref}
      className="rur-dialog" data-feedback={n.type}
      aria-labelledby="feedback-title"
      onCancel={n.requiresConfirmation ? onCancel : onClose}
    >
      <h2 id="feedback-title">{n.title}</h2>
      <p>{n.subtitle}</p>
      {hint && <p className="tour-hint">{hint}</p>}
      {n.details.map(renderLine)}
      {n.breakdown && (
        <details>
          <summary>Budget im Detail</summary>
          {n.breakdown.map(renderLine)}
        </details>
      )}
      <p style={{ marginTop: 18 }}>{n.flavorText}</p>
      <footer>
        {n.requiresConfirmation && <button onClick={onCancel}>Abbrechen</button>}
        <button className="rur-primary" onClick={n.requiresConfirmation ? onConfirm : onClose}>
          {n.requiresConfirmation ? (n.type === 'build' ? 'Errichten' : 'Bestätigen') : 'Weiter'}
        </button>
      </footer>
    </dialog>
  );
};
