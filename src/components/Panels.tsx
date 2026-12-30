import type { ReactNode } from 'react';
import { Check, ChevronRight, Factory, FlaskConical, Hammer, LockKeyhole } from 'lucide-react';
import type { ActionCard, GameStats, ResearchNode, TileData } from '../types';
import { BALANCE, FACTORY_MODES } from '../gameData';
import { endTurn, researchReward, waterScore } from '../rules';
import type { Filter } from './BuildCatalog';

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

export function Goals({ stats: s }: { stats: GameStats }) {
  const { water, continuity, acceptance } = BALANCE.goals;
  return (
    <>
      <Bar label="Gewässergüte" value={s.globalWrrl} max={water} color="#72d7fa" />
      <Bar label="Durchgängigkeit" value={s.continuity} max={continuity} color="#8fc7c1" />
      <Bar label="Akzeptanz" value={s.citizenAcceptance} max={acceptance} />
    </>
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
  const { goals } = BALANCE;
  const river = grid.flat().filter((t) => t.terrain === 'Water');
  // Only these two look ahead; an event can still change the outcome.
  const turn = metric === 'budget' || metric === 'water' ? endTurn(grid, s, nodes) : null;
  const measures = (filter: Filter, label: string) => (
    <button className="rur-primary" onClick={() => openCatalog(filter)}>
      <Hammer /> {label}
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
        {turn!.report.protest > 0 && <Line label="Protestgebühr">−{turn!.report.protest} €</Line>}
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
        <Bar label="Ziel bis Ende 2040" value={s.globalWrrl} max={goals.water} color="#72d7fa" />
        <p>
          Durchschnitt aller Flussfelder. Felder ohne Maßnahme verlieren jedes Quartal an Güte, umso
          schneller, je höher das Klimarisiko ist.
        </p>
        <Line label="Nächstes Quartal ohne neue Maßnahme">
          {s.globalWrrl} % → {next} %
        </Line>
        <Line label="Flussfelder mit Maßnahme">
          {river.filter((t) => t.buildingId).length} von {river.length}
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
        <Bar label="Ziel bis Ende 2040" value={s.continuity} max={goals.continuity} color="#8fc7c1" />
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
        <Bar label="Ziel bis Ende 2040" value={s.citizenAcceptance} max={goals.acceptance} />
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

export function StatsPanel({ stats: s, openFactory }: { stats: GameStats; openFactory: () => void }) {
  return (
    <>
      <h3>Ziele bis Ende 2040</h3>
      <Goals stats={s} />
      <h3>Umwelt und Klima</h3>
      <Bar label="Biodiversität (FFH)" value={s.globalFfh} />
      <Bar label="Klimarisiko" value={s.climateRisk} color="#ff9d87" />
      <Bar label="Erneuerbare Energien" value={s.renewableEnergy} />
      <Bar label="Biotopsicherheit" value={s.biosecurity} />
      <p>
        {s.co2Footprint} t CO₂ · {s.naturePoints} Naturpunkte
      </p>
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
  nodes,
  onMode,
}: {
  stats: GameStats;
  nodes: ResearchNode[];
  onMode: (m: Mode) => void;
}) {
  return (
    <>
      <p>
        Die Papierfabrik bringt Geld, belastet im Vollbetrieb aber jedes Quartal den Fluss bei Düren. Du
        entscheidest, wie sie arbeitet.
      </p>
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
  const open = (n: ResearchNode) => nodes.filter((r) => n.requirements.includes(r.id) && !r.unlocked);
  const stage = (n: ResearchNode) =>
    n.unlocked ? 3 : open(n).length ? 2 : s.researchPoints >= n.cost ? 0 : 1;
  const used = card.usedInRound === s.round;
  return (
    <>
      <p>
        <strong>{s.researchPoints} Forschungspunkte</strong>
        {used
          ? ' · „Forschung“ ist ab dem nächsten Quartal wieder spielbar.'
          : ' · „Forschung“ bringt jetzt +' + researchReward(card) + '.'}
      </p>
      {stages.map((title, i) => {
        const group = nodes.filter((n) => stage(n) === i).sort((a, b) => a.cost - b.cost);
        return (
          group.length > 0 && (
            <div key={title} className="stage" data-stage={i}>
              <h3>{title}</h3>
              {group.map((n) => (
                <button
                  className="rur-row technology"
                  key={n.id}
                  disabled={i > 0}
                  onClick={() => onUnlock(n.id)}
                  aria-pressed={n.unlocked}
                >
                  <span>
                    <strong>{n.name}</strong>
                    <small>{n.effect}</small>
                    {i === 0 && <small className="state">Jetzt erforschen</small>}
                    {i === 1 && <small className="state">Noch {n.cost - s.researchPoints} Punkte</small>}
                    {i === 2 && (
                      <span className="requirements">
                        {nodes
                          .filter((r) => n.requirements.includes(r.id))
                          .map((r) => (
                            <small key={r.id}>
                              {r.unlocked ? <Check /> : <LockKeyhole />} {r.name}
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
              ))}
            </div>
          )
        );
      })}
    </>
  );
}
