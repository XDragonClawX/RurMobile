import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { ActionCard, BuildingType, GameStats, ResearchNode, TileData } from '../types';
import {
  BALANCE,
  BUILDINGS_CATALOG,
  cardDiscount,
  DIFFICULTIES,
  FACTORY_MODES,
  getEffectiveCost,
} from '../gameData';
import { fundingReward, placementProblem, researchReward } from '../rules';
import { remember, seen } from '../seen';
import '../tour.css';

const KEY = 'rurnova-tour';
export const tourSeen = () => seen(KEY);
export const rememberTour = () => remember(KEY);

/** Notes inside the dialogs, because nothing outside an open dialog can be used. */
export const tourHints = {
  build:
    'Vorschau vor dem Bau: Hier siehst du Preis und genaue Wirkung. Abbrechen kostet nichts – erst „Errichten“ baut.',
  card:
    'Stärke-Kreislauf: Diese Aktion startet danach wieder bei 1 Strich. Jede andere Aktion lädt sie wieder auf und verbessert Preis oder Ertrag.',
  season:
    'Quartalswechsel: Einnahmen und laufende Kosten werden verbucht, die Jahreszeit wechselt. Manchmal meldet sich ein Klimaereignis.',
  event:
    'Klimaereignis: Jede Antwort zeigt Preis und Folgen direkt darunter. Blasse Optionen sind erst mit genug Budget oder passender Maßnahme frei.',
};

/** Affordable on every level and good for two of the three goals. */
const tip = BUILDINGS_CATALOG.find((b) => b.id === 'sohlgleite')!;
const steps = ['goals', 'budget', 'build', 'pick', 'place', 'funding', 'research', 'turn', 'done'] as const;
type Step = (typeof steps)[number];

const visible = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.getClientRects().length);
const anchors: Record<Step, () => HTMLElement | null | undefined> = {
  goals: () => visible('.rur-stats'),
  budget: () => visible('[data-tour="budget"]'),
  build: () => visible('[data-tour="BUILD"]'),
  pick: () => visible(`[data-tour="${tip.id}"]`) ?? visible('.rur-sheet.build'),
  place: () => visible('.rur-spot') ?? visible('.placing'),
  funding: () => visible('[data-tour="FUNDING"]'),
  research: () => visible('[data-tour="RESEARCH"]'),
  turn: () => visible('.next'),
  done: () => visible('[data-tour="quests"]'),
};

interface Props {
  grid: TileData[][];
  stats: GameStats;
  cards: ActionCard[];
  nodes: ResearchNode[];
  building: BuildingType | null;
  activeCard: ActionCard;
  selected: { gx: number; gy: number } | null;
  /** The field whose measures the catalogue shows. */
  site: TileData | null;
  /** The catalogue is open. */
  picking: boolean;
  /** Something else is open that the player wants to read first. */
  hidden: boolean;
  /** Brings a suggested building site into view. */
  showSite: (tile: TileData) => void;
  onEnd: () => void;
}

/**
 * Leads through the first quarter. The step follows from the state of the game, not from a counter,
 * so undoing, cancelling or a different order never leaves the player with the wrong note.
 */
export function Tour(p: Props) {
  const [passed, setPassed] = useState<Step[]>([]);
  const box = useRef<HTMLElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const card = (type: ActionCard['type']) => p.cards.find((c) => c.type === type)!;
  const open = (type: 'FUNDING' | 'RESEARCH', step: Step) =>
    card(type).usedInRound !== p.stats.round && !passed.includes(step);
  const built = p.grid.some((row) => row.some((t) => t.buildingId && t.buildingId !== 'factory' && t.buildingId !== 'dam'));
  const step: Step =
    p.stats.round > 1
      ? 'done'
      : !passed.includes('goals')
        ? 'goals'
        : !passed.includes('budget')
          ? 'budget'
          : p.building
            ? 'place'
            : p.picking
              ? 'pick'
              : !built
                ? 'build'
                : open('FUNDING', 'funding')
                  ? 'funding'
                  : open('RESEARCH', 'research')
                    ? 'research'
                    : 'turn';

  const stage0 = BALANCE.stages[0];
  const stageGoalRows = [
    { label: 'Gewässergüte', now: p.stats.globalWrrl, goal: stage0.goals.water },
    { label: 'Durchgängigkeit', now: p.stats.continuity, goal: stage0.goals.continuity },
    { label: 'Akzeptanz', now: p.stats.citizenAcceptance, goal: stage0.goals.acceptance },
  ];
  const openGoals = stageGoalRows.filter((g) => g.now < g.goal);
  const baseInc = DIFFICULTIES[p.stats.difficulty].baseIncome;
  const factoryInc = FACTORY_MODES[p.stats.paperFactoryMode].roundIncome;
  const income = baseInc + factoryInc;
  const discount = cardDiscount(card('BUILD').strength);
  const price = getEffectiveCost(tip, p.activeCard.strength, p.nodes, p.grid);
  const tipFits = p.activeCard.type !== 'PLANT' && !(p.site && placementProblem(p.site, tip));
  const fmtSigned = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} €`;

  type Note = {
    title: string;
    text: string;
    button?: string;
    cue?: string;
    backTo?: Step;
  };
  const notes: Record<Step, Note> = {
    goals: {
      title: `Etappenziel bis ${stage0.year}`,
      text:
        openGoals.length === 0
          ? 'Alle drei Werte liegen bereits über dem ersten Ziel. Alle vier Jahre steigen die Ansprüche – bis Ende 2040.'
          : `Steigere vor allem ${openGoals.map((g) => g.label).join(' und ')}. Alle vier Jahre steigen die Ziele – Ende 2040 zählt das Gesamtergebnis.`,
      button: 'Weiter',
    },
    budget: {
      title: 'Budget & Live-Tooltips',
      text: `Damit bezahlst du alle Maßnahmen. Fahre oben über einen Wert (oder tippe ihn an), um Trendpfeile und Aufschlüsselung zu sehen.`,
      button: 'Weiter',
      backTo: 'goals',
    },
    build: {
      title: 'Erste Aktion wählen',
      text:
        'Unten liegen deine fünf Aktionen. Die Striche zeigen ihre Stärke' +
        (discount ? ` – „Bauen“ ist gerade ${discount} € günstiger.` : '.') +
        ' Öffne den Katalog, um eine Maßnahme auszusuchen.',
      cue: 'Klicke auf „Bauen“',
      backTo: 'budget',
    },
    pick: {
      title: 'Maßnahme auswählen',
      text: tipFits
        ? `Empfehlung: die ${tip.name} für ${price} € (${tip.effect}). Jede andere freie Maßnahme funktioniert aber genauso.`
        : 'Auf jeder Karte stehen Preis und Wirkung. Wähle eine verfügbare Maßnahme aus dem Katalog.',
      cue: tipFits ? `Tipp: „${tip.name}“ wählen` : 'Freie Karte anklicken',
    },
    place: {
      title: 'Bauplatz auf der Karte',
      text: 'Ziehe die Karte oder zoome mit dem Mausrad. Erst nach einem Klick erscheint eine sichere Vorschau mit allen Auswirkungen.',
      cue: 'Helles Feld anklicken',
    },
    funding: {
      title: 'Förderung sichern (optional)',
      text: `Einmal pro Quartal sofort ${fundingReward(card('FUNDING'))} € extra abholen. Danach lädt die Karte über andere Aktionen wieder auf.`,
      button: 'Auslassen',
      cue: '„Förderung“ wählen oder auslassen',
    },
    research: {
      title: 'Forschungspunkte sammeln',
      text: `Bringt einmal im Quartal ${researchReward(card('RESEARCH'))} Punkte für neue Technologien, die spätere Maßnahmen günstiger oder stärker machen.`,
      button: 'Auslassen',
      cue: '„Forschen“ wählen oder auslassen',
    },
    turn: {
      title: 'Quartal abschließen',
      text:
        p.stats.budget >= price
          ? `Du hast noch ${p.stats.budget} € übrig und könntest weiterbauen. Für die erste Runde reicht es – schließe das Quartal ab.`
          : 'Für diese Runde ist alles erledigt. Beende das Quartal, damit Einnahmen und die nächste Jahreszeit kommen.',
      cue: 'Klicke auf „Runde beenden“',
    },
    done: {
      title: 'Erstes Quartal gemeistert!',
      text: 'Missionen links oben weisen dir lohnende Bauplätze. Alle Details und Formeln findest du jederzeit hinter dem Fragezeichen oben rechts.',
      button: 'Weiterspielen',
    },
  };
  const { title, text, button: label, cue, backTo } = notes[step];
  const currentIndex = steps.indexOf(step);
  const goBack = (target: Step) => setPassed((prev) => prev.filter((id) => steps.indexOf(id) < steps.indexOf(target)));

  // A suggested site next to where the player already is.
  useEffect(() => {
    if (step !== 'place' || p.hidden || !p.building) return;
    const from = p.selected ?? { gx: 0, gy: 0 };
    const far = (t: TileData) => Math.hypot(t.x - from.gx, (t.y - from.gy) * 0.87);
    const sites = p.grid.flat().filter((t) => !placementProblem(t, p.building!));
    if (sites.length) p.showSite(sites.reduce((best, t) => (far(t) < far(best) ? t : best)));
  }, [step, p.hidden, p.building?.id]);

  // The focus follows, so that the whole quarter can be played with the keyboard.
  // Not a layout effect: closing dialogs hand the focus back first.
  useEffect(() => {
    if (p.hidden) return;
    const anchor = anchors[step]();
    if (step === 'pick') anchor?.scrollIntoView({ block: 'center' });
    const target = step === 'goals' || step === 'budget' || step === 'done' ? button.current : anchor;
    const next =
      step === 'place'
        ? visible('.rur-world canvas[tabindex]')
        : step === 'pick'
          ? anchor?.querySelector<HTMLElement>('.rur-row')
          : target;
    next?.focus({ preventScroll: true });
  }, [step, p.hidden]);

  // The target moves with the map, with sheets sliding in and with the size of the window.
  useLayoutEffect(() => {
    if (p.hidden) return;
    let frame = 0;
    let before = '';
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const anchor = anchors[step]();
      const el = box.current!;
      el.style.visibility = ring.current!.style.visibility = anchor ? '' : 'hidden';
      if (!anchor) return;
      const cut = (r: DOMRect, by?: DOMRect) => {
        const left = Math.max(r.left, by?.left ?? 0),
          top = Math.max(r.top, by?.top ?? 0);
        const right = Math.min(r.right, by?.right ?? innerWidth),
          bottom = Math.min(r.bottom, by?.bottom ?? innerHeight);
        return { left, top, right, bottom };
      };
      // Entries of the catalogue can be scrolled out of sight, and a site can leave the map.
      const target = cut(
        anchor.getBoundingClientRect(),
        anchor.parentElement!.closest('.rur-sheet section, .rur-world')?.getBoundingClientRect(),
      );
      const gone = target.right - target.left < 8 || target.bottom - target.top < 8;
      const sheet = anchor.closest('.rur-sheet');
      const free = sheet ? cut(sheet.getBoundingClientRect()) : target;
      const w = el.offsetWidth,
        h = el.offsetHeight;
      // The bar that cancels the placement has to stay within reach.
      const floor = (step === 'place' && visible('.placing')?.getBoundingClientRect().top) || innerHeight;
      const now = [...Object.values(target), ...Object.values(free), w, h, innerWidth, innerHeight, floor].join();
      if (now === before) return;
      before = now;

      const edge = 10,
        gap = 14;
      const fit = (value: number, size: number, room: number) =>
        Math.max(edge, Math.min(value, room - size - edge));
      const cx = (target.left + target.right) / 2,
        cy = (target.top + target.bottom) / 2;
      type Side = 'top' | 'bottom' | 'left' | 'right';
      const order: Side[] =
        cy > innerHeight / 2 ? ['top', 'bottom', 'left', 'right'] : ['bottom', 'top', 'left', 'right'];
      const beside = (r: typeof target) => {
        const room = {
          top: r.top - gap - edge - h,
          bottom: floor - r.bottom - gap - edge - h,
          left: r.left - gap - edge - w,
          right: innerWidth - r.right - gap - edge - w,
        };
        const side =
          order.find((s) => room[s] >= 0) ?? order.reduce((best, s) => (room[s] > room[best] ? s : best));
        return { r, side, missing: Math.max(0, -room[side]) };
      };
      // Beside the whole sheet if possible. Overlapping its edge is fine, covering the target is not.
      let spot = beside(free);
      const margin = {
        top: target.top - free.top,
        bottom: free.bottom - target.bottom,
        left: target.left - free.left,
        right: free.right - target.right,
      };
      if (spot.missing > margin[spot.side]) spot = beside(target);
      const { side, missing } = spot;
      const upright = side === 'top' || side === 'bottom';
      const x = fit(
        upright ? cx - w / 2 : side === 'left' ? spot.r.left - gap - w : spot.r.right + gap,
        w,
        innerWidth,
      );
      const y = fit(
        upright ? (side === 'top' ? spot.r.top - gap - h : spot.r.bottom + gap) : cy - h / 2,
        h,
        floor,
      );
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      el.dataset.side = gone || missing ? 'none' : side;
      const along = upright ? cx - x : cy - y;
      arrow.current!.style.setProperty('--at', Math.max(20, Math.min(along, (upright ? w : h) - 20)) + 'px');
      Object.assign(ring.current!.style, {
        display: gone ? 'none' : '',
        left: target.left - 4 + 'px',
        top: target.top - 4 + 'px',
        width: target.right - target.left + 8 + 'px',
        height: target.bottom - target.top + 8 + 'px',
      });
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [step, p.hidden]);

  if (p.hidden) return null;
  return (
    <>
      <div ref={ring} className="tour-ring" data-step={step} aria-hidden />
      <section ref={box} className="tour-box" aria-label="Einführung">
        <i ref={arrow} aria-hidden />
        <header>
          <div className="tour-step-meta">
            <small>
              Schritt {currentIndex + 1} von {steps.length}
            </small>
            <div className="tour-steps" aria-hidden="true">
              {steps.map((id, i) => {
                const state = i < currentIndex ? 'done' : i === currentIndex ? 'now' : '';
                return <i key={id} data-state={state || undefined} />;
              })}
            </div>
          </div>
          <button title="Einführung beenden" aria-label="Einführung beenden" onClick={p.onEnd}>
            <X />
          </button>
        </header>
        <div aria-live="polite">
          <strong>{title}</strong>
          <p>{text}</p>
          {step === 'goals' && (
            <ul className="tour-summary" aria-label="Erste Etappenziele">
              {stageGoalRows.map((row) => {
                const done = row.now >= row.goal;
                return (
                  <li key={row.label} data-reached={done || undefined}>
                    <span>{row.label}</span>
                    <b>
                      {row.now} % / {row.goal} % {done ? '✓' : ''}
                    </b>
                  </li>
                );
              })}
            </ul>
          )}
          {step === 'budget' && (
            <ul className="tour-summary" aria-label="Quartalseinnahmen">
              <li>
                <span>Basis pro Quartal</span>
                <b>{fmtSigned(baseInc)}</b>
              </li>
              <li>
                <span>Schoellershammer</span>
                <b>{fmtSigned(factoryInc)}</b>
              </li>
              <li data-total="true">
                <span>Einkommen gesamt</span>
                <b>{fmtSigned(income)} / Q</b>
              </li>
            </ul>
          )}
          {cue && <span className="tour-cue">{cue}</span>}
        </div>
        {(label || backTo) && (
          <footer className="tour-foot">
            {backTo && (
              <button className="tour-back" onClick={() => goBack(backTo)}>
                Zurück
              </button>
            )}
            {label && (
              <button
                ref={button}
                className={label === 'Auslassen' ? 'tour-skip' : 'rur-primary'}
                onClick={() => (step === 'done' ? p.onEnd() : setPassed([...passed, step]))}
              >
                {label}
              </button>
            )}
          </footer>
        )}
      </section>
    </>
  );
}
