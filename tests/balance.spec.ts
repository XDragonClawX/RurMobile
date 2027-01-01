import { test, expect } from '@playwright/test';
import { initialStats, switchFactory } from '../src/rules';
import { simulate } from '../tools/balance/simulate';

// Plays whole games without a browser. Seeds are fixed, so results only change with the rules.
test.describe.configure({ mode: 'parallel' });
const games = 120;

for (const name of ['idle', 'idleBest', 'toggle'] as const) {
  test('Ohne Bauten kein Sieg: ' + name, () => {
    const result = simulate(name, games);
    expect(result.built).toBe(0);
    expect(result.winRate).toBe(0);
  });
}

test('Umschalten der Fabrik bringt keine Akzeptanz', () => {
  const start = initialStats();
  for (const mode of ['Umrüstung', 'Stilllegung', 'Renaturierung'] as const) {
    const back = switchFactory(switchFactory(start, mode), 'Vollbetrieb');
    expect(back.citizenAcceptance).toBe(start.citizenAcceptance);
  }
});

test('Wahlloses Bauen gewinnt selten', () => {
  expect(simulate('careless', games).winRate).toBeLessThan(0.35);
});

test('Eine einzige Maßnahme ist keine gute Strategie', () => {
  const result = simulate('spam', games);
  expect(result.winRate).toBeLessThan(0.6);
  expect(result.goalRound ?? 60).toBeGreaterThan(30);
});

test('Gelegenheitsspiel ist schaffbar', () => {
  const result = simulate('casual', games);
  expect(result.winRate).toBeGreaterThan(0.7);
  expect(result.stages).toBeGreaterThan(2.5);
});

// Before there were stages, stars and further missions, these two built in 27 % and 12 % of these rounds.
for (const name of ['planner', 'investor'] as const)
  test('Auch die zweite Hälfte verlangt Entscheidungen: ' + name, () => {
    const result = simulate(name, games);
    expect(result.winRate).toBeGreaterThan(0.95);
    expect(result.busy).toBeGreaterThan(50);
    expect(result.quests).toBeGreaterThanOrEqual(12);
    // Nothing useful to buy used to leave the investor with about 500 €.
    expect(result.budget).toBeLessThan(150);
  });

test('Drei Sterne sind schwer, aber möglich', () => {
  expect(simulate('casual', games).stars).toBeLessThanOrEqual(1);
  const planner = simulate('planner', games).stars;
  expect(planner).toBeGreaterThan(1.9);
  expect(planner).toBeLessThan(2.7);
});

test('Ereignisse sind abwechslungsreich', () => {
  expect(simulate('planner', games).kinds).toBeGreaterThan(9);
});

for (const level of ['easy', 'hard', 'expert'] as const)
  for (const name of ['idleBest', 'toggle'] as const)
    test('Ohne Bauten kein Sieg auf ' + level + ': ' + name, () => {
      expect(simulate(name, games, level).winRate).toBe(0);
    });

test('Leicht verzeiht planloses Renaturieren', () => {
  expect(simulate('casual', games, 'easy').winRate).toBeGreaterThan(0.95);
});

test('Schwer verlangt einen Plan', () => {
  expect(simulate('casual', games, 'hard').winRate).toBeLessThan(0.6);
  expect(simulate('planner', games, 'hard').winRate).toBeGreaterThan(0.9);
});

test('Wetter kostet spürbar, und die Talsperre verlangt Abwägen', () => {
  const bill = (trial: 'paired' | 'keep' | 'empty' | 'dam') => simulate('casual', games, 'normal', trial).river.bill;
  const unused = bill('paired');
  const weighed = bill('dam');
  // About one and a half years of income on a level that starts with 25 €.
  expect(unused).toBeGreaterThan(40);
  expect(unused).toBeLessThan(80);
  expect(weighed).toBeLessThan(unused * 0.7);
  // Neither a lake that is always full nor one that is always lowered does as well as reading the forecast.
  expect(weighed).toBeLessThan(bill('keep'));
  expect(weighed).toBeLessThan(bill('empty'));
});

test('Experte verlangt frühe Einnahmen, ist damit aber schaffbar', () => {
  expect(simulate('casual', games, 'expert').winRate).toBeLessThan(0.05);
  expect(simulate('planner', games, 'expert').winRate).toBeLessThan(0.75);
  expect(simulate('investor', games, 'expert').winRate).toBeGreaterThan(0.9);
});

// The three regional directions: each must be a way to win on the upper levels.
const directions = [
  ['economy', 'paired'],
  ['nature', 'paired'],
  ['waterworks', 'dam'],
] as const;

for (const [name, trial] of directions) {
  test('Schwer lässt jede Richtung gewinnen: ' + name, () => {
    // Whole games of a long strategy take more than half a minute.
    test.slow();
    const result = simulate(name, games, 'hard', trial);
    expect(result.winRate).toBeGreaterThan(0.9);
    // Winning is safe with any plan, the third star is not.
    expect(result.threeStars).toBeGreaterThan(0);
    expect(result.threeStars).toBeLessThan(name === 'economy' ? 0.95 : 0.7);
  });

  test('Experte lässt jede Richtung gewinnen: ' + name, () => {
    // Whole games of a long strategy take more than half a minute.
    test.slow();
    const result = simulate(name, games, 'expert', trial);
    expect(result.winRate).toBeGreaterThan(0.85);
    // The third star stays special even for the richest region.
    if (name === 'economy') {
      expect(result.threeStars).toBeGreaterThan(0);
      expect(result.threeStars).toBeLessThan(0.6);
    }
  });
}

test('Der volle Ausbau der Staumauer ist keine Falle', () => {
  // Whole games of a long strategy take more than half a minute.
  test.slow();
  const winRate = (trial: 'dam' | 'dam3') => simulate('casual', games, 'hard', trial).winRate;
  expect(winRate('dam3')).toBeGreaterThanOrEqual(winRate('dam') - 0.08);
});
