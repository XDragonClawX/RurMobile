import React, { useEffect, useRef, useState } from 'react';
import {
  Undo2,
  Palette,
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
} from 'lucide-react';
import type { ActionCard, BuildingType, GameStats, Quest, ResearchNode, Species, TileData } from '../types';
import { BALANCE, BUILDINGS_CATALOG, cardDiscount, getEffectiveCost, TUTORIAL_STEPS } from '../gameData';
import { inQuestArea, income, placementProblem, terrainName, tileName } from '../rules';
import { reach } from '../rurtal';
import { SEASONS, seasonYear } from '../seasons';
import { RurMap } from './RurMap';
import { designs, type Design } from '../design';
import { Brand, DesignOptions } from './Brand';
import { BuildCatalog, type Filter } from './BuildCatalog';
import { Tour } from './Tour';
import {
  Bar,
  FactoryPanel,
  Goals,
  MetricPanel,
  ResearchPanel,
  StatsPanel,
  type Metric,
  type Mode,
} from './Panels';
import '../design.css';
import '../construction.css';

type Overlay = 'none' | 'wrrl' | 'ffh' | 'flood';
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
  /** Asks for confirmation right away, for a field chosen beforehand. */
  onPlace: (x: number, y: number, b: BuildingType) => void;
  onNavigate: (x: number, y: number) => void;
  onSelect: (x: number, y: number) => void;
  onTurn: () => void;
  onUndo: () => void;
  canUndo: boolean;
  onMenu: () => void;
  /** No dialog covers the map. */
  calm: boolean;
  confirming: boolean;
  series: boolean;
  toggleSeries: () => void;
  /** Identifies the running introduction to the first quarter, 0 without one. */
  tour: number;
  endTour: () => void;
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
  factory: [Factory, 'Schoellershammer'],
  metric: [ChartNoAxesCombined, 'Kennzahl'],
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

export function Playfield(p: Props) {
  const theme = designs[p.design];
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
  /** The header value that the panel explains. */
  const [metric, setMetric] = useState<Metric>('budget');
  const [filter, setFilter] = useState<Filter>('all');
  /** The field whose measures the catalogue shows, if it was opened from one. */
  const [site, setSite] = useState<{ gx: number; gy: number } | null>(null);
  const siteTile = site && p.grid[site.gy][site.gx];
  const [focusSite, setFocusSite] = useState<TileData | null>(null);
  const t = p.selected && p.grid[p.selected.gy][p.selected.gx];
  const installed = t?.buildingId && BUILDINGS_CATALOG.find((b) => b.id === t.buildingId);
  // Works wherever the focus is. Dialogs and the tilt slider handle the key themselves.
  React.useEffect(() => {
    const leave = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      if (picker) setPicker(false);
      else if (panel) setPanel(null);
      else if (building) p.onBuild(null);
    };
    document.addEventListener('keydown', leave);
    return () => document.removeEventListener('keydown', leave);
  });
  const open = (next: Panel) => {
    p.onBuild(null);
    setPanel(panel === next ? null : next);
  };
  const explain = (next: Metric) => {
    p.onBuild(null);
    setMetric(next);
    setPanel(panel === 'metric' && metric === next ? null : 'metric');
  };
  const cost = (b: BuildingType) => getEffectiveCost(b, card.strength, nodes, p.grid);
  const metrics = [
    [Coins, 'Budget', s.budget + ' €', '#ffcd70', 'budget'],
    [FlaskConical, 'Forschung', s.researchPoints, '#c7c1ff', 'research'],
    [Sprout, 'Biodiversität', s.globalFfh + '%', '#b5e880', 'nature'],
    [Droplets, 'Gewässergüte', s.globalWrrl + '%', '#77d8ff', 'water', s.globalWrrl / BALANCE.goals.water],
    [
      Route,
      'Durchgängigkeit',
      s.continuity + '%',
      '#8fc7c1',
      'continuity',
      s.continuity / BALANCE.goals.continuity,
    ],
    [
      Users,
      'Akzeptanz',
      s.citizenAcceptance + '%',
      '#ffb18d',
      'acceptance',
      s.citizenAcceptance / BALANCE.goals.acceptance,
    ],
  ] as const;
  const nav = (id: Panel) => {
    const [Icon, label] = panels[id];
    return (
      <button key={id} data-tour={id} title={label} aria-pressed={panel === id} onClick={() => open(id)}>
        <Icon />
        {label}
      </button>
    );
  };
  return (
    <>
      <header className="rur-head">
        <button
          className="rur-brand"
          title="Hauptmenü"
          aria-label="RurNova, Hauptmenü öffnen"
          aria-haspopup="dialog"
          onClick={() => {
            setPanel(null);
            setPicker(false);
            p.onMenu();
          }}
        >
          <Brand design={p.design} />
        </button>
        <div className="rur-date">
          <SeasonDial season={s.season} />
          <div>
            <strong>{seasonYear(s)}</strong>
            <small>Runde {s.round} / 60</small>
          </div>
        </div>
        <div className="rur-stats">
          {metrics.map(([Icon, label, value, color, key, progress]) => {
            const target = progress !== undefined && BALANCE.goals[key];
            const reached = progress !== undefined && progress >= 1;
            return (
              <button
                key={label}
                data-tour={key}
                title={label}
                aria-label={
                  label +
                  ': ' +
                  value +
                  (target ? ', Ziel ' + target + '%' + (reached ? ' erreicht' : '') : '')
                }
                aria-pressed={key === 'research' ? panel === key : panel === 'metric' && metric === key}
                onClick={() => (key === 'research' ? open(key) : explain(key))}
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
                  {target && <em> / {target}%</em>}
                </span>
                {progress !== undefined && (
                  <span className="progress" data-reached={reached || undefined}>
                    <i style={{ width: Math.min(progress, 1) * 100 + '%' }} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="rur-options">
          <div className="design-menu" ref={designMenu}>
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
                <DesignOptions
                  design={p.design}
                  onChoose={(key) => {
                    p.chooseDesign(key);
                    setPicker(false);
                  }}
                />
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
            setSite(null);
            if (!building) setPanel(p.grid[y][x].buildingId === 'factory' ? 'factory' : 'field');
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
            filter={filter}
            setFilter={setFilter}
            site={siteTile}
            leaveSite={() => setSite(null)}
            grid={p.grid}
            budget={s.budget}
            nodes={nodes}
            close={() => setPanel(null)}
            choose={(b) => {
              if (site) p.onPlace(site.gx, site.gy, b);
              else p.onBuild(b);
              setPanel(null);
              p.setOverlay('none');
            }}
          />
        ) : (
          panel && (
            <aside key={panel} className={'rur-sheet ' + panel}>
              <header>
                <h2>
                  {panel === 'field' && t
                    ? t.cityName || tileName(t)
                    : panel === 'metric'
                      ? metrics.find((m) => m[4] === metric)![1]
                      : panels[panel][1]}
                </h2>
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
                        if (t.buildingId === 'factory') setPanel('factory');
                        else {
                          p.onAction('act_build');
                          setFilter('all');
                          setSite({ gx: t.x, gy: t.y });
                          setPanel('build');
                        }
                      }}
                      disabled={!!t.buildingId && t.buildingId !== 'factory'}
                    >
                      {t.buildingId === 'factory'
                        ? 'Werk verwalten'
                        : t.buildingId
                          ? 'Feld belegt'
                          : 'Passende Maßnahmen'}
                      <ChevronRight />
                    </button>
                  </>
                )}
                {panel === 'stats' && <StatsPanel stats={s} openFactory={() => setPanel('factory')} />}
                {panel === 'factory' && <FactoryPanel stats={s} nodes={nodes} onMode={p.onMode} />}
                {panel === 'metric' && (
                  <MetricPanel
                    metric={metric}
                    stats={s}
                    grid={p.grid}
                    nodes={nodes}
                    openFactory={() => setPanel('factory')}
                    openCatalog={(next) => {
                      p.onAction('act_build');
                      setFilter(next);
                      setSite(null);
                      setPanel('build');
                    }}
                  />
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
                                if (!b || !site) return setPanel('factory');
                                setFocusSite({ ...site });
                                p.onNavigate(site.x, site.y);
                                p.onAction('act_build');
                                setFilter(b.category);
                                setSite(null);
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
                  <ResearchPanel
                    stats={s}
                    nodes={nodes}
                    card={p.cards.find((c) => c.type === 'RESEARCH')!}
                    onUnlock={p.onUnlock}
                  />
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
            const builds = ['BUILD', 'PLANT', 'HYDROLOGY'].includes(c.type);
            const discount = builds ? cardDiscount(c.strength) : 0;
            return (
              <button
                key={c.id}
                data-tour={c.type}
                style={{ '--action': color } as React.CSSProperties}
                disabled={used}
                title={
                  c.name +
                  (used ? ' · Ab nächstem Quartal verfügbar' : ' · Stärke ' + c.strength) +
                  (discount ? ' · Maßnahmen ' + discount + ' € günstiger' : '')
                }
                aria-pressed={(panel === 'build' || !!building) && card.id === c.id}
                onClick={() => {
                  setFilter('all');
                  setSite(null);
                  p.onBuild(null);
                  p.onAction(c.id);
                  setPanel(builds && !(panel === 'build' && card.id === c.id) ? 'build' : null);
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
                  {discount > 0 && <small>−{discount}&#8239;€</small>}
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
      {p.tour > 0 && (
        <Tour
          key={p.tour}
          grid={p.grid}
          stats={s}
          cards={p.cards}
          nodes={nodes}
          building={building}
          activeCard={card}
          selected={p.selected}
          site={siteTile}
          picking={panel === 'build'}
          hidden={!p.calm || picker || (!!panel && panel !== 'build')}
          showSite={(tile) => {
            setFocusSite({ ...tile });
            p.onNavigate(tile.x, tile.y);
          }}
          onEnd={p.endTour}
        />
      )}
    </>
  );
}
