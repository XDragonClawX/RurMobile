import { useLayoutEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { NARRATOR, SCENES } from '../story';
import '../intro.css';

interface Props {
  scene: number;
  onScene: (scene: number) => void;
  /** Opened from the menu, so the end leads back there. */
  replay: boolean;
  onEnd: () => void;
}

/** The story before the first quarter. The map behind it flies from place to place. */
export function Intro({ scene, onScene, replay, onEnd }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    next.current!.focus();
    return () => el.close();
  }, []);
  const { place, time, text, valley } = SCENES[scene];
  const last = scene === SCENES.length - 1;
  const back = () => {
    // The button disappears on the first picture and must not take the focus with it.
    if (scene === 1) next.current!.focus();
    onScene(scene - 1);
  };
  return (
    <dialog
      ref={dialog}
      className="intro"
      data-valley={valley}
      aria-label="Vorgeschichte"
      onCancel={(e) => {
        e.preventDefault();
        onEnd();
      }}
      // Browsers close a dialog on repeated Escape without asking.
      onClose={() => dialog.current && !dialog.current.open && onEnd()}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' && !last) onScene(scene + 1);
        if (e.key === 'ArrowLeft' && scene) back();
      }}
    >
      <i key={valley} className="intro-veil" aria-hidden />
      <button className="intro-skip" onClick={onEnd}>
        Überspringen
      </button>
      <section>
        <div className="intro-text">
          {/* All texts share one place, so that the buttons below never move. */}
          {SCENES.map((s) => (
            <p key={s.text} aria-hidden>
              {s.text}
            </p>
          ))}
          <div aria-live="polite">
            <h2 key={place + time}>
              {place} <small>{time}</small>
            </h2>
            <p key={text}>{text}</p>
          </div>
        </div>
        <footer>
          <span>
            <b>{NARRATOR}</b>
            <span className="intro-steps" role="img" aria-label={`Bild ${scene + 1} von ${SCENES.length}`}>
              {SCENES.map((s, i) => (
                <i key={s.text} className={i <= scene ? 'done' : ''} />
              ))}
            </span>
          </span>
          {scene > 0 && (
            <button title="Zurück" onClick={back}>
              <ArrowLeft />
            </button>
          )}
          <button ref={next} className="rur-primary" onClick={() => (last ? onEnd() : onScene(scene + 1))}>
            {!last ? 'Weiter' : replay ? 'Zum Menü' : 'Loslegen'} <ArrowRight />
          </button>
        </footer>
      </section>
    </dialog>
  );
}
