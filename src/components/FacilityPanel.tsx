import React from 'react';
import { ArrowUpCircle, Pause, Play, Wrench, Trash2, Check, X } from 'lucide-react';
import type { GameStats, TileData } from '../types';
import { BUILDINGS_CATALOG } from '../gameData';
import {
  facility,
  maintenanceCost,
  needsMoreWater,
  operatingLevel,
  productionBonus,
  runningCost,
  upgradePrice,
  type FacilityAction,
} from '../facilities';
import { income, manageFacility } from '../rules';
import { thumbnails } from '../measures';
import { reach } from '../rurtal';
import { riverFlow, type River } from '../river';
import './facility.css';

const previews = new Map<string, string>();
function Model({ id, level }: { id: string; level: number }) {
  const key = id + level;
  const [src, setSrc] = React.useState(previews.get(key));
  React.useEffect(() => {
    const b = BUILDINGS_CATALOG.find((x) => x.id === id);
    if (!b || previews.has(key)) return;
    const frame = requestAnimationFrame(() => {
      const image = thumbnails([b], { level })[id];
      if (image) {
        previews.set(key, image);
        setSrc(image);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [id, level, key]);
  return src ? <img alt={`Modell Stufe ${level}`} width={88} height={66} src={src} /> : <ArrowUpCircle />;
}

export type Manage = (tile: TileData, action: FacilityAction) => void;
export function FacilityPanel({
  tile: t,
  stats,
  grid,
  river,
  strength,
  manage,
}: {
  tile: TileData;
  stats: GameStats;
  grid: TileData[][];
  river: River;
  strength: number;
  manage: Manage;
}) {
  const [confirm, setConfirm] = React.useState(false);
  const f = facility(t);
  if (!f) return null;
  const id = t.buildingId!;
  const level = t.level ?? 1;
  const effective = operatingLevel(t);
  const dam = id === 'dam';
  const price = upgradePrice(t, strength);
  const busy = t.flooded || (dam && !!(stats.damAction || stats.surge));
  const tooFull =
    id === 'polder' && !t.paused && !busy && !manageFacility(grid, stats, t, 'toggle', strength);
  const low = needsMoreWater(t, river[reach(t.y)].volume);
  const earning = income[id] ?? 0;
  const gross = (u: TileData, flow = river) =>
    earning && !u.paused && !u.flooded && !needsMoreWater(u, flow[reach(u.y)].volume)
      ? earning + productionBonus(u)
      : 0;
  const planned = { ...t, level: (level === 1 ? 2 : 3) as 2 | 3, wear: 0, paused: false };
  const projected = grid.slice();
  projected[t.y] = grid[t.y].slice();
  projected[t.y][t.x] = planned;
  const status = t.paused
    ? 'Pausiert'
    : t.flooded
      ? 'Überflutet'
      : low
        ? 'Niedrigwasser'
        : effective < level
          ? 'Wartung fällig'
          : 'In Betrieb';
  const doAction = (action: FacilityAction) => {
    setConfirm(false);
    manage(t, action);
  };
  return (
    <div className="facility">
      <div className="facility-head">
        <strong>{f.names[level - 1]}</strong>
        <b>Stufe {level}/3</b>
      </div>
      <div className="facility-strip">
        <span>{status}</span>
        {!!earning && <span>Ertrag {gross(t)} €</span>}
        <span>Betrieb {runningCost(t)} € / Q</span>
      </div>
      {level > 1 && (
        <>
          <div className="facility-head">
            <span>Verschleiß</span>
            <b>{t.wear ?? 0} %</b>
          </div>
          <progress value={t.wear ?? 0} max={100} aria-label="Verschleiß" />
          <p className="hint">
            {effective < level
              ? 'Bis zur Wartung gilt die Leistung von Stufe 1.'
              : 'Wartung in ' + Math.ceil((100 - (t.wear ?? 0)) / 5) + ' Betriebsquartalen.'}
          </p>
        </>
      )}
      {busy ? (
        <p>Verwaltung wieder ab dem nächsten Quartal möglich.</p>
      ) : (
        <>
          {level !== 3 && (
            <button
              className="rur-row facility-next"
              disabled={price > stats.budget}
              onClick={() => doAction('upgrade')}
            >
              {dam ? <ArrowUpCircle /> : <Model key={id + level} id={id} level={level + 1} />}
              <span>
                <strong>Ausbauen · {price} €</strong>
                <small>
                  {f.names[level]} · {f.benefits[level]}
                </small>
                <small>
                  {earning ? 'Ertrag ' + gross(planned,riverFlow(projected,stats)) + ' € · ' : ''}Betrieb {level} € / Q
                </small>
              </span>
            </button>
          )}
          <p>{t.paused ? 'Keine laufenden Kosten oder Produktion.' : f.benefits[effective - 1]}</p>
          {id !== 'dam' && (
            <p className="hint">
              {f.site}
              {earning ? ' · Nur der beste aktive Betrieb je Typ zählt.' : ''}
            </p>
          )}
          <div className="facility-tools">
            {level > 1 && (
              <button
                disabled={!t.wear || maintenanceCost(t) > stats.budget}
                onClick={() => doAction('service')}
              >
                <Wrench size={16} />
                Warten · {maintenanceCost(t)} €
              </button>
            )}
            {!dam && (
              <button disabled={tooFull} onClick={() => doAction('toggle')}>
                {t.paused ? <Play size={16} /> : <Pause size={16} />}
                {t.paused ? 'Fortsetzen' : 'Pausieren'}
              </button>
            )}
            {!dam && !confirm && (
              <button disabled={tooFull || stats.budget < 2} onClick={() => setConfirm(true)}>
                <Trash2 size={16} />
                Rückbau
              </button>
            )}
          </div>
          {tooFull && <p>Für die Stilllegung muss der Speicher erst abfließen.</p>}
          {confirm && !dam && (
            <div>
              <p>
                Für 2 € zurückbauen und das Feld neu nutzen? Alle Ausbaustufen entfallen.
                {id === 'besucherzentrum'
                  ? ' Akzeptanz −12.'
                  : id === 'wasserkraft'
                    ? ' Erneuerbare −10.'
                    : ''}
              </p>
              <div className="facility-tools">
                <button onClick={() => setConfirm(false)}>
                  <X size={16} />
                  Abbrechen
                </button>
                <button disabled={tooFull || stats.budget < 2} onClick={() => doAction('remove')}>
                  <Check size={16} />
                  Zurückbauen
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
