/**
 * Balance simulator. Plays whole games headless with the real rules from src/,
 * so a changed number in gameData.ts or rules.ts shows up here directly.
 *
 *   npm run balance            300 games per strategy
 *   npm run balance -- 1000    more games
 *   npm run balance -- 300 hard    another level (easy, normal, hard, expert)
 *
 * Not modelled: undoing a quarter to reroll its event, and species scores (no effect on winning).
 */
import { pathToFileURL } from 'node:url';
import {
  BUILDINGS_CATALOG,
  CLIMATE_EVENTS_DATA,
  DIFFICULTIES,
  INITIAL_ACTION_CARDS,
  RESEARCH_TECH_TREE,
  STAKEHOLDER_QUESTS_DATA,
  rotateActionCard,
} from '../../src/gameData';
import {
  choiceAvailable,
  continuityScore,
  createGrid,
  endTurn,
  eventStrikes,
  extraIncome,
  fundingReward,
  goalsMet,
  income,
  initialStats,
  placementProblem,
  preview,
  questMet,
  resolveChoice,
  switchFactory,
  waterScore,
  withReward,
} from '../../src/rules';
import type {
  ActionCardType,
  BuildingType,
  ClimateEventChoice,
  Difficulty,
  GameStats,
  TileData,
} from '../../src/types';

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Game {
  grid: TileData[][];
  stats: GameStats;
  cards = INITIAL_ACTION_CARDS;
  nodes = RESEARCH_TECH_TREE;
  quests = STAKEHOLDER_QUESTS_DATA;
  built = 0;
  events = 0;
  constructor(
    public random: () => number,
    difficulty: Difficulty,
  ) {
    this.stats = initialStats(difficulty);
    this.grid = createGrid(random);
  }
  get water() {
    return waterScore(this.grid);
  }
  get acceptance() {
    return this.stats.citizenAcceptance;
  }
  get met() {
    return goalsMet(this.grid, this.acceptance);
  }
  private play(type: ActionCardType) {
    const card = this.cards.find((c) => c.type === type)!;
    this.cards = rotateActionCard(this.cards, card.id);
    return card;
  }
  fund() {
    this.stats = { ...this.stats, budget: this.stats.budget + fundingReward(this.play('FUNDING')) };
  }
  study() {
    const points = Math.ceil(this.play('RESEARCH').strength / 1.5);
    this.stats = { ...this.stats, researchPoints: this.stats.researchPoints + points };
  }
  unlock(id: string) {
    const node = this.nodes.find((n) => n.id === id)!;
    const ready = node.requirements.every((r) => this.nodes.some((n) => n.id === r && n.unlocked));
    if (node.unlocked || !ready || this.stats.researchPoints < node.cost) return;
    this.nodes = this.nodes.map((n) => (n === node ? { ...n, unlocked: true } : n));
    this.stats = { ...this.stats, researchPoints: this.stats.researchPoints - node.cost };
  }
  /** The strongest card that offers this building. */
  private cardFor(b: BuildingType) {
    const types = ['BUILD', b.category === 'water' ? 'HYDROLOGY' : ''];
    if (b.category === 'ecology' || b.category === 'fauna') types.push('PLANT');
    return this.cards.filter((c) => types.includes(c.type)).sort((x, y) => y.strength - x.strength)[0];
  }
  plan(tile: TileData, b: BuildingType) {
    return preview(this.grid, this.stats, this.nodes, tile, b, this.cardFor(b).strength);
  }
  build(b: BuildingType, plan: ReturnType<typeof preview>) {
    if (plan.cost > this.stats.budget) throw new Error('Budget reicht nicht');
    this.cards = rotateActionCard(this.cards, this.cardFor(b).id);
    this.grid = plan.next;
    this.stats = { ...this.stats, ...plan.changes };
    this.built++;
    this.settleQuests();
  }
  factory(mode: Parameters<typeof switchFactory>[1]) {
    if (this.stats.factoryCooldown || this.stats.paperFactoryMode === mode) return;
    this.stats = switchFactory(this.stats, mode);
    this.settleQuests();
  }
  private settleQuests() {
    this.quests = this.quests.map((q) => {
      if (q.status === 'completed' || !questMet(q, this.grid, this.stats.paperFactoryMode)) return q;
      this.stats = withReward(this.stats, q.reward);
      return { ...q, status: 'completed' };
    });
  }
  /** Ends the quarter. Returns false once the game is over. */
  next(choose: (options: ClimateEventChoice[]) => ClimateEventChoice) {
    const turn = endTurn(this.grid, this.stats, this.nodes);
    this.grid = turn.grid;
    this.stats = turn.stats;
    if (this.stats.budget < 0) throw new Error('Negatives Budget');
    if (turn.over) return false;
    if (eventStrikes(this.stats.climateRisk, this.random())) {
      this.events++;
      const event = this.pick(CLIMATE_EVENTS_DATA);
      const options = event.choices.filter((c) => choiceAvailable(this.grid, this.stats, c));
      if (!options.length) throw new Error('Keine bezahlbare Antwort: ' + event.id);
      Object.assign(this, resolveChoice(this.grid, this.stats, choose(options)));
    }
    return true;
  }
  pick<X>(list: X[]) {
    return list[Math.floor(this.random() * list.length)];
  }
}

const building = (id: string) => BUILDINGS_CATALOG.find((b) => b.id === id)!;
const riverWork = ['sohlgleite', 'fischpass', 'altarm', 'totholz', 'kiesbett', 'ufer_entfesselung'].map(
  building,
);
const outreach = ['kanuverleih', 'eisvogel_nist', 'oeko_tourismus', 'besucherzentrum', 'natura_zentrum'].map(
  building,
);
// Hydropower would block river tiles that the restoration needs.
const earners = BUILDINGS_CATALOG.filter((b) => income[b.id] && b.id !== 'wasserkraft');

const worstWater = (g: Game, b: BuildingType) =>
  g.grid
    .flat()
    .filter((t) => t.terrain === 'Water' && !placementProblem(t, b))
    .sort((a, b) => b.wrrl_quality - a.wrrl_quality)[0];
const anySite = (g: Game, b: BuildingType) =>
  g.pick(g.grid.flat().filter((t) => t.terrain !== 'Water' && !placementProblem(t, b)));

function restore(g: Game) {
  const polder = building('polder');
  while (g.stats.climateRisk >= 40 && g.stats.round <= 48) {
    const planned = g.grid.flat().filter((t) => t.buildingId === 'polder').length;
    // A polder only lowers the risk from the next quarter on.
    if (35 + (g.stats.year - 2026) * 6 - planned * 15 < 40) break;
    const plan = g.plan(anySite(g, polder), polder);
    if (plan.cost > g.stats.budget) return;
    g.build(polder, plan);
  }
  for (;;) {
    const missing = {
      water: Math.max(0, 68 - g.water),
      continuity: Math.max(0, 60 - continuityScore(g.grid)),
      acceptance: Math.max(0, 62 - g.acceptance),
    };
    const river = missing.water + missing.continuity > 0;
    if (!river && !missing.acceptance) return;
    const best = [...(river ? riverWork : []), ...(missing.acceptance ? outreach : [])]
      .map((b) => {
        const site = riverWork.includes(b) ? worstWater(g, b) : anySite(g, b);
        if (!site) return null;
        const plan = g.plan(site, b);
        const value =
          Math.min(missing.water, exactWater(plan.next) - exactWater(g.grid)) +
          Math.min(missing.continuity, continuityScore(plan.next) - continuityScore(g.grid)) / 8 +
          Math.min(missing.acceptance, plan.changes.citizenAcceptance - g.acceptance) / 4;
        return { b, plan, value: value / plan.cost };
      })
      .filter((x) => x !== null)
      .sort((a, b) => b.value - a.value)[0];
    if (!best || best.value <= 0 || best.plan.cost > g.stats.budget) return;
    g.build(best.b, best.plan);
  }
}
const exactWater = (grid: TileData[][]) => {
  const water = grid.flat().filter((t) => t.terrain === 'Water');
  return 125 - (25 * water.reduce((sum, t) => sum + t.wrrl_quality, 0)) / water.length;
};

const sensible = (g: Game) => (options: ClimateEventChoice[]) => {
  const value = ({ cost, researchCost, effect: e }: ClimateEventChoice) =>
    (e.wrrlChange || 0) * (g.water < 68 ? 2 : 0.5) +
    (e.acceptanceChange || 0) * (g.acceptance < 65 ? 1 : 0.3) +
    (e.ffhChange || 0) * 0.3 -
    cost * 0.5 -
    (researchCost || 0) * 0.3;
  return [...options].sort((a, b) => value(b) - value(a))[0];
};
const greedy = (options: ClimateEventChoice[]) => {
  const value = ({ effect: e }: ClimateEventChoice) => (e.wrrlChange || 0) * 5 + (e.acceptanceChange || 0);
  return [...options].sort((a, b) => value(b) - value(a))[0];
};
const careful = (g: Game) => {
  g.factory('Umrüstung');
  g.fund();
  g.study();
  ['sohlgleiten_tech', 'biber_management', 'auen_vitalisierung'].forEach((id) => g.unlock(id));
};

type Strategy = {
  label: string;
  turn: (g: Game) => void;
  choose: (g: Game) => (o: ClimateEventChoice[]) => ClimateEventChoice;
};
const chance = (g: Game) => (options: ClimateEventChoice[]) => g.pick(options);
export const strategies = {
  idle: { label: 'Nichts bauen, Ereignisse zufällig', turn: () => {}, choose: chance },
  idleBest: { label: 'Nichts bauen, beste Antworten', turn: () => {}, choose: () => greedy },
  toggle: {
    label: 'Nur Fabrik umschalten',
    turn: (g) => g.factory(g.stats.paperFactoryMode === 'Vollbetrieb' ? 'Umrüstung' : 'Vollbetrieb'),
    choose: () => greedy,
  },
  careless: {
    label: 'Wahllos bauen',
    turn: (g) => {
      if (g.random() < 0.5) g.fund();
      const b = g.pick(BUILDINGS_CATALOG.filter((x) => !x.researchRequired));
      const site = g.pick(g.grid.flat().filter((t) => !placementProblem(t, b)));
      const plan = site && g.plan(site, b);
      if (plan && plan.cost <= g.stats.budget) g.build(b, plan);
    },
    choose: chance,
  },
  spam: {
    label: 'Nur Sohlgleiten',
    turn: (g) => {
      g.fund();
      const b = building('sohlgleite');
      while (!g.met) {
        const site = worstWater(g, b);
        const plan = site && g.plan(site, b);
        if (!plan || plan.cost > g.stats.budget) return;
        g.build(b, plan);
      }
    },
    choose: chance,
  },
  casual: {
    label: 'Gelegenheitsspiel ohne Polder und Forschung',
    turn: (g) => {
      g.fund();
      while (!g.met) {
        const b = g.pick(riverWork);
        const site = g.pick(g.grid.flat().filter((t) => t.terrain === 'Water' && !placementProblem(t, b)));
        const plan = site && g.plan(site, b);
        if (!plan || plan.cost > g.stats.budget) return;
        g.build(b, plan);
      }
    },
    choose: sensible,
  },
  planner: {
    label: 'Überlegt renaturieren',
    turn: (g) => {
      careful(g);
      restore(g);
    },
    choose: sensible,
  },
  investor: {
    label: 'Erst Einnahmen, dann Natur',
    turn: (g) => {
      careful(g);
      for (; g.stats.round <= 20;) {
        const best = earners
          .filter((b) => extraIncome(g.grid, b.id))
          .map((b) => {
            const site = anySite(g, b);
            const plan = site && g.plan(site, b);
            return plan && { b, plan, payback: plan.cost / income[b.id] };
          })
          .filter((x) => !!x)
          .sort((x, y) => x.payback - y.payback)[0];
        if (!best || best.payback > 14 || best.plan.cost > g.stats.budget) break;
        g.build(best.b, best.plan);
      }
      restore(g);
    },
    choose: sensible,
  },
} satisfies Record<string, Strategy>;

export function simulate(name: keyof typeof strategies, games = 300, difficulty: Difficulty = 'normal') {
  const { label, turn, choose }: Strategy = strategies[name];
  const runs = Array.from({ length: games }, (_, i) => {
    const g = new Game(seeded(i * 7919 + 1), difficulty);
    let first = 0;
    do {
      turn(g);
      if (!first && g.met) first = g.stats.round;
    } while (g.next(choose(g)));
    return {
      won: g.stats.gamePhase === 'end_win',
      water: g.water,
      acceptance: g.acceptance,
      continuity: continuityScore(g.grid),
      budget: g.stats.budget,
      events: g.events,
      built: g.built,
      first,
    };
  });
  const mean = (key: 'water' | 'acceptance' | 'continuity' | 'budget' | 'events' | 'built') =>
    Math.round((runs.reduce((sum, r) => sum + r[key], 0) / games) * 10) / 10;
  const reached = runs
    .map((r) => r.first)
    .filter(Boolean)
    .sort((a, b) => a - b);
  return {
    label,
    winRate: runs.filter((r) => r.won).length / games,
    water: mean('water'),
    acceptance: mean('acceptance'),
    continuity: mean('continuity'),
    budget: mean('budget'),
    events: mean('events'),
    built: mean('built'),
    /** Median round in which all goals were met for the first time. */
    goalRound: reached.length ? reached[reached.length >> 1] : null,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const games = Number(process.argv[2]) || 300;
  const level = (process.argv[3] ?? 'normal') as Difficulty;
  if (!Object.hasOwn(DIFFICULTIES, level)) throw new Error('Stufen: ' + Object.keys(DIFFICULTIES).join(', '));
  const rows = (Object.keys(strategies) as (keyof typeof strategies)[]).map((name) => {
    const r = simulate(name, games, level);
    return {
      Spielweise: r.label,
      'Siege %': Math.round(r.winRate * 1000) / 10,
      Güte: r.water,
      Akzeptanz: r.acceptance,
      Durchgängigkeit: r.continuity,
      Restbudget: r.budget,
      Ereignisse: r.events,
      Bauten: r.built,
      'Ziel ab Runde': r.goalRound ?? '-',
    };
  });
  console.log('Stufe: ' + DIFFICULTIES[level].label);
  console.table(rows);
}
