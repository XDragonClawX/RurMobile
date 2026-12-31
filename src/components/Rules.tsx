import { ChevronDown } from 'lucide-react';
import { TUTORIAL_STEPS } from '../gameData';

/** The rules by topic. Only the aim of the game is open at first. */
export function Rules() {
  return (
    <div className="rules">
      {TUTORIAL_STEPS.map((step, i) => (
        <details key={step.title} open={!i}>
          <summary>
            {step.title}
            <ChevronDown aria-hidden />
          </summary>
          <p>{step.text}</p>
        </details>
      ))}
    </div>
  );
}
