/** Everything that changes with the quarter: names, light, fields, water and weather. Index = stats.season. */
export const SEASONS = [
  {
    name: 'Frühling',
    motto: 'Obstbäume und Raps blühen',
    color: '#df5f8c',
    /** Sunlight: colour, strength and height above the horizon, relative to the design. */
    sun: '#fff4d2',
    power: 1.04,
    height: 1,
    mist: '#dcebcf',
    /** Pairs of furrow colours: rape, young grain, bare soil. */
    crops: [
      ['#f4d636', '#e2c02a'],
      ['#8cc04c', '#79ab44'],
      ['#a77d4b', '#8f683c'],
      ['#9acb55', '#86b84b'],
    ],
    water: '#ffffff',
    map: { grass: '#a5cf58', forest: '#6da64a', field: '#e8cf4a' },
    weather: { shape: 0, count: 90, size: 0.085, fall: 0.32, drift: 0.42, sway: 0.35, colors: ['#ffd3e0', '#fff1f4', '#f9b2c8'] },
  },
  {
    name: 'Sommer',
    motto: 'Das Korn steht reif auf den Feldern',
    color: '#d99000',
    sun: '#ffdf9a',
    power: 1.12,
    height: 1.2,
    mist: '#ecebc6',
    crops: [
      ['#f3bf3f', '#dfa52f'],
      ['#ebb337', '#d0952a'],
      ['#6f9d38', '#5f8b30'],
      ['#f6cb52', '#e3ae38'],
    ],
    water: '#eefff6',
    map: { grass: '#86b044', forest: '#3f7f38', field: '#efb53a' },
    weather: { shape: 1, count: 46, size: 0.07, fall: -0.05, drift: 0.12, sway: 0.7, colors: ['#fff3b0', '#ffe27a', '#ffffff'] },
  },
  {
    name: 'Herbst',
    motto: 'Die Wälder an der Rur färben sich bunt',
    color: '#cc5a1a',
    sun: '#ffc68c',
    power: 1.06,
    height: 0.74,
    mist: '#ecd9b8',
    crops: [
      ['#8d5f38', '#734a2b'],
      ['#a06c3d', '#83552f'],
      ['#7c943c', '#8b7437'],
      ['#96653a', '#7b502d'],
    ],
    water: '#e4eadb',
    map: { grass: '#c3ad47', forest: '#cf6b2a', field: '#8f623a' },
    weather: { shape: 2, count: 80, size: 0.15, fall: 0.5, drift: 0.62, sway: 0.5, colors: ['#e2762a', '#c8462a', '#f0b437', '#a86a2c'] },
  },
  {
    name: 'Winter',
    motto: 'Schnee liegt über dem Rurtal',
    color: '#2f86c0',
    sun: '#e4eeff',
    power: 0.94,
    height: 0.78,
    mist: '#d9e6f1',
    crops: [
      ['#eaf1f7', '#bccbd9'],
      ['#e6eef5', '#b7a994'],
      ['#eef4f8', '#c4d2de'],
    ],
    water: '#d3e6f6',
    map: { grass: '#e4edf4', forest: '#7f9fa8', field: '#c9d6e1' },
    weather: { shape: 3, count: 230, size: 0.075, fall: 0.62, drift: 0.22, sway: 0.25, colors: ['#ffffff', '#f2f8ff'] },
  },
];
export type Weather = (typeof SEASONS)[number]['weather'];
export const seasonYear = (s: { season: number; year: number }) => SEASONS[s.season].name + ' ' + s.year;
