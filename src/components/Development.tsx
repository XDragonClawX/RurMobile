import { Building2 } from 'lucide-react';
import { BALANCE } from '../gameData';
import {
  developmentKind,
  developmentStage,
  regionalDevelopment,
  type DevelopmentKind,
} from '../development';
import type { TileData } from '../types';
import './facility.css';

export const developmentNames: Record<DevelopmentKind, string> = {
  town: 'Orte',
  leisure: 'Uferfreizeit',
  farm: 'Landwirtschaft',
  industry: 'Gewerbe',
  nature: 'Naturflächen',
};
const grows: Record<DevelopmentKind, string> = {
  town: `Braucht ${BALANCE.weather.lowWater} % Abfluss, ab 60 % Akzeptanz doppelt so schnell.`,
  leisure: `Braucht ${BALANCE.development.clean} % Gewässergüte im Abschnitt, mit offenem Freizeitangebot schneller.`,
  farm: `Braucht ${BALANCE.weather.lowWater} % Abfluss, in der Dürre geht es zurück.`,
  industry: 'Wächst durch erforschte Technologien und ab 30 % erneuerbarer Energie.',
  nature: 'Wächst mit der Zeit. Auf Flussfeldern bessert das die Gewässergüte, Geld gibt es nicht.',
};

/** One line for the field panel. */
export function TileDevelopment({ tile }: { tile: TileData }) {
  const kind = developmentKind(tile);
  if (!kind) return null;
  return (
    <p>
      Entwicklung: {developmentNames[kind]} · Stufe {developmentStage(tile)}/3 · {Math.round(tile.growth ?? 0)} %
    </p>
  );
}

export function Development({ grid }: { grid: TileData[][] }) {
  const kinds = regionalDevelopment(grid).filter((d) => d.fields);
  const total = kinds.reduce((sum, d) => sum + d.income, 0);
  return (
    <details className="development">
      <summary>
        <Building2 size={17} aria-hidden /> Regionalentwicklung
        <b>{total ? '+' : ''}{total} € / Q</b>
      </summary>
      <ul>
        {kinds.map((d) => {
          const next = BALANCE.development.income[d.kind].find((step) => d.growth < step);
          return (
            <li key={d.kind}>
              <div className="facility-head">
                <strong>{developmentNames[d.kind]}</strong>
                <b>{d.growth} %</b>
              </div>
              <progress max={100} value={d.growth} aria-label={developmentNames[d.kind]} />
              {d.kind !== 'nature' && (
                <small>
                  <b>
                    {d.income ? `+${d.income} € / Q` : ''}
                    {d.income && next ? ' · ' : ''}
                    {next ? `${d.income ? 'mehr' : '+1 € / Q'} ab ${next} %, es fehlen ${next - d.growth} %` : ''}
                  </b>
                </small>
              )}
              <small>{grows[d.kind]}</small>
            </li>
          );
        })}
      </ul>
      <small>Werte sind der Durchschnitt aller Felder. Überflutung wirft Felder zurück, Naturflächen nicht.</small>
    </details>
  );
}
