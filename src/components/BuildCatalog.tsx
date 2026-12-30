/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Star,
  X,
  Trees,
  Droplets,
  Bird,
  Waves,
  Zap,
  TrainFront,
  Tent,
  LockKeyhole,
  Handshake,
  Coins,
  MapPin,
} from 'lucide-react';
import type { ActionCard, BuildingType, GameStats, ResearchNode, TileData } from '../types';
import { BUILDINGS_CATALOG, buildingPrice, cardDiscount } from '../gameData';
import {
  type Benefit,
  extraIncome,
  helps,
  highlights,
  income,
  placementProblem,
  terrainName,
  tileName,
} from '../rules';
import { thumbnails } from '../measures';
import { FishRamp } from './Icons';

const categories = {
  all: [LayoutGrid, 'Alle'],
  ecology: [Trees, 'Natur'],
  water: [Waves, 'Wasser'],
  fauna: [Bird, 'Arten'],
  economy: [Zap, 'Wirtschaft'],
  infrastructure: [TrainFront, 'Verkehr'],
  tourism: [Tent, 'Tourismus'],
} as const;
const goals = {
  continuity: [FishRamp, 'Durchgängigkeit'],
  water: [Droplets, 'Gewässergüte'],
  acceptance: [Handshake, 'Akzeptanz'],
  income: [Coins, 'Einnahmen'],
} as const;
type Category = keyof typeof categories;
/** One filter at a time: a category or a goal. */
export type Filter = Category | `goal:${Benefit}`;
const shortNames: Record<string, string> = {
  deichrueck: 'Deich\u00adrückverlegung',
  regenbecken: 'Regen\u00adrückhalte\u00adbecken',
  besucherzentrum: 'Besucher\u00adzentrum Rurtal',
  wasserkraft: 'Klein-Wasser\u00adkraftwerk',
  windkraft: 'Bürger-Wind\u00adkraft\u00adanlage',
  intensiv_farm: 'Intensive Land\u00adwirtschaft',
  klaerwerk_upgrade: 'Kläranlagen-Upgrade',
  rurtalbahn_halt: 'Rurtalbahn-Haltepunkt',
};
const favKey = 'rurnova-favorites';
function readPins(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(favKey) ?? '[]');
    if (Array.isArray(ids)) return ids.filter((id) => typeof id === 'string');
  } catch {
    /* Private browsing can block storage. */
  }
  return [];
}
interface Props {
  card: ActionCard;
  filter: Filter;
  setFilter: (filter: Filter) => void;
  /** Only measures for this field. */
  site: TileData | null;
  leaveSite: () => void;
  grid: TileData[][];
  nodes: ResearchNode[];
  budget: GameStats['budget'];
  choose: (b: BuildingType) => void;
  close: () => void;
}
export function BuildCatalog({
  card,
  filter,
  setFilter,
  site,
  leaveSite,
  grid,
  nodes,
  budget,
  choose,
  close,
}: Props) {
  const [pics, setPics] = useState<Record<string, string>>({});
  const [pins, setPins] = useState(readPins);
  const [collapsed, collapse] = useState(false);
  const start = useRef(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPics(thumbnails(BUILDINGS_CATALOG)));
    return () => cancelAnimationFrame(frame);
  }, []);
  const allowed: Category[] =
    card.type === 'HYDROLOGY'
      ? ['water']
      : card.type === 'PLANT'
        ? ['all', 'ecology', 'fauna']
        : (Object.keys(categories) as Category[]);
  const pool = BUILDINGS_CATALOG.filter(
    (b) => allowed.includes(b.category) && !(site && placementProblem(site, b)),
  );
  const matches = (b: BuildingType, f: Filter) =>
    f === 'all' ||
    (f.startsWith('goal:') ? helps(b, f.slice(5) as Benefit, site ?? undefined) : f === b.category);
  // Filters without a single match are left out.
  const useful = (f: Filter) => pool.some((b) => matches(b, f));
  const tabs = allowed.filter(useful);
  const goalTabs = (Object.keys(goals) as Benefit[]).filter((k) => useful(`goal:${k}`));
  const active = useful(filter) ? filter : 'all';
  const discount = cardDiscount(card.strength);
  const tab = (key: Filter, [Icon, label]: readonly [typeof Star, string]) => (
    <button
      key={key}
      aria-pressed={active === key}
      onClick={(e) => {
        setFilter(active === key ? 'all' : key);
        e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }}
    >
      <Icon />
      {label}
    </button>
  );
  const entries = pool
    .filter((b) => matches(b, active))
    .sort((a, b) => Number(pins.includes(b.id)) - Number(pins.includes(a.id)));
  const pin = (id: string) => {
    const updated = pins.includes(id) ? pins.filter((k) => k !== id) : [...pins, id];
    setPins(updated);
    try {
      localStorage.setItem(favKey, JSON.stringify(updated));
    } catch {
      /* Session only. */
    }
  };
  return (
    <aside className="rur-sheet build" aria-label="Baukatalog">
      <header
        onPointerDown={(e) => {
          if (!(e.target as Element).closest('button')) {
            start.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId) && Math.abs(e.clientY - start.current) > 28)
            collapse(e.clientY > start.current);
        }}
      >
        <div>
          <h2>{card.name}</h2>
          <small>
            {budget} € verfügbar · Stärke {card.strength}
            {discount > 0 && ': −' + discount + ' €'}
          </small>
        </div>
        <button
          title={collapsed ? 'Aufklappen' : 'Einklappen'}
          aria-expanded={!collapsed}
          onClick={() => collapse(!collapsed)}
        >
          {collapsed ? <ChevronUp /> : <ChevronDown />}
        </button>
        <button title="Schließen" onClick={close}>
          <X />
        </button>
      </header>
      {!collapsed && (
        <>
          {allowed.length > 1 && (
            <div className="build-filters">
              {site && (
                <div className="site">
                  <MapPin />
                  <span>
                    Passend für {site.cityName ?? tileName(site)} · Feld {site.x} / {site.y}
                  </span>
                  <button onClick={leaveSite}>Alle Felder</button>
                </div>
              )}
              <nav aria-label="Baukategorien">{tabs.map((k) => tab(k, categories[k]))}</nav>
              {goalTabs.length > 0 && (
                <nav className="goals" aria-label="Hilft bei">
                  {goalTabs.map((k) => tab(`goal:${k}`, goals[k]))}
                </nav>
              )}
            </div>
          )}
          <section key={active + card.id} aria-label="Maßnahmen">
            {entries.map((b) => {
              const Icon = categories[b.category][0];
              const { cost, surcharge, strDiscount, researchDiscount } = buildingPrice(
                b,
                card.strength,
                nodes,
                grid,
              );
              const tech = nodes.find((n) => n.id === b.researchRequired && !n.unlocked);
              const pinned = pins.includes(b.id);
              const reason = tech ? tech.name : budget < cost ? cost - budget + ' € fehlen' : '';
              const before = b.cost + surcharge;
              const cheaper = before > cost;
              const gains = highlights(b, grid, site ?? undefined);
              const effect = income[b.id] && !extraIncome(grid, b.id) ? 'Kein weiteres Einkommen' : b.effect;
              const hint = [
                b.name,
                reason,
                effect,
                b.allowedTerrain?.map(terrainName).join(' · '),
                surcharge ? 'Wiederholung: +' + surcharge + ' €' : '',
                strDiscount ? 'Karte: −' + strDiscount + ' €' : '',
                researchDiscount ? 'Forschung: −' + researchDiscount + ' €' : '',
              ]
                .filter(Boolean)
                .join('\n');
              return (
                <div key={b.id} className="blueprint" data-tour={b.id}>
                  <button
                    className="rur-row"
                    aria-label={[
                      b.name,
                      cost + ' €' + (cheaper ? ' statt ' + before + ' €' : ''),
                      reason,
                      effect,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    title={hint}
                    disabled={!!reason}
                    onClick={() => choose(b)}
                  >
                    {pics[b.id] ? <img src={pics[b.id]} alt="" draggable={false} /> : <Icon />}
                    <strong>{shortNames[b.id] ?? b.name}</strong>
                    <span className="gains">
                      {gains.map((text) => (
                        <span key={text}>{text}</span>
                      ))}
                    </span>
                    <span className="price">
                      {cheaper && <s>{before} €</s>}
                      <b>{cost} €</b>
                    </span>
                    {reason && (
                      <small>
                        {tech && <LockKeyhole />}
                        {reason}
                      </small>
                    )}
                  </button>
                  <button
                    className="pin"
                    title={pinned ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'}
                    aria-label={'Favorit: ' + b.id.replaceAll('_', ' ')}
                    aria-description={b.name}
                    aria-pressed={pinned}
                    onClick={() => pin(b.id)}
                  >
                    <Star fill={pinned ? 'currentColor' : 'none'} />
                  </button>
                </div>
              );
            })}
          </section>
        </>
      )}
    </aside>
  );
}
