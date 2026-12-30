import type { Goals } from './gameData';
import { neighbors } from './rules';
import type { TileData } from './types';

type Valley = 'today' | 'past' | 'flood';
export interface Scene {
  place: string;
  time: string;
  text: string;
  valley: Valley;
  season: number;
  /** The tile in the middle of the picture and how close it is. */
  flight: { x: number; y: number; zoom: number };
}

/**
 * Marlene Esser is invented, the river is not. The windings near Düren, the end of paper making in
 * Zerkall after the flood of July 2021 and the salmon programme are documented.
 */
export const NARRATOR = 'Marlene Esser';
export const SCENES: Scene[] = [
  {
    place: 'Rursee',
    time: 'Frühling 2026',
    text: 'Guten Morgen. Ich bin Marlene Esser, bis gestern habe ich die Renaturierungsbehörde geleitet. Jetzt bist du dran. Bevor du dich an meinen Schreibtisch setzt, zeige ich dir die Rur.',
    valley: 'today',
    season: 0,
    flight: { x: 12, y: 29, zoom: 0.8 },
  },
  {
    place: 'Heimbach',
    time: 'Frühling 2026',
    text: 'Sie kommt aus dem Hohen Venn und staut sich hier zum Rursee. Von da bis Linnich gehört sie jetzt zu deiner Arbeit.',
    valley: 'today',
    season: 0,
    flight: { x: 16, y: 31, zoom: 1.35 },
  },
  {
    place: 'Düren',
    time: 'Vor langer Zeit',
    text: 'Bei Düren floss sie einmal in weiten Schleifen durch Erlen und Eschen. Heute ist sie dort fast gerade, und am Ufer stehen Fabriken.',
    valley: 'past',
    season: 1,
    flight: { x: 15, y: 16, zoom: 0.9 },
  },
  {
    place: 'Zerkall',
    time: 'Sommer 2021',
    text: 'Im Juli 2021 kam das Hochwasser. Die Papierfabrik in Zerkall hat danach kein Papier mehr gemacht.',
    valley: 'flood',
    season: 1,
    flight: { x: 12, y: 26, zoom: 1.4 },
  },
  {
    place: 'Linnich',
    time: 'Frühling 2026',
    text: 'Wer als Fisch von hier nach oben will, kommt nicht weit. Alte Wehre und Abstürze versperren den Weg. Daran habe ich mir die Zähne ausgebissen.',
    valley: 'today',
    season: 0,
    flight: { x: 2, y: 2, zoom: 1 },
  },
  {
    place: 'Düren',
    time: 'Frühling 2026',
    text: 'Du hast ein eigenes Budget und Zeit bis Ende 2040. Fang vor der Haustür an. Und ruf mich an, wenn der Lachs da ist.',
    valley: 'today',
    season: 0,
    flight: { x: 16, y: 17, zoom: 1.1 },
  },
];

/** First and last water tile of each row, from row 12 on: the river before it was straightened. */
const windings = [
  [11, 13],
  [12, 14],
  [14, 16],
  [15, 17],
  [14, 15],
  [12, 14],
  [11, 13],
  [12, 14],
  [14, 16],
];

function connect(grid: TileData[][]) {
  for (const t of grid.flat())
    t.hasRiverConnection =
      t.terrain === 'Water' || neighbors(grid, t.x, t.y).some((n) => n.terrain === 'Water');
  return grid;
}

/** The valley in three states. Only pictures for the story, no game is ever played on them. */
export function valleys(today: TileData[][]): Record<Valley, TileData[][]> {
  const copy = () => today.map((row) => row.map((t) => ({ ...t })));
  const past = copy();
  for (const t of past.flat()) {
    t.buildingId = null;
    const bend = windings[t.y - 12];
    if (bend) {
      const away = Math.max(bend[0] - t.x, t.x - bend[1]);
      if (away <= 0) t.terrain = 'Water';
      else if (t.terrain === 'Water' || (away <= 2 && !t.cityName))
        t.terrain = (t.x * 5 + t.y * 3) % 7 < 4 ? 'Auwald' : 'Wiese';
    }
    if (t.baseTerrain === 'Gewerbe') {
      t.terrain = t.baseTerrain = 'Auwald';
      t.cityName = null;
    }
    if (t.terrain === 'Siedlung' && !t.cityName) t.terrain = 'Wiese';
    if (t.terrain === 'Water') {
      t.cityName = t.cityName === 'Rursee' ? t.cityName : null;
      t.wrrl_quality = 1.2;
    }
  }
  const flood = copy();
  for (const t of today.flat())
    if (t.y > 21 && t.hasRiverConnection && !t.cityName && t.terrain !== 'Siedlung')
      Object.assign(flood[t.y][t.x], { terrain: 'Water', wrrl_quality: 4.5 });
  return { today, past: connect(past), flood: connect(flood) };
}

// ── Marlene stays in touch ──
const PRAISE = [
  'Drei Jahre, und alle Ziele erreicht. Ich hatte mit zweien gerechnet. Als Nächstes sind die Wehre dran, da bin ich selbst steckengeblieben.',
  'Meine alten Kollegen rufen an und wollen wissen, wie du das machst. Ich sage ihnen, ich weiß es auch nicht.',
  'Vier Jahre noch. Früher hätte ich dir jetzt zur Vorsicht geraten. Mach einfach so weiter.',
];
const COMFORT = [
  'Die erste Etappe habe ich damals auch verpasst.',
  'Das war nichts, und das weißt du selbst.',
  'Vier Jahre hast du noch.',
];
const ADVICE: Record<keyof Goals, string> = {
  water:
    'Das Wasser ist zu schlecht. Kümmere dich um die Abschnitte, an denen noch nichts gebaut ist, die werden von allein schlechter.',
  continuity:
    'Es hängt an den Wehren. Bau Fischpässe und Sohlgleiten oder schließ einen Altarm an, jedes davon zählt.',
  acceptance:
    'Die Leute ziehen nicht mit. Stell ihnen ein Infozentrum hin, in dem sie sehen, wofür das alles gut ist.',
};
/** What she says at the end of a stage (from 0). After a missed one she names the goal that was furthest away. */
export function stageCall(stage: number, goals: Goals, reached: Goals) {
  const gap = (key: keyof Goals) => (goals[key] - reached[key]) / goals[key];
  const worst = (Object.keys(ADVICE) as (keyof Goals)[]).sort((a, b) => gap(b) - gap(a))[0];
  return gap(worst) > 0 ? COMFORT[stage] + ' ' + ADVICE[worst] : PRAISE[stage];
}
/** Her last words after the last stage. */
export const finalCall = (won: boolean, salmon: boolean) =>
  won
    ? 'Damals habe ich dir die Rur gezeigt. Morgen zeigst du sie mir, ich bin um acht da. ' +
      (salmon
        ? 'Und dann will ich den Lachs sehen.'
        : 'Auf den Lachs warte ich noch, aber ich habe ja jetzt Zeit.')
    : salmon
      ? 'Es hat nicht gereicht. Aber der Lachs ist da, und den habe ich nie hinbekommen.'
      : 'Es hat nicht gereicht. Ich kenne das Gefühl. Trink einen Kaffee, und dann fang noch einmal von vorn an.';
export const SALMON_CALL = 'Sag das noch mal. Der Lachs? Rühr dich nicht vom Fleck, ich hole meine Stiefel.';
