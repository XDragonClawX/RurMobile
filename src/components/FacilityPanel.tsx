import React from 'react';
import { ArrowUpCircle, Pause, Play, Wrench, Trash2, TriangleAlert, Check, X } from 'lucide-react';
import type { GameStats, TileData } from '../types';
import { BALANCE, BUILDINGS_CATALOG } from '../gameData';
import { waterFee } from '../funding';
import {
  facility,
  maintenanceCost,
  needsMoreWater,
  operatingLevel,
  localBonus,
  upgradePrice,
  damHold,
  damRelease,
  farmDemand,
  filterRate,
  polderCapacity,
  type FacilityAction,
} from '../facilities';
import { facilityBalance, income, manageFacility, quarterAccounts } from '../rules';
import { thumbnails } from '../measures';
import { reach } from '../rurtal';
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

/** Wear from which a facility warns early about upcoming maintenance and repair costs. */
export const WEAR_EARLY = 70;
/** Wear from which a facility asks for service, here and in the list of facilities. */
export const WEAR_WARNING = 85;
export const wearWarning = (wear = 0) =>
  wear >= 100
    ? 'Wartung fällig: nur noch Leistung von Stufe 1'
    : wear >= WEAR_WARNING
      ? `Wartung bald nötig: ${wear} % Verschleiß`
      : '';
export const wearNotice = (wear = 0) => {
  if (wear >= 100) return { severity: 'critical' as const, quartersLeft: 0, text: 'Wartung fällig: Leistung auf Stufe 1 gefallen' };
  const quartersLeft = Math.max(1, Math.ceil((100 - wear) / 5));
  if (wear >= WEAR_WARNING) {
    return {
      severity: 'urgent' as const,
      quartersLeft,
      text: `Wartung bald nötig: ${wear} % · ca. ${quartersLeft} Q bis Leistungsabfall`,
    };
  }
  if (wear >= WEAR_EARLY) {
    return {
      severity: 'early' as const,
      quartersLeft,
      text: `Verschleiß steigt: ${wear} % · ca. ${quartersLeft} Q bis Wartung`,
    };
  }
  return null;
};

const num = (n: number, digits = 2) => n.toFixed(digits).replace('.', ',');
const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n) + ' €';
const at = (t: TileData, level: 1 | 2 | 3): TileData => ({ ...t, level, wear: 0 });

/** What a level delivers, computed where the field changes the numbers. */
function benefit(t: TileData, level: 1 | 2 | 3) {
  if (t.buildingId === 'polder') return `${polderCapacity(at(t, level))} Speicherpunkte`;
  if (t.buildingId === 'klaerwerk_upgrade') return `Filtert ${filterRate(at(t, level))} % der ankommenden Fracht`;
  // Keeps number and unit on one line.
  return facility(t)!.benefits[level - 1].replace(/(\d) %/g, '$1\u00a0%');
}
/** Name of level 3 plus what its headline does not say yet. */
function topDetails(t: TileData) {
  const rest = t.buildingId === 'intensiv_farm' || t.buildingId === 'dam' ? benefit(t, 3).split(' · ').slice(1, 2) : [];
  return [facility(t)!.names[2], ...rest].join(' · ');
}
/** The one thing level 3 is built for. */
function specialty(t: TileData) {
  const top = at(t, 3);
  switch (t.buildingId) {
    case 'intensiv_farm': {
      const base = farmDemand(at(t, 1), false);
      return `Wasserbedarf −${base - farmDemand(top, false)}/${base}`;
    }
    case 'wasserkraft':
      return `Durchgängigkeit +${BALANCE.continuityPerMeasure}, läuft ab ${
        BALANCE.weather.lowWater - 20
      } % Abfluss`;
    case 'besucherzentrum':
      return '+1 Forschungspunkt je Quartal';
    case 'polder':
      return `${polderCapacity(top)} statt ${polderCapacity(at(t, 1))} Speicherpunkte`;
    case 'klaerwerk_upgrade':
      return `filtert ${filterRate(top)} % statt ${filterRate(at(t, 1))} %`;
    default:
      return `Abgabe kostet ${damRelease(3)} statt ${damRelease(1)} Punkte, Rückhalt bis ${damHold(3)}`;
  }
}

export type Manage = (tile: TileData, action: FacilityAction) => void;
export function FacilityPanel({
  tile: t,
  stats,
  grid,
  accounts,
  strength,
  manage,
}: {
  tile: TileData;
  stats: GameStats;
  grid: TileData[][];
  accounts: ReturnType<typeof quarterAccounts>;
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
  const low = needsMoreWater(t, accounts.river[reach(t.y)].volume);
  const earning = income[id] ?? 0;
  const balance = facilityBalance(t, stats, accounts);
  const planned = at(t, level === 1 ? 2 : 3);
  const projected = grid.slice();
  projected[t.y] = grid[t.y].slice();
  projected[t.y][t.x] = planned;
  const future = level < 3 ? quarterAccounts(projected, dam ? { ...stats, damLevel: planned.level } : stats) : accounts;
  const delta = future.recurring - accounts.recurring;
  const quarters = Math.ceil((100 - (t.wear ?? 0)) / 5);
  const siteFits = localBonus(t) ||
    (id === 'polder' && t.terrain === 'Auwald') || (id === 'klaerwerk_upgrade' && t.hasRiverConnection);
  const siteActive = !t.paused && effective > 1 && siteFits;
  const warning = level > 1 ? wearWarning(t.wear) : '';
  const flow = accounts.river[reach(t.y)];
  const filtered = accounts.filtered.get(t) ?? 0;
  const fee = dam ? waterFee(effective, stats) : 0;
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
      {warning && (
        <p className="facility-warn">
          <TriangleAlert size={18} aria-hidden />
          <span>{warning}</span>
        </p>
      )}
      <dl className="facility-figures">
        <dt>Einnahmen</dt>
        <dd>
          {balance.earned + balance.grant} € / Q{balance.grant ? ` (Zuschuss ${balance.grant} €)` : ''}
        </dd>
        <dt>Betriebskosten</dt>
        <dd>{balance.cost} € / Q</dd>
        <dt>Gewinn</dt>
        <dd>
          <b>{signed(balance.net)} / Q</b>
        </dd>
        <dt>Zustand</dt>
        <dd>
          {status}
          {level > 1 && ` · ${t.wear ?? 0} % Verschleiß`}
        </dd>
        <dt>Nächste Wartung</dt>
        <dd>
          {level === 1
            ? 'keine nötig'
            : effective < level
              ? `jetzt · ${maintenanceCost(t)} €`
              : `in ${quarters} ${quarters === 1 ? 'Betriebsquartal' : 'Betriebsquartalen'}`}
        </dd>
        {!dam && (
          <>
            <dt>Standortbonus</dt>
            <dd>{siteActive ? 'aktiv' : !siteFits ? 'nein' : level === 1 ? 'ab Stufe 2' : 'ruht'}</dd>
          </>
        )}
      </dl>
      {level > 1 && <progress value={t.wear ?? 0} max={100} aria-label="Verschleiß" />}
      {t.paused && <p>Keine laufenden Kosten oder Produktion.</p>}
      {dam && (
        <p className="facility-note">
          {effective === 1
            ? `Trinkwasser: ab Stufe 2 zahlt das Wasserwerk, solange der Stausee mindestens ${BALANCE.dam.drinking} % hält.`
            : fee
              ? `Trinkwasser: +${fee}\u00a0€ / Q. Stausee ${stats.reservoir}\u00a0%, gezahlt wird ab ${BALANCE.dam.drinking}\u00a0%.`
              : `Trinkwasser: zurzeit 0 €, Stausee ${stats.reservoir} %, nötig sind ${BALANCE.dam.drinking} %.`}
        </p>
      )}
      {dam && effective > 1 && <p className="hint">{effective - 1} € im Winter · 1 € je Schleusenaktion</p>}
      {id === 'polder' && (
        <p className="facility-note">
          {t.paused
            ? 'Pausiert: hält kein Wasser zurück.'
            : !t.hasRiverConnection
              ? 'Ohne Flussanschluss: hält kein Wasser zurück.'
              : `Speicher ${reach(t.y)}: ${flow.stored} von ${flow.capacity} Punkten belegt. Dieser Polder stellt ${polderCapacity(t)}.`}
        </p>
      )}
      {id === 'klaerwerk_upgrade' && (
        <p className="facility-note">
          {t.paused
            ? 'Pausiert: filtert nichts.'
            : filtered >= 0.05
              ? `Dieses Quartal ${num(filtered)} Frachtpunkte herausgefiltert. Die nächsten ${BALANCE.plant.rows} Flussreihen unterhalb erholen sich.`
              : (filtered > 0
                  ? `Dieses Quartal nur ${num(filtered)} Frachtpunkte gefiltert, ab 0,05 wirkt die Anlage.`
                  : accounts.plume[t.y] > 0.01
                    ? 'Filtert selbst nichts: Eine andere Anlage oder die Aue in dieser Reihe hält die Fracht schon zurück.'
                    : 'Filtert zurzeit nichts: Hier kommt keine Fracht an. Sie entsteht nur in der Papierfabrik im Vollbetrieb und auf intensiven Höfen flussaufwärts.') +
                ` Solange sie wirkt, erholen sich die nächsten ${BALANCE.plant.rows} Flussreihen unterhalb.`}
        </p>
      )}
      <ol className="facility-levels" aria-label="Ausbaustufen">
        {([1, 2, 3] as const).map((step) => (
          <li key={step} className={step === 3 ? 'top' : undefined} aria-current={step === level || undefined}>
            <strong>{step === 3 ? `Stufe 3: ${specialty(t)}` : `Stufe ${step}: ${f.names[step - 1]}`}</strong>
            {step === level && <b>{effective < level ? 'gebaut, ruht' : 'jetzt'}</b>}
            <small>
              {step === 3 ? topDetails(t) : benefit(t, step)}
            </small>
          </li>
        ))}
      </ol>
      {busy ? (
        <p>Verwaltung wieder ab dem nächsten Quartal möglich.</p>
      ) : (
        <>
          {level !== 3 && (
            <>
              <button
                className="rur-row facility-next"
                disabled={price > stats.budget}
                onClick={() => doAction('upgrade')}
              >
                {dam ? <ArrowUpCircle /> : <Model key={id + level} id={id} level={level + 1} />}
                <span>
                  <strong>Ausbauen · {price} €</strong>
                  <small>{f.names[level]}</small>
                </span>
              </button>
              <dl className="facility-figures">
                <dt>Investition</dt>
                <dd>
                  {price} €{price > stats.budget ? `, es fehlen ${price - stats.budget} €` : ''}
                </dd>
                <dt>Zusatznutzen</dt>
                <dd>{benefit(t, planned.level as 2 | 3)}</dd>
                <dt>Quartalsbilanz</dt>
                <dd>{delta ? signed(delta) + ' / Q' : 'unverändert'}</dd>
                <dt>Amortisation</dt>
                <dd>
                  {delta > 0 ? `ca. ${Math.ceil(price / delta)} Quartale` : 'nicht über die Bilanz'}
                </dd>
              </dl>
            </>
          )}
          <details className="facility-more">
            <summary>Kosten und Standort</summary>
            <p>Die Quartalsbilanz rechnet mit der Lage von heute: Wetter, Pegel und Fracht ändern sie.</p>
            {dam && <p>Ausgebaut: Stufe − 1 € im Winter und 1 € je Schleusenaktion.</p>}
            {id === 'klaerwerk_upgrade' && (
              <p>Ab Stufe 2 wird der Betrieb erstattet, sobald mindestens 0,05 Frachtpunkte gefiltert werden.</p>
            )}
            {id === 'polder' && (
              <p>50 % öffentliche Förderung. Eigenanteil: Stufe 2 1 € jedes zweite Betriebsquartal, Stufe 3 1 € / Q.</p>
            )}
            {!!earning && <p>Betrieb ab Stufe 2: 1 € / Q, Stufe 3: 2 € / Q. Nur der beste aktive Betrieb je Typ zählt.</p>}
            {!dam && <p>{f.site}</p>}
          </details>
          <div className="facility-tools">
            {level > 1 && (
              <button
                disabled={!t.wear || maintenanceCost(t) > stats.budget}
                onClick={() => doAction('service')}
              >
                <Wrench size={16} />
                Warten · {maintenanceCost(t)} €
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
                Für 2 € zurückbauen und das Feld neu nutzen? Alle Ausbaustufen entfallen.
                {id === 'besucherzentrum'
                  ? ' Akzeptanz −' + (t.creditedBonus ?? 12) + '.'
                  : id === 'wasserkraft'
                    ? ' Erneuerbare −' + (t.creditedBonus ?? 10) + '.'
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
