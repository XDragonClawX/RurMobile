/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { useSheet } from './useSheet';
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
import { BALANCE, BUILDINGS_CATALOG, buildingPrice, cardDiscount } from '../gameData';
import {
  type Benefit,
  extraIncome,
  helps,
  highlights,
  income,
  passages,
  placementProblem,
  terrainName,
  tileName,
} from '../rules';
import { facility } from '../facilities';
import { natureWork } from '../funding';
import { thumbnails } from '../measures';
import { FishRamp } from './Icons';

const carbonBonus: Record<string, number> = {
  windkraft: 35,
  solarpark: 25,
  auenwald: 5,
  rurtalbahn_halt: 10,
};

interface BuildingForecast {
  eco: [string, 'pos' | 'warn' | 'neutral'][];
  costs: [string, 'pos' | 'warn' | 'neutral'][];
}

function buildForecast(b: BuildingType, cost: number, grid: TileData[][]): BuildingForecast {
  const eco: [string, 'pos' | 'warn' | 'neutral'][] = [];
  const costs: [string, 'pos' | 'warn' | 'neutral'][] = [];
  const mockTile = { x: 0, y: 0, terrain: 'Wiese', buildingId: b.id, level: 1 } as TileData;
  const fac = facility(mockTile);

  if (carbonBonus[b.id]) {
    eco.push([`CO₂ −${carbonBonus[b.id]} t dauerhaft`, 'pos']);
  }
  if (passages.includes(b.id)) {
    eco.push([`Durchgängigkeit +${BALANCE.continuityPerMeasure} % (Lachs-Korridor)`, 'pos']);
  }
  if (natureWork.includes(b.id)) {
    eco.push(['Zählt für Umweltförderung im Abschnitt', 'pos']);
    eco.push(['Reift über ~12–20 Q zu voller Auwirkung', 'neutral']);
  }
  if (b.id === 'intensiv_farm') {
    eco.push(['Entnahme 3 (Dürre 6) · Dünger-Eintrag', 'warn']);
    eco.push(['Blockiert Umweltförderung im Abschnitt', 'warn']);
  } else if (b.id === 'extensive_weide') {
    eco.push(['Entnahme 1 (Dürre 2) · schont Auen', 'pos']);
  } else if (b.id === 'klaerwerk_upgrade') {
    eco.push(['Filtert 52 % → 88 % Schadstofffracht', 'pos']);
  } else if (b.id === 'polder') {
    eco.push(['10 → 22 Speicherpunkte gegen Hochwasser', 'pos']);
  } else if (b.id === 'biber_station') {
    eco.push(['Rückstau dämpft Flut- & Dürrestress', 'pos']);
  } else if (b.id === 'wasserkraft') {
    eco.push(['Stufe 3: fischfreundlich (+8 % Durchg.)', 'pos']);
  }
  if (eco.length === 0) {
    if (b.id === 'natura_zentrum' || b.id === 'besucherzentrum') {
      eco.push(['Stärkt langfristig Umweltbildung & Akzeptanz', 'pos']);
    } else if (b.id === 'oeko_tourismus' || b.id === 'campingplatz' || b.id === 'kanuverleih') {
      eco.push(['Stärkt Naturerlebnis & Rückhalt im Rurtal', 'pos']);
    } else {
      eco.push([b.effect, 'neutral']);
    }
  }

  const earn = income[b.id] ?? 0;
  const earnsHere = earn > 0 && extraIncome(grid, b.id);
  if (earnsHere) {
    const net16 = earn * 16 - cost;
    costs.push([`Einnahmen +${earn} € / Q`, 'pos']);
    costs.push([
      `16-Q-Bilanz (Basis): ${net16 >= 0 ? '+' : '−'}${Math.abs(net16)} €`,
      net16 >= 0 ? 'pos' : 'neutral',
    ]);
    const payback = Math.ceil(cost / earn);
    costs.push([`Amortisation: ca. ${payback} Q`, 'neutral']);
  } else if (earn > 0) {
    costs.push(['Kein Zusatzertrag (Limit im Tal)', 'warn']);
  } else {
    costs.push(['Keine laufenden Betriebskosten (Stufe 1)', 'neutral']);
  }

  if (fac) {
    const upCost = fac.prices[0] + fac.prices[1];
    costs.push([`Ausbau bis Stufe 3: ${fac.prices[0]} / ${fac.prices[1]} € (Σ ${upCost} €)`, 'neutral']);
    if (b.id === 'polder') {
      costs.push(['Wartung ab Stufe 2: ~0,5–1 € / Q', 'warn']);
    } else if (b.id !== 'dam') {
      costs.push(['Betrieb ab Stufe 2: 1–2 € / Q', 'warn']);
    }
    costs.push(['Verschleiß +5 % / Q → ca. 6 € Service / 20 Q', 'warn']);
    costs.push([`Standortbonus: ${fac.site}`, 'neutral']);
  }

  return { eco, costs };
}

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
  const [hovered, setHovered] = useState<{
    b: BuildingType;
    cost: number;
    before: number;
    cheaper: boolean;
    reason: string;
    effect: string;
    surcharge: number;
    strDiscount: number;
    researchDiscount: number;
    top: number;
    left: number;
  } | null>(null);
  const { box, portrait, landscape, expanded, open, toggle, grip, style } = useSheet(close, true);
  const chips = landscape || portrait;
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
  // The filters can be longer than the screen is wide.
  useEffect(() => {
    box.current
      ?.querySelector('.build-filters [aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, chips]);
  const discount = cardDiscount(card.strength);
  const tab = (key: Filter, [Icon, label]: readonly [typeof Star, string]) => (
    <button key={key} aria-pressed={active === key} onClick={() => setFilter(active === key ? 'all' : key)}>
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
    <aside ref={box} className="rur-sheet build" aria-label="Baukatalog" data-tall={expanded} style={style}>
      <header {...grip}>
        <div>
          <h2>{card.name}</h2>
          <small>
            {budget} € verfügbar · Stärke {card.strength}
            {discount > 0 && ': −' + discount + ' €'}
          </small>
        </div>
        <button title={open ? 'Einklappen' : 'Aufklappen'} aria-expanded={open} onClick={toggle}>
          {open ? <ChevronDown /> : <ChevronUp />}
        </button>
        <button title="Schließen" onClick={close}>
          <X />
        </button>
      </header>
      {(portrait || open) && (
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
              {chips ? (
                <nav className="chips" aria-label="Filter">
                  {tabs.slice(0, 1).map((k) => tab(k, categories[k]))}
                  {goalTabs.map((k) => tab(`goal:${k}`, goals[k]))}
                  {tabs.slice(1).map((k) => tab(k, categories[k]))}
                </nav>
              ) : (
                <>
                  <nav aria-label="Baukategorien">{tabs.map((k) => tab(k, categories[k]))}</nav>
                  {goalTabs.length > 0 && (
                    <nav className="goals" aria-label="Hilft bei">
                      {goalTabs.map((k) => tab(`goal:${k}`, goals[k]))}
                    </nav>
                  )}
                </>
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
              ]
                .filter(Boolean)
                .join(' · ');
              const showTip = (el: HTMLElement) => {
                if (window.matchMedia('(max-width: 760px), (hover: none)').matches) return;
                const rect = el.getBoundingClientRect();
                const tipW = 300;
                const left =
                  rect.right + 12 + tipW <= window.innerWidth
                    ? rect.right + 12
                    : Math.max(8, rect.left - tipW - 12);
                const top = Math.max(12, Math.min(window.innerHeight - 310, rect.top - 8));
                setHovered({
                  b,
                  cost,
                  before,
                  cheaper,
                  reason,
                  effect,
                  surcharge,
                  strDiscount,
                  researchDiscount,
                  top,
                  left,
                });
              };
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
                    onMouseEnter={(e) => showTip(e.currentTarget)}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={(e) => showTip(e.currentTarget)}
                    onBlur={() => setHovered(null)}
                    onClick={() => {
                      setHovered(null);
                      choose(b);
                    }}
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
      {hovered && (() => {
        const fc = buildForecast(hovered.b, hovered.cost, grid);
        const terrain = hovered.b.allowedTerrain?.map(terrainName).join(' · ');
        return (
          <div
            className="rur-bp-tip"
            role="tooltip"
            style={{ top: hovered.top, left: hovered.left }}
          >
            <header>
              <strong>{hovered.b.name}</strong>
              <b>
                {hovered.cheaper && <s>{hovered.before} €</s>} {hovered.cost} €
              </b>
            </header>
            <p className="rur-bp-effect">{hovered.effect}</p>
            {(terrain || hovered.surcharge > 0 || hovered.strDiscount > 0 || hovered.researchDiscount > 0) && (
              <p className="rur-bp-meta">
                {[
                  terrain,
                  hovered.surcharge ? `Wiederholung +${hovered.surcharge} €` : '',
                  hovered.strDiscount ? `Karte −${hovered.strDiscount} €` : '',
                  hovered.researchDiscount ? `Forschung −${hovered.researchDiscount} €` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            <div className="rur-bp-section">
              <span>Langfristige Umweltwirkung</span>
              <ul>
                {fc.eco.map(([text, tone]) => (
                  <li key={text} data-tone={tone}>{text}</li>
                ))}
              </ul>
            </div>
            <div className="rur-bp-section">
              <span>Folgekosten &amp; Bilanz</span>
              <ul>
                {fc.costs.map(([text, tone]) => (
                  <li key={text} data-tone={tone}>{text}</li>
                ))}
              </ul>
            </div>
            {hovered.reason && <p className="rur-bp-lock">{hovered.reason}</p>}
          </div>
        );
      })()}
    </aside>
  );
}
