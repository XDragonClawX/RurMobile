import { Check } from 'lucide-react';
import { designKeys, designs, type Design } from '../design';
import { RiverTile } from './Icons';

export function Brand() {
  return (
    <>
      <span>
        <RiverTile />
      </span>
      <b>RurNova</b>
    </>
  );
}

export function DesignOptions({ design, onChoose }: { design: Design; onChoose: (d: Design) => void }) {
  return designKeys.map((key) => {
    const { title, panel, grass, broadleaf, deep } = designs[key];
    return (
      <button key={key} aria-pressed={design === key} onClick={() => onChoose(key)}>
        <span className="design-swatch">
          {[panel, grass[0], broadleaf[0], deep].map((c) => (
            <i key={c} style={{ background: c }} />
          ))}
        </span>
        {title}
        {key === design && <Check />}
      </button>
    );
  });
}
