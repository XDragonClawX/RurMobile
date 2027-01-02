import React, { useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import type { GameStats, ResearchNode, Species, TileData } from '../types';
import { beaverFloodStats } from '../rules';
import { reach } from '../rurtal';
import type { Filter } from './BuildCatalog';
import { Bar } from './Panels';
import { SalmonCascade } from './SalmonCascade';

type SpeciesFilter = 'all' | 'endangered' | 'recovered';
type SpeciesStatus = 'recovered' | 'endangered' | 'recovering';

const statusOf = (sp: Species): SpeciesStatus =>
  !sp.locked && sp.pct >= 100
    ? 'recovered'
    : sp.locked || sp.pct < 50
      ? 'endangered'
      : 'recovering';

interface SpeciesMonitoringProps {
  species: Species[];
  grid: TileData[][];
  stats: GameStats;
  nodes: ResearchNode[];
  onOpenCatalog: (filter: Filter) => void;
  onOpenResearch: () => void;
  onOpenFactory: () => void;
}

export function SpeciesMonitoring({
  species,
  grid,
  stats,
  nodes,
  onOpenCatalog,
  onOpenResearch,
  onOpenFactory,
}: SpeciesMonitoringProps) {
  const [speciesFilter, setSpeciesFilter] = useState<SpeciesFilter>('all');

  const endangeredCount = species.filter((sp) => statusOf(sp) === 'endangered').length;
  const recoveredCount = species.filter((sp) => statusOf(sp) === 'recovered').length;
  const visibleSpecies = species.filter((sp) =>
    speciesFilter === 'all' ? true : statusOf(sp) === speciesFilter,
  );
  const filters: [SpeciesFilter, string, number][] = [
    ['all', 'Alle', species.length],
    ['endangered', 'Gefährdet', endangeredCount],
    ['recovered', 'Erholt', recoveredCount],
  ];

  const cells = React.useMemo(() => grid.flat(), [grid]);
  const countId = (id: string) => cells.filter((c) => c.buildingId === id).length;
  const upperAvg = React.useMemo(() => {
    const upper = cells.filter((c) => reach(c.y) === 'Oberlauf' && c.terrain === 'Water');
    return upper.reduce((sum, c) => sum + c.wrrl_quality, 0) / (upper.length || 1);
  }, [cells]);
  const forestCount = cells.filter((c) => c.terrain === 'Auwald').length;
  const salmonResearch = nodes.some((n) => n.id === 'lachs_nrw' && n.unlocked);
  const beaverResearch = nodes.some((n) => n.id === 'biber_management' && n.unlocked);
  const zuchtBuilt = countId('lachs_zucht') > 0;
  const factoryClean = stats.paperFactoryMode !== 'Vollbetrieb';

  return (
    <>
      <h3>Artenmonitoring</h3>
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
          let factors: [string, boolean][] = [];
          let cta: [string, () => void] | null = null;
          let note: string | null = null;
          if (sp.name.includes('Bachforelle')) {
            factors = [
              ['Oberlauf-Güte < 2,5', upperAvg < 2.5],
              [`Kieslaichbetten (${countId('kiesbett')})`, countId('kiesbett') > 0],
            ];
            cta = ['Kieslaichbett anlegen', () => onOpenCatalog('ecology')];
          } else if (sp.name.includes('Biber')) {
            const flood = beaverFloodStats(grid);
            factors = [
              [`Auwald (${forestCount}/5)`, forestCount >= 5],
              [`Biber-Station (${countId('biber_station')})`, countId('biber_station') > 0],
              ['Forschung Biber-Management', beaverResearch],
            ];
            if (flood.dams > 0) {
              note = `Rückstau-Schutz: ${flood.protectedTiles} Felder lokal entlastet (Ø ${flood.avgImpound} %)`;
            }
            cta = beaverResearch
              ? ['Biber-Schutz bauen', () => onOpenCatalog('fauna')]
              : ['Technologien ansehen', onOpenResearch];
          } else if (sp.name.includes('Feuerfalter')) {
            factors = [
              [`Insektenhotels (${countId('insektenhotel')})`, countId('insektenhotel') > 0],
              [`Extensive Weiden (${countId('extensive_weide')})`, countId('extensive_weide') > 0],
            ];
            cta = ['Blühflächen planen', () => onOpenCatalog('fauna')];
          } else if (sp.name.includes('Eisvogel')) {
            factors = [
              [`Nisthilfen (${countId('eisvogel_nist')})`, countId('eisvogel_nist') > 0],
              [`Ufer-Entfesselung (${countId('ufer_entfesselung')})`, countId('ufer_entfesselung') > 0],
            ];
            cta = ['Nisthilfe bauen', () => onOpenCatalog('fauna')];
          } else if (sp.name.includes('Lachs')) {
            factors = [
              [`Durchgängigkeit (${stats.continuity}/60 %)`, stats.continuity >= 60],
              ['Forschung Lachsprogramm', salmonResearch],
              ['Lachs-Zuchtstation', zuchtBuilt],
              ['Fabrik nicht im Vollbetrieb', factoryClean],
            ];
            if (!sp.locked) {
              note = 'Wanderung aktiv: Lachse ziehen flussaufwärts über deine Fischpässe.';
            }
            cta = !factoryClean
              ? ['Fabrik umstellen', onOpenFactory]
              : !salmonResearch
                ? ['Technologien ansehen', onOpenResearch]
                : stats.continuity < 60
                  ? ['Fischpass bauen', () => onOpenCatalog('goal:continuity')]
                  : !zuchtBuilt
                    ? ['Zuchtstation bauen', () => onOpenCatalog('fauna')]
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
                  continuity={stats.continuity}
                  variant="compact"
                  caption={
                    sp.locked
                      ? `Durchgängigkeit: ${stats.continuity} % / 60 %`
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
}
