export const designs = {
  premium: {
    title: 'Flussatlas Premium',
    icon: '#146659',
    panel: '#f4f7f2',
    ink: '#183b3b',
    grass: ['#86ad72', '#9cbb83', '#91b77c', '#a8c18a', '#99bd87'],
    broadleaf: ['#397854', '#609453', '#2c7058', '#79a254', '#4f866b'],
    pine: ['#244d43', '#326449', '#51825f'],
    roofs: ['#9e503d', '#b96649', '#a45238', '#445766'],
    forest: '#5d885b',
    soil: ['#736f5e', '#b7b28c', '#8d9672'],
    deep: '#265e79',
    shallows: '#65aaa8',
    rim: '#ffd36e',
    sun: '#ffe2b8',
    sky: '#d3e6ff',
    relief: 0.095,
    edge: 0.986,
    actions: ['#966115', '#116cac', '#147351', '#724da3', '#ae4629'],
  },
  morgen: {
    title: 'Eifelmorgen',
    icon: '#c98a2b',
    panel: '#fbf5e6',
    ink: '#33413a',
    grass: ['#b4c56d', '#a8bd66', '#bfcb78', '#adbf70', '#b9c874'],
    broadleaf: ['#6c9b4c', '#7da653', '#5a8a48', '#88ad58', '#aebf74'],
    pine: ['#4b7558', '#557f5c', '#5f8a63'],
    roofs: ['#5b6670', '#66717a', '#b96a47', '#525d68'],
    forest: '#6f9350',
    soil: ['#b9a67c', '#e3d3ab', '#cdb98c'],
    deep: '#2f7f83',
    shallows: '#7fc0b4',
    rim: '#ffb52e',
    sun: '#ffe2b0',
    sky: '#dfeaf0',
    relief: 0,
    edge: 0.9,
    actions: ['#b9791f', '#2b7480', '#4f7d3c', '#75619a', '#b4573a'],
  },
  chronik: {
    title: 'Rurchronik',
    icon: '#ffd683',
    panel: '#44281c',
    ink: '#ffe9b7',
    grass: ['#b2aa58', '#c8ae61', '#a59d52', '#c2b45f', '#9fa454'],
    broadleaf: ['#c45428', '#e49329', '#bc6729', '#d6ac32', '#869747'],
    pine: ['#214c3a', '#386245', '#55834e'],
    roofs: ['#8c3722', '#9d4824', '#773626', '#52493b'],
    forest: '#828540',
    soil: ['#573727', '#d5a155', '#875330'],
    deep: '#15535c',
    shallows: '#6abeb5',
    rim: '#ffe6a1',
    sun: '#ffdfa7',
    sky: '#ecf2ff',
    relief: 0.106,
    edge: 0.936,
    actions: ['#ffda88', '#95dce8', '#c7de7e', '#dbb8ff', '#ffad7e'],
  },
  atlas: {
    title: 'Flussatlas',
    icon: '#008678',
    panel: '#fcfffa',
    ink: '#163d43',
    grass: ['#8abf8d', '#a9ce8d', '#94c586', '#b0d894', '#b2dcaa'],
    broadleaf: ['#399667', '#65ae57', '#297f66', '#80bd59', '#387772'],
    pine: ['#134d4e', '#1c7561', '#34966b'],
    roofs: ['#b55039', '#e4744e', '#a9472a', '#345564'],
    forest: '#509462',
    soil: ['#657977', '#f8f2d6', '#819993'],
    deep: '#096396',
    shallows: '#46cace',
    rim: '#fffde6',
    sun: '#fff4db',
    sky: '#e6f6ff',
    relief: 0.086,
    edge: 0.982,
    actions: ['#a86313', '#126fab', '#167853', '#7151a1', '#b74e28'],
  },
  bluete: {
    title: 'Blütenfest',
    icon: '#ff4880',
    panel: '#37264f',
    ink: '#fffdfb',
    grass: ['#9bdd4b', '#5bce73', '#b2e84c', '#88df5e', '#6dd76c'],
    broadleaf: ['#ff6194', '#ff9aac', '#fe7da6', '#ffb745', '#a8e63e'],
    pine: ['#007656', '#06ad70', '#4bd856'],
    roofs: ['#ff5142', '#ff7350', '#d93461', '#7052bc'],
    forest: '#40b778',
    soil: ['#825186', '#ffe17a', '#d97f4b'],
    deep: '#1064d8',
    shallows: '#25e8e4',
    rim: '#fffbab',
    sun: '#fff0df',
    sky: '#f0f3ff',
    relief: 0.125,
    edge: 0.92,
    actions: ['#ffcc39', '#54d9fb', '#99ed70', '#cbafff', '#ff9274'],
  },
};
export type Design = keyof typeof designs;
export const designKeys = Object.keys(designs) as Design[];
const KEY = 'rurnova-design';
export function initialDesign(): Design {
  let wanted = new URLSearchParams(location.search).get('design');
  try {
    wanted ||= localStorage.getItem(KEY);
  } catch {
    // Storage is blocked: start with the default design.
  }
  return designKeys.find((k) => k === wanted) ?? 'premium';
}
export function storeDesign(design: Design) {
  try {
    localStorage.setItem(KEY, design);
  } catch {
    // The choice then only lasts for this visit.
  }
}
