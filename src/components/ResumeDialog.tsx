import React from 'react';
import { BALANCE } from '../gameData';
import type { GameStats } from '../types';

const SEASONS = ['Frühjahr', 'Sommer', 'Herbst', 'Winter'];

interface Props {
  stats: GameStats;
  onContinue: () => void;
  onNew: () => void;
}

export function ResumeDialog({ stats: s, onContinue, onNew }: Props) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const primary = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    // The browser would focus the first button, so Enter would start a new game.
    primary.current!.focus();
    return () => el.close();
  }, []);
  const { water, continuity, acceptance } = BALANCE.goals;
  const lines = [
    ['Budget', s.budget + ' €'],
    ['Gewässergüte', `${s.globalWrrl} % / ${water} %`],
    ['Durchgängigkeit', `${s.continuity} % / ${continuity} %`],
    ['Akzeptanz', `${s.citizenAcceptance} % / ${acceptance} %`],
  ];
  return (
    <dialog ref={dialog} className="rur-dialog" aria-labelledby="resume-title" onCancel={onContinue}>
      <h2 id="resume-title">Willkommen zurück</h2>
      <p>
        Deine Partie: {SEASONS[s.season]} {s.year} · Runde {s.round} / 60
      </p>
      {lines.map(([label, value]) => (
        <div key={label} className="rur-line">
          <span>{label}</span>
          <b>{value}</b>
        </div>
      ))}
      <p style={{ marginTop: 18 }}>Ein neues Spiel ersetzt diesen Stand mit deinem ersten Zug.</p>
      <footer>
        <button onClick={onNew}>Neues Spiel</button>
        <button ref={primary} className="rur-primary" onClick={onContinue}>
          Fortsetzen
        </button>
      </footer>
    </dialog>
  );
}
