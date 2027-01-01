/**
 * Balance simulator. Plays whole games headless with the real rules from src/,
 * so a changed number in gameData.ts or rules.ts shows up here directly.
 *
 *   npm run balance            300 games per strategy
 *   npm run balance -- 1000    more games
 *   npm run balance -- 300 hard    another level (easy, normal, hard, expert)
 *   npm run balance -- --river 100    paired weather trials on all four levels, JSON lines
 *   npm run balance -- --region 100   the three regional directions and the dam extension on all four levels
 *
 * Not modelled: species scores (no effect on winning).
 */
import { pathToFileURL } from 'node:url';
import {
  BALANCE,
  BUILDINGS_CATALOG,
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
  FINAL_GOALS,
  fundingReward,
  goalsMet,
  income,
  initialStats,
  manageFacility,
  inQuestArea,
  openQuests,
  forecast,
  operateDam,
  pickEvent,
  placementProblem,
  preview,
  questMeasures,
  rememberEvent,
  resolveChoice,
  riverLosses,
  settleQuests,
  stageOf,
  starCount,
  starWater,
  switchFactory,
  waterScore,
} from '../../src/rules';
import { upgradePrice, type FacilityAction } from '../../src/facilities';
import { natureFunding, natureWork } from '../../src/funding';
import { canAccept, contracts, selectContract, type ContractId } from '../../src/regional';
import { riverFlow } from '../../src/river';
import { FACTORY, reach } from '../../src/rurtal';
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
  seen: string[] = [];
  /** What the region pays, and what extensions cost, in €. */
  region = { development: 0, orders: 0, paid: 0, nature: 0, drinking: 0, grants: 0, upkeep: 0, service: 0, upgrades: 0 };
  /** Rounds of the second half in which something was built. */
  busy = new Set<number>();
  river = {
    floods: 0,
    tiles: 0,
    dry: 0,
    low: 0,
    damage: 0,
    shortage: 0,
    unpaid: 0,
    /** Everything weather costs in €: damage, shortage, irrigation and the answers to weather events. */
    bill: 0,
    release: 0,
    caught: 0,
    stored: 0,
    reused: 0,
  };
  constructor(
    public random: () => number,
    difficulty: Difficulty,
    private weather?: () => number,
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
  /** Reaches for the current stage first and for the end of the game after that. */
  get aim() {
    const { goals } = stageOf(this.stats);
    if (!goalsMet(this.grid, this.acceptance, goals)) return goals;
    return this.met ? { ...FINAL_GOALS, water: starWater(this.stats.difficulty) } : FINAL_GOALS;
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
    if (this.stats.round > 30) this.busy.add(this.stats.round);
    this.settle();
  }
  manage(tile: TileData, action: FacilityAction) {
    const build = this.cards.find((c) => c.type === 'BUILD')!;
    const result = manageFacility(this.grid, this.stats, tile, action, build.strength);
    if (!result) return false;
    if (action === 'upgrade') {
      this.cards = rotateActionCard(this.cards, build.id);
      this.region.upgrades += result.cost;
    }
    this.grid = result.grid;
    this.stats = result.stats;
    return true;
  }
  /** Extends the best tile with this building as long as `spare` stays in the till. */
  extend(id: string, max: 2 | 3, spare = 0) {
    const build = this.cards.find((c) => c.type === 'BUILD')!;
    const tile = this.grid
      .flat()
      .filter((t) => t.buildingId === id && !t.flooded && !t.paused && (t.level ?? 1) < max)
      .sort((a, b) => (b.level ?? 1) - (a.level ?? 1))[0];
    if (!tile || upgradePrice(tile, build.strength) + spare > this.stats.budget) return false;
    return this.manage(tile, 'upgrade');
  }
  order(id: ContractId) {
    this.stats = selectContract(this.stats, id);
  }
  factory(mode: Parameters<typeof switchFactory>[1]) {
    if (this.stats.factoryCooldown || this.stats.paperFactoryMode === mode) return;
    this.stats = switchFactory(this.stats, mode);
    this.settle();
  }
  private settle() {
    const { quests, stats } = settleQuests(this.quests, this.grid, this.stats);
    Object.assign(this, { quests, stats });
  }
  /** Ends the quarter. Returns false once the game is over. */
  next(choose: (options: ClimateEventChoice[]) => ClimateEventChoice) {
    const turn = endTurn(this.grid, this.stats, this.nodes);
    const { river, losses } = turn.report;
    const r = this.region;
    r.orders += Number(!!turn.report.order?.won);
    r.paid += turn.report.order?.budget ?? 0;
    r.development += turn.report.development;
    r.nature += turn.report.nature;
    r.drinking += turn.report.drinking;
    r.grants += turn.report.subsidy;
    r.upkeep += turn.report.upkeep;
    r.service += turn.report.service;
    const m = this.river;
    m.floods += Number(losses.flooded > 0);
    m.tiles += losses.flooded;
    m.dry += Number(!!this.stats.droughtRounds);
    m.low += Number(river.Unterlauf.volume < 80);
    m.damage += losses.repairs + losses.production;
    m.shortage += losses.shortage;
    m.unpaid += turn.report.unpaid;
    m.bill += losses.cost + turn.report.irrigationCost;
    m.release += Number(this.stats.damAction === 'release');
    for (const f of Object.values(river)) {
      m.stored += f.captured;
      m.reused += f.discharge;
    }
    this.grid = turn.grid;
    this.stats = turn.stats;
    if (this.stats.budget < 0) throw new Error('Negatives Budget');
    if (turn.over) return false;
    this.settle();
    // Paired trials consume both weather rolls every quarter, even without an event.
    const strike = this.weather?.() ?? this.random();
    const roll = this.weather?.();
    if (eventStrikes(this.stats.climateRisk, strike)) {
      this.events++;
      const event = pickEvent(this.grid, this.stats, roll ?? this.random());
      this.seen.push(event.id);
      this.stats = rememberEvent(this.stats, event.id);
      const options = event.choices.filter((c) => choiceAvailable(this.grid, this.stats, c));
      if (!options.length) throw new Error('Keine bezahlbare Antwort: ' + event.id);
      const choice = choose(options);
      if (choice.requiredStorageSpace) m.caught++;
      if (choice.effect.surge || choice.effect.droughtRounds) m.bill += choice.cost;
      Object.assign(this, resolveChoice(this.grid, this.stats, choice));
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
    const { aim } = g;
    const missing = {
      water: Math.max(0, aim.water + 3 - g.water),
      continuity: Math.max(0, aim.continuity - continuityScore(g.grid)),
      acceptance: Math.max(0, aim.acceptance + 6 - g.acceptance),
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
/** Spends what is left on missions once the current stage is safe. */
function missions(g: Game) {
  ['green_energy_tech', 'lachs_nrw', 'mikroschadstoffe', 'zerkall_faserzentrum', 'schoeller_renat'].forEach(
    (id) => g.unlock(id),
  );
  if (!goalsMet(g.grid, g.acceptance, stageOf(g.stats).goals)) return;
  for (let progress = true; progress; ) {
    progress = false;
    for (const q of openQuests(g.quests, g.stats.year)) {
      if (q.task.type === 'factory') {
        if (g.nodes.some((n) => n.id === 'schoeller_renat' && n.unlocked) && g.stats.budget >= 20)
          g.factory('Renaturierung');
        continue;
      }
      const best = questMeasures(q, g.grid)
        .filter((b) => !b.researchRequired || g.nodes.some((n) => n.id === b.researchRequired && n.unlocked))
        .flatMap((b) => {
          const site = g.pick(g.grid.flat().filter((t) => inQuestArea(q, t) && !placementProblem(t, b)));
          return site ? [{ b, plan: g.plan(site, b) }] : [];
        })
        .sort((x, y) => x.plan.cost - y.plan.cost)[0];
      if (!best || best.plan.cost > g.stats.budget) continue;
      g.build(best.b, best.plan);
      progress = true;
      break;
    }
  }
}
const exactWater = (grid: TileData[][]) => {
  const water = grid.flat().filter((t) => t.terrain === 'Water');
  return 125 - (25 * water.reduce((sum, t) => sum + t.wrrl_quality, 0)) / water.length;
};

const sensible = (g: Game) => (options: ClimateEventChoice[]) => {
  // The dialog shows what each answer lets the water do.
  const damage = (c: ClimateEventChoice) => {
    if (!c.effect.surge && !c.effect.droughtRounds) return 0;
    const next = resolveChoice(g.grid, g.stats, c);
    const loss = riverLosses(next.grid, next.stats, riverFlow(next.grid, next.stats));
    return (loss.cost + loss.acceptance) * (c.effect.droughtRounds ?? 1);
  };
  const value = (c: ClimateEventChoice) => worth(c) - damage(c) * 0.5;
  const worth = ({ cost, researchCost, effect: e }: ClimateEventChoice) =>
    (e.wrrlChange || 0) * (g.water < g.aim.water + 3 ? 2 : 0.5) +
    (e.acceptanceChange || 0) * (g.acceptance < g.aim.acceptance + 8 ? 1 : 0.3) +
    (e.ffhChange || 0) * 0.3 +
    Math.max(0, e.budgetChange || 0) * 0.5 -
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

const has = (g: Game, id: string) => g.grid.flat().filter((t) => t.buildingId === id && !t.paused);
/** Accepts an order once its condition is already within reach. */
function orders(g: Game) {
  if (g.stats.region?.active) return;
  const ready: Record<ContractId, boolean> = {
    fish: continuityScore(g.grid) >= 76,
    flood: has(g, 'polder').some((t) => t.hasRiverConnection),
    visit: has(g, 'besucherzentrum').length > 0 && g.water >= 65,
    farm: has(g, 'intensiv_farm').length + has(g, 'extensive_weide').length > 0,
    clean: has(g, 'klaerwerk_upgrade').some((t) => (t.level ?? 1) > 1),
  };
  const next = contracts.find((c) => ready[c.id] && canAccept(g.stats, c));
  if (next) g.order(next.id);
}
/** Buys one more measure on the cheapest or best site. */
function place(g: Game, id: string, sites: (t: TileData) => boolean, spare = 0) {
  const b = building(id);
  const site = g.pick(g.grid.flat().filter((t) => sites(t) && !placementProblem(t, b)));
  const plan = site && g.plan(site, b);
  if (!plan || plan.cost + spare > g.stats.budget) return false;
  g.build(b, plan);
  return true;
}
/** Income that leaves the river alone. */
const gentle = ['extensive_weide', 'kanuverleih', 'campingplatz', 'oeko_tourismus'];
const invest = (g: Game, soft = false) => {
  for (; g.stats.round <= 20; ) {
    const best = earners
      .filter((b) => extraIncome(g.grid, b.id) && (!soft || gentle.includes(b.id)))
      .map((b) => {
        const site = anySite(g, b);
        const plan = site && g.plan(site, b);
        return plan && { b, plan, payback: plan.cost / income[b.id] };
      })
      .filter((x) => !!x)
      .sort((x, y) => x.payback - y.payback)[0];
    if (!best || best.payback > 14 || best.plan.cost > g.stats.budget) return;
    g.build(best.b, best.plan);
  }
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
      // Nobody stops right at the goal while there is money left.
      while (!g.met || g.water < FINAL_GOALS.water + 3) {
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
      missions(g);
    },
    choose: sensible,
  },
  investor: {
    label: 'Erst Einnahmen, dann Natur',
    turn: (g) => {
      careful(g);
      invest(g);
      restore(g);
      missions(g);
    },
    choose: sensible,
  },
  economy: {
    label: 'Wirtschaftsregion: Betriebe ausbauen',
    turn: (g) => {
      careful(g);
      g.stats = { ...g.stats, serviceReserve: 5 };
      invest(g);
      if (g.stats.round <= 36)
        for (const id of ['intensiv_farm', 'besucherzentrum']) while (g.extend(id, 3, 4));
      orders(g);
      restore(g);
      missions(g);
    },
    choose: sensible,
  },
  nature: {
    label: 'Naturregion: vier Arten Naturschutz je Abschnitt',
    turn: (g) => {
      careful(g);
      invest(g, true);
      orders(g);
      // One reach after the other, the cleanest first: only a complete one earns the funding.
      for (let progress = true; progress; ) {
        progress = false;
        for (const f of natureFunding(g.grid).sort((a, b) => b.quality - a.quality).slice(0, 2)) {
          if (f.kinds >= BALANCE.nature.kinds + BALANCE.nature.most - 1) continue;
          const there = new Set(g.grid.flat().filter((t) => reach(t.y) === f.reach).map((t) => t.buildingId));
          const next = natureWork
            .map(building)
            .filter((b) => !there.has(b.id) && !b.researchRequired)
            .flatMap((b) => {
              const site = g.grid.flat().find((t) => reach(t.y) === f.reach && !placementProblem(t, b));
              return site ? [{ b, plan: g.plan(site, b) }] : [];
            })
            .sort((x, y) => x.plan.cost - y.plan.cost)[0];
          if (!next) continue;
          if (next.plan.cost > g.stats.budget) break;
          g.build(next.b, next.plan);
          progress = true;
          break;
        }
      }
      restore(g);
      missions(g);
    },
    choose: sensible,
  },
  waterworks: {
    label: 'Wasserwirtschaft: Polder, Klärwerk und Mauer ausbauen',
    turn: (g) => {
      // The mill keeps running: its waste water pays for the treatment plant right below it. The river needs the last years.
      if (g.stats.year >= 2036) g.factory('Umrüstung');
      g.fund();
      g.study();
      ['sohlgleiten_tech', 'biber_management', 'auen_vitalisierung'].forEach((id) => g.unlock(id));
      g.stats = { ...g.stats, serviceReserve: 5 };
      if (!has(g, 'klaerwerk_upgrade').length)
        place(g, 'klaerwerk_upgrade', (t) => t.hasRiverConnection && t.y === FACTORY.y - 1);
      invest(g, true);
      if (!has(g, 'polder').length) place(g, 'polder', (t) => t.hasRiverConnection);
      orders(g);
      restore(g);
      if (goalsMet(g.grid, g.acceptance, stageOf(g.stats).goals) && g.stats.round <= 40)
        for (const id of ['dam', 'klaerwerk_upgrade'] as const) while (g.extend(id, 3, 5));
      missions(g);
    },
    choose: sensible,
  },
} satisfies Record<string, Strategy>;

/**
 * Paired trials play the same weather. They differ in how the dam is used: never (paired), only to release
 * water in a drought (keep), lowered whenever possible (empty) or after a look at the forecast (dam).
 */
type Trial = 'paired' | 'keep' | 'empty' | 'dam' | 'dam2' | 'dam3';
function operate(g: Game, trial: Exclude<Trial, 'paired'>) {
  // The extension is bought as soon as the money is there, before anything else.
  if (trial === 'dam2' || trial === 'dam3') {
    g.stats = { ...g.stats, serviceReserve: 5 };
    while (!g.stats.damAction && g.extend('dam', trial === 'dam2' ? 2 : 3));
  }
  if (g.stats.droughtRounds) {
    if (riverFlow(g.grid, g.stats).Mittellauf.volume < BALANCE.weather.lowWater + 5)
      g.stats = operateDam(g.stats, 'release');
    return;
  }
  const next = forecast(g.grid, g.stats, g.nodes);
  if (trial === 'empty' || (trial !== 'keep' && next && next.rain + next.flood > next.heat))
    g.stats = operateDam(g.stats, 'reserve');
}

export function simulate(
  name: keyof typeof strategies,
  games = 300,
  difficulty: Difficulty = 'normal',
  trial?: Trial,
) {
  const { label, turn, choose }: Strategy = strategies[name];
  const runs = Array.from({ length: games }, (_, i) => {
    const g = new Game(seeded(i * 7919 + 1), difficulty, trial ? seeded(9981 + i * 3137) : undefined);
    let first = 0;
    do {
      const early = trial === 'dam2' || trial === 'dam3';
      if (early) operate(g, trial);
      turn(g);
      if (trial && trial !== 'paired' && !early) operate(g, trial);
      if (!first && g.met) first = g.stats.round;
    } while (g.next(choose(g)));
    return {
      ...g.river,
      ...g.region,
      hit: Number(g.river.floods > 0) * 100,
      won: g.stats.gamePhase === 'end_win',
      water: g.water,
      acceptance: g.acceptance,
      continuity: continuityScore(g.grid),
      budget: g.stats.budget,
      events: g.events,
      built: g.built,
      stages: g.stats.stages.filter(Boolean).length,
      quests: g.quests.filter((q) => q.status === 'completed').length,
      stars: starCount(g.grid, g.stats, g.quests),
      busy: (g.busy.size / 30) * 100,
      kinds: new Set(g.seen).size,
      first,
    };
  });
  const mean = (key: Exclude<keyof (typeof runs)[number], 'won' | 'first'>) =>
    Math.round((runs.reduce((sum, r) => sum + r[key], 0) / games) * 10) / 10;
  const reached = runs
    .map((r) => r.first)
    .filter(Boolean)
    .sort((a, b) => a - b);
  return {
    label,
    /** In € per game, orders and upgrades included. */
    region: {
      orders: mean('orders'),
      paid: mean('paid'),
      development: mean('development'),
      nature: mean('nature'),
      drinking: mean('drinking'),
      grants: mean('grants'),
      upkeep: mean('upkeep'),
      service: mean('service'),
      upgrades: mean('upgrades'),
    },
    threeStars: runs.filter((r) => r.stars === 3).length / games,
    river: {
      hit: mean('hit'),
      floods: mean('floods'),
      tiles: mean('tiles'),
      dry: mean('dry'),
      low: mean('low'),
      damage: mean('damage'),
      shortage: mean('shortage'),
      unpaid: mean('unpaid'),
      bill: mean('bill'),
      release: mean('release'),
      caught: mean('caught'),
      stored: mean('stored'),
      reused: mean('reused'),
    },
    winRate: runs.filter((r) => r.won).length / games,
    water: mean('water'),
    acceptance: mean('acceptance'),
    continuity: mean('continuity'),
    budget: mean('budget'),
    events: mean('events'),
    built: mean('built'),
    /** Stages before the last one whose goals were met in time. */
    stages: mean('stages'),
    quests: mean('quests'),
    stars: mean('stars'),
    /** Share of the rounds of the second half in which something was built, in %. */
    busy: mean('busy'),
    /** Different events per game. */
    kinds: mean('kinds'),
    /** Median round in which all goals were met for the first time. */
    goalRound: reached.length ? reached[reached.length >> 1] : null,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--river') {
    const n = Number(process.argv[3] ?? 100);
    if (!Number.isInteger(n) || n < 1) throw new Error('Positive Anzahl Partien angeben');
    for (const name of ['casual', 'casualDam', 'planner', 'investor', 'idleBest'] as const) {
      for (const difficulty of Object.keys(DIFFICULTIES) as Difficulty[]) {
        const r =
          name === 'casualDam'
            ? simulate('casual', n, difficulty, 'dam')
            : simulate(name, n, difficulty, 'paired');
        console.log(
          JSON.stringify({
            name,
            difficulty,
            games: n,
            win: Math.round(r.winRate * 1000) / 10,
            water: r.water,
            acceptance: r.acceptance,
            stars: r.stars,
            ...r.river,
          }),
        );
      }
    }
  } else if (process.argv[2] === '--region') {
    const n = Number(process.argv[3] ?? 100);
    if (!Number.isInteger(n) || n < 1) throw new Error('Positive Anzahl Partien angeben');
    const share = (x: number) => Math.round(x * 1000) / 10;
    for (const difficulty of Object.keys(DIFFICULTIES) as Difficulty[])
      for (const [name, trial] of [
        ['planner', 'paired'], ['investor', 'paired'], ['economy', 'paired'], ['nature', 'paired'],
        ['waterworks', 'dam'], ['casual', 'dam'], ['casual', 'dam2'], ['casual', 'dam3'],
      ] as const) {
        const r = simulate(name, n, difficulty, trial);
        console.log(JSON.stringify({ difficulty, name, trial, win: share(r.winRate), three: share(r.threeStars),
          stars: r.stars, water: r.water, quests: r.quests, budget: r.budget, ...r.region }));
      }
  } else {
    const games = Number(process.argv[2]) || 300;
    const level = (process.argv[3] ?? 'normal') as Difficulty;
    if (!Object.hasOwn(DIFFICULTIES, level))
      throw new Error('Stufen: ' + Object.keys(DIFFICULTIES).join(', '));
    const rows = (Object.keys(strategies) as (keyof typeof strategies)[]).map((name) => {
      const r = simulate(name, games, level);
      return {
        Spielweise: r.label,
        'Siege %': Math.round(r.winRate * 1000) / 10,
        Güte: r.water,
        Akzeptanz: r.acceptance,
        Durchgängigkeit: r.continuity,
        Restbudget: r.budget,
        Ereignisse: r.events + ' / ' + r.kinds,
        Bauten: r.built,
        Etappen: r.stages,
        Missionen: r.quests,
        Sterne: r.stars,
        'Bauen ab R31 %': r.busy,
        'Ziel ab Runde': r.goalRound ?? '-',
      };
    });
    console.log('Stufe: ' + DIFFICULTIES[level].label);
    console.table(rows);
  }
}
