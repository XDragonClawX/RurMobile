/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BUILDINGS_CATALOG } from '../gameData';
import { ClimateEvent, ClimateEventChoice } from '../types';

interface EventModalProps {
  event: ClimateEvent;
  budget: number;
  storageSpace: number;
  floodCount: (choice: ClimateEventChoice) => number;
  researchPoints: number;
  available: (choice: ClimateEventChoice) => boolean;
  onChoice: (choice: ClimateEventChoice) => void;
  /** Explains the dialog during the introduction. */
  hint?: string;
}

export const EventModal: React.FC<EventModalProps> = ({ event, budget, storageSpace, floodCount, researchPoints, available, onChoice, hint }) => {
  const ref = React.useRef<HTMLDialogElement>(null);
  const floodImpact = (count: number) =>
    count ? `Überflutete Felder: ${count} · je −2 Biotoppunkte am Quartalsende` : 'Keine überfluteten Felder';
  React.useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="rur-dialog"
      aria-labelledby="event-title"
      onCancel={(e) => e.preventDefault()}
      // Browsers close a dialog on repeated Escape anyway, but an event needs an answer.
      onClose={() => ref.current?.showModal()}
    >
      <h2 id="event-title">{event.title}</h2>
      <p>{event.description}</p>
      {hint && <p className="tour-hint">{hint}</p>}
      <p>
        {budget} € · {researchPoints} Forschungspunkte
      </p>
      {event.choices.map((c) => (
        <button
          className="rur-row"
          key={c.text}
          disabled={!available(c)}
          onClick={() => onChoice(c)}
        >
          <span>
            <strong>{c.text}</strong>
            <small>{c.effectText}</small>
            {c.effect.surge !== undefined && available(c) && (
              <small>{floodImpact(floodCount(c))}</small>
            )}
            {c.requiredStorageSpace && (
              <small>Obermaubach: {storageSpace} % frei · benötigt {c.requiredStorageSpace} %</small>
            )}
            {c.requiredBuildingId && !available(c) && (
              <small>Benötigt: {BUILDINGS_CATALOG.find((b) => b.id === c.requiredBuildingId)?.name}</small>
            )}
          </span>
        </button>
      ))}
    </dialog>
  );
};
