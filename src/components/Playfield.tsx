import React, { useEffect, useRef, useState } from 'react';
import {
  Undo2,
  Palette,
  BookOpen,
  Compass,
  CircleHelp,
  ChartNoAxesCombined,
  ScrollText,
  Microscope,
  Sprout,
  Waves,
  Trees,
  Layers,
  WavesLadder,
  Coins,
  FlaskConical,
  ArrowRight,
  Hammer,
  X,
  LockKeyhole,
  Check,
  Users,
  Factory,
  Sun,
  Snowflake,
  Flower2,
  Leaf,
  MapPin,
  Landmark,
  Droplets,
  ChevronRight,
  Target,
  Route,
  Repeat2,
  Sunrise,
} from 'lucide-react';
import type { ActionCard, BuildingType, GameStats, Quest, ResearchNode, Species, TileData } from '../types';
import { BALANCE, BUILDINGS_CATALOG, getEffectiveCost, FACTORY_MODES, TUTORIAL_STEPS } from '../gameData';
import { inQuestArea, income, placementProblem, terrainName, tileName } from '../rules';
import { reach } from '../rurtal';
import { SEASONS, seasonYear } from '../seasons';
import { RurMap } from './RurMap';
import { designs, designKeys, type Design } from '../design';
import { BuildCatalog, type Category } from './BuildCatalog';
import '../design.css';
import '../construction.css';

type Overlay = 'none' | 'wrrl' | 'ffh' | 'flood';
type Mode = GameStats['paperFactoryMode'];
interface Props {
  design: Design;
  chooseDesign: (d: Design) => void;
  grid: TileData[][];
  stats: GameStats;
  cards: ActionCard[];
  quests: Quest[];
  species: Species[];
  nodes: ResearchNode[];
  selected: { gx: number; gy: number } | null;
  building: BuildingType | null;
  activeCard: ActionCard;
  overlay: Overlay;
  setOverlay: (s: Overlay) => void;
  onUnlock: (s: string) => void;
  onMode: (m: Mode) => void;
  onAction: (s: string) => void;
  onBuild: (b: BuildingType | null) => void;
  onNavigate: (x: number, y: number) => void;
  onSelect: (x: number, y: number) => void;
  onTurn: () => void;
  onUndo: () => void;
  canUndo: boolean;
  /** No dialog covers the map. */
  calm: boolean;
  confirming: boolean;
  series: boolean;
  toggleSeries: () => void;
}
const actions = {
  FUNDING: [Landmark, 'Förderung', 0],
  HYDROLOGY: [Waves, 'Wasser', 1],
  PLANT: [Sprout, 'Pflanzen', 2],
  RESEARCH: [Microscope, 'Forschung', 3],
  BUILD: [Hammer, 'Bauen', 4],
} as const;
const layers = [
  ['none', Layers, 'Landschaft'],
  ['wrrl', Droplets, 'Gewässergüte'],
  ['ffh', Trees, 'Biotopwert'],
  ['flood', WavesLadder, 'Hochwasser'],
] as const;
const panels = {
  stats: [ChartNoAxesCombined, 'Bilanz'],
  quests: [ScrollText, 'Missionen'],
  research: [FlaskConical, 'Technologien'],
  help: [CircleHelp, 'Spielregeln'],
  field: [MapPin, 'Felddetails'],
  build: [Hammer, 'Maßnahmen'],
} as const;
type Panel = keyof typeof panels;
const seasonIcons = [Flower2, Sun, Leaf, Snowflake];
/** The year as a ring of four quarters around the symbol of the current one. */
function SeasonDial({ season }: { season: number }) {
  const Icon = seasonIcons[season];
  return (
    <span className="rur-dial" style={{ color: SEASONS[season].color }} aria-hidden>
      <svg viewBox="0 0 40 40">
        {SEASONS.map((s, i) => (
          <circle
            key={s.name}
            cx="20"
            cy="20"
            r="17.5"
            pathLength="100"
            stroke={s.color}
            className={i === season ? 'now' : ''}
            strokeDasharray="19 81"
            transform={`rotate(${i * 90 - 84} 20 20)`}
          />
        ))}
      </svg>
      <Icon />
    </span>
  );
}
/** Greets the new season once nothing covers the map any more. */
function SeasonBanner({ season, year, calm }: { season: number; year: number; calm: boolean }) {
  const greeted = useRef(season);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!calm || greeted.current === season) return;
    greeted.current = season;
    setShown(true);
    const timeout = setTimeout(() => setShown(false), 3000);
    return () => {
      clearTimeout(timeout);
      setShown(false);
    };
  }, [season, calm]);
  if (!shown) return null;
  const Icon = seasonIcons[season];
  return (
    <div
      className="rur-season"
      style={{ '--season': SEASONS[season].color } as React.CSSProperties}
      aria-hidden
    >
      <Icon />
      <div>
        <strong>{seasonYear({ season, year })}</strong>
        <span>{SEASONS[season].motto}</span>
      </div>
    </div>
  );
}
const overlayKeys = {
  wrrl: ['< 2,5', '2,5 bis 3,5', 'ab 3,5'],
  ffh: ['ab 65', '40 bis 64', 'unter 40'],
  flood: ['Niedrig', 'Mittel', 'Hoch'],
};

function Bar({
  label,
  value,
  max = 100,
  color = '#abe584',
}: {
  label: string;
  value: number;
  max?: number;
  color?: string;
}) {
  return (
    <div className="rur-bar" data-reached={max !== 100 && value >= max ? true : undefined}>
      <div>
        {label}
        <b>
          {max !== 100 && value >= max && <Check className="target-check" aria-label="Ziel erreicht" />}
          {value} % {max !== 100 && ' / ' + max + ' %'}
        </b>
      </div>
      <div>
        <i style={{ width: Math.min((value / max) * 100, 100) + '%', background: color }} />
      </div>
    </div>
  );
}
function Goals({ stats: s }: { stats: GameStats }) {
  const { water, continuity, acceptance } = BALANCE.goals;
  return (
    <>
      <Bar label="Gewässergüte" value={s.globalWrrl} max={water} color="#72d7fa" />
      <Bar label="Durchgängigkeit" value={s.continuity} max={continuity} color="#8fc7c1" />
      <Bar label="Akzeptanz" value={s.citizenAcceptance} max={acceptance} />
    </>
  );
}
export function Playfield(p: Props) {
  const theme = designs[p.design];
  const Logo = { morgen: Sunrise, chronik: BookOpen, atlas: Compass, premium: Compass, bluete: Flower2 }[
    p.design
  ];
  const [picker, setPicker] = useState(false);
  const designMenu = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!picker) return;
    const outside = (e: PointerEvent) => {
      if (!designMenu.current?.contains(e.target as Node)) setPicker(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [picker]);
  const { stats: s, overlay, building, activeCard: card, nodes } = p;
  const [panel, setPanel] = useState<Panel | null>(null);
  const [category, setCategory] = useState<Category>('all');
  const [focusSite, setFocusSite] = useState<TileData | null>(null);
  const t = p.selected && p.grid[p.selected.gy][p.selected.gx];
  const installed = t?.buildingId && BUILDINGS_CATALOG.find((b) => b.id === t.buildingId);
  const open = (next: Panel) => {
    p.onBuild(null);
    setPanel(panel === next ? null : next);
  };
  const cost = (b: BuildingType) => getEffectiveCost(b, card.strength, nodes, p.grid);
  const unlocked = (id: string) => nodes.some((n) => n.id === id && n.unlocked);
  const targets: Record<string, number> = {
    Gewässergüte: BALANCE.goals.water,
    Durchgängigkeit: BALANCE.goals.continuity,
    Akzeptanz: BALANCE.goals.acceptance,
  };
  const metrics = [
    [Coins, 'Budget', s.budget + ' €', '#ffcd70', 'stats'],
    [FlaskConical, 'Forschung', s.researchPoints, '#c7c1ff', 'research'],
    [Sprout, 'Biodiversität', s.globalFfh + '%', '#b5e880', 'stats'],
    [Droplets, 'Gewässergüte', s.globalWrrl + '%', '#77d8ff', 'stats'],
    [Route, 'Durchgängigkeit', s.continuity + '%', '#8fc7c1', 'stats'],
    [Users, 'Akzeptanz', s.citizenAcceptance + '%', '#ffb18d', 'stats'],
  ] as const;
  const nav = (id: Panel) => {
    const [Icon, label] = panels[id];
    return (
      <button key={id} title={label} aria-pressed={panel === id} onClick={() => open(id)}>
        <Icon />
        {label}
      </button>
    );
  };
  return (
    <>
      <header className="rur-head">
        <div className="rur-brand">
          <span>
            <Logo strokeWidth={2.4} />
            <Waves />
          </span>
          RurNova
        </div>
        <div className="rur-date">
          <SeasonDial season={s.season} />
          <div>
            <strong>{seasonYear(s)}</strong>
            <small>Runde {s.round} / 60</small>
          </div>
        </div>
        <div className="rur-stats">
          {metrics.map(([Icon, label, value, color, key]) => (
            <button
              key={label}
              title={label}
              aria-label={label + ': ' + value + (targets[label] ? ', Ziel ' + targets[label] + '%' : '')}
              onClick={() => open(key)}
            >
              <Icon
                color={
                  p.design === 'premium' || p.design === 'atlas' || p.design === 'morgen'
                    ? 'currentColor'
                    : color
                }
              />
              <span>
                <small>{label}</small>
                <b>{value}</b>
                {targets[label] && <em> / {targets[label]}%</em>}
              </span>
            </button>
          ))}
        </div>
        <div className="rur-options">
          <div
            className="design-menu"
            ref={designMenu}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setPicker(false);
            }}
          >
            <button
              title="Design wechseln"
              aria-label="Design wechseln"
              aria-expanded={picker}
              onClick={() => setPicker(!picker)}
            >
              <Palette />
              <span>{theme.title}</span>
            </button>
            {picker && (
              <div role="group" aria-label="Designs">
                {designKeys.map((key) => (
                  <button
                    key={key}
                    aria-pressed={p.design === key}
                    onClick={() => {
                      p.chooseDesign(key);
                      setPicker(false);
                    }}
                  >
                    <span className="design-swatch">
                      {[
                        designs[key].panel,
                        designs[key].grass[0],
                        designs[key].broadleaf[0],
                        designs[key].deep,
                      ].map((c) => (
                        <i key={c} style={{ background: c }} />
                      ))}
                    </span>
                    {designs[key].title}
                    {key === p.design && <Check />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            title="Rückgängig"
            disabled={!p.canUndo}
            onClick={() => {
              p.onUndo();
              setPanel(null);
            }}
          >
            <Undo2 />
          </button>
          <button title="Spielregeln" onClick={() => open('help')}>
            <CircleHelp />
          </button>
        </div>
      </header>
      <main className="rur-world">
        <RurMap
          design={p.design}
          grid={p.grid}
          selectedTile={p.selected}
          selectedBuilding={building}
          confirming={p.confirming}
          focusSite={focusSite}
          onNavigate={p.onNavigate}
          mode={s.paperFactoryMode}
          season={s.season}
          activeOverlay={overlay}
          onSelectTile={(x, y) => {
            p.onSelect(x, y);
            if (!building) setPanel('field');
          }}
        />
        <SeasonBanner season={s.season} year={s.year} calm={p.calm && !panel} />
        {!panel && !building && (
          <button className="rur-goal" onClick={() => open('quests')}>
            <strong>
              <Target size={18} /> Ziele 2040 <ChevronRight size={16} />
            </strong>
            <Goals stats={s} />
          </button>
        )}
        <div className="rur-tools layers">
          {layers.map(([id, Icon, label]) => (
            <button
              key={id}
              title={label}
              aria-pressed={overlay === id}
              onClick={() => {
                p.setOverlay(overlay === id ? 'none' : id);
                p.onBuild(null);
              }}
            >
              <Icon />
            </button>
          ))}
        </div>
        {overlay !== 'none' && !building && !panel && (
          <div className="rur-key">
            <b>{layers.find((l) => l[0] === overlay)?.[2]}</b>
            {overlayKeys[overlay].map((k, i) => (
              <span key={k}>
                <i style={{ background: ['#2dcca0', '#ffd166', '#fb6b56'][i] }} />
                {k}
              </span>
            ))}
          </div>
        )}
        {building && !p.confirming && (
          <div className="placing">
            <button
              onClick={() => {
                p.onBuild(null);
                setPanel('build');
              }}
            >
              <Hammer />
              <span>
                {building.name}
                <small>{building.allowedTerrain?.map(terrainName).join(' · ')}</small>
              </span>
              <b>{cost(building)} €</b>
            </button>
            <button title="Serienbau" aria-pressed={p.series} onClick={p.toggleSeries}>
              <Repeat2 />
            </button>
            <button title="Platzierung abbrechen" onClick={() => p.onBuild(null)}>
              <X />
            </button>
          </div>
        )}
        {panel === 'build' ? (
          <BuildCatalog
            key={card.id}
            card={card}
            category={category}
            filter={setCategory}
            grid={p.grid}
            budget={s.budget}
            nodes={nodes}
            close={() => setPanel(null)}
            choose={(b) => {
              p.onBuild(b);
              setPanel(null);
              p.setOverlay('none');
            }}
          />
        ) : (
          panel && (
            <aside key={panel} className={'rur-sheet ' + panel}>
              <header>
                <h2>{panel === 'field' && t ? t.cityName || tileName(t) : panels[panel][1]}</h2>
                <button title="Schließen" onClick={() => setPanel(null)}>
                  <X />
                </button>
              </header>
              <section>
                {panel === 'field' && t && (
                  <>
                    <p>
                      {reach(t.y)} · Feld {t.x} / {t.y} · {tileName(t)}
                    </p>
                    {t.buildingId && (
                      <h3>
                        {t.buildingId === 'factory'
                          ? 'Papierfabrik · ' + s.paperFactoryMode
                          : BUILDINGS_CATALOG.find((b) => b.id === t.buildingId)?.name}
                      </h3>
                    )}
                    {installed && (
                      <p>
                        {installed.description} {installed.effect}
                        {income[installed.id] && ' Einkommen nur einmal je Maßnahmentyp.'}
                      </p>
                    )}
                    <Bar label="Biotopwert" value={t.ffh_value} />
                    <Bar label="Feuchtigkeit" value={t.moisture} color="#72d7fa" />
                    <p>
                      Güteklasse {t.wrrl_quality.toFixed(1).replace('.', ',')} · Flutrisiko: {t.flood_risk}
                    </p>
                    <button
                      className="rur-primary"
                      onClick={() => {
                        if (t.buildingId === 'factory') setPanel('stats');
                        else {
                          p.onAction('act_build');
                          setCategory('all');
                          setPanel('build');
                        }
                      }}
                      disabled={!!t.buildingId && t.buildingId !== 'factory'}
                    >
                      {t.buildingId === 'factory'
                        ? 'Werk verwalten'
                        : t.buildingId
                          ? 'Feld belegt'
                          : 'Maßnahmen ansehen'}
                      <ChevronRight />
                    </button>
                  </>
                )}
                {panel === 'stats' && (
                  <>
                    <Bar label="Gewässergüte (WRRL)" value={s.globalWrrl} color="#72d7fa" />
                    <Bar label="Biodiversität (FFH)" value={s.globalFfh} />
                    <Bar label="Durchgängigkeit" value={s.continuity} />
                    <Bar label="Klimarisiko" value={s.climateRisk} color="#ff9d87" />
                    <Bar label="Bürgerakzeptanz" value={s.citizenAcceptance} />
                    <Bar label="Erneuerbare Energien" value={s.renewableEnergy} />
                    <Bar label="Biotopsicherheit" value={s.biosecurity} />
                    <p>
                      {s.co2Footprint} t CO₂ · {s.naturePoints} Naturpunkte
                    </p>
                    <h3>
                      <Factory /> Schoellershammer
                    </h3>
                    {s.factoryCooldown > 0 && <p>Wechsel in {s.factoryCooldown} Quartal(en)</p>}
                    {(Object.keys(FACTORY_MODES) as Mode[]).map((mode) => {
                      const m = FACTORY_MODES[mode],
                        locked = mode === 'Renaturierung' && !unlocked('schoeller_renat');
                      return (
                        <button
                          key={mode}
                          className="rur-row"
                          aria-pressed={s.paperFactoryMode === mode}
                          disabled={
                            locked ||
                            s.factoryCooldown > 0 ||
                            s.budget < m.switchCost ||
                            mode === s.paperFactoryMode
                          }
                          onClick={() => p.onMode(mode)}
                        >
                          <span>
                            <strong>{mode}</strong>
                            <small>{locked ? 'Benötigt Fabrik-Transformationskonzept' : m.description}</small>
                          </span>
                          {locked ? (
                            <LockKeyhole />
                          ) : s.paperFactoryMode === mode ? (
                            <Check />
                          ) : (
                            <ChevronRight />
                          )}
                        </button>
                      );
                    })}
                  </>
                )}
                {panel === 'quests' && (
                  <>
                    <h3>Ziele bis Ende 2040</h3>
                    <Goals stats={s} />
                    {s.continuity < BALANCE.goals.continuity && (
                      <p>
                        Noch{' '}
                        {Math.ceil((BALANCE.goals.continuity - s.continuity) / BALANCE.continuityPerMeasure)}{' '}
                        für die Durchgängigkeit: Fischpass, Sohlgleite oder Altarm.
                      </p>
                    )}
                    {p.quests.map((q) => {
                      const b = BUILDINGS_CATALOG.find((item) => item.id === q.requiredBuildingId);
                      const site =
                        b &&
                        p.grid
                          .flat()
                          .find(
                            (tile) =>
                              tile.hasRiverConnection && inQuestArea(q, tile) && !placementProblem(tile, b),
                          );
                      return (
                        <article key={q.id}>
                          <strong>
                            {q.title}
                            {q.status === 'completed' && ' · Erfüllt'}
                          </strong>
                          <p>{q.description}</p>
                          <small>{q.rewardText}</small>
                          {q.status !== 'completed' && (!b || site) && (
                            <button
                              className="mission-link"
                              onClick={() => {
                                if (!b || !site) return setPanel('stats');
                                setFocusSite({ ...site });
                                p.onNavigate(site.x, site.y);
                                p.onAction('act_build');
                                setCategory(b.category);
                                if (
                                  getEffectiveCost(
                                    b,
                                    p.cards.find((c) => c.type === 'BUILD')!.strength,
                                    nodes,
                                    p.grid,
                                  ) > s.budget
                                ) {
                                  setPanel('build');
                                  return;
                                }
                                p.setOverlay('none');
                                p.onBuild(b);
                                setPanel(null);
                              }}
                            >
                              <MapPin /> {b ? 'Bauplatz anzeigen' : 'Werk verwalten'}
                            </button>
                          )}
                        </article>
                      );
                    })}
                    <h3>Artenmonitoring</h3>
                    {p.species.map((sp) => (
                      <article key={sp.name}>
                        <Bar
                          label={sp.name.replace(' 🔒', '') + (sp.locked ? ' · Gesperrt' : '')}
                          value={sp.pct}
                        />
                        <p>{sp.requirementsText}</p>
                      </article>
                    ))}
                  </>
                )}
                {panel === 'research' && (
                  <>
                    <p>{s.researchPoints} Forschungspunkte</p>
                    {nodes.map((n) => {
                      const missing = nodes.filter(
                        (prev) => n.requirements.includes(prev.id) && !prev.unlocked,
                      );
                      return (
                        <button
                          className="rur-row technology"
                          key={n.id}
                          disabled={n.unlocked || !!missing.length || s.researchPoints < n.cost}
                          onClick={() => p.onUnlock(n.id)}
                          aria-pressed={n.unlocked}
                        >
                          <span>
                            <strong>{n.name}</strong>
                            <small>{n.effect}</small>
                            {n.requirements.length > 0 && (
                              <span className="requirements">
                                {nodes
                                  .filter((node) => n.requirements.includes(node.id))
                                  .map((node) => (
                                    <small key={node.id}>
                                      {node.unlocked ? <Check /> : <LockKeyhole />} {node.name}
                                    </small>
                                  ))}
                              </span>
                            )}
                          </span>
                          {n.unlocked ? (
                            <Check />
                          ) : (
                            <b>
                              {n.cost} <FlaskConical size={16} />
                            </b>
                          )}
                        </button>
                      );
                    })}
                  </>
                )}
                {panel === 'help' &&
                  TUTORIAL_STEPS.map((step) => (
                    <article key={step.title}>
                      <strong>{step.title}</strong>
                      <p>{step.text}</p>
                    </article>
                  ))}
              </section>
            </aside>
          )
        )}
      </main>
      <footer className="rur-foot">
        <nav>
          {nav('stats')}
          {nav('quests')}
          {nav('research')}
        </nav>
        <div className="rur-actions">
          {p.cards.map((c) => {
            const [Icon, label, tint] = actions[c.type];
            const color = theme.actions[tint];
            const symbol = p.design === 'bluete' ? 'currentColor' : color;
            const used = c.usedInRound === s.round;
            return (
              <button
                key={c.id}
                style={{ '--action': color } as React.CSSProperties}
                disabled={used}
                title={c.name + (used ? ' · Ab nächstem Quartal verfügbar' : ' · Stärke ' + c.strength)}
                aria-pressed={(panel === 'build' || !!building) && card.id === c.id}
                onClick={() => {
                  const show = ['BUILD', 'PLANT', 'HYDROLOGY'].includes(c.type);
                  setCategory('all');
                  p.onBuild(null);
                  p.onAction(c.id);
                  setPanel(show && !(panel === 'build' && card.id === c.id) ? 'build' : null);
                }}
              >
                {used ? <Check color={symbol} /> : <Icon color={symbol} />}
                <span>{label}</span>
                <div>
                  {[1, 2, 3, 4, 5].map((i) => (
                    <i
                      key={i}
                      style={{
                        background: i <= c.strength ? 'var(--pip, var(--action))' : 'var(--empty, #485953)',
                      }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
        <button
          className="rur-primary next"
          onClick={() => {
            setPanel(null);
            p.onTurn();
          }}
        >
          Runde beenden
          <ArrowRight />
        </button>
      </footer>
    </>
  );
}
