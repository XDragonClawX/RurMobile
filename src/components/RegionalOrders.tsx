import React from 'react';
import { Ban, Check, ClipboardList, Sprout, Wrench } from 'lucide-react';
import { natureFunding } from '../funding';
import { BALANCE } from '../gameData';
import { canAccept, contracts, deadline, type ContractId } from '../regional';
import type { GameStats, TileData } from '../types';

function Funding({ grid }: { grid: TileData[][] }) {
  const reaches = natureFunding(grid);
  const { kinds, quality, most } = BALANCE.nature;
  return (
    <details className="regional-orders regional-funding">
      <summary>
        <Sprout size={17} /> Umweltförderung <b>{reaches.reduce((sum, f) => sum + f.amount, 0)} € / Q</b>
      </summary>
      <ul>
        {reaches.map((f) => (
          <li key={f.reach}>
            <div className="facility-head">
              <strong>{f.reach}</strong>
              <b>{f.amount} € / Q</b>
            </div>
            <small>
              Arten {f.kinds}/{kinds} · Gewässergüte {f.quality}/{quality} %
            </small>
            {f.farmed && (
              <small className="funding-block">
                <Ban size={14} aria-hidden /> Blockiert durch intensive Landwirtschaft
              </small>
            )}
          </li>
        ))}
      </ul>
      <small>
        1 € je Quartal ab {kinds} verschiedenen Naturmaßnahmen in einem Abschnitt, je weitere Art +1 €, höchstens {most} €.
      </small>
      <dl>
        <dt>Wirtschaftsregion</dt>
        <dd>Gebäudeeinnahmen</dd>
        <dt>Naturregion</dt>
        <dd>Umweltförderung</dd>
        <dt>Wasserwirtschaft</dt>
        <dd>öffentliche Aufträge</dd>
      </dl>
      <small>Alle drei lassen sich frei kombinieren.</small>
    </details>
  );
}

export function RegionalOrders({ stats, grid, choose }: {
  stats: GameStats;
  grid: TileData[][];
  choose: (id: ContractId | null) => void;
}) {
  const active = stats.region?.active;
  const done = stats.region?.done ?? [];
  const [confirm, setConfirm] = React.useState(false);
  const current = contracts.find(c => c.id === active?.id);
  return (
    <>
    <Funding grid={grid} />
    <details className="regional-orders" open={!!active}>
      <summary><ClipboardList size={17} /> Regionalaufträge <b>{done.length}/{contracts.length}</b></summary>
      {contracts.filter(c => !current || c === current).map(c => {
        const complete = done.includes(c.id);
        const available = canAccept(stats, c);
        const remaining = deadline(stats, c, active?.start) - stats.round + 1;
        return <div className="regional-order" key={c.id}>
          <div className="facility-head">
            <strong>{c.name}</strong>
            <b>{complete ? <Check aria-label="Erfüllt" /> : '+' + c.budget + ' €' + (c.research ? ' · +' + c.research + ' FP' : '')}</b>
          </div>
          {!complete && <>
            <small>{c.client} · {active ? 'Noch ' : ''}{remaining} {remaining === 1 ? 'Quartal' : 'Quartale'}</small>
            <p>{c.goal}</p>
            {active ? <>
              <progress max={c.target} value={active.progress} aria-label={c.name} />
              <div className="facility-head">
                <b>{active.progress} / {c.target}{c.id === 'fish' ? ' %' : ''}</b>
                <div className="facility-tools">
                  {confirm && <button onClick={() => setConfirm(false)}>Behalten</button>}
                  <button onClick={() => {
                    if (confirm) choose(null);
                    setConfirm(!confirm);
                  }}>{confirm ? 'Fortschritt verwerfen' : 'Auftrag abgeben'}</button>
                </div>
              </div>
            </> : available ?
              <div className="facility-tools"><button aria-label={c.name + ' annehmen'} onClick={() => choose(c.id)}>Annehmen</button></div>
              : <small>Nicht mehr genug Zeit bis 2040.</small>}
          </>}
        </div>;
      })}
    </details>
    </>
  );
}

export function ServiceOptions({ reserve, change }: { reserve?: number; change: (value?: number) => void }) {
  return <div className="service-options">
    <label><Wrench size={16} /> Automatische Wartung
      <input type="checkbox" checked={reserve !== undefined} onChange={e => change(e.target.checked ? 10 : undefined)} />
    </label>
    {reserve !== undefined && <>
      <label>Budgetreserve
        <select value={reserve} onChange={e => change(Number(e.target.value))}>
          {[0, 5, 10, 15, 20, 25, 30, 40, 50].map(n => <option value={n} key={n}>{n} €</option>)}
        </select>
      </label>
      <small>Bei 100 % Verschleiß werden vor dem nächsten Quartal 6 € je aktiver Anlage bezahlt, soweit die Reserve bleibt.</small>
    </>}
  </div>;
}
