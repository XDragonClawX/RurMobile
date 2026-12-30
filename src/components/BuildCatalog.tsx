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
  Fish,
  Zap,
  TrainFront,
  Tent,
  LockKeyhole,
} from 'lucide-react';
import type { ActionCard, BuildingType, GameStats, ResearchNode, TileData } from '../types';
import { BUILDINGS_CATALOG, buildingPrice } from '../gameData';
import { extraIncome, income, terrainName } from '../rules';
import { thumbnails } from '../measures';

const categories = {
  all: [LayoutGrid, 'Alle'],
  ecology: [Trees, 'Natur'],
  water: [Droplets, 'Wasser'],
  fauna: [Fish, 'Arten'],
  economy: [Zap, 'Wirtschaft'],
  infrastructure: [TrainFront, 'Verkehr'],
  tourism: [Tent, 'Tourismus'],
} as const;
export type Category = keyof typeof categories;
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
  category: Category;
  filter: (category: Category) => void;
  grid: TileData[][];
  nodes: ResearchNode[];
  budget: GameStats['budget'];
  choose: (b: BuildingType) => void;
  close: () => void;
}
export function BuildCatalog({ card, category, filter, grid, nodes, budget, choose, close }: Props) {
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
  const entries = BUILDINGS_CATALOG.filter(
    (b) => allowed.includes(b.category) && (category === 'all' || category === b.category),
  ).sort((a, b) => Number(pins.includes(b.id)) - Number(pins.includes(a.id)));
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
    <aside
      className="rur-sheet build"
      aria-label="Baukatalog"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
      }}
    >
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
            Stärke {card.strength} · {budget} € verfügbar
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
            <nav aria-label="Baukategorien">
              {allowed.map((k) => {
                const [Icon, label] = categories[k];
                return (
                  <button
                    key={k}
                    aria-pressed={category === k}
                    onClick={(e) => {
                      filter(k);
                      e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                    }}
                  >
                    <Icon />
                    {label}
                  </button>
                );
              })}
            </nav>
          )}
          <section key={category} aria-label="Maßnahmen">
            {entries.map((b) => {
              const Icon = categories[b.category][0];
              const { cost, surcharge } = buildingPrice(b, card.strength, nodes, grid);
              const tech = nodes.find((n) => n.id === b.researchRequired && !n.unlocked);
              const pinned = pins.includes(b.id);
              const reason = tech ? tech.name : budget < cost ? cost - budget + ' € fehlen' : '';
              const effect = income[b.id] && !extraIncome(grid, b.id) ? 'Kein weiteres Einkommen' : b.effect;
              const hint = [
                b.name,
                reason,
                effect,
                b.allowedTerrain?.map(terrainName).join(' · '),
                surcharge ? 'Wiederholung: +' + surcharge + ' €' : '',
              ]
                .filter(Boolean)
                .join('\n');
              return (
                <div key={b.id} className="blueprint">
                  <button
                    className="rur-row"
                    aria-label={[b.name, cost + ' €', reason || effect].join(', ')}
                    title={hint}
                    disabled={!!reason}
                    onClick={() => choose(b)}
                  >
                    {pics[b.id] ? <img src={pics[b.id]} alt="" draggable={false} /> : <Icon />}
                    <strong>{shortNames[b.id] ?? b.name}</strong>
                    <b>{cost} €</b>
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
