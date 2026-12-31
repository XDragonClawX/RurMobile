import { createLucideIcon } from 'lucide-react';

/** The sign of the game: one field of the map with the Rur winding through it. */
export const RiverTile = createLucideIcon('river-tile', [
  ['path', { d: 'M12 2l8.7 5v10L12 22l-8.7-5V7z', key: 'tile' }],
  [
    'path',
    {
      d: 'M13 2.8c.4 3.9-6 4.6-5.3 8.4.7 3.6 5.6 3.6 3.3 9.6l1 .7 5.7-3.2c1.6-5.5-5-5.8-5.4-8.2-.4-2.3 4-3 3.8-5.7z',
      fill: 'currentColor',
      stroke: 'none',
      key: 'river',
    },
  ],
]);

/** Rising water. */
export const Flood = createLucideIcon('flood', [
  ['path', { d: 'M12 11V2.5', key: 'shaft' }],
  ['path', { d: 'm8.5 6 3.5-3.5L15.5 6', key: 'head' }],
  [
    'path',
    {
      d: 'M2 15c.6.5 1.2 1 2.5 1C7 16 7 14 9.5 14c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1',
      key: 'upper',
    },
  ],
  [
    'path',
    {
      d: 'M2 20c.6.5 1.2 1 2.5 1C7 21 7 19 9.5 19c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1',
      key: 'lower',
    },
  ],
]);

/** A fish on its way up a ramp of stones: how far the river can be passed. */
export const FishRamp = createLucideIcon('fish-ramp', [
  ['path', { d: 'M17 7.5c-2.5-4-7.5-4-10.5-.5L2 3.5v8L6.5 8c3 3.5 8 3.5 10.5-.5z', key: 'fish' }],
  ['path', { d: 'M2 21h6.5v-3H15v-3h7', key: 'ramp' }],
]);

/** A map that leans back. */
export const Tilt = createLucideIcon('tilt', [
  ['path', { d: 'M7 13h10l4 8H3z', key: 'map' }],
  ['path', { d: 'M5 9a7.5 7.5 0 0 1 14 0', key: 'turn' }],
  ['path', { d: 'M20 4.5V9h-4.5', key: 'head' }],
]);
