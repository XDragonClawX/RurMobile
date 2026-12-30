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
  expect(simulate('casual', games).winRate).toBeGreaterThan(0.75);
});

test('Überlegtes Renaturieren gewinnt, aber nicht sofort', () => {
  const result = simulate('planner', games);
  expect(result.winRate).toBeGreaterThan(0.9);
  expect(result.goalRound).toBeGreaterThanOrEqual(20);
  expect(result.goalRound).toBeLessThanOrEqual(45);
});

test('Einnahmen lohnen sich, wachsen aber nicht unbegrenzt', () => {
  const result = simulate('investor', games);
  expect(result.winRate).toBeGreaterThan(0.9);
  expect(result.goalRound).toBeGreaterThanOrEqual(15);
  expect(result.budget).toBeLessThan(600);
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
  const result = simulate('planner', games, 'hard');
  expect(result.winRate).toBeGreaterThan(0.9);
  expect(result.goalRound).toBeGreaterThan(33);
});

test('Experte verlangt frühe Einnahmen, ist damit aber schaffbar', () => {
  expect(simulate('planner', games, 'expert').winRate).toBeLessThan(0.35);
  expect(simulate('investor', games, 'expert').winRate).toBeGreaterThan(0.9);
});
