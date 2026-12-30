import { BookOpen, Check, Compass, Flower2, Sunrise, Waves } from 'lucide-react';
import { designKeys, designs, type Design } from '../design';

const logos = { morgen: Sunrise, chronik: BookOpen, atlas: Compass, premium: Compass, bluete: Flower2 };

export function Brand({ design }: { design: Design }) {
  const Logo = logos[design];
  return (
    <>
      <span>
        <Logo strokeWidth={2.4} />
        <Waves />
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
