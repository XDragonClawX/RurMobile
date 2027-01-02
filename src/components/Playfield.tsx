import React, { useEffect, useRef, useState } from 'react';
import {
  Undo2,
  CircleHelp,
  ChartNoAxesCombined,
  ScrollText,
  Microscope,
  Sprout,
  Waves,
  Trees,
  Layers,
  Coins,
  FlaskConical,
  ArrowRight,
  Shovel,
  X,
  Check,
  Handshake,
  Factory,
  Sun,
  Snowflake,
  Flower2,
  Leaf,
  MapPin,
  TriangleAlert,
  HandCoins,
  Droplets,
  ChevronRight,
  ChevronLeft,
  ChevronUp,
  ChevronDown,
  Flag,
  Lightbulb,
  Wrench,
  CalendarClock,
  Repeat2,
  Zap,
  MessageSquarePlus,
} from 'lucide-react';
import type { ActionCard, BuildingType, GameStats, Quest, ResearchNode, Species, TileData } from '../types';
import { BALANCE, BUILDINGS_CATALOG, cardDiscount, getEffectiveCost } from '../gameData';
import type { ContractId } from '../regional';
import { RegionalOrders, ServiceOptions } from './RegionalOrders';
import { Development, TileDevelopment } from './Development';
import {
  type DamAction,
  beaverFloodStats,
  inQuestArea,
  income,
  endTurn,
  facilityBalance,
  openQuests,
  passages,
  placementProblem,
  questMeasures,
  stageOf,
  terrainName,
  tileName,
} from '../rules';
import { DAM, isDam, isLake, reach } from '../rurtal';
import { floodEffect, floodLabels } from '../river';
import { SEASONS, seasonYear } from '../seasons';
import { RurMap, type Flight, type MapImpact } from './RurMap';
import { designs, type Design } from '../design';
import { Brand } from './Brand';
import { FishRamp, Flood } from './Icons';
import { BuildCatalog, type Filter } from './BuildCatalog';
import { FacilityPanel, wearNotice, wearWarning, type Manage } from './FacilityPanel';
import { facility, maintenanceCost } from '../facilities';
import { Rules } from './Rules';
import { SalmonCascade } from './SalmonCascade';
import { useSheet } from './useSheet';
import { Tour } from './Tour';
import {
  Bar,
  DamPanel,
  RiverPanel,
  FactoryPanel,
  Goals,
  MetricPanel,
  NextMoveHint,
  QuestList,
  ResearchPanel,
  Stages,
  stageStatus,
  stageTitle,
  Stars,
  StatsPanel,
  type HintItem,
  type Metric,
  type Mode,
} from './Panels';
import '../design.css';
import '../construction.css';

type Overlay = 'none' | 'wrrl' | 'ffh' | 'flood';
interface Props {
  design: Design;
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
  onDam: (action: DamAction) => void;
  onFacility: Manage;
  onContract: (id: ContractId | null) => void;
  onReserve: (amount?: number) => void;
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
  onFeedback: () => void;
  /** No dialog covers the map. */
  calm: boolean;
  confirming: boolean;
  series: boolean;
  toggleSeries: () => void;
  instantBuild: boolean;
  toggleInstantBuild: () => void;
  lastBuilt: { gx: number; gy: number; at: number } | null;
  lastImpact?: MapImpact | null;
  /** Identifies the running introduction to the first quarter, 0 without one. */
  tour: number;
  /** What the map shows while the story is told. */
  film: { grid: TileData[][]; season: number; flight: Flight } | null;
  endTour: () => void;
}
const actions = {
  FUNDING: [HandCoins, 'Förderung', 0],
  HYDROLOGY: [Waves, 'Wasser', 1],
  PLANT: [Sprout, 'Pflanzen', 2],
  RESEARCH: [Microscope, 'Forschung', 3],
  BUILD: [Shovel, 'Bauen', 4],
} as const;
/** With the short word that fits below the icon. */
const layers = [
  ['none', Layers, 'Landschaft', 'Karte'],
  ['wrrl', Droplets, 'Gewässergüte', 'Güte'],
  ['ffh', Trees, 'Biotopwert', 'Biotop'],
  ['flood', Flood, 'Hochwasser', 'Flut'],
] as const;
const panels = {
  stats: [ChartNoAxesCombined, 'Bilanz'],
  quests: [ScrollText, 'Missionen'],
  research: [FlaskConical, 'Technologien'],
  factory: [Factory, 'Schoellershammer'],
  dam: [Waves, DAM.name],
  river: [Droplets, 'Fluss und Wetter'],
  metric: [ChartNoAxesCombined, 'Kennzahl'],
  help: [CircleHelp, 'Spielregeln'],
  field: [MapPin, 'Felddetails'],
  build: [Shovel, 'Maßnahmen'],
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

function InfoSheet({
  panel,
  title,
  close,
  children,
}: {
  panel: Exclude<Panel, 'build'>;
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const { box, portrait, landscape, expanded, toggle, grip, style } = useSheet(close);
  const Chevron = landscape ? (expanded ? ChevronRight : ChevronLeft) : expanded ? ChevronDown : ChevronUp;
  return (
    <aside
      ref={box}
      className={'rur-sheet info-sheet ' + panel}
      aria-label={title}
      data-tall={expanded}
      style={style}
    >
      <header {...(portrait || landscape ? grip : {})}>
        <h2>{title}</h2>
        {(portrait || landscape) && (
          <button
            title={expanded ? 'Menü verkleinern' : 'Menü vergrößern'}
            aria-expanded={expanded}
            onClick={toggle}
          >
            <Chevron />
          </button>
        )}
        <button title="Schließen" onClick={close}>
          <X />
        </button>
      </header>
      <section>{children}</section>
    </aside>
  );
}

export function Playfield(p: Props) {
  const theme = designs[p.design];
  const { stats: s, overlay, building, activeCard: card, nodes } = p;
  const [panel, setPanel] = useState<Panel | null>(null);
  /** The header value that the panel explains. */
  const [metric, setMetric] = useState<Metric>('budget');
  const [filter, setFilter] = useState<Filter>('all');
  /** The field whose measures the catalogue shows, if it was opened from one. */
  const [site, setSite] = useState<{ gx: number; gy: number } | null>(null);
  const siteTile = site && p.grid[site.gy][site.gx];
  const [focusSite, setFocusSite] = useState<TileData | null>(null);
  const [tipOpen, setTipOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [speciesFilter, setSpeciesFilter] = useState<'all' | 'endangered' | 'recovered'>('all');
  const t = p.selected && p.grid[p.selected.gy][p.selected.gx];
  const openDam = () => {
    p.onNavigate(DAM.x, DAM.y);
    setFocusSite({ ...p.grid[DAM.y][DAM.x] });
    setPanel('dam');
  };
  const installed = t?.buildingId && BUILDINGS_CATALOG.find((b) => b.id === t.buildingId);
  // Keyboard ergonomics: Escape closes overlays cleanly, single-key shortcuts switch views safely.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === 'Escape') {
        if (previewOpen) setPreviewOpen(false);
        else if (tipOpen) setTipOpen(false);
        else if (panel) setPanel(null);
        else if (building) p.onBuild(null);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || p.confirming) return;
      if (e.key === 'Enter' && e.shiftKey) {
        e.preventDefault();
        setPreviewOpen(false);
        setTipOpen(false);
        setPanel(null);
        p.onTurn();
        return;
      }
      const key = e.key.toLowerCase();
      if (key === '1') {
        e.preventDefault();
        setPreviewOpen(false);
        open('stats');
      } else if (key === '2') {
        e.preventDefault();
        setPreviewOpen(false);
        open('quests');
      } else if (key === '3') {
        e.preventDefault();
        setPreviewOpen(false);
        open('research');
      } else if (key === 'b') {
        e.preventDefault();
        setPreviewOpen(false);
        p.onAction('act_build');
        setSite(null);
        open('build');
      } else if (key === 't') {
        e.preventDefault();
        setPreviewOpen(false);
        setTipOpen((v) => !v);
      } else if (key === 'p') {
        e.preventDefault();
        setTipOpen(false);
        setPreviewOpen((v) => !v);
      } else if (key === 'v') {
        e.preventDefault();
        const order: Overlay[] = ['none', 'wrrl', 'ffh', 'flood'];
        const next = order[(order.indexOf(overlay) + 1) % order.length];
        p.setOverlay(next);
        p.onBuild(null);
      } else if (e.key === '?') {
        e.preventDefault();
        setPreviewOpen(false);
        open('help');
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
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
  const { goals } = stageOf(s);
  /** Leads to the cheapest measure for a mission and to a place for it. */
  const guide = (q: Quest, measures: BuildingType[]) => {
    const strength = p.cards.find((c) => c.type === 'BUILD')!.strength;
    const price = (b: BuildingType) => getEffectiveCost(b, strength, nodes, p.grid);
    const fields = p.grid.flat().filter((tile) => inQuestArea(q, tile));
    const [first] = measures
      .map((b) => {
        const fitting = fields.filter((tile) => !placementProblem(tile, b));
        return { b, site: fitting.find((tile) => tile.hasRiverConnection) ?? fitting[0] };
      })
      .filter((x) => x.site)
      .sort((x, y) => price(x.b) - price(y.b));
    if (!first) return null;
    return () => {
      const { b, site } = first;
      setFocusSite({ ...site });
      p.onNavigate(site.x, site.y);
      p.onAction('act_build');
      setFilter(b.category);
      setSite(null);
      if (price(b) > s.budget) return setPanel('build');
      p.setOverlay('none');
      p.onBuild(b);
      setPanel(null);
    };
  };
  const nextTurn = React.useMemo(() => endTurn(p.grid, s, nodes), [p.grid, s, nodes]);
  const accounts = nextTurn.report;
  const { mode, baseIncome, measures: measuresInc, upkeep, research, protest: protestCost,
    irrigationCost, river, losses: loss, net: netIncome, subsidy, service, order } = accounts;
  const turnPreview = React.useMemo(() => {
    const ns = nextTurn.stats;
    const nextWater =
      nextTurn.grid
        .flat()
        .filter((cell) => cell.terrain === 'Water')
        .reduce((acc, cell, _, arr) => acc + (125 - 25 * cell.wrrl_quality) / (arr.length || 1), 0);
    const waterDelta = Math.round(nextWater) - s.globalWrrl;
    const acceptDelta = ns.citizenAcceptance - s.citizenAcceptance;
    const researchGain = ns.researchPoints - s.researchPoints;
    const newlyCritical = nextTurn.grid
      .flat()
      .filter((cell) => facility(cell) && (cell.level ?? 1) > 1 && !cell.paused && (cell.wear ?? 0) >= 85)
      .filter((cell) => (p.grid[cell.y][cell.x].wear ?? 0) < 85).length;
    return {
      seasonLabel: seasonYear(ns),
      net: accounts.net,
      waterDelta,
      acceptDelta,
      researchGain,
      serviceCost: accounts.service,
      floodedCount: accounts.flooded,
      stage: accounts.stage,
      newlyCritical,
    };
  }, [nextTurn, p.grid, s.globalWrrl, s.citizenAcceptance, s.researchPoints, accounts]);
  const alerts = React.useMemo(() => {
    const result = new Map<TileData, string>();
    for (const cell of p.grid.flat()) {
      if (cell.paused || !facility(cell)) continue;
      if ((cell.wear ?? 0) >= 85) result.set(cell, 'Wartung');
      else if (income[cell.buildingId!] && facilityBalance(cell, s, accounts).net < 0) result.set(cell, 'Verlust');
    }
    return result;
  }, [p.grid, accounts, s]);
  const plants = p.grid.flat().filter(cell => facility(cell)).sort((a, b) => (b.wear ?? 0) - (a.wear ?? 0));
  const worn = plants.filter(cell => (cell.level ?? 1) > 1 && wearWarning(cell.wear)).length;
  const wearAlerts = React.useMemo(
    () =>
      plants
        .filter((cell) => (cell.level ?? 1) > 1 && !cell.paused)
        .map((cell) => {
          const info = wearNotice(cell.wear);
          if (!info) return null;
          return { cell, ...info, cost: maintenanceCost(cell) };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    [plants],
  );
  const totalRepairCost = React.useMemo(
    () => wearAlerts.reduce((sum, item) => sum + item.cost, 0),
    [wearAlerts],
  );
  const floodStats = beaverFloodStats(p.grid);
  const facilityView=(tile:TileData)=><FacilityPanel key={tile.x+':'+tile.y+':'+tile.buildingId}
    tile={tile} stats={s} grid={p.grid} accounts={accounts} strength={p.cards.find(c=>c.type==='BUILD')!.strength}
    manage={(cell,action)=>{
      p.onFacility(cell,action);
      if(action==='remove'){
        p.onAction('act_build');
        setFilter('all');
        setSite({gx:cell.x,gy:cell.y});
        setPanel('build');
      }
    }} />;
  const flooded = React.useMemo(() => p.grid.flat().filter(cell => cell.flooded), [p.grid]);
  const stageInfo = React.useMemo(() => stageStatus(s), [s]);
  const fishPassages = p.grid.flat().filter((tile) => passages.includes(tile.buildingId ?? '') ||
    (tile.buildingId==='wasserkraft' && tile.level===3 && !tile.paused && (tile.wear??0)<100)).length;
  const droughtActive = (s.droughtRounds ?? 0) > 0;
  const waterLevel = s.waterLevel ?? 100;
  const fmtSigned = (n: number, unit = '') => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}${unit}`;

  const nextHint = React.useMemo<HintItem>(() => {
    const openBuild = (next: Filter) => () => {
      p.onAction('act_build');
      setFilter(next);
      setSite(null);
      setTipOpen(false);
      setPanel('build');
    };
    if (flooded.length > 0) {
      const bank = flooded[0];
      return {
        tone: 'alert',
        title: `${flooded.length} ${flooded.length === 1 ? 'Uferfeld' : 'Uferfelder'} überflutet`,
        body: 'Prüfe die Talsperre oder stärke Auen und Polder, damit das Hochwasser schneller abfließt.',
        actionLabel: 'Feld ansehen',
        onAction: () => {
          p.onNavigate(bank.x, bank.y);
          setFocusSite({ ...bank });
          setTipOpen(false);
          setPanel('field');
        },
      };
    }
    const topWear = wearAlerts[0];
    if (topWear && topWear.severity !== 'early') {
      const repairTotalNote =
        wearAlerts.length > 1 ? ` Insgesamt drohen ca. ${totalRepairCost} € Reparaturkosten.` : '';
      return {
        tone: 'alert',
        title:
          topWear.severity === 'critical'
            ? `Wartung fällig: ${tileName(topWear.cell)}`
            : `Wartung bald nötig: ${tileName(topWear.cell)}`,
        body:
          topWear.severity === 'critical'
            ? `Die Anlage arbeitet nur noch auf Stufe 1. Ein Service kostet ca. ${topWear.cost} €.${repairTotalNote}`
            : `Verschleiß bei ${Math.round(topWear.cell.wear ?? 0)} % (ca. ${topWear.quartersLeft} Q bis Abfall). Reparatur ca. ${topWear.cost} €.${repairTotalNote}`,
        actionLabel: 'Anlage öffnen',
        onAction: () => {
          p.onNavigate(topWear.cell.x, topWear.cell.y);
          setFocusSite({ ...topWear.cell });
          setTipOpen(false);
          setPanel(topWear.cell.buildingId === 'dam' ? 'dam' : 'field');
        },
      };
    }
    const gapHint = (): HintItem | null => {
      const w = stageInfo.weakest;
      if (!w) return null;
      if (w.metric === 'water') {
        if (s.paperFactoryMode === 'Vollbetrieb') {
          return {
            tone: 'goal',
            title: `Güte noch ${w.gap} % unter Etappenziel`,
            body: 'Das Werk Schoellershammer läuft noch auf Vollbetrieb – ein sauberer Betrieb hebt die Gewässergüte deutlich.',
            actionLabel: 'Werk öffnen',
            onAction: () => {
              setTipOpen(false);
              setPanel('factory');
            },
          };
        }
        return {
          tone: 'goal',
          title: `Güte noch ${w.gap} % unter Etappenziel`,
          body: 'Klärstufen, Kiesbetten oder Uferrandstreifen senken die Belastung in den Flussabschnitten.',
          actionLabel: 'Passende Maßnahmen',
          onAction: openBuild('goal:water'),
        };
      }
      if (w.metric === 'continuity') {
        const needed = Math.ceil(w.gap / BALANCE.continuityPerMeasure);
        return {
          tone: 'goal',
          title: `Durchgängigkeit noch ${w.gap} % offen`,
          body: `Noch etwa ${needed} ${needed === 1 ? 'Maßnahme' : 'Maßnahmen'}: Fischpass, Sohlgleite oder Altarm.`,
          actionLabel: 'Passende Maßnahmen',
          onAction: openBuild('goal:continuity'),
        };
      }
      return {
        tone: 'goal',
        title: `Akzeptanz noch ${w.gap} % unter Etappenziel`,
        body: 'Besucherzentren, Radwege oder gepflegte Naherholung stärken den Rückhalt im Kreis Düren.',
        actionLabel: 'Passende Maßnahmen',
        onAction: openBuild('goal:acceptance'),
      };
    };
    if (stageInfo.urgency === 'urgent') {
      const urgent = gapHint();
      if (urgent) return urgent;
    }
    const unlockable = nodes.find(
      (n) => !n.unlocked && n.cost <= s.researchPoints && n.requirements.every((id) => nodes.some((x) => x.id === id && x.unlocked)),
    );
    if (unlockable) {
      return {
        tone: 'tip',
        title: `Forschung bereit: ${unlockable.name}`,
        body: `Du hast ${s.researchPoints} FP frei – damit lässt sich diese Technologie direkt freischalten.`,
        actionLabel: 'Forschung öffnen',
        onAction: () => {
          setTipOpen(false);
          setPanel('research');
        },
      };
    }
    const activeQuest = openQuests(p.quests, s.year)[0];
    if (activeQuest) {
      const measures = questMeasures(activeQuest, p.grid);
      const ready = measures.filter((b) => !b.researchRequired || nodes.some((n) => n.id === b.researchRequired && n.unlocked));
      const go = ready.length ? guide(activeQuest, ready) : null;
      return {
        tone: 'tip',
        title: `Mission: ${activeQuest.title}`,
        body: activeQuest.description,
        actionLabel: go ? 'Bauplatz zeigen' : 'Missionen öffnen',
        onAction: () => {
          setTipOpen(false);
          if (go) go();
          else setPanel('quests');
        },
      };
    }
    if (topWear) {
      return {
        tone: 'goal',
        title: `Wartung einplanen: ${tileName(topWear.cell)}`,
        body: `Frühwarnung: ${Math.round(topWear.cell.wear ?? 0)} % Verschleiß (ca. ${topWear.quartersLeft} Q). Geschätzte Reparatur: ca. ${totalRepairCost} € (${wearAlerts.length} ${wearAlerts.length === 1 ? 'Anlage' : 'Anlagen'}).`,
        actionLabel: 'Anlage ansehen',
        onAction: () => {
          p.onNavigate(topWear.cell.x, topWear.cell.y);
          setFocusSite({ ...topWear.cell });
          setTipOpen(false);
          setPanel(topWear.cell.buildingId === 'dam' ? 'dam' : 'field');
        },
      };
    }
    return (
      gapHint() ?? {
        tone: 'ok',
        title: 'Etappenziel aktuell gesichert',
        body: 'Alle Werte liegen im Soll. Nutze die verbleibenden Quartale für Forschung, Reserve oder Artenvielfalt.',
        actionLabel: 'Missionen ansehen',
        onAction: () => {
          setTipOpen(false);
          setPanel('quests');
        },
      }
    );
  }, [flooded, wearAlerts, totalRepairCost, stageInfo, s, nodes, p, guide]);

  type Trend = 'up' | 'down' | 'flat';
  type TipRow = [label: string, value: string];
  type HeaderMetric = {
    Icon: React.ComponentType<{ color?: string; className?: string }>;
    label: string;
    value: string | number;
    color: string;
    key: Metric | 'research';
    progress?: number;
    target?: number;
    trend: Trend;
    trendLabel?: string;
    tipRows: TipRow[];
    tipNote: string;
  };
  const gapNote = (current: number, target: number) =>
    current >= target ? 'Etappenziel erreicht' : `Noch ${target - current} % bis Ziel (${target} %)`;
  const metrics: HeaderMetric[] = [
    {
      Icon: Coins,
      label: 'Budget',
      value: s.budget + ' €',
      color: '#ffcd70',
      key: 'budget',
      trend: netIncome > 0 ? 'up' : netIncome < 0 ? 'down' : 'flat',
      trendLabel: fmtSigned(netIncome, ' €'),
      tipRows: [
        ['Basis / Quartal', fmtSigned(baseIncome, ' €')],
        ['Schoellershammer', fmtSigned(mode.roundIncome, ' €')],
        ...(measuresInc ? ([['Maßnahmen', fmtSigned(measuresInc, ' €')]] as TipRow[]) : []),
        ...(upkeep ? ([['Betriebskosten', `−${upkeep} €`]] as TipRow[]) : []),
        ...(subsidy ? ([['Reinigungszuschuss', '+' + subsidy + ' €']] as TipRow[]) : []),
        ...(service ? ([['Wartung', '−' + service + ' €']] as TipRow[]) : []),
        ...(order?.won ? ([[order.contract.name, '+' + order.budget + ' €']] as TipRow[]) : []),
        ...(protestCost ? ([['Bürgerprotest', `−${protestCost} €`]] as TipRow[]) : []),
        ...(irrigationCost ? ([['Bewässerung (Dürre)', `−${irrigationCost} €`]] as TipRow[]) : []),
        ...(loss.cost ? ([['Reparaturen und Ausfälle', `−${loss.cost} €`]] as TipRow[]) : []),
      ],
      tipNote: `Netto pro Quartal: ${fmtSigned(netIncome, ' €')}`,
    },
    {
      Icon: FlaskConical,
      label: 'Forschungspunkte',
      value: s.researchPoints,
      color: '#c7c1ff',
      key: 'research',
      trend: mode.researchPerRound+research > 0 ? 'up' : 'flat',
      trendLabel: mode.researchPerRound+research > 0 ? `+${mode.researchPerRound+research}` : undefined,
      tipRows: [
        ['Aus Fabrikbetrieb', mode.researchPerRound > 0 ? `+${mode.researchPerRound} / Quartal` : '0 / Quartal'],
        ...(research ? ([['Forschungszentrum', '+1 / Quartal']] as TipRow[]) : []),
      ],
      tipNote: 'Klicken für Technologien',
    },
    {
      Icon: Sprout,
      label: 'Biodiversität',
      value: s.globalFfh + '%',
      color: '#b5e880',
      key: 'nature',
      trend: floodStats.dams > 0 ? 'up' : 'flat',
      tipRows: [
        ['FFH-Gesamtwert', `${s.globalFfh} %`],
        ...(floodStats.dams > 0
          ? ([['Biber-Stationen', `${floodStats.dams} aktiv`]] as TipRow[])
          : []),
      ],
      tipNote: 'Lebensräume & Rückstau stärken den FFH-Wert',
    },
    {
      Icon: Droplets,
      label: 'Gewässergüte',
      value: s.globalWrrl + '%',
      color: '#77d8ff',
      key: 'water',
      progress: s.globalWrrl / goals.water,
      target: goals.water,
      trend:
        mode.wrrlEffectPerTurn < 0
          ? 'up'
          : mode.wrrlEffectPerTurn > 0 || droughtActive
            ? 'down'
            : 'flat',
      tipRows: [
        [
          'Fabrik-Einfluss',
          mode.wrrlEffectPerTurn < 0
            ? 'reinigend'
            : mode.wrrlEffectPerTurn > 0
              ? 'belastend'
              : 'neutral',
        ],
        ...(waterLevel < 100 ? ([['Rur-Pegel', `${waterLevel} %`]] as TipRow[]) : []),
        ...(droughtActive ? ([['Dürre', `${s.droughtRounds} Q aktiv`]] as TipRow[]) : []),
      ],
      tipNote: gapNote(s.globalWrrl, goals.water),
    },
    {
      Icon: FishRamp,
      label: 'Durchgängigkeit',
      value: s.continuity + '%',
      color: '#8fc7c1',
      key: 'continuity',
      progress: s.continuity / goals.continuity,
      target: goals.continuity,
      trend: s.continuity >= goals.continuity ? 'up' : 'flat',
      tipRows: [['Wanderhilfen', `${fishPassages} im Tal`]],
      tipNote: gapNote(s.continuity, goals.continuity),
    },
    {
      Icon: Handshake,
      label: 'Akzeptanz',
      value: s.citizenAcceptance + '%',
      color: '#ffb18d',
      key: 'acceptance',
      progress: s.citizenAcceptance / goals.acceptance,
      target: goals.acceptance,
      trend: s.citizenAcceptance < 40 ? 'down' : s.citizenAcceptance >= goals.acceptance ? 'up' : 'flat',
      tipRows: [
        ['Rückhalt', s.citizenAcceptance < 40 ? 'Protest aktiv (−2 € / Q)' : 'Stabil'],
      ],
      tipNote: gapNote(s.citizenAcceptance, goals.acceptance),
    },
  ];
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
      <header className="rur-head" inert={p.confirming}>
        <button
          className="rur-brand"
          title="Hauptmenü"
          aria-label="RurNova, Hauptmenü öffnen"
          aria-haspopup="dialog"
          onClick={() => {
            setPanel(null);
            p.onMenu();
          }}
        >
          <Brand />
        </button>
        <button className="rur-date" title="Fluss und Wetter" aria-expanded={panel === 'river'}
          onClick={() => open('river')}>
          <SeasonDial season={s.season} />
          <span>
            <strong>{seasonYear(s)}</strong>
            <small>Runde {s.round} / 60</small>
          </span>
        </button>
        <div className="rur-stats">
          {metrics.map(({ Icon, label, value, color, key, progress, target, trend, trendLabel, tipRows, tipNote }) => {
            const reached = progress !== undefined && progress >= 1;
            const tipId = `rur-tip-${key}`;
            return (
              <button
                key={label}
                data-tour={key}
                aria-describedby={tipId}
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
                  <span className="rur-val">
                    <b>{value}</b>
                    {target && <em> / {target}%</em>}
                    {trend !== 'flat' && (
                      <i className={`rur-trend ${trend}`} aria-hidden="true">
                        {trend === 'up' ? '▲' : '▼'}
                        {trendLabel && <span>{trendLabel}</span>}
                      </i>
                    )}
                  </span>
                </span>
                {progress !== undefined && (
                  <span className="progress" data-reached={reached || undefined}>
                    <i style={{ width: Math.min(progress, 1) * 100 + '%' }} />
                  </span>
                )}
                <span id={tipId} className="rur-tip" role="tooltip">
                  <strong>
                    <span>{label}</span>
                    <span>
                      {value}
                      {target ? ` / ${target}%` : ''}
                    </span>
                  </strong>
                  {tipRows.map(([rowLabel, rowValue]) => (
                    <span key={rowLabel} className="rur-tip-row">
                      <span>{rowLabel}</span>
                      <b>{rowValue}</b>
                    </span>
                  ))}
                  <span className="rur-tip-note" data-reached={reached || undefined}>
                    {tipNote}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="rur-options">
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
          <button
            className="head-feedback"
            title="Feedback senden (F)"
            aria-label="Feedback senden"
            onClick={p.onFeedback}
          >
            <MessageSquarePlus />
          </button>
        </div>
      </header>
      <main
        className="rur-world"
        data-placing={!!building || undefined}
        data-preview={p.confirming || undefined}
      >
        <RurMap
          design={p.design}
          grid={p.film?.grid ?? p.grid}
          flight={p.film?.flight ?? null}
          selectedTile={p.film ? null : p.selected}
          selectedBuilding={p.film ? null : building}
          confirming={p.confirming}
          infoOpen={!!panel && panel !== 'build'}
          inspecting={panel === 'field' || panel === 'dam' || (panel === 'factory' && t?.buildingId === 'factory')}
          focusSite={focusSite}
          onNavigate={p.onNavigate}
          mode={s.paperFactoryMode}
          season={p.film?.season ?? s.season}
          salmonHome={s.salmonHome}
          wildlife={s.globalFfh}
          waterLevel={s.waterLevel ?? 100}
          drought={(s.droughtRounds ?? 0) > 0}
          lastBuilt={p.lastBuilt}
          lastImpact={p.lastImpact}
          activeOverlay={p.film ? 'none' : overlay}
          stats={s}
          river={p.film ? undefined : river}
          alerts={p.film ? undefined : alerts}
          nodes={nodes}
          buildStrength={card.strength}
          onSelectTile={(x, y) => {
            p.onSelect(x, y);
            setSite(null);
            if (!building) setPanel(isDam(x, y) ? 'dam' : p.grid[y][x].buildingId === 'factory' ? 'factory' : 'field');
          }}
        />
        <SeasonBanner season={s.season} year={s.year} calm={p.calm && !panel} />
        {!panel && !building && (
          <div className="rur-goal-stack">
            <div className="rur-goal-row">
              <button
                className="rur-goal"
                data-urgency={stageInfo.urgency}
                onClick={() => {
                  setTipOpen(false);
                  open('quests');
                }}
              >
                <strong>
                  {stageInfo.allMet ? <Check size={17} /> : <Flag size={17} />}
                  <span>{stageTitle(s)}</span>
                  <span className="rur-goal-q" title="Verbleibende Quartale bis zum Etappenende">
                    {stageInfo.quartersLeft} Q
                  </span>
                  <ChevronRight size={15} />
                </strong>
                <small className="rur-goal-gap">
                  {stageInfo.allMet
                    ? 'Etappenziel erreicht'
                    : `${stageInfo.weakest!.short} −${stageInfo.weakest!.gap} %`}
                </small>
              </button>
              <button
                type="button"
                className="rur-tip-toggle"
                aria-expanded={tipOpen}
                aria-label="Nächsten Schritt anzeigen"
                title="Nächster Schritt"
                onClick={() => setTipOpen((v) => !v)}
              >
                <Lightbulb size={16} />
                <span>Tipp</span>
              </button>
            </div>
            {tipOpen && <NextMoveHint hint={nextHint} compact />}
            {flooded.length > 0 ? (
              <button className="river-alert" onClick={() => {
                const bank = flooded[0];
                p.onNavigate(bank.x, bank.y);
                setFocusSite({ ...bank });
                setPanel('field');
              }}>
                <Waves size={17} /> {flooded.length} {flooded.length === 1 ? 'Feld' : 'Felder'} überflutet
                <ChevronRight size={16} />
              </button>
            ) : ((s.droughtRounds ?? 0) > 0 || (s.waterLevel ?? 100) < 100) && (
              <div className="rur-drought" role="status">
                <Sun size={15} />
                <span>
                  <strong>{droughtActive ? 'Dürre' : 'Niedrigwasser'}</strong> · Pegel {s.waterLevel ?? 100} %
                  {(s.droughtRounds ?? 0) > 0
                    ? ` · −${irrigationCost + loss.shortage} € je Quartal (${s.droughtRounds} Q)`
                    : ' · Pegel steigt'}
                </span>
              </div>
            )}
            {wearAlerts.length > 0 && (() => {
              const first = wearAlerts[0];
              const count = wearAlerts.length;
              const headline =
                first.severity === 'critical'
                  ? `${count} ${count === 1 ? 'Anlage wartungsfällig' : 'Anlagen wartungsfällig'}`
                  : first.severity === 'urgent'
                    ? `${count} ${count === 1 ? 'Wartung bald nötig' : 'Wartungen bald nötig'}`
                    : `${count}× Verschleiß steigt`;
              const sub =
                first.severity === 'critical'
                  ? `ca. ${totalRepairCost} €`
                  : `ca. ${totalRepairCost} € · ${first.quartersLeft} Q`;
              return (
                <button
                  type="button"
                  className="rur-wear-alert"
                  data-severity={first.severity}
                  onClick={() => {
                    p.onNavigate(first.cell.x, first.cell.y);
                    setFocusSite({ ...first.cell });
                    setTipOpen(false);
                    setPanel(first.cell.buildingId === 'dam' ? 'dam' : 'field');
                  }}
                >
                  <Wrench size={15} aria-hidden />
                  <span>
                    <strong>{headline}</strong> · {sub}
                  </span>
                  <ChevronRight size={15} aria-hidden />
                </button>
              );
            })()}
          </div>
        )}
        <div className="rur-tools layers" hidden={p.confirming}>
          {layers.map(([id, Icon, label, short]) => (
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
              {short}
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
            {overlay === 'flood' && (
              <span>
                <i style={{ background: flooded.length ? '#0e85d8' : '#42b6c8', border: '1px solid #d4fbff' }} />
                {flooded.length ? 'Überflutet' : 'Biber-Rückstau'}
              </span>
            )}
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
              <Shovel />
              <span>
                {building.name}
                <small>{building.id === 'polder' ? 'Nur am Ufer · ' : ''}{building.allowedTerrain?.map(terrainName).join(' · ')}</small>
              </span>
              <b>{cost(building)} €</b>
            </button>
            <button title="Direktbau" aria-pressed={p.instantBuild} onClick={p.toggleInstantBuild}>
              <Zap />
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
            <InfoSheet
              key={panel === 'metric' ? metric : panel}
              panel={panel}
              close={() => setPanel(null)}
              title={
                panel === 'field' && t
                  ? (facility(t) && installed ? installed.name : t.cityName || tileName(t))
                  : panel === 'metric'
                    ? metrics.find((m) => m.key === metric)!.label
                    : panels[panel][1]
              }
            >
              {panel === 'field' && t && (
                <>
                  {facility(t) && facilityView(t)}
                  <p>
                    {reach(t.y)} · Feld {t.x} / {t.y} · {t.flooded ? <b>Überflutet</b> : tileName(t)}
                  </p>
                  <TileDevelopment tile={t} />
                  {t.buildingId && !facility(t) && (
                    <h3>
                      {t.buildingId === 'factory'
                        ? 'Papierfabrik · ' + s.paperFactoryMode
                        : BUILDINGS_CATALOG.find((b) => b.id === t.buildingId)?.name}
                    </h3>
                  )}
                  {installed && !facility(t) && (
                    <p>
                      {installed.description} {installed.effect}
                      {income[installed.id] && ' Einkommen nur einmal je Maßnahmentyp.'}
                    </p>
                  )}
                  {installed &&
                    ['fischpass', 'sohlgleite', 'altarm', 'lachs_zucht'].includes(installed.id) && (
                      <SalmonCascade
                        unlocked={s.salmonHome}
                        continuity={s.continuity}
                        variant="compact"
                        caption={
                          s.salmonHome
                            ? 'Aktive Lachs-Passage über diese Stufe'
                            : 'Fischaufstieg aktiv · Lachse folgen ab 60 % Durchgängigkeit'
                        }
                      />
                    )}
                  {isLake(t.x, t.y) && (
                    <button className="rur-row" onClick={openDam}>
                      <Waves />
                      <span>
                        <strong>Staumauer Obermaubach</strong>
                        <small>Stausee {s.reservoir} % · Dürreschutz {s.reservoir >= 50 ? 'aktiv' : 'inaktiv'}</small>
                      </span>
                      <ChevronRight />
                    </button>
                  )}
                  <Bar label="Biotopwert" value={t.ffh_value} />
                  <Bar label="Feuchtigkeit" value={t.moisture} color="#72d7fa" />
                  {(t.impound ?? 0) > 0 && (
                    <>
                      <Bar label="Biber-Rückstau" value={t.impound ?? 0} color="#42b6c8" />
                      <p className="hint">
                        {t.buildingId === 'biber_station'
                          ? 'Aktiver Biberdamm: staut Wasser auf und puffert Hochwasserspitzen im Umfeld.'
                          : (t.impound ?? 0) >= 35
                            ? 'Vom nahen Biber-Rückstau lokal gegen Hochwasser geschützt.'
                            : 'Beginnender Rückstau — wächst mit jedem Quartal weiter.'}
                      </p>
                    </>
                  )}
                  <p>
                    Güteklasse {t.wrrl_quality.toFixed(1).replace('.', ',')} · Flutrisiko: {t.flood_risk}
                  </p>
                  {!facility(t) && <button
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
                  </button>}
                  {t.flooded && <p role="status">{floodLabels[floodEffect(t)]} · Feuchtigkeit 100 % am Quartalsende.</p>}
                  {(t.terrain === 'Water' || t.hasRiverConnection) && (
                    <button className="rur-row" onClick={() => setPanel('river')}>
                      <Waves />
                      <span>
                        <strong>Abfluss {river[reach(t.y)].volume} % · Tempo {river[reach(t.y)].speed} %</strong>
                        <small>{t.terrain === 'Water' && s.plume[t.y] > .01 ? 'Schadstofffahne · ' : ''}Fluss und Wetter</small>
                      </span>
                      <ChevronRight />
                    </button>
                  )}
                </>
              )}
              {panel === 'dam' && <>
                <DamPanel stats={s} grid={p.grid} onOperate={p.onDam} />
                {facilityView(p.grid[DAM.y][DAM.x])}
              </>}
              {panel === 'river' && <RiverPanel stats={s} grid={p.grid} nodes={nodes} river={river} openDam={openDam} />}
              {panel === 'stats' && <>
                <StatsPanel stats={s} openFactory={() => setPanel('factory')} openDam={openDam} openRiver={() => setPanel('river')} />
                <Development grid={p.grid} />
                <ServiceOptions reserve={s.serviceReserve} change={p.onReserve} />
                <details className="plant-list" open={wearAlerts.length > 0}>
                  <summary>
                    <span>Anlagen · {upkeep} € Betriebskosten / Q</span>
                    {wearAlerts.length > 0 && (
                      <b>
                        <TriangleAlert size={16} aria-hidden />{' '}
                        {worn > 0
                          ? `${worn} ${worn === 1 ? 'Wartung' : 'Wartungen'}`
                          : `${wearAlerts.length} Frühwarnung${wearAlerts.length === 1 ? '' : 'en'}`}{' '}
                        · ca. {totalRepairCost} €
                      </b>
                    )}
                  </summary>
                  {plants.map(cell=>{
                    const notice = (cell.level ?? 1) > 1 && !cell.paused ? wearNotice(cell.wear) : null;
                    const warning = notice?.text ?? ((cell.level ?? 1) > 1 ? wearWarning(cell.wear) : '');
                    const repairCost = notice ? maintenanceCost(cell) : 0;
                    return <button className="rur-row" key={cell.y+':'+cell.x} onClick={()=>{
                      p.onNavigate(cell.x,cell.y);
                      setFocusSite({...cell});
                      setPanel(cell.buildingId==='dam'?'dam':'field');
                    }}>
                      {warning ? <TriangleAlert aria-hidden /> : <MapPin/>}
                      <span><strong>{facility(cell)!.names[(cell.level??1)-1]} · {cell.level??1}/3</strong>
                        <small>{reach(cell.y)} · {cell.x} / {cell.y}
                          {cell.paused ? ' · Pausiert' : ` · ${fmtSigned(facilityBalance(cell, s, accounts).net, ' € / Q')}`}
                          {!warning && (cell.level ?? 1) > 1 && ` · ${cell.wear ?? 0} % Verschleiß`}
                          {alerts.get(cell) === 'Verlust' && ' · Verlust'}
                        </small>
                        {warning && <small><b>{warning}{repairCost > 0 ? ` · ca. ${repairCost} € Reparatur` : ''}</b></small>}
                      </span>
                      <ChevronRight/>
                    </button>;
                  })}
                </details>
              </>}
              {panel === 'factory' && (
                <FactoryPanel stats={s} grid={p.grid} nodes={nodes} onMode={p.onMode} />
              )}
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
                  <NextMoveHint hint={nextHint} />
                  <h3>{stageTitle(s)} · {stageInfo.quartersLeft} Q</h3>
                  <Goals stats={s} />
                  <Stages stats={s} />
                  {s.continuity < goals.continuity && (
                    <p>
                      Noch {Math.ceil((goals.continuity - s.continuity) / BALANCE.continuityPerMeasure)} für
                      die Durchgängigkeit: Fischpass, Sohlgleite oder Altarm.
                    </p>
                  )}
                  <RegionalOrders stats={s} grid={p.grid} choose={p.onContract} />
                  <h3>Missionen</h3>
                  <QuestList
                    quests={p.quests}
                    grid={p.grid}
                    stats={s}
                    nodes={nodes}
                    openFactory={() => setPanel('factory')}
                    openResearch={() => setPanel('research')}
                    guide={guide}
                  />
                  <h3>Sterne</h3>
                  <Stars quests={p.quests} grid={p.grid} stats={s} />
                  <h3>Artenmonitoring</h3>
                  {(() => {
                    const statusOf = (sp: Species): 'recovered' | 'endangered' | 'recovering' =>
                      !sp.locked && sp.pct >= 100
                        ? 'recovered'
                        : sp.locked || sp.pct < 50
                          ? 'endangered'
                          : 'recovering';
                    const endangeredCount = p.species.filter((sp) => statusOf(sp) === 'endangered').length;
                    const recoveredCount = p.species.filter((sp) => statusOf(sp) === 'recovered').length;
                    const visibleSpecies = p.species.filter((sp) =>
                      speciesFilter === 'all' ? true : statusOf(sp) === speciesFilter,
                    );
                    const filters: [typeof speciesFilter, string, number][] = [
                      ['all', 'Alle', p.species.length],
                      ['endangered', 'Gefährdet', endangeredCount],
                      ['recovered', 'Erholt', recoveredCount],
                    ];
                    return (
                      <>
                        <div className="species-filters" role="group" aria-label="Arten filtern">
                          {filters.map(([id, label, count]) => (
                            <button
                              key={id}
                              type="button"
                              aria-pressed={speciesFilter === id}
                              onClick={() => setSpeciesFilter(id)}
                            >
                              {label} <span>{count}</span>
                            </button>
                          ))}
                        </div>
                        {visibleSpecies.length === 0 ? (
                          <div className="species-empty" role="status">
                            <p>
                              {speciesFilter === 'recovered'
                                ? 'Aktuell ist noch keine Art vollständig erholt.'
                                : 'Derzeit gilt keine Art als gefährdet.'}
                            </p>
                            <button type="button" className="mission-link" onClick={() => setSpeciesFilter('all')}>
                              Alle Arten anzeigen
                            </button>
                          </div>
                        ) : (
                          visibleSpecies.map((sp) => {
                            const status = statusOf(sp);
                            const cells = p.grid.flat();
                            const countId = (id: string) => cells.filter((c) => c.buildingId === id).length;
                            const upper = cells.filter((c) => reach(c.y) === 'Oberlauf' && c.terrain === 'Water');
                            const upperAvg = upper.reduce((sum, c) => sum + c.wrrl_quality, 0) / (upper.length || 1);
                            const forestCount = cells.filter((c) => c.terrain === 'Auwald').length;
                            const salmonResearch = nodes.some((n) => n.id === 'lachs_nrw' && n.unlocked);
                            const beaverResearch = nodes.some((n) => n.id === 'biber_management' && n.unlocked);
                            const zuchtBuilt = countId('lachs_zucht') > 0;
                            const factoryClean = s.paperFactoryMode !== 'Vollbetrieb';
                            const openCat = (cat: Filter) => {
                              p.onAction('act_build');
                              setFilter(cat);
                              setSite(null);
                              setPanel('build');
                            };
                            let factors: [string, boolean][] = [];
                            let cta: [string, () => void] | null = null;
                            let note: string | null = null;
                            if (sp.name.includes('Bachforelle')) {
                              factors = [
                                ['Oberlauf-Güte < 2,5', upperAvg < 2.5],
                                [`Kieslaichbetten (${countId('kiesbett')})`, countId('kiesbett') > 0],
                              ];
                              cta = ['Kieslaichbett anlegen', () => openCat('ecology')];
                            } else if (sp.name.includes('Biber')) {
                              const flood = beaverFloodStats(p.grid);
                              factors = [
                                [`Auwald (${forestCount}/5)`, forestCount >= 5],
                                [`Biber-Station (${countId('biber_station')})`, countId('biber_station') > 0],
                                ['Forschung Biber-Management', beaverResearch],
                              ];
                              if (flood.dams > 0) {
                                note = `Rückstau-Schutz: ${flood.protectedTiles} Felder lokal entlastet (Ø ${flood.avgImpound} %)`;
                              }
                              cta = beaverResearch
                                ? ['Biber-Schutz bauen', () => openCat('fauna')]
                                : ['Technologien ansehen', () => setPanel('research')];
                            } else if (sp.name.includes('Feuerfalter')) {
                              factors = [
                                [`Insektenhotels (${countId('insektenhotel')})`, countId('insektenhotel') > 0],
                                [`Extensive Weiden (${countId('extensive_weide')})`, countId('extensive_weide') > 0],
                              ];
                              cta = ['Blühflächen planen', () => openCat('fauna')];
                            } else if (sp.name.includes('Eisvogel')) {
                              factors = [
                                [`Nisthilfen (${countId('eisvogel_nist')})`, countId('eisvogel_nist') > 0],
                                [`Ufer-Entfesselung (${countId('ufer_entfesselung')})`, countId('ufer_entfesselung') > 0],
                              ];
                              cta = ['Nisthilfe bauen', () => openCat('fauna')];
                            } else if (sp.name.includes('Lachs')) {
                              factors = [
                                [`Durchgängigkeit (${s.continuity}/60 %)`, s.continuity >= 60],
                                ['Forschung Lachsprogramm', salmonResearch],
                                ['Lachs-Zuchtstation', zuchtBuilt],
                                ['Fabrik nicht im Vollbetrieb', factoryClean],
                              ];
                              if (!sp.locked) {
                                note = 'Wanderung aktiv: Lachse ziehen flussaufwärts über deine Fischpässe.';
                              }
                              cta = !factoryClean
                                ? ['Fabrik umstellen', () => setPanel('factory')]
                                : !salmonResearch
                                  ? ['Technologien ansehen', () => setPanel('research')]
                                  : s.continuity < 60
                                    ? ['Fischpass bauen', () => openCat('goal:continuity')]
                                    : !zuchtBuilt
                                      ? ['Zuchtstation bauen', () => openCat('fauna')]
                                      : null;
                            }
                            return (
                              <article key={sp.name} className="species-card" data-status={status}>
                                <Bar
                                  label={
                                    sp.name.replace(' 🔒', '') +
                                    (sp.locked
                                      ? ' · Gesperrt'
                                      : status === 'recovered'
                                        ? ' · Vollständig erholt'
                                        : '')
                                  }
                                  value={sp.pct}
                                />
                                <p>{sp.requirementsText}</p>
                                {sp.name.includes('Lachs') && (
                                  <SalmonCascade
                                    unlocked={!sp.locked}
                                    continuity={s.continuity}
                                    variant="compact"
                                    caption={
                                      sp.locked
                                        ? `Durchgängigkeit: ${s.continuity} % / 60 %`
                                        : 'Lachswanderung aktiv über deine Kaskaden'
                                    }
                                  />
                                )}
                                {note && <p className="hint">{note}</p>}
                                {factors.length > 0 && (
                                  <ul className="species-factors">
                                    {factors.map(([label, ok]) => (
                                      <li key={label} data-ok={ok || undefined}>
                                        {ok ? <Check aria-hidden /> : <span className="dot" aria-hidden />}
                                        {label}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {cta && (
                                  <button className="mission-link" onClick={cta[1]}>
                                    {cta[0]} <ChevronRight size={15} />
                                  </button>
                                )}
                              </article>
                            );
                          })
                        )}
                      </>
                    );
                  })()}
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
              {panel === 'help' && (
                <>
                  <section className="rur-shortcuts" aria-label="Tastaturkürzel">
                    <h3>Tastaturkürzel</h3>
                    <dl>
                      <div><dt><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></dt><dd>Bilanz, Missionen, Forschung</dd></div>
                      <div><dt><kbd>B</kbd></dt><dd>Maßnahmen-Katalog</dd></div>
                      <div><dt><kbd>T</kbd></dt><dd>Nächster Schritt (Tipp)</dd></div>
                      <div><dt><kbd>P</kbd></dt><dd>Quartals-Vorschau</dd></div>
                      <div><dt><kbd>V</kbd></dt><dd>Kartenebene wechseln</dd></div>
                      <div><dt><kbd>F</kbd></dt><dd>Feedback geben</dd></div>
                      <div><dt><kbd>Shift</kbd>+<kbd>Enter</kbd></dt><dd>Runde beenden</dd></div>
                      <div><dt><kbd>Esc</kbd></dt><dd>Ansicht schließen</dd></div>
                    </dl>
                  </section>
                  <Rules />
                </>
              )}
            </InfoSheet>
          )
        )}
      </main>
      <footer className="rur-foot" inert={p.confirming}>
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
            const actionSummary =
              c.type === 'FUNDING'
                ? 'Bringt sofort Fördergeld ins Budget (1× pro Quartal).'
                : c.type === 'RESEARCH'
                  ? 'Sammelt Forschungspunkte für Technologien (1× pro Quartal).'
                  : 'Öffnet passende Maßnahmen für Fluss & Ufer.';
            const tipId = `rur-act-tip-${c.type}`;
            return (
              <button
                key={c.id}
                data-tour={c.type}
                style={{ '--action': color } as React.CSSProperties}
                disabled={used}
                aria-describedby={used ? undefined : tipId}
                title={
                  used
                    ? `${c.name} · Ab nächstem Quartal verfügbar`
                    : `${c.name} · Stärke ${c.strength}${discount ? ` · −${discount} €` : ''}`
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
                {!used && (
                  <span id={tipId} className="rur-tip rur-action-tip" role="tooltip">
                    <strong>
                      <span>{c.name}</span>
                      <span>Stärke {c.strength}/5</span>
                    </strong>
                    <span className="rur-tip-copy">{actionSummary}</span>
                    {discount > 0 && (
                      <span className="rur-tip-note" data-reached="true">
                        Sparvorteil: Maßnahmen {discount} € günstiger
                      </span>
                    )}
                    {!discount && builds && (
                      <span className="rur-tip-note">Lädt sich über andere Aktionen wieder auf</span>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="rur-turn-group">
          {previewOpen && (
            <div className="rur-turn-preview" role="dialog" aria-label="Vorschau nächstes Quartal">
              <header>
                <strong>Nächstes Quartal · {turnPreview.seasonLabel}</strong>
                <button type="button" aria-label="Vorschau schließen" onClick={() => setPreviewOpen(false)}>
                  <X size={15} />
                </button>
              </header>
              <div className="rur-preview-grid">
                <div data-sign={turnPreview.net > 0 ? 'pos' : turnPreview.net < 0 ? 'neg' : 'flat'}>
                  <span>Budget</span>
                  <b>{fmtSigned(turnPreview.net, ' €')}</b>
                </div>
                <div data-sign={turnPreview.waterDelta > 0 ? 'pos' : turnPreview.waterDelta < 0 ? 'neg' : 'flat'}>
                  <span>Güte</span>
                  <b>{fmtSigned(turnPreview.waterDelta, ' %')}</b>
                </div>
                <div data-sign={turnPreview.acceptDelta > 0 ? 'pos' : turnPreview.acceptDelta < 0 ? 'neg' : 'flat'}>
                  <span>Akzeptanz</span>
                  <b>{fmtSigned(turnPreview.acceptDelta, ' %')}</b>
                </div>
                <div data-sign={turnPreview.researchGain > 0 ? 'pos' : 'flat'}>
                  <span>Forschung</span>
                  <b>+{turnPreview.researchGain} FP</b>
                </div>
              </div>
              {(turnPreview.stage || turnPreview.floodedCount > 0 || turnPreview.serviceCost > 0 || turnPreview.newlyCritical > 0) && (
                <ul className="rur-preview-notes">
                  {turnPreview.stage && (
                    <li data-tone={turnPreview.stage.met ? 'ok' : 'warn'}>
                      Etappenabschluss {turnPreview.stage.year}:{' '}
                      {turnPreview.stage.met ? 'Ziel erreicht' : 'Ziel noch offen'}
                    </li>
                  )}
                  {turnPreview.floodedCount > 0 && (
                    <li data-tone="warn">
                      {turnPreview.floodedCount} {turnPreview.floodedCount === 1 ? 'Feld' : 'Felder'} von Hochwasser betroffen
                    </li>
                  )}
                  {turnPreview.newlyCritical > 0 && (
                    <li data-tone="warn">
                      {turnPreview.newlyCritical} {turnPreview.newlyCritical === 1 ? 'Anlage erreicht' : 'Anlagen erreichen'} ≥ 85 % Verschleiß
                    </li>
                  )}
                  {turnPreview.serviceCost > 0 && (
                    <li>Automatischer Service: −{turnPreview.serviceCost} €</li>
                  )}
                </ul>
              )}
              <div className="rur-preview-layers" role="group" aria-label="Kartenebene prüfen">
                {(['wrrl', 'ffh', 'flood'] as const).map((id) => {
                  const meta = layers.find((l) => l[0] === id)!;
                  const Icon = meta[1];
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={overlay === id}
                      onClick={() => {
                        p.setOverlay(overlay === id ? 'none' : id);
                        p.onBuild(null);
                      }}
                    >
                      <Icon size={14} aria-hidden />
                      <span>{meta[3]}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="rur-primary rur-preview-confirm"
                onClick={() => {
                  setPreviewOpen(false);
                  setTipOpen(false);
                  setPanel(null);
                  p.onTurn();
                }}
              >
                Jetzt beenden <ArrowRight size={15} aria-hidden />
              </button>
            </div>
          )}
          <button
            type="button"
            className="rur-preview-toggle"
            aria-expanded={previewOpen}
            aria-label="Vorschau nächstes Quartal"
            title="Vorschau nächstes Quartal (P)"
            onClick={() => {
              setTipOpen(false);
              setPreviewOpen((v) => !v);
            }}
          >
            <CalendarClock size={18} aria-hidden />
          </button>
          <button
            className="rur-primary next"
            title="Runde beenden (Shift+Enter)"
            onClick={() => {
              setPreviewOpen(false);
              setTipOpen(false);
              setPanel(null);
              p.onTurn();
            }}
          >
            Runde beenden
            <ArrowRight />
          </button>
        </div>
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
          hidden={!p.calm || (!!panel && panel !== 'build')}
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
