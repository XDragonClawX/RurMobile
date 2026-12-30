import { Phone } from 'lucide-react';
import { NARRATOR } from '../story';

/** Something the predecessor says on the phone. */
export const Marlene = ({ text }: { text: string }) => (
  <figure className="marlene">
    <figcaption>
      <Phone style={{ width: 14, height: 14 }} aria-hidden />
      {NARRATOR}
    </figcaption>
    <blockquote>{text}</blockquote>
  </figure>
);
