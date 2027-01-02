import React from 'react';
import { ArrowRight, CalendarClock, Droplets, Trees, X } from 'lucide-react';
import { Flood } from './Icons';

export interface TurnForecast {
  seasonLabel: string;
  net: number;
  waterDelta: number;
  acceptDelta: number;
  researchGain: number;
  serviceCost: number;
  floodedCount: number;
  stage: { year: number; met: boolean } | null;
  newlyCritical: number;
}

type LayerId = 'none' | 'wrrl' | 'ffh' | 'flood';

interface TurnPreviewProps {
  open: boolean;
  forecast: TurnForecast;
  overlay: LayerId;
  onToggle: () => void;
  onClose: () => void;
  onSelectOverlay: (next: LayerId) => void;
  onEndTurn: () => void;
}

const fmtSigned = (n: number, unit = '') => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}${unit}`;

const previewLayers: readonly [Exclude<LayerId, 'none'>, React.ComponentType<{ size?: number; 'aria-hidden'?: boolean }>, string][] = [
  ['wrrl', Droplets, 'Güte'],
  ['ffh', Trees, 'Biotop'],
  ['flood', Flood, 'Flut'],
];

export function TurnPreview({
  open,
  forecast,
  overlay,
  onToggle,
  onClose,
  onSelectOverlay,
  onEndTurn,
}: TurnPreviewProps) {
  return (
    <div className="rur-turn-group">
      {open && (
        <div className="rur-turn-preview" role="dialog" aria-label="Vorschau nächstes Quartal">
          <header>
            <strong>Nächstes Quartal · {forecast.seasonLabel}</strong>
            <button type="button" aria-label="Vorschau schließen" onClick={onClose}>
              <X size={15} />
            </button>
          </header>
          <div className="rur-preview-grid">
            <div data-sign={forecast.net > 0 ? 'pos' : forecast.net < 0 ? 'neg' : 'flat'}>
              <span>Budget</span>
              <b>{fmtSigned(forecast.net, ' €')}</b>
            </div>
            <div data-sign={forecast.waterDelta > 0 ? 'pos' : forecast.waterDelta < 0 ? 'neg' : 'flat'}>
              <span>Güte</span>
              <b>{fmtSigned(forecast.waterDelta, ' %')}</b>
            </div>
            <div data-sign={forecast.acceptDelta > 0 ? 'pos' : forecast.acceptDelta < 0 ? 'neg' : 'flat'}>
              <span>Akzeptanz</span>
              <b>{fmtSigned(forecast.acceptDelta, ' %')}</b>
            </div>
            <div data-sign={forecast.researchGain > 0 ? 'pos' : 'flat'}>
              <span>Forschung</span>
              <b>+{forecast.researchGain} FP</b>
            </div>
          </div>
          {(forecast.stage || forecast.floodedCount > 0 || forecast.serviceCost > 0 || forecast.newlyCritical > 0) && (
            <ul className="rur-preview-notes">
              {forecast.stage && (
                <li data-tone={forecast.stage.met ? 'ok' : 'warn'}>
                  Etappenabschluss {forecast.stage.year}:{' '}
                  {forecast.stage.met ? 'Ziel erreicht' : 'Ziel noch offen'}
                </li>
              )}
              {forecast.floodedCount > 0 && (
                <li data-tone="warn">
                  {forecast.floodedCount} {forecast.floodedCount === 1 ? 'Feld' : 'Felder'} von Hochwasser betroffen
                </li>
              )}
              {forecast.newlyCritical > 0 && (
                <li data-tone="warn">
                  {forecast.newlyCritical} {forecast.newlyCritical === 1 ? 'Anlage erreicht' : 'Anlagen erreichen'} ≥ 85 % Verschleiß
                </li>
              )}
              {forecast.serviceCost > 0 && (
                <li>Automatischer Service: −{forecast.serviceCost} €</li>
              )}
            </ul>
          )}
          <div className="rur-preview-layers" role="group" aria-label="Kartenebene prüfen">
            {previewLayers.map(([id, Icon, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={overlay === id}
                onClick={() => onSelectOverlay(overlay === id ? 'none' : id)}
              >
                <Icon size={14} aria-hidden />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <button type="button" className="rur-primary rur-preview-confirm" onClick={onEndTurn}>
            Jetzt beenden <ArrowRight size={15} aria-hidden />
          </button>
        </div>
      )}
      <button
        type="button"
        className="rur-preview-toggle"
        aria-expanded={open}
        aria-label="Vorschau nächstes Quartal"
        title="Vorschau nächstes Quartal (P)"
        onClick={onToggle}
      >
        <CalendarClock size={18} aria-hidden />
      </button>
      <button className="rur-primary next" title="Runde beenden (Shift+Enter)" onClick={onEndTurn}>
        Runde beenden
        <ArrowRight />
      </button>
    </div>
  );
}
