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
import '../tour.css';

const KEY = 'rurnova-tour';
export function tourSeen() {
  try {
    return localStorage.getItem(KEY) === 'seen';
  } catch {
    return false;
  }
}
export function rememberTour() {
  try {
    localStorage.setItem(KEY, 'seen');
  } catch {
    // Storage is blocked: the menu then offers the tour again next time.
  }
}

/** Notes inside the dialogs, because nothing outside an open dialog can be used. */
export const tourHints = {
  build: 'Vor jedem Bau siehst du hier, was er kostet und was er bringt. „Errichten“ baut wirklich.',
  card: 'Danach fällt diese Aktion auf Stärke 1 zurück und wird mit jeder anderen Aktion wieder stärker.',
  season: 'So endet jedes Quartal: Einnahmen kommen dazu, und manchmal trifft ein Klimaereignis das Tal.',
  event: 'Jede Antwort hat ihren Preis und ihre Folgen. Blasse Antworten sind gerade nicht möglich.',
};

/** Affordable on every level and good for two of the three goals. */
const tip = BUILDINGS_CATALOG.find((b) => b.id === 'sohlgleite')!;
const steps = ['goals', 'budget', 'build', 'pick', 'place', 'funding', 'research', 'turn', 'done'] as const;
type Step = (typeof steps)[number];

const visible = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.getClientRects().length);
const anchors: Record<Step, () => HTMLElement | null | undefined> = {
  // Small screens only show the bars in the header.
  goals: () => visible('.rur-goal .rur-bar')?.closest<HTMLElement>('.rur-goal') ?? visible('.rur-stats'),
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
  const built = p.grid.some((row) => row.some((t) => t.buildingId && t.buildingId !== 'factory'));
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

  const income =
    DIFFICULTIES[p.stats.difficulty].baseIncome + FACTORY_MODES[p.stats.paperFactoryMode].roundIncome;
  const discount = cardDiscount(card('BUILD').strength);
  const price = getEffectiveCost(tip, p.activeCard.strength, p.nodes, p.grid);
  const tipFits = p.activeCard.type !== 'PLANT' && !(p.site && placementProblem(p.site, tip));
  const notes: Record<Step, [title: string, text: string, button?: string]> = {
    goals: [
      'Deine drei Ziele',
      `Das ist deine erste Etappe bis Ende ${BALANCE.stages[0].year}. Die Akzeptanz reicht schon, Gewässergüte und Durchgängigkeit musst du steigern. Alle vier Jahre steigen die Ziele, Ende 2040 entscheiden sie über den Sieg.`,
      'Weiter',
    ],
    budget: [
      'Dein Geld',
      `Damit bezahlst du Maßnahmen an der Rur. Am Ende jedes Quartals kommt neues dazu, im Moment ${income} €.`,
      'Weiter',
    ],
    build: [
      'Aktion wählen',
      'Unten liegen deine fünf Aktionen, die Striche zeigen ihre Stärke.' +
        (discount ? ` Bauen ist gerade stark und deshalb ${discount} € günstiger.` : '') +
        ' Öffne jetzt „Bauen“.',
    ],
    pick: [
      'Maßnahme wählen',
      tipFits
        ? `Unser Tipp: die Sohlgleite für ${price} €. Fische kommen wieder flussaufwärts, das hilft der Durchgängigkeit. Jede andere geht auch.`
        : 'Auf jeder Karte stehen Wirkung und Preis. Wähle eine Maßnahme, die dir gefällt.',
    ],
    place: [
      'Bauplatz wählen',
      'Hier passt die Maßnahme. Wähle dieses Feld oder ein anderes helles auf der Karte.',
    ],
    funding: [
      'Förderung holen',
      `Sie bringt sofort Geld, gerade ${fundingReward(card('FUNDING'))} €, aber nur einmal im Quartal. Wähle „Förderung“.`,
      'Auslassen',
    ],
    research: [
      'Forschen',
      `Das geht auch einmal im Quartal und bringt gerade ${researchReward(card('RESEARCH'))} Punkte. Damit schaltest du später Technologien frei.`,
      'Auslassen',
    ],
    turn: [
      'Quartal abschließen',
      'Solange Geld da ist, könntest du weiterbauen. Für den Anfang genügt das: Beende die Runde.',
    ],
    done: [
      'Dein erster Zug ist geschafft',
      'So geht es jedes Quartal weiter. Die Missionen zeigen dir lohnende Bauplätze, das Fragezeichen oben erklärt alle Regeln.',
      'Weiterspielen',
    ],
  };
  const [title, text, label] = notes[step];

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
      const now = [...Object.values(target), ...Object.values(free), w, h, innerWidth, innerHeight].join();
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
          bottom: innerHeight - r.bottom - gap - edge - h,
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
        innerHeight,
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
          <small>
            Schritt {steps.indexOf(step) + 1} von {steps.length}
          </small>
          <button title="Einführung beenden" onClick={p.onEnd}>
            <X />
          </button>
        </header>
        <div aria-live="polite">
          <strong>{title}</strong>
          <p>{text}</p>
        </div>
        {label && (
          <button
            ref={button}
            className={label === 'Auslassen' ? 'tour-skip' : 'rur-primary'}
            onClick={() => (step === 'done' ? p.onEnd() : setPassed([...passed, step]))}
          >
            {label}
          </button>
        )}
      </section>
    </>
  );
}
