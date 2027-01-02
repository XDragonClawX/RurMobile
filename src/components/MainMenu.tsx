import { useLayoutEffect, useRef, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { ArrowLeft, BookOpen, ChevronRight, CircleHelp, MessageSquarePlus, Palette, Play, RotateCcw, X } from 'lucide-react';
import type { Difficulty, GameStats } from '../types';
import type { Design } from '../design';
import { DIFFICULTIES } from '../gameData';
import { FINAL_GOALS } from '../rules';
import { seasonYear } from '../seasons';
import { Brand, DesignOptions } from './Brand';
import { Goals } from './Panels';
import { Rules } from './Rules';
import { tourSeen } from './Tour';
import '../menu.css';

interface Props {
  design: Design;
  chooseDesign: (d: Design) => void;
  /** The game that can be continued, if there is one. */
  game: GameStats | null;
  /** That game is stored nowhere, so a new one would lose it at once. */
  unsaved: boolean;
  /** Why a stored game is not offered. */
  note?: string;
  /** The level of the game on the map. */
  difficulty: Difficulty;
  onPlay: () => void;
  onNew: (difficulty: Difficulty, guided: boolean) => void;
  onStory: () => void;
  onFeedback: () => void;
  /** Back to the map as it was. Missing when the page has just been opened. */
  onClose?: () => void;
}

function LevelPicker({ level, onChoose }: { level: Difficulty; onChoose: (d: Difficulty) => void }) {
  const { note, startBudget, baseIncome, pressure } = DIFFICULTIES[level];
  const river: Record<number, string> = { 0.5: 'halb', 1.5: '1,5-mal', 5: 'fünfmal' };
  return (
    <div className="menu-level">
      <div role="group" aria-label="Schwierigkeit">
        {(Object.keys(DIFFICULTIES) as Difficulty[]).map((key) => (
          <button key={key} aria-pressed={key === level} onClick={() => onChoose(key)}>
            {DIFFICULTIES[key].label}
          </button>
        ))}
      </div>
      <p aria-live="polite">
        {note}
        <small>
          {startBudget} € Startgeld,{' '}
          {baseIncome ? '+' + baseIncome + ' € je Quartal' : 'keine Grundeinnahmen'}
          {pressure !== 1 && ', Fluss leidet ' + river[pressure] + ' so schnell'}
        </small>
      </p>
    </div>
  );
}

export function MainMenu({
  design,
  chooseDesign,
  game,
  unsaved,
  difficulty,
  note,
  onPlay,
  onNew,
  onStory,
  onFeedback,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState<'home' | 'new' | 'rules' | 'designs'>('home');
  const [level, setLevel] = useState(difficulty);
  const [guided, setGuided] = useState(() => !tourSeen());
  const start = () => onNew(level, guided);
  const leave = onClose ?? (game ? onPlay : start);
  // A layout effect closes the dialog while it is still on the page, so the focus returns to the logo.
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  // Enter must never start a new game by accident.
  useLayoutEffect(() => {
    (view === 'home' ? primary : back).current!.focus();
    dialog.current!.firstElementChild!.scrollTop = 0;
  }, [view]);
  const { water, continuity, acceptance } = FINAL_GOALS;
  const startRow = (
    <div className="menu-start">
      <label>
        <input type="checkbox" checked={guided} onChange={(e) => setGuided(e.currentTarget.checked)} />
        Einführung in den ersten Zug
      </label>
      <button ref={primary} className="rur-primary" onClick={start}>
        <Play /> Spiel starten
      </button>
    </div>
  );
  return (
    <dialog
      ref={dialog}
      className="main-menu"
      aria-label="RurNova"
      onCancel={(e) => {
        e.preventDefault();
        if (view !== 'home') setView('home');
        else leave();
      }}
      // Browsers close a dialog on repeated Escape without asking.
      onClose={() => dialog.current && !dialog.current.open && leave()}
    >
      <div className="menu-panel">
        <header className={view === 'home' ? undefined : 'menu-top'}>
          {view === 'home' ? (
            <h1 className="rur-brand">
              <Brand />
            </h1>
          ) : (
            <>
              <button ref={back} className="menu-back" onClick={() => setView('home')}>
                <ArrowLeft /> Zurück
              </button>
              <h1>{{ new: 'Neues Spiel', rules: 'Spielregeln', designs: 'Design' }[view]}</h1>
            </>
          )}
          {onClose && (
            <button title="Menü schließen" onClick={onClose}>
              <X />
            </button>
          )}
        </header>
        {view === 'home' ? (
          <>
            {note && <p role="status">{note}</p>}
            {game ? (
              <section className="menu-game" aria-label="Deine Partie">
                <div>
                  <strong>{seasonYear(game)}</strong>
                  <span>
                    {DIFFICULTIES[game.difficulty].label} · Runde {game.round} / 60 · {game.budget} €
                  </span>
                </div>
                <Goals stats={game} />
              </section>
            ) : (
              <p className="menu-lead">
                Renaturiere die Rur vom Rursee bis Linnich. Bis Ende 2040 hast du 60 Quartale für {water}
                &nbsp;% Gewässergüte, {continuity}&nbsp;% Durchgängigkeit und {acceptance}&nbsp;% Akzeptanz.
              </p>
            )}
            {!game && <LevelPicker level={level} onChoose={setLevel} />}
            {game ? (
              <button ref={primary} className="rur-primary" onClick={onPlay}>
                <Play /> Fortsetzen
              </button>
            ) : (
              startRow
            )}
            <nav aria-label="Hauptmenü">
              {game && (
                <button onClick={() => setView('new')}>
                  <RotateCcw />
                  <span>Neues Spiel</span>
                  <ChevronRight />
                </button>
              )}
              <button onClick={onStory}>
                <BookOpen />
                <span>Vorgeschichte</span>
                <ChevronRight />
              </button>
              <button onClick={() => setView('rules')}>
                <CircleHelp />
                <span>Spielregeln</span>
                <ChevronRight />
              </button>
              <button onClick={() => setView('designs')}>
                <Palette />
                <span>Design</span>
                <ChevronRight />
              </button>
              <button onClick={onFeedback}>
                <MessageSquareText />
                <span>Feedback geben</span>
                <ChevronRight />
              </button>
            </nav>
            <small className="menu-credit">Kartendaten: © OpenStreetMap-Mitwirkende</small>
          </>
        ) : (
          <>
            {view === 'new' ? (
              <>
                <LevelPicker level={level} onChoose={setLevel} />
                <p className="menu-warning">
                  {unsaved
                    ? 'Deine laufende Partie ist nicht gespeichert und geht dabei verloren.'
                    : 'Deine bisherige Partie bleibt bis zum ersten Zug erhalten.'}
                </p>
                {startRow}
              </>
            ) : view === 'rules' ? (
              <Rules />
            ) : (
              <div className="menu-designs" role="group" aria-label="Designs">
                <DesignOptions design={design} onChoose={chooseDesign} />
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
