import type { GameStats, TileData } from './types';
import { BALANCE } from './gameData';
import { reach, type Reach } from './rurtal';

/** Public money for what nobody can sell: a healthy reach and drinking water. */
export const natureWork = [
  'altarm', 'auenwald', 'totholz', 'ufer_entfesselung', 'kiesbett', 'fischpass', 'deichrueck', 'sohlgleite',
  'biber_station', 'lachs_zucht', 'eisvogel_nist', 'insektenhotel',
];

/** Water quality in % over some tiles, on the scale of the whole river. */
export const tileQuality = (water: TileData[]) =>
  water.length ? Math.round(125 - (25 * water.reduce((sum, t) => sum + t.wrrl_quality, 0)) / water.length) : 0;

export type NatureFunding = {
  reach: Reach;
  kinds: number;
  quality: number;
  /** A working intensive farm in this reach rules the funding out. */
  farmed: boolean;
  amount: number;
};
export function natureFunding(grid: TileData[][]): NatureFunding[] {
  const { kinds, quality, most } = BALANCE.nature;
  return (['Oberlauf', 'Mittellauf', 'Unterlauf'] as const).map((r) => {
    const tiles = grid.flat().filter((t) => reach(t.y) === r);
    const built = new Set(tiles.map((t) => t.buildingId).filter((id) => natureWork.includes(id ?? ''))).size;
    const reached = tileQuality(tiles.filter((t) => t.terrain === 'Water'));
    const farmed = tiles.some((t) => t.buildingId === 'intensiv_farm' && !t.paused);
    const granted = !farmed && built >= kinds && reached >= quality;
    return { reach: r, kinds: built, quality: reached, farmed, amount: granted ? Math.min(most, built - kinds + 1) : 0 };
  });
}

/** The waterworks pay for drinking water as long as a modernised dam keeps enough in the lake. */
export const waterFee = (level: number, stats: Pick<GameStats, 'reservoir'>) =>
  stats.reservoir >= BALANCE.dam.drinking ? BALANCE.dam.fee[level - 1] : 0;
