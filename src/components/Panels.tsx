import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Check,
  ChevronRight,
  Factory,
  Waves,
  ArrowDownToLine,
  Droplets,
  FlaskConical,
  Shovel,
  LockKeyhole,
  MapPin,
  Star,
  Flag,
  Lightbulb,
  ArrowRight,
  X,
} from 'lucide-react';
import type { ActionCard, BuildingType, GameStats, Quest, ResearchNode, TileData } from '../types';
import { BALANCE, FACTORY_MODES } from '../gameData';
import {
  endTurn,
  forecast,
  irrigationSurcharge,
  riverLosses,
  type DamAction,
  nextStorage,
  operateDam,
  factoryDownstream,
  openQuests,
  questMeasures,
  questProgress,
  questsDone,
  researchReward,
  rewardLabel,
  stageIndex,
  stageOf,
  starCount,
  starWater,
  waterScore,
} from '../rules';
import type { Filter } from './BuildCatalog';
import { reaches, riverFlow, type River } from '../river';
import { damRelease, damHold } from '../facilities';
import { seasonYear } from '../seasons';

export type Mode = GameStats['paperFactoryMode'];
export type Metric = 'budget' | 'nature' | 'water' | 'continuity' | 'acceptance';

const signed = (value: number) => (value < 0 ? '−' : '+') + Math.abs(value);

export function Bar({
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
  const reached = max !== 100 && value >= max;
  const gap = max !== 100 && value < max ? max - value : 0;
  return (
    <div className="rur-bar" data-reached={reached ? true : undefined}>
      <div>
        {label}
        <b>
          {reached && <Check className="target-check" aria-label="Ziel erreicht" />}
          {value} % {max !== 100 && ' / ' + max + ' %'}
          {gap > 0 && <em className="bar-gap">noch {gap} %</em>}
        </b>
      </div>
      <div>
        <i style={{ width: Math.min((value / max) * 100, 100) + '%', background: color }} />
      </div>
    </div>
  );
}

export const stageTitle = (s: GameStats) => {
  const stage = stageIndex(s.year);
  const { year } = BALANCE.stages[stage];
  return stage === BALANCE.stages.length - 1 ? 'Ziele ' + year : 'Etappe ' + (stage + 1) + ' bis ' + year;
};

export type StageUrgency = 'ok' | 'calm' | 'soon' | 'urgent';

/** Live progress and time pressure for the current stage deadline. */
export function stageStatus(s: GameStats) {
  const stage = stageOf(s);
  const { water, continuity, acceptance } = stage.goals;
  const quartersLeft = Math.max(1, (stage.year - s.year) * 4 + (4 - s.season));
  const gaps: { metric: 'water' | 'continuity' | 'acceptance'; label: string; short: string; gap: number }[] = [];
  if (s.globalWrrl < water) {
    gaps.push({ metric: 'water', label: 'Gewässergüte', short: 'Güte', gap: water - s.globalWrrl });
  }
  if (s.continuity < continuity) {
    gaps.push({ metric: 'continuity', label: 'Durchgängigkeit', short: 'Durchg.', gap: continuity - s.continuity });
  }
  if (s.citizenAcceptance < acceptance) {
    gaps.push({ metric: 'acceptance', label: 'Akzeptanz', short: 'Akzeptanz', gap: acceptance - s.citizenAcceptance });
  }
  gaps.sort((a, b) => b.gap - a.gap);
  const allMet = gaps.length === 0;
  const urgency: StageUrgency = allMet
    ? 'ok'
    : quartersLeft <= 8
      ? 'urgent'
      : quartersLeft <= 16
        ? 'soon'
        : 'calm';
  return { stage, quartersLeft, gaps, weakest: gaps[0] ?? null, allMet, urgency };
}

export interface HintItem {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'alert' | 'goal' | 'tip' | 'ok';
}

export function NextMoveHint({ hint, compact = false }: { hint: HintItem; compact?: boolean }) {
  return (
    <div className={compact ? 'rur-tip-card' : 'rur-next-hint'} data-tone={hint.tone ?? 'tip'} role="status">
      <div className="rur-next-hint-head">
        <Lightbulb size={15} aria-hidden />
        <strong>{hint.title}</strong>
      </div>
      <p>{hint.body}</p>
      {hint.actionLabel && hint.onAction && (
        <button type="button" className="rur-next-hint-cta" onClick={hint.onAction}>
          {hint.actionLabel} <ChevronRight size={15} aria-hidden />
        </button>
      )}
    </div>
  );
}

/** The goals of the current stage. */
export function Goals({ stats: s }: { stats: GameStats }) {
  const { water, continuity, acceptance } = stageOf(s).goals;
  return (
    <>
      <Bar label="Gewässergüte" value={s.globalWrrl} max={water} color="#72d7fa" />
      <Bar label="Durchgängigkeit" value={s.continuity} max={continuity} color="#8fc7c1" />
      <Bar label="Akzeptanz" value={s.citizenAcceptance} max={acceptance} />
    </>
  );
}

/** All stages with their outcome, and what is at stake in the current one. */
export function Stages({ stats: s }: { stats: GameStats }) {
  const now = stageIndex(s.year);
  const { reward } = BALANCE.stages[now];
  return (
    <>
      <ol className="rur-stages" aria-label="Etappen">
        {BALANCE.stages.map(({ year }, i) => {
          const [state, Icon] =
            i > now
              ? (['offen', null] as const)
              : i === now
                ? (['läuft', Flag] as const)
                : s.stages[i]
                  ? (['geschafft', Check] as const)
                  : (['verpasst', X] as const);
          return (
            <li key={year} data-state={state} aria-current={i === now ? 'step' : undefined}>
              <b>
                {Icon && <Icon aria-hidden />} {year}
              </b>
              <small>{state}</small>
            </li>
          );
        })}
      </ol>
      <p>
        {now === BALANCE.stages.length - 1
          ? 'Diese Ziele entscheiden Ende ' + BALANCE.stages[now].year + ' über den Sieg.'
          : `Belohnung: ${rewardLabel(reward)}. Verpasst du die Etappe, sinkt die Akzeptanz um ${BALANCE.stageMissed} Punkte.`}
      </p>
    </>
  );
}

interface QuestListProps {
  quests: Quest[];
  grid: TileData[][];
  stats: GameStats;
  nodes: ResearchNode[];
  openFactory: () => void;
  openResearch: () => void;
  /** Leads to a place for one of these measures. Null if there is none. */
  guide: (q: Quest, measures: BuildingType[]) => (() => void) | null;
}
export function QuestList({ quests, grid, stats, nodes, openFactory, openResearch, guide }: QuestListProps) {
  const unlocked = (id?: string | null) => !id || nodes.some((n) => n.id === id && n.unlocked);
  const done = quests.filter((q) => q.status === 'completed');
  const action = (q: Quest) => {
    if (q.task.type === 'factory') {
      const wild = q.task.modes.length === 1 && q.task.modes[0] === 'Renaturierung';
      return wild && !unlocked('schoeller_renat')
        ? (['Technologien ansehen', openResearch] as const)
        : (['Werk verwalten', openFactory] as const);
    }
    const measures = questMeasures(q, grid);
    const ready = measures.filter((b) => unlocked(b.researchRequired));
    if (measures.length && !ready.length) return ['Technologien ansehen', openResearch] as const;
    const go = guide(q, ready);
    return go && (['Bauplatz anzeigen', go] as const);
  };
  return (
    <>
      {openQuests(quests, stats.year).map((q) => {
        const { value, target } = questProgress(q, grid, stats);
        const link = action(q);
        return (
          <article key={q.id}>
            <strong>{q.title}</strong>
            <p>{q.description}</p>
            {q.task.type === 'value' ? (
              <p className="quest-progress">
                Jetzt {value} {q.task.key === 'co2Footprint' ? 't' : '%'}, Ziel {target}{' '}
                {q.task.key === 'co2Footprint' ? 't' : '%'}
              </p>
            ) : (
              target > 1 && (
                <p className="quest-progress">
                  {value} von {target}
                </p>
              )
            )}
            <small>{rewardLabel(q.reward)}</small>
            {link && (
              <button className="mission-link" onClick={link[1]}>
                {link[0] === 'Technologien ansehen' ? <FlaskConical /> : <MapPin />} {link[0]}
              </button>
            )}
          </article>
        );
      })}
      {done.length > 0 && (
        <details className="quests-done">
          <summary>
            <Check aria-hidden /> {done.length} von {quests.length} Missionen erfüllt
          </summary>
          <ul>
            {done.map((q) => (
              <li key={q.id}>{q.title}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** What a victory still needs for more stars. */
export function Stars({ quests, grid, stats: s }: { quests: Quest[]; grid: TileData[][]; stats: GameStats }) {
  const { two, three } = BALANCE.stars;
  const done = questsDone(quests);
  const count = starCount(grid, s, quests);
  const missed = s.stages.includes(false);
  const rows = [
    'Ziele Ende ' + BALANCE.stages[BALANCE.stages.length - 1].year + ' erreicht',
    missed
      ? 'Nicht mehr möglich, weil du eine Etappe verpasst hast'
      : `Alle Etappen geschafft und ${two.quests} Missionen (${Math.min(done, two.quests)} von ${two.quests})`,
    missed
      ? 'Nicht mehr möglich in dieser Partie'
      : `${starWater(s.difficulty)} % Gewässergüte und ${three.quests} Missionen (${Math.min(done, three.quests)} von ${three.quests})`,
  ];
  return (
    <ol className="rur-stars">
      {rows.map((text, i) => (
        <li key={i} data-reached={i < count || undefined}>
          <Star aria-hidden />
          <span>
            <strong>{i + 1 === 1 ? '1 Stern' : i + 1 + ' Sterne'}</strong>
            <small>{text}</small>
          </span>
          {i < count && <Check aria-label="Zurzeit erfüllt" />}
        </li>
      ))}
    </ol>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rur-line">
      <span>{label}</span>
      <b>{children}</b>
    </div>
  );
}

interface MetricProps {
  metric: Metric;
  stats: GameStats;
  grid: TileData[][];
  nodes: ResearchNode[];
  openCatalog: (filter: Filter) => void;
  openFactory: () => void;
}
/** Explains one value of the header: what it depends on, where it is heading and what helps. */
export function MetricPanel({ metric, stats: s, grid, nodes, openCatalog, openFactory }: MetricProps) {
  const { goals, year } = stageOf(s);
  const until = 'Ziel bis Ende ' + year;
  const river = grid.flat().filter((t) => t.terrain === 'Water');
  // Only these two look ahead; an event can still change the outcome.
  const turn = metric === 'budget' || metric === 'water' ? endTurn(grid, s, nodes) : null;
  const measures = (filter: Filter, label: string) => (
    <button className="rur-primary" onClick={() => openCatalog(filter)}>
      <Shovel /> {label}
    </button>
  );
  const factory = (
    <button className="rur-row" onClick={openFactory}>
      <Factory />
      <span>
        <strong>Schoellershammer</strong>
        <small>{s.paperFactoryMode}</small>
      </span>
      <ChevronRight />
    </button>
  );
  if (metric === 'budget')
    return (
      <>
        <p>So verändert sich dein Budget am Ende des Quartals:</p>
        <Line label="Grundeinnahmen">{signed(turn!.report.baseIncome)} €</Line>
        <Line label={'Schoellershammer (' + s.paperFactoryMode + ')'}>
          {signed(turn!.report.mode.roundIncome)} €
        </Line>
        <Line label="Maßnahmen">{signed(turn!.report.measures)} €</Line>
        {!!turn!.report.nature && <Line label="Umweltförderung">+{turn!.report.nature} €</Line>}
        {!!turn!.report.drinking && <Line label="Trinkwasser aus Obermaubach">+{turn!.report.drinking} €</Line>}
        {!!turn!.report.development && <Line label="Regionalentwicklung">+{turn!.report.development} €</Line>}
        {turn!.report.upkeep > 0 && <Line label="Betriebskosten">−{turn!.report.upkeep} €</Line>}
        {!!turn!.report.subsidy && <Line label="Zuschuss für Reinigung">+{turn!.report.subsidy} €</Line>}
        {!!turn!.report.service && <Line label="Automatische Wartung">−{turn!.report.service} €</Line>}
        {turn!.report.order?.won && <Line label={turn!.report.order.contract.name}>+{turn!.report.order.budget} €</Line>}
        {turn!.report.protest > 0 && <Line label="Protestgebühr">−{turn!.report.protest} €</Line>}
        {turn!.report.irrigationCost > 0 && (
          <Line label="Bewässerung (Dürre)">−{turn!.report.irrigationCost} €</Line>
        )}
        {turn!.report.losses.repairs > 0 && <Line label="Reparaturen">−{turn!.report.losses.repairs} €</Line>}
        {turn!.report.losses.production > 0 && <Line label="Flutausfälle">−{turn!.report.losses.production} €</Line>}
        {turn!.report.losses.shortage > 0 && <Line label="Ausfälle bei Niedrigwasser">−{turn!.report.losses.shortage} €</Line>}
        <Line label="Zusammen">{signed(turn!.report.net)} €</Line>
        <p className="hint">Jede Art von Maßnahme bringt nur einmal Einnahmen.</p>
        {factory}
        {measures('goal:income', 'Maßnahmen mit Einnahmen')}
      </>
    );
  if (metric === 'water') {
    const next = waterScore(turn!.grid);
    return (
      <>
        <Bar label={until} value={s.globalWrrl} max={goals.water} color="#72d7fa" />
        <p>
          Durchschnitt aller Flussfelder. Felder ohne Maßnahme verlieren jedes Quartal an Güte, umso
          schneller, je höher das Klimarisiko ist.
        </p>
        <Line label="Nächstes Quartal ohne neue Maßnahme">
          {s.globalWrrl} % → {next} %
        </Line>
        <Line label="Flussfelder mit Maßnahme">
          {river.filter((t) => t.buildingId && t.buildingId !== 'dam').length} von {river.length}
        </Line>
        {s.paperFactoryMode === 'Vollbetrieb' && (
          <p className="hint">Der Vollbetrieb der Papierfabrik belastet den Fluss bei Düren.</p>
        )}
        {factory}
        {measures('goal:water', 'Maßnahmen für die Güte')}
      </>
    );
  }
  if (metric === 'continuity') {
    const missing = Math.ceil((goals.continuity - s.continuity) / BALANCE.continuityPerMeasure);
    return (
      <>
        <Bar label={until} value={s.continuity} max={goals.continuity} color="#8fc7c1" />
        <p>
          Wie frei Fische durch die Rur wandern können. Jeder Fischpass, jede Sohlgleite und jeder Altarm
          bringt {BALANCE.continuityPerMeasure} Punkte.
        </p>
        <Line label="Bis zum Ziel">{missing > 0 ? 'Noch ' + missing : 'Erreicht'}</Line>
        {measures('goal:continuity', 'Maßnahmen für Fische')}
      </>
    );
  }
  if (metric === 'acceptance')
    return (
      <>
        <Bar label={until} value={s.citizenAcceptance} max={goals.acceptance} />
        <p>
          Wie sehr die Menschen im Rurtal deine Arbeit mittragen. Infozentrum, Tourismus und
          Eisvogel-Nisthilfen erhöhen sie, Ereignisse und die Stilllegung der Papierfabrik können sie senken.
        </p>
        <p className="hint">Ab 2027 kosten Proteste 2 € je Quartal, wenn die Akzeptanz unter 40 % liegt.</p>
        {factory}
        {measures('goal:acceptance', 'Maßnahmen für Akzeptanz')}
      </>
    );
  return (
    <>
      <Bar label="Biotopwert (FFH)" value={s.globalFfh} />
      <p>
        Durchschnittlicher Biotopwert aller Felder. Er gehört nicht zu den Siegzielen, bringt aber
        Naturpunkte.
      </p>
      <Line label="Naturpunkte">{s.naturePoints}</Line>
      {measures('ecology', 'Maßnahmen für die Natur')}
    </>
  );
}

function Sparkline({
  label,
  values,
  unit,
  color,
}: {
  label: string;
  values: number[];
  unit: string;
  color: string;
}) {
  const current = values[values.length - 1] ?? 0;
  const first = values[0] ?? current;
  const delta = current - first;
  const hasTrend = values.length >= 2;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const w = 88;
  const h = 28;
  const pad = 3;
  const pts = hasTrend
    ? values.map((v, i) => {
        const x = pad + (i / (values.length - 1)) * (w - pad * 2);
        const y = h - pad - ((v - min) / span) * (h - pad * 2);
        return [x, y] as const;
      })
    : [
        [pad, h / 2],
        [w - pad, h / 2],
      ];
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${pad},${h - pad} ${line} ${w - pad},${h - pad}`;
  const [lx, ly] = pts[pts.length - 1];
  const deltaText = hasTrend
    ? `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta)}${unit}`
    : 'Start';
  return (
    <div
      className="rur-spark"
      role="img"
      aria-label={`${label}: ${current}${unit}${hasTrend ? `, Veränderung ${deltaText}` : ''}`}
      style={{ '--spark': color } as React.CSSProperties}
    >
      <div className="rur-spark-head">
        <span>{label}</span>
        <b>
          {current}
          {unit}
        </b>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
        <polygon points={area} fill={color} fillOpacity="0.16" />
        <polyline
          points={line}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={lx} cy={ly} r="2.6" fill={color} />
      </svg>
      <small data-dir={delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}>{deltaText}</small>
    </div>
  );
}

/** What a drought costs in this quarter. */
const dryCost = (grid: TileData[][], stats: GameStats) =>
  irrigationSurcharge(grid, stats) + riverLosses(grid, stats, riverFlow(grid, stats)).shortage +
    Number((stats.damLevel ?? 1) > 1 && !!stats.damAction);

export function DamPanel({ stats, grid, onOperate }: {
  stats: GameStats;
  grid: TileData[][];
  onOperate: (action: DamAction) => void;
}) {
  const release = damRelease(stats.damLevel);
  const hold = damHold(stats.damLevel);
  const dry = !!stats.droughtRounds;
  const action = dry ? 'release' : 'reserve';
  const after = operateDam(stats, action);
  const level = stats.waterLevel ?? 100;
  const space = 100 - stats.reservoir;
  const held = riverFlow(grid, stats).Mittellauf.dam;
  const protectedLake = stats.reservoir >= 50;
  return (
    <>
      <div className="dam-levels">
        <Bar label="Stausee" value={stats.reservoir} color="#278da7" />
        <Bar label="Rur-Pegel" value={level} color="#459882" />
      </div>
      {stats.damAction ? (
        <p role="status">
          {stats.damAction === 'release' ? 'Wasser abgegeben, der Pegel ist für dieses Quartal gestützt.' : 'Hochwasserraum geschaffen.'}
          {' '}Neue Entscheidung im nächsten Quartal.
        </p>
      ) : (
        <button className="rur-row dam-action" disabled={after === stats} onClick={() => onOperate(action)}>
          {dry ? <Droplets /> : <ArrowDownToLine />}
          <span>
            <strong>{dry ? 'Wasser abgeben' : 'Hochwasserraum schaffen'}</strong>
            <small>
              {after === stats
                ? dry
                  ? `Mindestens ${release} % Füllstand nötig`
                  : stats.surge ? 'Während der Flutwelle bleibt die Mauer geschlossen' : 'Bereits genug Platz für eine Flutwelle'
                : dry
                  ? `See auf ${after.reservoir} % · Pegel +${(after.waterLevel ?? 100) - level} · spart ${dryCost(grid, stats) - dryCost(grid, after)} €`
                  : `See auf ${after.reservoir} % absenken · nach Zufluss ${nextStorage(after)} % · bei Dürre weniger Reserve`}
            </small>
            {protectedLake && after.reservoir < 50 && <small>Der Dürreschutz des Sees entfällt.</small>}
            {(stats.damLevel ?? 1) > 1 && <small>Schleusengebühr 1 €{dry ? ' bereits eingerechnet' : ''}</small>}
          </span>
          {after !== stats && <ChevronRight />}
        </button>
      )}
      <Line label="Freier Speicher">{space} %</Line>
      <Line label="Prognose zum Quartalsende">{nextStorage(stats, held)} %</Line>
      {held > 0 && <p role="status">Die Mauer hält gerade {held} Punkte der Flutwelle zurück.</p>}
      <p>Freier Platz nimmt jeder Flutwelle unterhalb der Mauer bis zu {hold} Punkte. Eine Abgabe bei Dürre braucht {release}.</p>
      <p>{protectedLake ? 'Seefelder vor zusätzlichem Dürreschaden geschützt.' : 'Dürreschutz der Seefelder inaktiv.'}
        {' '}Der Schutz gilt ab 50 % Füllstand.</p>
      <p className="hint">Eine Entscheidung je Quartal. Abgaben stützen Mittel- und Unterlauf nur im laufenden Quartal. Ohne Dürre fließen 10 Speicherpunkte nach.</p>
    </>
  );
}

export function RiverPanel({ stats, grid, nodes, river, openDam }: {
  stats: GameStats;
  grid: TileData[][];
  nodes: ResearchNode[];
  river: River;
  openDam: () => void;
}) {
  const outlook = forecast(grid, stats, nodes);
  const pct = (n: number) => n.toLocaleString('de-DE') + ' %';
  return (
    <>
      {outlook && (
        <>
          <h3>Prognose · {seasonYear(outlook)}</h3>
          <div className="river-outlook">
            <span>Starkregen<b>{pct(outlook.rain)}</b></span>
            <span>Hochwasser<b>{pct(outlook.flood)}</b></span>
            <span>Neue Dürre<b>{pct(outlook.heat)}</b></span>
          </div>
          {outlook.dry && <p>Die laufende Dürre hält an.</p>}
        </>
      )}
      <button className="rur-row" onClick={openDam}>
        <Waves />
        <span>
          <strong>Staumauer Obermaubach</strong>
          <small>{stats.reservoir} % gefüllt · nach Zufluss {100 - nextStorage(stats, river.Mittellauf.dam)} % frei</small>
        </span>
        <ChevronRight />
      </button>
      <h3>Flussprofil · {seasonYear(stats)}</h3>
      <table className="river-profile">
        <thead><tr><th>Abschnitt</th><th>Wasser</th><th>Tempo</th><th>Speicher</th></tr></thead>
        <tbody>
          {reaches.map(r => {
            const f = river[r];
            return (
              <tr key={r}>
                <th scope="row">{r}</th>
                <td>{f.volume} %</td><td>{f.speed} %</td>
                <td>{f.stored + f.captured - f.discharge - f.evaporation} / {f.capacity}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="hint">100 % entspricht dem normalen Abfluss bzw. der Strömung im Mittellauf.
        Speicher zeigt den Stand zum Quartalsende in Punkten.</p>
      {reaches.map(r => {
        const f = river[r];
        const effects = [
          f.demand && 'Entnahme −' + f.demand,
          f.dam && 'Obermaubach −' + f.dam,
          f.captured && 'Rückhalt −' + f.captured,
          f.discharge && 'Abgabe +' + f.discharge,
          f.evaporation && 'Verdunstung −' + f.evaporation,
          f.polder && 'Polder frei: ' + f.polder,
          f.regenbecken && 'Becken frei: ' + f.regenbecken,
        ].filter(Boolean);
        return effects.length ? <p key={r}><b>{r}:</b> {effects.join(' · ')}</p> : null;
      })}
    </>
  );
}

export function StatsPanel({ stats: s, openFactory, openDam, openRiver }: {
  stats: GameStats;
  openRiver: () => void;
  openFactory: () => void;
  openDam: () => void;
}) {
  const hist = s.history ?? [];
  const series = (key: 'water' | 'ffh' | 'budget', now: number) => {
    const base = hist.map((p) => p[key]);
    return base.length === 0 || base[base.length - 1] !== now ? [...base, now] : base;
  };
  const waterSeries = series('water', s.globalWrrl);
  const ffhSeries = series('ffh', s.globalFfh);
  const budgetSeries = series('budget', s.budget);
  return (
    <>
      <h3>{stageTitle(s)}</h3>
      <Goals stats={s} />
      <button className="rur-row" onClick={openRiver}>
        <Droplets />
        <span><strong>Fluss und Wetter</strong><small>Vorhersage, Abfluss und Rückhalt</small></span>
        <ChevronRight />
      </button>
      <h3>Verlauf</h3>
      <div className="rur-sparks">
        <Sparkline label="Wasser" values={waterSeries} unit=" %" color="#1d7ca6" />
        <Sparkline label="FFH" values={ffhSeries} unit=" %" color="#2a8254" />
        <Sparkline label="Budget" values={budgetSeries} unit=" €" color="#b87b1a" />
      </div>
      {hist.length === 0 && (
        <p className="rur-spark-hint">Die Kurven füllen sich nach jedem abgeschlossenen Quartal.</p>
      )}
      <h3>Umwelt und Klima</h3>
      <Bar label="Biodiversität (FFH)" value={s.globalFfh} />
      <Bar label="Klimarisiko" value={s.climateRisk} color="#ff9d87" />
      <Bar label="Erneuerbare Energien" value={s.renewableEnergy} />
      <Bar label="Biotopsicherheit" value={s.biosecurity} />
      <p>
        {s.co2Footprint} t CO₂ · {s.naturePoints} Naturpunkte
      </p>
      <button className="rur-row" onClick={openDam}>
        <Waves />
        <span>
          <strong>Staumauer Obermaubach</strong>
          <small>Stausee {s.reservoir} % · Rur-Pegel {s.waterLevel ?? 100} %</small>
        </span>
        <ChevronRight />
      </button>
      <button className="rur-row" onClick={openFactory}>
        <Factory />
        <span>
          <strong>Schoellershammer</strong>
          <small>{s.paperFactoryMode} · Betrieb ändern</small>
        </span>
        <ChevronRight />
      </button>
    </>
  );
}

const quarters = (n: number, dative = false) => n + ' Quartal' + (n === 1 ? '' : dative ? 'en' : 'e');

export function FactoryPanel({
  stats: s,
  grid,
  nodes,
  onMode,
}: {
  stats: GameStats;
  grid: TileData[][];
  nodes: ResearchNode[];
  onMode: (m: Mode) => void;
}) {
  const zone = factoryDownstream(grid, s.paperFactoryMode);
  const salmonHint: Record<Mode, string> = {
    Vollbetrieb: 'Lachs blockiert',
    Umrüstung: 'Lachs möglich',
    Stilllegung: 'Lachs möglich',
    Renaturierung: 'Lachs +25 %',
  };
  return (
    <>
      <p>
        Die Papierfabrik bringt Geld, belastet im Vollbetrieb aber jedes Quartal den Fluss bei Düren. Du
        entscheidest, wie sie arbeitet.
      </p>
      <div className="factory-zone" data-trend={zone.trend}>
        <Bar label="Abschnitt bei Düren (Güte)" value={Math.max(0, Math.min(100, zone.score))} color="#72d7fa" />
        <p className="hint">
          Tendenz: <strong>{zone.trend}</strong>
          {zone.qualityPtsPerTurn !== 0 &&
            ` (${zone.qualityPtsPerTurn > 0 ? '+' : '−'}${Math.abs(zone.qualityPtsPerTurn)} Gütepkt. je Quartal)`}
          {' · '}Ø Klasse {zone.avgQuality.toFixed(1).replace('.', ',')} ({zone.tiles.length} Flussfelder)
        </p>
      </div>
      {s.factoryCooldown > 0 && (
        <p className="hint">Der nächste Wechsel ist in {quarters(s.factoryCooldown, true)} möglich.</p>
      )}
      {(Object.keys(FACTORY_MODES) as Mode[]).map((mode) => {
        const m = FACTORY_MODES[mode];
        const current = mode === s.paperFactoryMode;
        const locked =
          mode === 'Renaturierung' && !nodes.some((n) => n.id === 'schoeller_renat' && n.unlocked);
        const missing = m.switchCost - s.budget;
        return (
          <button
            key={mode}
            className="rur-row mode"
            aria-pressed={current}
            disabled={current || locked || s.factoryCooldown > 0 || missing > 0}
            onClick={() => onMode(mode)}
          >
            <span>
              <strong>{mode}</strong>
              <small>{m.description}</small>
              <small className="synergy">
                {salmonHint[mode]}
                {m.researchPerRound > 0 && ` · +${m.researchPerRound} Forschung/Quartal`}
              </small>
              {current ? (
                <small className="state">Läuft gerade</small>
              ) : locked ? (
                <small className="state">Benötigt Fabrik-Transformationskonzept</small>
              ) : missing > 0 ? (
                <small className="state">{missing} € fehlen</small>
              ) : (
                m.cooldownRounds > 0 && (
                  <small className="state">Danach {quarters(m.cooldownRounds)} kein Wechsel</small>
                )
              )}
            </span>
            {current ? <Check /> : locked ? <LockKeyhole /> : <ChevronRight />}
          </button>
        );
      })}
    </>
  );
}

const stages = ['Jetzt möglich', 'Als Nächstes', 'Noch gesperrt', 'Erforscht'];

type ResearchFilter = 'all' | 'ready' | 'locked' | 'done';

export function ResearchPanel({
  stats: s,
  nodes,
  card,
  onUnlock,
}: {
  stats: GameStats;
  nodes: ResearchNode[];
  card: ActionCard;
  onUnlock: (id: string) => void;
}) {
  const [filter, setFilter] = useState<ResearchFilter>('all');
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [pulseId, setPulseId] = useState<string | null>(null);

  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const openReqs = (n: ResearchNode) =>
    nodes.filter((r) => n.requirements.includes(r.id) && !r.unlocked);
  const stageOf = (n: ResearchNode) =>
    n.unlocked ? 3 : openReqs(n).length ? 2 : s.researchPoints >= n.cost ? 0 : 1;

  // Transitive ancestor prerequisites and direct downstream unlocks for clear path reading.
  const ancestorsOf = useMemo(() => {
    const cache = new Map<string, Set<string>>();
    const walk = (id: string): Set<string> => {
      if (cache.has(id)) return cache.get(id)!;
      const set = new Set<string>();
      const node = byId.get(id);
      if (node) {
        for (const reqId of node.requirements) {
          set.add(reqId);
          for (const anc of walk(reqId)) set.add(anc);
        }
      }
      cache.set(id, set);
      return set;
    };
    for (const n of nodes) walk(n.id);
    return cache;
  }, [byId, nodes]);

  const directUnlocksOf = useMemo(() => {
    const map = new Map<string, ResearchNode[]>();
    for (const n of nodes) {
      for (const reqId of n.requirements) {
        const list = map.get(reqId) ?? [];
        list.push(n);
        map.set(reqId, list);
      }
    }
    return map;
  }, [nodes]);

  const activeId = pulseId ?? focusedId;
  const activeAncestors = activeId ? ancestorsOf.get(activeId) : undefined;
  const activeUnlocks = activeId
    ? new Set((directUnlocksOf.get(activeId) ?? []).map((n) => n.id))
    : undefined;

  useEffect(() => {
    if (!pulseId) return;
    const timer = window.setTimeout(() => setPulseId(null), 1500);
    return () => window.clearTimeout(timer);
  }, [pulseId]);

  const jumpToTech = (id: string) => {
    setFilter('all');
    setFocusedId(id);
    setPulseId(id);
    requestAnimationFrame(() => {
      document.getElementById(`tech-node-${id}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  };

  const relOf = (n: ResearchNode): string | undefined => {
    if (!activeId) return undefined;
    if (n.id === activeId) return 'self';
    if (activeAncestors?.has(n.id)) return n.unlocked ? 'prereq-met' : 'prereq';
    if (activeUnlocks?.has(n.id)) return 'unlocks';
    return 'dim';
  };

  const readyCount = nodes.filter((n) => stageOf(n) <= 1).length;
  const lockedCount = nodes.filter((n) => stageOf(n) === 2).length;
  const doneCount = nodes.filter((n) => stageOf(n) === 3).length;

  const filters: [ResearchFilter, string, number][] = [
    ['all', 'Alle', nodes.length],
    ['ready', 'Frei', readyCount],
    ['locked', 'Gesperrt', lockedCount],
    ['done', 'Erforscht', doneCount],
  ];

  const matchesFilter = (n: ResearchNode) => {
    const st = stageOf(n);
    if (filter === 'ready') return st === 0 || st === 1;
    if (filter === 'locked') return st === 2;
    if (filter === 'done') return st === 3;
    return true;
  };

  const visibleNodes = nodes.filter(matchesFilter);
  const used = card.usedInRound === s.round;

  return (
    <>
      <p>
        <strong>{s.researchPoints} Forschungspunkte</strong>
        {used
          ? ' · „Forschung“ ist ab dem nächsten Quartal wieder spielbar.'
          : ' · „Forschung“ bringt jetzt +' + researchReward(card) + '.'}
      </p>
      <div className="species-filters tech-filters" role="group" aria-label="Forschung filtern">
        {filters.map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
          >
            {label} <span>{count}</span>
          </button>
        ))}
      </div>
      {visibleNodes.length === 0 ? (
        <div className="species-empty" role="status">
          <p>Keine Technologie in dieser Ansicht.</p>
          <button type="button" onClick={() => setFilter('all')}>
            Alle anzeigen
          </button>
        </div>
      ) : (
        stages.map((title, i) => {
          const group = visibleNodes
            .filter((n) => stageOf(n) === i)
            .sort((a, b) => a.cost - b.cost);
          return (
            group.length > 0 && (
              <div key={title} className="stage" data-stage={i}>
                <h3>{title}</h3>
                {group.map((n) => {
                  const reqs = nodes.filter((r) => n.requirements.includes(r.id));
                  const unlocks = directUnlocksOf.get(n.id) ?? [];
                  const rel = relOf(n);
                  return (
                    <div
                      key={n.id}
                      id={`tech-node-${n.id}`}
                      className="tech-item"
                      data-rel={rel}
                      data-pulse={pulseId === n.id || undefined}
                      onPointerEnter={() => setFocusedId(n.id)}
                      onPointerLeave={() => setFocusedId((cur) => (cur === n.id ? null : cur))}
                      onFocus={() => setFocusedId(n.id)}
                      onBlur={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          setFocusedId((cur) => (cur === n.id ? null : cur));
                        }
                      }}
                    >
                      <button
                        className="rur-row technology"
                        disabled={i > 0}
                        onClick={() => onUnlock(n.id)}
                        aria-pressed={n.unlocked}
                      >
                        <span>
                          <strong>{n.name}</strong>
                          <small>{n.effect}</small>
                          {i === 0 && <small className="state">Jetzt erforschen</small>}
                          {i === 1 && (
                            <small className="state">
                              Noch {n.cost - s.researchPoints} Punkte
                            </small>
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
                      {(reqs.length > 0 || unlocks.length > 0) && (
                        <div className="tech-meta">
                          {reqs.length > 0 && (
                            <div className="tech-links" aria-label="Voraussetzungen">
                              {reqs.map((r) => (
                                <button
                                  key={r.id}
                                  type="button"
                                  className="tech-chip"
                                  data-met={r.unlocked || undefined}
                                  onClick={() => jumpToTech(r.id)}
                                  title={`Zu „${r.name}“ springen`}
                                >
                                  {r.unlocked ? <Check size={12} /> : <LockKeyhole size={12} />}
                                  <span>{r.name}</span>
                                </button>
                              ))}
                            </div>
                          )}
                          {unlocks.length > 0 && (
                            <div className="tech-links" aria-label="Schaltet frei">
                              {unlocks.map((u) => (
                                <button
                                  key={u.id}
                                  type="button"
                                  className="tech-chip"
                                  data-kind="unlock"
                                  onClick={() => jumpToTech(u.id)}
                                  title={`Abhängige Technologie „${u.name}“ zeigen`}
                                >
                                  <ArrowRight size={12} />
                                  <span>{u.name}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          );
        })
      )}
    </>
  );
}
