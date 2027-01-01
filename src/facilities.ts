import type { GameStats, TileData } from './types';
import { BALANCE, cardDiscount } from './gameData';
import { reach } from './rurtal';

export type FacilityAction = 'upgrade' | 'service' | 'toggle' | 'remove';
type Facility = {
  names: [string, string, string];
  benefits: [string, string, string];
  prices: [number, number];
  site: string;
};

const facilities: Record<string, Facility> = {
  intensiv_farm: {
    names: ['Konventioneller Anbau', 'Präzisionsanbau', 'Tröpfchenbewässerung'],
    benefits: [
      'Entnahme 3, bei Dürre 6 · Dünger im Fluss',
      'Entnahme 2, bei Dürre 4 · ein Drittel weniger Dünger',
      'Entnahme 1, bei Dürre 2 · zwei Drittel weniger Dünger',
    ],
    prices: [10, 17],
    site: 'Acker: +1 € Ertrag ab Stufe 2',
  },
  wasserkraft: {
    names: ['Kleinwasserkraft', 'Effiziente Turbine', 'Fischfreundliche Turbine'],
    benefits: ['Betrieb ab 80 % Abfluss', 'Betrieb ab 70 % Abfluss', 'Betrieb ab 60 % · Durchgängigkeit +8'],
    prices: [14, 21],
    site: 'Oberlauf: +1 € Ertrag ab Stufe 2',
  },
  besucherzentrum: {
    names: ['Infopunkt', 'Naturzentrum', 'Forschungszentrum'],
    benefits: ['Besuchereinnahmen', 'Ausstellung und Führungen', 'Zusätzlich 1 Forschungspunkt je Quartal'],
    prices: [12, 20],
    site: 'Am Ufer: +1 € Ertrag ab Stufe 2',
  },
  polder: {
    names: ['Flutpolder', 'Gesteuerter Polder', 'Vernetzter Rückhalt'],
    benefits: ['10 Speicherpunkte', '16 Speicherpunkte', '22 Speicherpunkte'],
    prices: [9, 15],
    site: 'Auwald: +3 Speicherpunkte ab Stufe 2',
  },
  klaerwerk_upgrade: {
    names: ['Mechanische Klärung', 'Biologische Klärung', 'Mikrofilter'],
    benefits: [
      'Filtert 52 % der ankommenden Fracht',
      'Filtert 72 % der ankommenden Fracht',
      'Filtert 88 % der ankommenden Fracht',
    ],
    prices: [11, 18],
    site: 'Am Ufer: +5 Prozentpunkte Filterung ab Stufe 2',
  },
  dam: {
    names: ['Bestandsmauer', 'Modernisierte Schleusen', 'Intelligente Steuerung'],
    benefits: [
      '40 Speicherpunkte je Abgabe',
      '35 Speicherpunkte · Pegel bis +30',
      '30 Speicherpunkte · Pegel bis +35 · Rückhalt bis 40',
    ],
    prices: [16, 24],
    site: 'Obermaubach · schützt Mittel- und Unterlauf',
  },
};

export function facility(t: TileData) {
  return t.buildingId && Object.hasOwn(facilities, t.buildingId) ? facilities[t.buildingId] : undefined;
}

export const operatingLevel = (t: TileData) => ((t.wear ?? 0) >= 100 ? 1 : (t.level ?? 1));
export function runningCost(t: TileData, stats: Pick<GameStats, 'season' | 'damAction'>) {
  const rate = operatingLevel(t) - 1;
  if (!rate || t.paused) return 0;
  if (t.buildingId === 'dam') return (stats.season === 3 ? rate : 0) + Number(!!stats.damAction);
  // The regional authority covers half. Alternate by operating time, not calendar time.
  if (t.buildingId === 'polder') return rate === 2 || (t.wear ?? 0) % 10 === 0 ? 1 : 0;
  return rate;
}
export const maintenanceCost = (t: TileData) => 2 + Math.ceil((t.wear ?? 0) / 25);
export const damRelease = (level = 1) => BALANCE.dam.release - (level - 1) * 5;
export const damBoost = (level = 1) => BALANCE.dam.boost + (level - 1) * 5;
export const damHold = (level = 1) => BALANCE.dam.hold + (level === 3 ? 10 : 0);
export const farmDemand = (t: TileData, dry: boolean) => (4 - operatingLevel(t)) * (dry ? 2 : 1);
export const polderCapacity = (t: TileData) =>
  10 + 6 * (operatingLevel(t) - 1) + Number(operatingLevel(t) > 1 && t.terrain === 'Auwald') * 3;
export const filterRate = (t: TileData) =>
  [52, 72, 88][operatingLevel(t) - 1] + Number(operatingLevel(t) > 1 && t.hasRiverConnection) * 5;
export function upgradePrice(t: TileData, strength: number) {
  const price = facility(t)?.prices[(t.level ?? 1) - 1];
  return price ? price - cardDiscount(strength) : 0;
}

export function localBonus(t: TileData) {
  return (
    (t.buildingId === 'intensiv_farm' && t.terrain === 'Acker') ||
    (t.buildingId === 'wasserkraft' && reach(t.y) === 'Oberlauf') ||
    (t.buildingId === 'besucherzentrum' && t.hasRiverConnection)
  );
}

export function productionBonus(t: TileData) {
  const level = operatingLevel(t);
  if (level === 1 || t.paused) return 0;
  return level + Number(localBonus(t));
}

export function needsMoreWater(t: TileData, volume: number) {
  if (t.buildingId === 'extensive_weide') return volume < 60;
  if (t.buildingId === 'wasserkraft') return volume < BALANCE.weather.lowWater - 10 * (operatingLevel(t) - 1);
  return (
    (t.buildingId === 'intensiv_farm' || t.buildingId === 'kanuverleih') && volume < BALANCE.weather.lowWater
  );
}

/** Base facilities are self-maintaining. Overdue extensions fall back to base performance. */
export function ageFacility(t: TileData): TileData {
  if (t.paused || (t.level ?? 1) === 1 || (t.wear ?? 0) >= 100) return t;
  return { ...t, wear: Math.min(100, (t.wear ?? 0) + 5) };
}
