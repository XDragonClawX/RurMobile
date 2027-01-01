/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BuildingType, ActionCard, Difficulty, ResearchNode, Quest, ClimateEvent, Species, TerrainType, TileData } from './types';

export interface Goals {
  water: number;
  acceptance: number;
  continuity: number;
}
export interface Stage {
  /** Settled at the end of this year. */
  year: number;
  goals: Goals;
  reward: Quest['reward'];
}

/** Central tuning values. Check changes with `npm run balance`. */
export const BALANCE = {
  /** All three must hold at the end of each stage. The last one decides the game. */
  stages: [
    { year: 2028, goals: { water: 52, acceptance: 50, continuity: 36 }, reward: { budget: 8, research: 4 } },
    { year: 2032, goals: { water: 56, acceptance: 53, continuity: 60 }, reward: { budget: 12, research: 6 } },
    { year: 2036, goals: { water: 58, acceptance: 56, continuity: 76 }, reward: { budget: 16, research: 8 } },
    { year: 2040, goals: { water: 60, acceptance: 60, continuity: 84 }, reward: {} },
  ] as Stage[],
  /** Acceptance lost for a stage that was missed. */
  stageMissed: 5,
  /** Missions on offer at the same time, per stage. */
  openQuests: [3, 4, 4, 5],
  /** What a victory needs for the second and the third star. The second also asks for every stage in time. */
  stars: { two: { quests: 6 }, three: { quests: 12, water: 78 } },
  /** An event does not come back before this many others have happened. */
  eventMemory: 5,
  /** Funding card: base + strength. */
  fundingBase: 1,
  /** Continuity points per fish pass, ramp or reconnected oxbow. */
  continuityPerMeasure: 8,
  /** Each measure of the same kind already built makes the next one this much more expensive. */
  repeatSurcharge: 3,
  /** Only this many measures of each kind earn money. */
  earningCopies: 1,
  /** Share of a river measure's effect that also reaches the water tiles next to it. */
  waterSpread: 0.4,
  /** Quality class lost per quarter and % climate risk on river tiles without a measure. */
  riverPressure: 0.00005,
  /** Extra wear per quarter of a drought. Climate risk alone costs 0.002 to 0.005. */
  droughtWear: 0.01,
  /** Chance of an event per quarter: base + climate risk (in %) * perRisk. */
  events: { base: 0.15, perRisk: 0.004 },
  weather: {
    /** Floods, heavy rain and droughts count this often among the possible events, and rest only briefly. */
    weight: 3,
    memory: 2,
    /** Below this discharge (%) businesses at the river stand still and the paper mill earns less. */
    lowWater: 80,
    millLoss: 2,
    /** How fast the gauge recovers per quarter during a drought and after it. */
    recovery: { dry: 3, wet: 18 },
    /** Quality class lost on river tiles without a measure, per 100 points of water above 110 %. */
    silt: 0.06,
  },
  dam: {
    /** Storage points one release costs, and by how much it lifts the gauge below the dam. */
    release: 40,
    boost: 25,
    /** Lowering leaves this level. Inflow adds the rest until the next quarter. */
    reserve: 60,
    inflow: 10,
    /** The most a single flood wave can lose to free storage. */
    hold: 30,
    /** From this level on the waterworks buy drinking water from an extended dam: € per quarter at level 1, 2 and 3. */
    drinking: 50,
    fee: [0, 2, 3],
  },
  /**
   * Environmental funding per reach without intensive farming: 1 € per quarter for the first `kinds` different
   * nature measures and for each further kind, up to `most`, as long as the reach has this water quality.
   */
  nature: { kinds: 8, quality: 55, most: 2 },
  /** Quality class that a working treatment plant wins back per quarter and level just downstream. */
  plant: { recovery: 0.016, rows: 3 },
  /** Regional development: every field grows or shrinks between 0 and 100 per quarter. */
  development: {
    rate: { town: 2, farm: 2, industry: 2.5, leisure: 2, nature: 2.5 },
    flood: 12,
    /** Water quality of a reach in % from which visitors come. */
    clean: 60,
    /** Average growth of a kind at which the region earns another 1 € per quarter. */
    income: { town: [75], leisure: [90], farm: [90], industry: [90], nature: [] as number[] },
    /** Quality class a river field with a nature measure wins per quarter and development stage. */
    water: 0.0005,
  },
};

/**
 * The goals are the same on every level. More events are no way to make the game harder:
 * good answers gain water quality and acceptance, so a careful player wins more often with them.
 * Win rates per level: npm run balance -- 300 hard
 */
export const DIFFICULTIES: Record<
  Difficulty,
  {
    label: string;
    note: string;
    startBudget: number;
    /** € per quarter on top of factory and measures. */
    baseIncome: number;
    /** Multiplies BALANCE.riverPressure. */
    pressure: number;
    /** Relative flood losses, pollution damage and frequency of summer heat events. */
    floodLoss: number;
    pollution: number;
    heatWeight: number;
    /** Replaces the water quality of the third star. */
    starWater?: number;
  }
> = {
  easy: {
    label: 'Leicht',
    note: 'Viel Geld, und der Fluss verzeiht Fehler.',
    startBudget: 35,
    baseIncome: 5,
    pressure: 0.5,
    floodLoss: 0.5, pollution: 0.65, heatWeight: 1,
  },
  normal: {
    label: 'Normal',
    note: 'Das Geld reicht, wenn du regelmäßig baust.',
    startBudget: 25,
    baseIncome: 3,
    pressure: 1,
    floodLoss: 1, pollution: 1, heatWeight: 2,
  },
  hard: {
    label: 'Schwer',
    note: 'Das Geld ist knapp, du brauchst einen Plan.',
    startBudget: 20,
    baseIncome: 2,
    pressure: 1.5,
    floodLoss: 1.25, pollution: 1.25, heatWeight: 3,
    starWater: 82,
  },
  expert: {
    label: 'Experte',
    note: 'Ohne frühe Einnahmen wird es sehr eng.',
    startBudget: 20,
    baseIncome: 0,
    pressure: 6,
    floodLoss: 1.5, pollution: 1.7, heatWeight: 4,
    starWater: 76,
  },
};

export const BUILDINGS_CATALOG: BuildingType[] = [
  // 🌿 ecology
  {
    id: 'altarm',
    name: 'Altarm-Anschluss',
    cost: 7,
    category: 'ecology',
    icon: '〰️',
    description: 'Verbindet alte Flussschleifen wieder mit der Rur.',
    effect: 'FFH +15 vor Ort (+5 neben Auwald/Biber), Durchgängigkeit +8 Punkte.',
    allowedTerrain: ['Water', 'Auwald', 'Wiese'] as TerrainType[]
  },
  {
    id: 'auenwald',
    name: 'Auenwald',
    cost: 5,
    category: 'ecology',
    icon: '🌲',
    description: 'Pflanzt standortgerechte Erlen & Eschen am See/Flussufer.',
    effect: 'FFH +15, Feuchtigkeit +5 (+4 für Nachbar-Acker), bindet CO₂.',
    allowedTerrain: ['Wiese', 'Auwald', 'Acker'] as TerrainType[]
  },
  {
    id: 'totholz',
    name: 'Totholz-Eintrag',
    cost: 3,
    category: 'ecology',
    icon: '🪵',
    description: 'Sorgt für Struktur & Verstecke im Flusslauf.',
    effect: 'FFH +15, verbessert die Güte am Wasser.',
    allowedTerrain: ['Water', 'Auwald'] as TerrainType[]
  },
  {
    id: 'ufer_entfesselung',
    name: 'Ufer-Entfesselung',
    cost: 6,
    category: 'ecology',
    icon: '🏞️',
    description: 'Beseitigt steinerne Uferbefestigungen für mehr Dynamik.',
    effect: 'FFH +15, geringeres Flutrisiko, Eisvogel +10.',
    allowedTerrain: ['Water', 'Auwald', 'Wiese'] as TerrainType[]
  },
  {
    id: 'kiesbett',
    name: 'Kieslaichbett',
    cost: 4,
    category: 'ecology',
    icon: '🪨',
    description: 'Schüttet Flusskies an Ausgängen von Bächen auf.',
    effect: 'FFH +15, Bachforelle +10 (+Güte neben Fischpass/Sohlgleite).',
    allowedTerrain: ['Water', 'Auwald'] as TerrainType[]
  },

  // 🌊 water
  {
    id: 'fischpass',
    name: 'Fischpass / Fischtreppe',
    cost: 7,
    category: 'water',
    icon: '🐟',
    description: 'Ermöglicht Fischen das Umgehen von Wehren.',
    effect: 'Durchgängigkeit +8, bessere Wasserqualität.',
    allowedTerrain: ['Water'] as TerrainType[]
  },
  {
    id: 'deichrueck',
    name: 'Deichrückverlegung',
    cost: 9,
    category: 'water',
    icon: '🌊',
    description: 'Gibt dem Strom Platz, sich bei Hochwasser auszubreiten.',
    effect: 'Senkt das Flutrisiko hier und auf Nachbarfeldern.',
    allowedTerrain: ['Wiese', 'Acker', 'Auwald'] as TerrainType[]
  },
  {
    id: 'polder',
    name: 'Retentionsraum / Polder',
    cost: 9,
    category: 'water',
    icon: '💧',
    description: 'Gesteuerter Überflutungsbereich bei Starkregen.',
    effect: 'Nur am Ufer. Speichert 10 Punkte im Abschnitt, Klimarisiko ab nächstem Quartal −15.',
    allowedTerrain: ['Wiese', 'Acker', 'Auwald'] as TerrainType[]
  },
  {
    id: 'sohlgleite',
    name: 'Rauhe Sohlgleite',
    cost: 5,
    category: 'water',
    icon: '〰️',
    description: 'Ersetzt stufenartige Abstürze im Flussbett.',
    effect: 'Durchgängigkeit +8, mit Forschung 1 € günstiger.',
    allowedTerrain: ['Water'] as TerrainType[]
  },
  {
    id: 'regenbecken',
    name: 'Regenrückhaltebecken',
    cost: 5,
    category: 'water',
    icon: '⚗️',
    description: 'Puffert Schmutz- & Regenwassereintrag bei Extremwetter.',
    effect: 'Speichert 6 Punkte im Abschnitt. Biotopsicherheit +5 Punkte.',
    allowedTerrain: ['Wiese', 'Acker', 'Gewerbe'] as TerrainType[]
  },

  // 🦫 fauna
  {
    id: 'biber_station',
    name: 'Biber-Schutzstation',
    cost: 5,
    category: 'fauna',
    icon: '🦫',
    description: 'Schafft Ruhezonen für den eurasischen Baumeister mit wachsenden Rückstau-Dämmen.',
    effect: 'Biberbestand +20 Punkte. Staut Wasser lokal an und senkt das Hochwasserrisiko im Umfeld.',
    allowedTerrain: ['Auwald', 'Wiese', 'Water'] as TerrainType[]
  },
  {
    id: 'lachs_zucht',
    name: 'Lachs-Zuchtstation',
    cost: 8,
    category: 'fauna',
    icon: '🐟',
    description: 'Züchtet Junglachse für die Auswilderung in der Rur.',
    effect: 'Ermöglicht die Rückkehr des Lachses bei freier Wanderroute.',
    researchRequired: 'lachs_nrw',
    allowedTerrain: ['Water', 'Auwald'] as TerrainType[]
  },
  {
    id: 'eisvogel_nist',
    name: 'Eisvogel-Nisthilfe',
    cost: 3,
    category: 'fauna',
    icon: '🐦',
    description: 'Steile Brutwände an abgelegenen Prallufern einrichten.',
    effect: 'Eisvogel +15, Akzeptanz +4 (+5 FFH neben Ufer-Entfesselung/Altarm).',
    allowedTerrain: ['Auwald', 'Water'] as TerrainType[]
  },
  {
    id: 'insektenhotel',
    name: 'Insektenhotel & Blühstreifen',
    cost: 2,
    category: 'fauna',
    icon: '🌸',
    description: 'Nahrungs- & Nistplätze für heimische Bestäuber.',
    effect: 'Feuerfalter +15 (+5 FFH neben extensiver Weide).',
    allowedTerrain: ['Wiese', 'Acker', 'Auwald'] as TerrainType[]
  },
  {
    id: 'natura_zentrum',
    name: 'Natura-2000 Infozentrum',
    cost: 12,
    category: 'fauna',
    icon: '🏕️',
    description: 'Bürgerbündnis & Lehrpfad für Umweltbildung.',
    effect: 'Bürgerakzeptanz +22 Punkte.',
    allowedTerrain: ['Wiese', 'Auwald', 'Acker', 'Siedlung'] as TerrainType[]
  },

  // 🏕️ tourism
  {
    id: 'oeko_tourismus',
    name: 'Öko-Tourismus-Station',
    cost: 6,
    category: 'tourism',
    icon: '🏕️',
    description: 'Naturerbe-Pfad mit begrenztem Zugang für Wanderer.',
    effect: '+1 €/Quartal, Akzeptanz +6 Punkte.',
    allowedTerrain: ['Wiese', 'Auwald', 'Acker'] as TerrainType[]
  },
  {
    id: 'besucherzentrum',
    name: 'Besucherzentrum Rurtal',
    cost: 10,
    category: 'tourism',
    icon: '🧱',
    description: 'Großes Infocenter mit Gastronomie & Ausstellungen.',
    effect: '+2 €/Quartal, Akzeptanz +12 Punkte.',
    allowedTerrain: ['Wiese', 'Acker', 'Siedlung', 'Gewerbe'] as TerrainType[]
  },
  {
    id: 'campingplatz',
    name: 'Natur-Campingplatz',
    cost: 6,
    category: 'tourism',
    icon: '🏕️',
    description: 'Zeltwiese mit biologischer Abwasserklärung.',
    effect: '+1 €/Quartal, Akzeptanz +5 Punkte.',
    allowedTerrain: ['Wiese', 'Auwald'] as TerrainType[]
  },
  {
    id: 'kanuverleih',
    name: 'Kanuverleih & Anlegestelle',
    cost: 4,
    category: 'tourism',
    icon: '🛶',
    description: 'Gesteuerte Wässerungsstelle mit ausgewiesenen Schongebieten.',
    effect: '+1 €/Quartal, nicht bei Abfluss unter 80 %. Akzeptanz +4 Punkte.',
    allowedTerrain: ['Water', 'Auwald', 'Wiese'] as TerrainType[]
  },

  // 🏭 economy
  {
    id: 'wasserkraft',
    name: 'Klein-Wasserkraftwerk',
    cost: 15,
    category: 'economy',
    icon: '☀️',
    description: 'Zerstörungsfreie Fischschnecken-Turbine am Wehr.',
    effect: '+2 €/Quartal, nicht bei Abfluss unter 80 %. Erneuerbare +10, lokale Gewässergüte sinkt.',
    allowedTerrain: ['Water'] as TerrainType[]
  },
  {
    id: 'solarpark',
    name: 'Solarpark Düren-Rurwiese',
    cost: 7,
    category: 'economy',
    icon: '☀️',
    description: 'Photovoltaikanlage auf vormaligen Kies-Brachflächen.',
    effect: 'Erneuerbare +12 Punkte, CO₂ −25 t.',
    allowedTerrain: ['Acker', 'Wiese', 'Gewerbe'] as TerrainType[]
  },
  {
    id: 'windkraft',
    name: 'Bürger-Windkraftanlage',
    cost: 12,
    category: 'economy',
    icon: '🌬️',
    description: 'Windrad im Hügelland aus genossenschaftlicher Hand.',
    effect: 'Erneuerbare +15 Punkte, CO₂ −35 t.',
    allowedTerrain: ['Wiese', 'Acker'] as TerrainType[]
  },
  {
    id: 'intensiv_farm',
    name: 'Intensive Landwirtschaft',
    cost: 8,
    category: 'economy',
    icon: '🚜',
    description: 'Gülle- & Düngereinsatz für maximalen Getreideertrag.',
    effect: '+2 €/Quartal, bei Abfluss unter 80 % oder Flut Ernteausfall. Entnahme 3, bei Dürre 6. Belastet den Fluss.',
    allowedTerrain: ['Acker', 'Wiese'] as TerrainType[]
  },
  {
    id: 'extensive_weide',
    name: 'Extensive Viehweide',
    cost: 4,
    category: 'economy',
    icon: '🐄',
    description: 'Robustes Glanvieh erhält Offenländer ohne Kunstdünger.',
    effect: '+1 €/Quartal, bei Abfluss unter 60 % oder Flut Ernteausfall. Entnahme 1, bei Dürre 2. FFH +5, Feuerfalter +12.',
    allowedTerrain: ['Wiese', 'Acker', 'Auwald'] as TerrainType[]
  },
  {
    id: 'klaerwerk_upgrade',
    name: 'Kläranlagen-Upgrade',
    cost: 12,
    category: 'economy',
    icon: '⚗️',
    description: 'Modernisierung der 4. Reinigungsstufe gegen Medikamente.',
    effect: 'Verbessert die Gewässergüte im Mittellauf um bis zu 12 Punkte.',
    allowedTerrain: ['Gewerbe', 'Siedlung', 'Wiese'] as TerrainType[]
  },

  // 🚇 infrastructure
  {
    id: 'rurtalbahn_halt',
    name: 'Rurtalbahn-Haltepunkt',
    cost: 8,
    category: 'infrastructure',
    icon: '🚇',
    description: 'Erschließt abgelegene Uferteile für CO₂-freie Mobilität.',
    effect: '1 € Erstattung bei angrenzenden Bauten, CO₂ −10 t.',
    allowedTerrain: ['Wiese', 'Acker', 'Siedlung', 'Gewerbe', 'Auwald'] as TerrainType[]
  }
];

export const BUILDIONS_CATALOG = BUILDINGS_CATALOG; // Tippfehler-Alias behalten zur Sicherheit

export const INITIAL_ACTION_CARDS: ActionCard[] = [
  { id: 'act_funding', type: 'FUNDING', name: 'Förderung beantragen', emoji: '💶', strength: 1, position: 0 },
  { id: 'act_hydrology', type: 'HYDROLOGY', name: 'Wasser leiten', emoji: '💧', strength: 2, position: 1 },
  { id: 'act_plant', type: 'PLANT', name: 'Pflanzen & Aufwerten', emoji: '🌿', strength: 3, position: 2 },
  { id: 'act_research', type: 'RESEARCH', name: 'Gewässer-Forschung', emoji: '🔬', strength: 4, position: 3 },
  { id: 'act_build', type: 'BUILD', name: 'Bauen & Errichten', emoji: '🏗️', strength: 5, position: 4 }
];

export const RESEARCH_TECH_TREE: ResearchNode[] = [
  {
    id: 'biber_management',
    name: 'Biber-Management-Plan',
    cost: 5,
    unlocked: false,
    requirements: [],
    effect: 'Biberbestand +10 Punkte, schnellerer & stärkerer Biber-Rückstau für lokalen Hochwasserschutz. Voraussetzung für die Auen-Vitalisierung.',
    progress: 0
  },
  {
    id: 'lachs_nrw',
    name: 'Lachsprogramm NRW',
    cost: 8,
    unlocked: false,
    requirements: [],
    effect: 'Schaltet die Lachs-Zuchtstation frei.',
    progress: 0
  },
  {
    id: 'sohlgleiten_tech',
    name: 'Sohlgleiten-Technologie',
    cost: 6,
    unlocked: false,
    requirements: [],
    effect: 'Sohlgleiten kosten 1 € weniger.',
    progress: 0,
    buildingCostReduction: { buildingId: 'sohlgleite', reduction: 1 }
  },
  {
    id: 'green_energy_tech',
    name: 'Dürener Energiewende-Konzept',
    cost: 8,
    unlocked: false,
    requirements: [],
    effect: 'Anteil erneuerbarer Energien +15 Punkte.',
    progress: 0
  },
  {
    id: 'auen_vitalisierung',
    name: 'Auen-Vitalisierung',
    cost: 10,
    unlocked: false,
    requirements: ['biber_management'],
    effect: 'Senkt das Klimarisiko ab dem nächsten Quartal um 10 Punkte.',
    progress: 0
  },
  {
    id: 'mikroschadstoffe',
    name: 'Fortschr. Abwasserreinigung',
    cost: 12,
    unlocked: false,
    requirements: ['sohlgleiten_tech'],
    effect: 'Neue Kläranlagen-Upgrades verbessern die Güte im Mittellauf um bis zu 10 weitere Punkte.',
    progress: 0
  },
  {
    id: 'zerkall_faserzentrum',
    name: 'Faserinnovationszentrum',
    cost: 10,
    unlocked: false,
    requirements: ['green_energy_tech'],
    effect: 'CO₂ −15 t, Bürgerakzeptanz +10 Punkte.',
    progress: 0
  },
  {
    id: 'schoeller_renat',
    name: 'Fabrik-Transformationskonzept',
    cost: 18,
    unlocked: false,
    requirements: ['lachs_nrw', 'mikroschadstoffe'],
    effect: 'Schaltet die Renaturierung von Schoellershammer frei.',
    progress: 0
  }
];

export const BIOTOP_SPECIES: Species[] = [
  {
    name: 'Bachforelle / Groppe',
    pct: 45,
    color: 'var(--eco)',
    dotColor: '#4aab82',
    locked: false,
    requirementsText: 'Sauberes Wasser im Oberlauf und Kieslaichbetten fördern den Bestand.'
  },
  {
    name: 'Eurasischer Biber',
    pct: 30,
    color: 'var(--fau)',
    dotColor: '#c4763a',
    locked: false,
    requirementsText: 'Profitiert von mindestens fünf Auwaldfeldern, Schutzstationen und Biber-Management.'
  },
  {
    name: 'Blauschillernder Feuerfalter',
    pct: 20,
    color: 'var(--res)',
    dotColor: '#8a6ab8',
    locked: false,
    requirementsText: 'Profitiert von Insektenhotels und extensiven Weiden.'
  },
  {
    name: 'Eisvogel',
    pct: 55,
    color: 'var(--wat)',
    dotColor: '#4a8fc4',
    locked: false,
    requirementsText: 'Nisthilfen und entfesselte Ufer fördern die Brut.'
  },
  {
    name: 'Atlantischer Lachs 🔒',
    pct: 2,
    color: 'var(--ink-3)',
    dotColor: '#b08a5a',
    locked: true,
    requirementsText: 'Benötigt 60 % Durchgängigkeit, Lachsprogramm und Zuchtstation. Die Fabrik darf nicht im Vollbetrieb sein.'
  }
];

export const CLIMATE_EVENTS_DATA: ClimateEvent[] = [
  {
    id: 'hochwasser',
    title: 'Extrem-Hochwasser — Sturmtief Christian',
    type: 'Katastrophe',
    description: 'Unerwartete Regenmassen überfordern die Rur-Deiche! In Jülich drohen Keller vollzulaufen. Wie reagiert die Renaturierungsbehörde?',
    choices: [
      {
        text: 'Nichts tun (kostenlos)',
        cost: 0,
        effectText: 'Ungeschützte Ufer. Akzeptanz −5 Punkte, Natur −4. Schäden je nach Nutzung.',
        effect: { acceptanceChange: -5, natureChange: -4, surge: 54 }
      },
      {
        text: 'Notdeiche errichten lassen (6 €)',
        cost: 6,
        effectText: 'Schützt bebaute Ufer. Tiefliegende Felder und Auen werden trotzdem überflutet.',
        effect: { budgetChange: -6, surge: 42 }
      },
      {
        text: 'Eigene Flutpolder aktivieren (2 €)',
        cost: 2,
        requiredBuildingId: 'polder',
        effectText: 'Zusätzlicher Uferschutz in Abschnitten mit freiem Polder. Akzeptanz +2, FFH +1.',
        effect: { budgetChange: -2, acceptanceChange: 2, ffhChange: 1, natureChange: 4, surge: 54 }
      }
    ]
  },
  {
    id: 'duerre',
    seasons: [1],
    title: 'Jahrhundert-Dürresommer',
    type: 'Klimakrise',
    description: 'Die Pegel der Rur fallen auf Rekordtiefststände! Das Wasser erwärmt sich rapide, Fische drohen zu ersticken.',
    choices: [
      {
        text: 'Tiefenwasser-Zuleitung anordnen (5 €)',
        cost: 5,
        effectText: 'Pegel −28 Punkte, 2 Quartale Dürre. Gewässergüte +1 Punkt.',
        effect: { budgetChange: -5, wrrlChange: 1, waterLevelChange: -28, droughtRounds: 2 }
      },
      {
        text: 'Wasserentnahme beschränken (kostenlos)',
        cost: 0,
        effectText: 'Pegel −38 Punkte, 3 Quartale Dürre. Akzeptanz −7, FFH +1.',
        effect: { acceptanceChange: -7, ffhChange: 1, waterLevelChange: -38, droughtRounds: 3 }
      },
      {
        text: 'Not-Abfischung & Beschattung (3 Forschungspunkte)',
        cost: 0,
        researchCost: 3,
        effectText: 'Pegel −45 Punkte, 4 Quartale Dürre. FFH +1, 5 Naturpunkte.',
        effect: { researchChange: -3, ffhChange: 1, natureChange: 5, waterLevelChange: -45, droughtRounds: 4 }
      }
    ]
  },
  {
    id: 'sommerduerre',
    seasons: [1],
    title: 'Sommerdürre',
    type: 'Klimaspezialereignis',
    description: 'Anhaltende Hitze und fehlender Regen lassen den Rur-Pegel spürbar absinken. Äcker und Wiesen trocknen aus – die Bewässerungskosten steigen vorübergehend deutlich an.',
    choices: [
      {
        text: 'Hitze aussitzen (kostenlos)',
        cost: 0,
        effectText: 'Pegel −40 Punkte, erhöhte Bewässerungskosten für 3 Quartale. Akzeptanz −4 Punkte, Risiko +6.',
        effect: { acceptanceChange: -4, riskChange: 6, droughtRounds: 3, waterLevelChange: -40 }
      },
      {
        text: 'Not-Bewässerung & Wasserlogistik (4 €)',
        cost: 4,
        effectText: 'Pegel −28 Punkte, erhöhte Bewässerungskosten nur für 2 Quartale.',
        effect: { budgetChange: -4, droughtRounds: 2, waterLevelChange: -28 }
      },
      {
        text: 'Biber-Rückstau & Talsperren nutzen (2 €)',
        cost: 2,
        requiredBuildingId: 'biber_station',
        effectText: 'Gespeicherte Rückstaus federn die Dürre ab: Pegel −15 Punkte, nur 1 Quartal Aufpreis, Akzeptanz +3, FFH +1.',
        effect: { budgetChange: -2, acceptanceChange: 3, ffhChange: 1, droughtRounds: 1, waterLevelChange: -15 }
      }
    ]
  },
  {
    id: 'starkregen_welle',
    seasons: [0, 2],
    title: 'Starkregen-Welle',
    type: 'Klimaspezialereignis',
    description: 'Sintflutartige Schauer lassen die Zuflüsse aus der Eifel binnen Stunden anschwellen. Im gesamten Rurtal drohen überlaufende Gräben und lokale Uferschäden – bei Trockenheit füllt der Regen jedoch den Pegel.',
    choices: [
      {
        text: 'Ohne Zusatzmaßnahmen abwarten (kostenlos)',
        cost: 0,
        effectText: 'Gewässergüte −1, Akzeptanz −5, Risiko +6 (Pegel +20 Punkte).',
        effect: { wrrlChange: -1, acceptanceChange: -5, riskChange: 6, waterLevelChange: 20, surge: 48 }
      },
      {
        text: 'Starkregen in Obermaubach auffangen (kostenlos)',
        cost: 0,
        requiredStorageSpace: 30,
        effectText: 'Speicher +30 Punkte, Rur-Pegel +10 Punkte. Keine Schäden an Ufern und Gewässern.',
        effect: { reservoirChange: 30, waterLevelChange: 10 }
      },
      {
        text: 'Mobile Pumpwerke & Absperrungen (4 €)',
        cost: 4,
        effectText: 'Hält Orte und Gewerbe trocken, Felder nur zum Teil. Akzeptanz +1, Risiko +1 (Pegel +15 %).',
        effect: { budgetChange: -4, acceptanceChange: 1, riskChange: 1, waterLevelChange: 15, surge: 36 }
      },
      {
        text: 'Regenrückhaltebecken fluten (2 €)',
        cost: 2,
        requiredBuildingId: 'regenbecken',
        effectText: 'Deine Becken fangen den Schmutzstoß ab: Gewässergüte +1, FFH +2, Akzeptanz +3, Risiko −4 (Pegel +18 %).',
        effect: { budgetChange: -2, wrrlChange: 1, ffhChange: 2, acceptanceChange: 3, riskChange: -4, waterLevelChange: 18, surge: 48 }
      }
    ]
  },
  {
    id: 'biber_schaden',
    title: 'Biber-Konflikt auf Weidenfeld',
    type: 'Bürgerdialog',
    description: 'Ein frisch ansässiger Biber hat das Entwässerungsrohr eines Bauern verstopft. Die Wiese steht komplett unter Wasser. Der Bauer ist wütend!',
    choices: [
      {
        text: 'Biber vertreiben (kostenlos)',
        cost: 0,
        effectText: 'Der Bauer ist zufrieden, Naturschützer sind entsetzt. Akzeptanz −3 Punkte, FFH −5 Punkte.',
        effect: { acceptanceChange: -3, ffhChange: -5 }
      },
      {
        text: 'Biberberater entsenden (3 €)',
        cost: 3,
        effectText: 'Ein Drahtkorb hält das Rohr frei, der Biber bleibt. Akzeptanz +1 Punkt, FFH +1 Punkt.',
        effect: { budgetChange: -3, ffhChange: 1, acceptanceChange: 1, natureChange: 3 }
      },
      {
        text: 'Wiese ankaufen und vernässen (7 €)',
        cost: 7,
        effectText: 'Aus der Weide wird eine Biodiversitätswiese. FFH +3 Punkte, 8 Naturpunkte.',
        effect: { budgetChange: -7, ffhChange: 3, natureChange: 8 }
      }
    ]
  },
  {
    id: 'buergerprotest',
    title: 'Protest: „Kein Auwald vor unserem Fenster!“',
    type: 'Bürgerprotest',
    description: 'Bürger fürchten Stechmücken-Plagen und entgangene Ackernutzungen durch die neuen Auenwaldprojekte.',
    choices: [
      {
        text: 'Protest aussitzen (kostenlos)',
        cost: 0,
        effectText: 'Der Unmut wächst. Akzeptanz −8 Punkte.',
        effect: { acceptanceChange: -8 }
      },
      {
        text: 'Bürgerfest und Lehrpfad-Führung (6 €)',
        cost: 6,
        effectText: 'Kritiker lernen das Projekt kennen. Akzeptanz +3 Punkte.',
        effect: { budgetChange: -6, acceptanceChange: 3, natureChange: 3 }
      },
      {
        text: 'Wissenschaftlicher Vortragsabend (3 Forschungspunkte)',
        cost: 0,
        researchCost: 3,
        effectText: 'Fakten entkräften die Sorgen. Akzeptanz +1 Punkt.',
        effect: { researchChange: -3, acceptanceChange: 1 }
      }
    ]
  },
  {
    id: 'ueberlauf',
    title: 'Überlauf aus der Kanalisation',
    type: 'Gewässerschutz',
    seasons: [1, 2],
    description: 'Nach einem Wolkenbruch läuft ungeklärtes Mischwasser in die Rur. Am Ufer treiben tote Fische.',
    choices: [
      {
        text: 'Abwarten, bis es abfließt (kostenlos)',
        cost: 0,
        effectText: 'Der Fluss erholt sich nur langsam. Gewässergüte −2 Punkte, Akzeptanz −3 Punkte.',
        effect: { wrrlChange: -2, acceptanceChange: -3 }
      },
      {
        text: 'Wasser belüften und Fische bergen (5 €)',
        cost: 5,
        effectText: 'Das Schlimmste bleibt aus. 3 Naturpunkte.',
        effect: { budgetChange: -5, natureChange: 3 }
      },
      {
        text: 'In das Regenrückhaltebecken leiten (1 €)',
        cost: 1,
        requiredBuildingId: 'regenbecken',
        effectText: 'Dein Becken fängt den Schmutz ab. Akzeptanz +2 Punkte, 4 Naturpunkte.',
        effect: { budgetChange: -1, acceptanceChange: 2, natureChange: 4 }
      }
    ]
  },
  {
    id: 'springkraut',
    title: 'Springkraut überwuchert das Ufer',
    type: 'Artenschutz',
    seasons: [1, 2],
    description: 'Das Indische Springkraut breitet sich in der Aue aus und verdrängt heimische Pflanzen.',
    choices: [
      {
        text: 'Wachsen lassen (kostenlos)',
        cost: 0,
        effectText: 'Die Bestände werden dichter. FFH −3 Punkte, Biotopsicherheit −8 Punkte.',
        effect: { ffhChange: -3, biosecurityChange: -8 }
      },
      {
        text: 'Pflückaktion mit Freiwilligen (3 €)',
        cost: 3,
        effectText: 'Viele helfen mit. Akzeptanz +1 Punkt, Biotopsicherheit +3 Punkte.',
        effect: { budgetChange: -3, acceptanceChange: 1, biosecurityChange: 3 }
      },
      {
        text: 'Rinder der Viehweide einsetzen (kostenlos)',
        cost: 0,
        requiredBuildingId: 'extensive_weide',
        effectText: 'Die Tiere halten das Ufer offen. FFH +1 Punkt, 4 Naturpunkte.',
        effect: { ffhChange: 1, natureChange: 4 }
      }
    ]
  },
  {
    id: 'eisgang',
    title: 'Eisgang an den Wehren',
    type: 'Winterlage',
    seasons: [3],
    description: 'Nach strengem Frost stauen sich Eisschollen an den alten Wehren. Oberhalb steigt das Wasser.',
    choices: [
      {
        text: 'Auf Tauwetter hoffen (kostenlos)',
        cost: 0,
        effectText: 'Einige Keller laufen voll. Akzeptanz −6 Punkte.',
        effect: { acceptanceChange: -6 }
      },
      {
        text: 'Eis mit Baggern räumen (5 €)',
        cost: 5,
        effectText: 'Der Fluss ist wieder frei. FFH −1 Punkt.',
        effect: { budgetChange: -5, ffhChange: -1 }
      },
      {
        text: 'Über die Sohlgleiten abfließen lassen (kostenlos)',
        cost: 0,
        requiredBuildingId: 'sohlgleite',
        effectText: 'Wo kein Wehr mehr steht, staut sich nichts. Akzeptanz +1 Punkt, 3 Naturpunkte.',
        effect: { acceptanceChange: 1, natureChange: 3 }
      }
    ]
  },
  {
    id: 'sturmholz',
    title: 'Herbststurm wirft Uferbäume um',
    type: 'Unwetter',
    seasons: [2, 3],
    description: 'Dutzende Bäume liegen in und an der Rur. Holzhändler, Anwohner und Naturschutz wollen Verschiedenes.',
    choices: [
      {
        text: 'Holz verkaufen (bringt 4 €)',
        cost: 0,
        effectText: 'Das Ufer ist leer geräumt. FFH −3 Punkte, Gewässergüte −1 Punkt.',
        effect: { budgetChange: 4, ffhChange: -3, wrrlChange: -1 }
      },
      {
        text: 'Alles als Totholz liegen lassen (kostenlos)',
        cost: 0,
        effectText: 'Fische finden Verstecke, Anwohner sorgen sich. FFH +2 Punkte, Akzeptanz −4 Punkte.',
        effect: { ffhChange: 2, acceptanceChange: -4, natureChange: 4 }
      },
      {
        text: 'Stämme im Fluss verankern (4 €)',
        cost: 4,
        effectText: 'Sicher für Brücken und gut für den Fluss. Gewässergüte +1 Punkt.',
        effect: { budgetChange: -4, wrrlChange: 1 }
      }
    ]
  },
  {
    id: 'baden',
    title: 'Wildes Baden im Schutzgebiet',
    type: 'Freizeit',
    seasons: [1],
    description: 'An heißen Tagen drängen sich Hunderte auf den Kiesbänken, genau dort, wo Vögel brüten.',
    choices: [
      {
        text: 'Dulden (kostenlos)',
        cost: 0,
        effectText: 'Die Badegäste freuen sich, die Vögel nicht. Akzeptanz +1 Punkt, FFH −5 Punkte.',
        effect: { acceptanceChange: 1, ffhChange: -5 }
      },
      {
        text: 'Ufer sperren (kostenlos)',
        cost: 0,
        effectText: 'Es wird ruhig, und viele sind verärgert. Akzeptanz −6 Punkte, FFH +1 Punkt.',
        effect: { acceptanceChange: -6, ffhChange: 1 }
      },
      {
        text: 'Badestelle abseits der Nester anlegen (6 €)',
        cost: 6,
        effectText: 'Platz für beide. Akzeptanz +2 Punkte.',
        effect: { budgetChange: -6, acceptanceChange: 2 }
      }
    ]
  },
  {
    id: 'kanustau',
    title: 'Zu viele Kanus auf der Rur',
    type: 'Freizeit',
    seasons: [0, 1],
    needs: ['kanuverleih'],
    description: 'Dein Kanuverleih ist beliebt. An Wochenenden schleifen Boote über die flachen Laichplätze.',
    choices: [
      {
        text: 'Weiter fahren lassen (bringt 3 €)',
        cost: 0,
        effectText: 'Die Kasse stimmt, der Laich leidet. FFH −4 Punkte, Gewässergüte −1 Punkt.',
        effect: { budgetChange: 3, ffhChange: -4, wrrlChange: -1 }
      },
      {
        text: 'Fahrten in der Laichzeit verbieten (kostenlos)',
        cost: 0,
        effectText: 'Die Fische haben Ruhe, die Gäste sind enttäuscht. Akzeptanz −4 Punkte, 4 Naturpunkte.',
        effect: { acceptanceChange: -4, natureChange: 4 }
      },
      {
        text: 'Pegelampel und feste Zeiten einführen (4 €)',
        cost: 4,
        effectText: 'Alle wissen, wann gefahren werden darf. Akzeptanz +1 Punkt.',
        effect: { budgetChange: -4, acceptanceChange: 1 }
      }
    ]
  },
  {
    id: 'fischzaehlung',
    title: 'Seltene Gäste am Fischpass',
    type: 'Gute Nachricht',
    needs: ['fischpass'],
    description: 'Die Zählkamera an deinem Fischpass zeigt Arten, die hier lange niemand gesehen hat.',
    choices: [
      {
        text: 'Daten auswerten (kostenlos)',
        cost: 0,
        effectText: 'Die Aufnahmen helfen der Forschung. 3 Forschungspunkte.',
        effect: { researchChange: 3 }
      },
      {
        text: 'Schaufenster am Pass eröffnen (4 €)',
        cost: 4,
        effectText: 'Schulklassen stehen Schlange. Akzeptanz +4 Punkte.',
        effect: { budgetChange: -4, acceptanceChange: 4 }
      },
      {
        text: 'Ruhezone einrichten (kostenlos)',
        cost: 0,
        effectText: 'Angler müssen ausweichen. Akzeptanz −2 Punkte, FFH +2 Punkte, 6 Naturpunkte.',
        effect: { acceptanceChange: -2, ffhChange: 2, natureChange: 6 }
      }
    ]
  },
  {
    id: 'foerderfrist',
    title: 'Fördergeld mit kurzer Frist',
    type: 'Verwaltung',
    description: 'Ein Fördertopf ist noch nicht leer. Wer schnell ist, bekommt Geld, aber für Bürgerbeteiligung bleibt keine Zeit.',
    choices: [
      {
        text: 'Sofort beantragen (bringt 7 €)',
        cost: 0,
        effectText: 'Das Geld kommt, viele fühlen sich übergangen. Akzeptanz −6 Punkte.',
        effect: { budgetChange: 7, acceptanceChange: -6 }
      },
      {
        text: 'Erst die Bürger fragen (kostenlos)',
        cost: 0,
        effectText: 'Die Frist verstreicht, das Vertrauen wächst. Akzeptanz +2 Punkte.',
        effect: { acceptanceChange: 2 }
      },
      {
        text: 'Gutachten einreichen (4 Forschungspunkte, bringt 7 €)',
        cost: 0,
        researchCost: 4,
        effectText: 'Gute Unterlagen überzeugen alle.',
        effect: { budgetChange: 7, researchChange: -4 }
      }
    ]
  },
  {
    id: 'gewerbegebiet',
    title: 'Neues Gewerbegebiet in der Aue?',
    type: 'Stadtplanung',
    stage: 1,
    description: 'Ein Investor will auf Wiesen am Fluss bauen. Er verspricht Arbeitsplätze und einen Beitrag zu deinem Budget.',
    choices: [
      {
        text: 'Zustimmen (bringt 12 €)',
        cost: 0,
        effectText: 'Flächen werden versiegelt. Gewässergüte −3 Punkte, FFH −4 Punkte.',
        effect: { budgetChange: 12, wrrlChange: -3, ffhChange: -4 }
      },
      {
        text: 'Ablehnen (kostenlos)',
        cost: 0,
        effectText: 'Viele hatten auf die Arbeitsplätze gehofft. Akzeptanz −7 Punkte, 5 Naturpunkte.',
        effect: { acceptanceChange: -7, natureChange: 5 }
      },
      {
        text: 'Altes Industriegelände herrichten (10 €)',
        cost: 10,
        effectText: 'Gebaut wird, wo schon Beton liegt. Akzeptanz +2 Punkte.',
        effect: { budgetChange: -10, acceptanceChange: 2 }
      }
    ]
  },
  {
    id: 'ernteausfall',
    title: 'Landwirte fordern Ausgleich',
    type: 'Bürgerdialog',
    stage: 1,
    needs: ['polder', 'deichrueck', 'altarm'],
    description: 'Seit die Rur mehr Platz hat, stehen Äcker häufiger unter Wasser. Mehrere Höfe klagen über Ernteausfälle.',
    choices: [
      {
        text: 'Auf die Verträge verweisen (kostenlos)',
        cost: 0,
        effectText: 'Traktoren blockieren das Rathaus. Akzeptanz −9 Punkte.',
        effect: { acceptanceChange: -9 }
      },
      {
        text: 'Ausfälle bezahlen (9 €)',
        cost: 9,
        effectText: 'Die Höfe können weiter wirtschaften. Akzeptanz +1 Punkt.',
        effect: { budgetChange: -9, acceptanceChange: 1 }
      },
      {
        text: 'Auf Nassgrünland umstellen helfen (6 Forschungspunkte)',
        cost: 0,
        researchCost: 6,
        effectText: 'Aus dem Problem wird ein neues Geschäft. FFH +2 Punkte, 6 Naturpunkte.',
        effect: { researchChange: -6, ffhChange: 2, natureChange: 6 }
      }
    ]
  },
  {
    id: 'waldbrand',
    title: 'Waldbrandgefahr in der Eifel',
    type: 'Klimakrise',
    seasons: [1],
    stage: 1,
    description: 'Wochenlang fällt kein Regen. Oberhalb des Rursees steigt Rauch auf.',
    choices: [
      {
        text: 'Den Feuerwehren überlassen (kostenlos)',
        cost: 0,
        effectText: 'Asche wird in den Fluss gespült. FFH −4 Punkte, Gewässergüte −2 Punkte.',
        effect: { ffhChange: -4, wrrlChange: -2 }
      },
      {
        text: 'Löschteiche und Wachen bezahlen (8 €)',
        cost: 8,
        effectText: 'Das Feuer bleibt klein. Akzeptanz +1 Punkt.',
        effect: { budgetChange: -8, acceptanceChange: 1 }
      },
      {
        text: 'Frühwarnung mit Sensoren (5 Forschungspunkte)',
        cost: 0,
        researchCost: 5,
        effectText: 'Glutnester werden rechtzeitig entdeckt. 5 Naturpunkte.',
        effect: { researchChange: -5, natureChange: 5 }
      }
    ]
  },
  {
    id: 'seesediment',
    title: 'Schlamm aus dem Rursee',
    type: 'Gewässerschutz',
    seasons: [0, 2],
    stage: 2,
    description: 'Der Stausee ist verlandet. Beim Ablassen droht eine Schlammwelle deine Kiesbänke zuzudecken.',
    choices: [
      {
        text: 'Schnell ablassen (kostenlos)',
        cost: 0,
        effectText: 'Der Kies verschlammt bis Heimbach und weiter. Gewässergüte −3 Punkte, FFH −3 Punkte.',
        effect: { wrrlChange: -3, ffhChange: -3 }
      },
      {
        text: 'Schlamm ausbaggern (14 €)',
        cost: 14,
        effectText: 'Teuer, aber der Fluss bleibt klar. Akzeptanz +1 Punkt.',
        effect: { budgetChange: -14, acceptanceChange: 1 }
      },
      {
        text: 'In kleinen Schüben spülen (8 Forschungspunkte)',
        cost: 0,
        researchCost: 8,
        effectText: 'Der Fluss bekommt neuen Sand und Kies. Gewässergüte +1 Punkt.',
        effect: { researchChange: -8, wrrlChange: 1 }
      }
    ]
  }
];

export const STAKEHOLDER_QUESTS_DATA: Quest[] = [
  {
    id: 'quest_schoellershammer',
    title: 'Schoellershammer Pfad',
    description: 'Beende den Vollbetrieb der Papierfabrik Schoellershammer in der Bilanz.',
    status: 'available',
    stage: 0,
    task: { type: 'factory', modes: ['Umrüstung', 'Stilllegung', 'Renaturierung'] },
    reward: { research: 6, nature: 15, acceptance: 5 }
  },
  {
    id: 'quest_mikroschadstoffe',
    title: 'Mikroschadstoffe drosseln',
    description: 'Baue ein Kläranlagen-Upgrade im mittleren Flusssegment, um pharmazeutische Rückstände abzufangen.',
    status: 'available',
    stage: 0,
    task: { type: 'build', ids: ['klaerwerk_upgrade'], count: 1, area: 'Mittellauf' },
    reward: { budget: 4, research: 2, nature: 20, acceptance: 5 }
  },
  {
    id: 'quest_rurtalbahn',
    title: 'Rurtalbahn Ausbau',
    description: 'Errichte einen Rurtalbahn-Haltepunkt südlich von Schoellershammer, etwa bei Kreuzau, Nideggen oder Heimbach.',
    status: 'available',
    stage: 0,
    task: { type: 'build', ids: ['rurtalbahn_halt'], count: 1, area: 'Süden' },
    reward: { budget: 2, research: 1, nature: 10, acceptance: 8 }
  },
  {
    id: 'quest_wanderfische',
    title: 'Freie Bahn ab Linnich',
    description: 'Mache den Unterlauf durchgängig: drei Fischpässe, Sohlgleiten oder Altarme zwischen Linnich und Schophoven.',
    status: 'available',
    stage: 0,
    task: { type: 'build', ids: ['sohlgleite', 'fischpass', 'altarm'], count: 3, area: 'Unterlauf' },
    reward: { budget: 4, nature: 15 }
  },
  {
    id: 'quest_erholung',
    title: 'Die Rur erleben',
    description: 'Schaffe drei verschiedene Angebote für Gäste: Kanuverleih, Campingplatz, Öko-Tourismus oder Besucherzentrum.',
    status: 'available',
    stage: 0,
    task: { type: 'build', ids: ['kanuverleih', 'campingplatz', 'oeko_tourismus', 'besucherzentrum'], count: 3, distinct: true },
    reward: { research: 4, nature: 10 }
  },
  {
    id: 'quest_auenband',
    title: 'Das grüne Band',
    description: 'Pflanze vier Auenwälder entlang der Rur, damit Tiere wieder wandern können.',
    status: 'available',
    stage: 1,
    task: { type: 'build', ids: ['auenwald'], count: 4 },
    reward: { research: 5, nature: 25 }
  },
  {
    id: 'quest_flutschutz',
    title: 'Platz für das Hochwasser',
    description: 'Gib der Rur im Mittellauf Raum: zwei Polder oder Deichrückverlegungen bei Düren.',
    status: 'available',
    stage: 1,
    task: { type: 'build', ids: ['polder', 'deichrueck'], count: 2, area: 'Mittellauf' },
    reward: { budget: 5, nature: 15, acceptance: 3 }
  },
  {
    id: 'quest_eisvogel',
    title: 'Revier für den Eisvogel',
    description: 'Lege im Oberlauf drei Nisthilfen oder entfesselte Ufer an.',
    status: 'available',
    stage: 1,
    task: { type: 'build', ids: ['eisvogel_nist', 'ufer_entfesselung'], count: 3, area: 'Oberlauf' },
    reward: { budget: 4, nature: 20 }
  },
  {
    id: 'quest_energiewende',
    title: 'Strom aus dem Rurtal',
    description: 'Bringe den Anteil erneuerbarer Energien auf 45 %. Windrad, Solarpark, Wasserkraft und das Energiewende-Konzept helfen.',
    status: 'available',
    stage: 2,
    task: { type: 'value', key: 'renewableEnergy', target: 45, ids: ['solarpark', 'windkraft'] },
    reward: { budget: 6, nature: 15 }
  },
  {
    id: 'quest_biber',
    title: 'Zurück am Bach: der Biber',
    description: 'Richte im Oberlauf zwei Biber-Schutzstationen ein.',
    status: 'available',
    stage: 1,
    task: { type: 'build', ids: ['biber_station'], count: 2, area: 'Oberlauf' },
    reward: { research: 4, nature: 20 }
  },
  {
    id: 'quest_lachs',
    title: 'Der Lachs kehrt heim',
    description: 'Erforsche das Lachsprogramm NRW und baue eine Lachs-Zuchtstation.',
    status: 'available',
    stage: 2,
    task: { type: 'build', ids: ['lachs_zucht'], count: 1 },
    reward: { budget: 6, nature: 40, acceptance: 3 }
  },
  {
    id: 'quest_klima',
    title: 'Klimaziel fürs Rurtal',
    description: 'Senke den CO₂-Ausstoß auf höchstens 60 t. Windrad, Solarpark, Rurtalbahn und Auenwald helfen.',
    status: 'available',
    stage: 3,
    task: { type: 'value', key: 'co2Footprint', target: 60, ids: ['windkraft', 'solarpark'] },
    reward: { research: 6, nature: 30, acceptance: 3 }
  },
  {
    id: 'quest_oberlauf',
    title: 'Wilder Oberlauf',
    description: 'Setze zwischen Rursee und Kreuzau sechs Maßnahmen für Kies, Totholz, Altarme oder freie Ufer um.',
    status: 'available',
    stage: 2,
    task: { type: 'build', ids: ['kiesbett', 'totholz', 'altarm', 'ufer_entfesselung'], count: 6, area: 'Oberlauf' },
    reward: { budget: 8, nature: 35 }
  },
  {
    id: 'quest_vielfalt',
    title: 'Vorbild für ganz Europa',
    description: 'Zeige, was möglich ist: 16 verschiedene Arten von Maßnahmen im Rurtal.',
    status: 'available',
    stage: 3,
    task: { type: 'variety', count: 16 },
    reward: { nature: 40 }
  },
  {
    id: 'quest_rueckbau',
    title: 'Vom Werk zur Wildnis',
    description: 'Erforsche das Fabrik-Transformationskonzept und renaturiere das Gelände von Schoellershammer.',
    status: 'available',
    stage: 3,
    task: { type: 'factory', modes: ['Renaturierung'] },
    reward: { nature: 50, acceptance: 3 }
  }
];

// ── Factory Mode Definitions ──────────────────────────────────────────────────
export type FactoryModeKey = 'Vollbetrieb' | 'Umrüstung' | 'Stilllegung' | 'Renaturierung';

export interface FactoryModeDefinition {
  label: string;
  icon: string;
  roundIncome: number;        // € per turn (positive = income, negative = cost)
  researchPerRound: number;   // 🧪 per turn
  wrrlEffectPerTurn: number;  // WRRL quality delta per turn on Düren water tiles
  acceptanceLevel: number;    // acceptance relative to Vollbetrieb; switching applies the difference
  switchCost: number;         // one-time budget cost to switch to this mode
  /** Rounds the mode stays locked after switching */
  cooldownRounds: number;
  description: string;
  flavor: string;
}

export const FACTORY_MODES: Record<FactoryModeKey, FactoryModeDefinition> = {
  Vollbetrieb: {
    label: 'Vollbetrieb',
    icon: '🏭',
    roundIncome: 6,
    researchPerRound: 0,
    wrrlEffectPerTurn: +0.45,   // pollutes river
    acceptanceLevel: 0,
    switchCost: 0,
    cooldownRounds: 0,
    description: '+6 € je Quartal, belastet den Fluss bei Düren',
    flavor: 'Die Papierindustrie läuft unter Volldampf für maximale Wirtschaftlichkeit.'
  },
  Umrüstung: {
    label: 'Umrüstung',
    icon: '🔧',
    roundIncome: 2,
    researchPerRound: 1,
    wrrlEffectPerTurn: 0,
    acceptanceLevel: +5,
    switchCost: 0,
    cooldownRounds: 2,
    description: '+2 € und +1 Forschungspunkt je Quartal, +5 Akzeptanz, keine Gewässerschäden mehr',
    flavor: 'Moderne Filteranlagen und ressourceneffiziente Kreisprozesse werden etabliert und schonen die Rur.'
  },
  Stilllegung: {
    label: 'Stilllegung',
    icon: '⏸️',
    roundIncome: 0,
    researchPerRound: 0,
    wrrlEffectPerTurn: 0,
    acceptanceLevel: -15,
    switchCost: 0,
    cooldownRounds: 1,
    description: 'Keine Einnahmen, −15 Akzeptanz (Arbeitsplätze), keine Gewässerschäden mehr',
    flavor: 'Eine temporäre Produktionspause entlastet das lokale Gewässerbiotop.'
  },
  Renaturierung: {
    label: 'Renaturierung',
    icon: '🌿',
    roundIncome: -2,
    researchPerRound: 0,
    wrrlEffectPerTurn: -0.55,   // purifies river
    acceptanceLevel: +5,
    switchCost: 4,
    cooldownRounds: 0,
    description: 'Kostet 4 € einmalig und 2 € je Quartal. +5 Akzeptanz, verbessert die Güte bei Düren und fördert den Lachs.',
    flavor: 'Vollständiger Rückbau und Renaturierung der Industriebrache am Dürener Mittellauf.'
  }
};

// ── Helper: Get effective building cost (applies research discounts) ──────────
/**
 * Returns the final cost of a building after applying:
 *  1. The BUILD action card's strength discount (str 3-4 → −1€, str 5 → −2€)
 *  2. Any unlocked ResearchNode.buildingCostReduction for this building
 *  3. The surcharge for every measure of the same kind already on the map
 */
export function getEffectiveCost(...args: Parameters<typeof buildingPrice>): number {
  return buildingPrice(...args).cost;
}

/** What a stronger action card takes off every measure, in €. */
export const cardDiscount = (strength: number) => (strength >= 5 ? 2 : strength >= 3 ? 1 : 0);

export function buildingPrice(
  building: BuildingType,
  buildCardStrength: number,
  unlockedNodes: ResearchNode[],
  grid: TileData[][]
) {
  const strDiscount = cardDiscount(buildCardStrength);
  const researchDiscount = unlockedNodes
    .filter(n => n.unlocked && n.buildingCostReduction?.buildingId === building.id)
    .reduce((sum, n) => sum + (n.buildingCostReduction?.reduction ?? 0), 0);
  const copies = grid.flat().filter(t => t.buildingId === building.id).length;
  const surcharge = copies * BALANCE.repeatSurcharge;
  const cost = Math.max(1, building.cost + surcharge - strDiscount - researchDiscount);
  return { cost, surcharge, strDiscount, researchDiscount };
}

// ── Helper: Rotate action cards (Arche Nova slide rule) ──────────────────────
/**
 * Applies the Arche Nova card slide rule:
 *  - Played card moves to position 0 / strength 1
 *  - All cards that were at a lower position than the played card
 *    advance one position (and gain +1 strength)
 * Returns the updated card array sorted by position.
 */
export function rotateActionCard(
  cards: ActionCard[],
  playedCardId: string
): ActionCard[] {
  const played = cards.find(c => c.id === playedCardId);
  if (!played) return cards;
  const oldPosition = played.position;

  const updated = cards.map(c => {
    if (c.id === playedCardId) {
      return { ...c, position: 0, strength: 1 };
    }
    if (c.position < oldPosition) {
      const newPos = c.position + 1;
      return { ...c, position: newPos, strength: newPos + 1 };
    }
    return c;
  });

  return [...updated].sort((a, b) => a.position - b.position);
}

const finalGoals = BALANCE.stages[BALANCE.stages.length - 1].goals;
export const TUTORIAL_STEPS = [
  {
    title: 'Ziel des Spiels',
    text: `Renaturiere die Rur bis Ende 2040. Für den Sieg brauchst du am Ende mindestens ${finalGoals.water} % Gewässergüte, ${finalGoals.continuity} % Durchgängigkeit und ${finalGoals.acceptance} % Akzeptanz. Du hast 60 Quartale Zeit.`
  },
  {
    title: 'Etappen',
    text: `Ende ${BALANCE.stages.slice(0, -1).map((s) => s.year).join(', ')} wird abgerechnet, und die Ziele steigen jedes Mal. Schaffst du eine Etappe, bekommst du Geld und Forschungspunkte. Verpasst du sie, sinkt die Akzeptanz um ${BALANCE.stageMissed} Punkte, und du spielst weiter.`
  },
  {
    title: 'Missionen und Sterne',
    text: `Für erfüllte Missionen rücken neue nach. Was du schon gebaut hast, zählt mit. Ein Sieg bringt einen Stern. Den zweiten gibt es, wenn du alle Etappen und ${BALANCE.stars.two.quests} Missionen schaffst, den dritten für ${BALANCE.stars.three.quests} Missionen und ${BALANCE.stars.three.water} % Gewässergüte (Schwer ${DIFFICULTIES.hard.starWater} %, Experte ${DIFFICULTIES.expert.starWater} %).`
  },
  {
    title: 'Einführung',
    text: 'Infoboxen führen dich durch das erste Quartal. Du schaltest sie im Hauptmenü vor jedem neuen Spiel ein oder aus und kannst sie jederzeit schließen.'
  },
  {
    title: 'Schwierigkeit',
    text: 'Vor jedem neuen Spiel wählst du im Hauptmenü eine Stufe. Sie bestimmt dein Startgeld, die Grundeinnahmen und wie schnell der Fluss ohne Maßnahmen leidet. Die Ziele sind überall gleich. Während einer Partie bleibt die Stufe fest.'
  },
  {
    title: 'Aktionen pro Quartal',
    text: 'Förderung und Forschung kannst du jeweils einmal pro Quartal ausspielen. Bauen, Pflanzen und Wasser bleiben beliebig oft nutzbar, solange dein Budget reicht.'
  },
  {
    title: 'Stärke der Aktionskarten',
    text: 'Gespielte Karten fallen auf Stärke 1. Die links davon rücken auf. Ab Stärke 3 kosten Maßnahmen 1 € weniger, bei Stärke 5 sogar 2 € weniger. Der Vorteil steht unten am Knopf.'
  },
  {
    title: 'Der Fluss unter Druck',
    text: 'Flussfelder ohne Maßnahme verlieren jedes Quartal an Güte, umso schneller, je höher das Klimarisiko ist. Es steigt jedes Jahr und bringt häufiger Ereignisse. Polder und Auen-Vitalisierung senken es.'
  },
  {
    title: 'Fluss und Wetter',
    text: `Wasser und Schadstoffe fließen nach Norden. Bei Niedrigwasser steigt die Belastung. Unter ${BALANCE.weather.lowWater} % Abfluss stehen Intensivbetrieb, Kanuverleih und Wasserkraft still, und die Papierfabrik verdient bis zu ${BALANCE.weather.millLoss} € weniger. Unter 60 % fällt auch die Ernte auf Weiden aus. Überschwemmungen verursachen Reparaturen, Produktionsausfälle und Unmut in Siedlungen und spülen Schlamm in unbebaute Flussfelder. Schäden, die du nicht bezahlen kannst, kosten je 1 € einen Punkt Akzeptanz. Auen gewinnen bis zu 3 Biotoppunkte. Polder brauchen Uferanschluss und freien Speicher. Bei Normalpegel fließen bis zu 2 Punkte pro Abschnitt zurück, bei Niedrigwasser bis zu 7. Im Sommer verdunstet ohne Regen bis zu 1 Punkt.`
  },
  {
    title: 'Stausee Obermaubach',
    text: `Der See startet mit 70 % und gewinnt ohne Dürre je Quartal 10 Prozentpunkte. Ab 50 % schützt er seine Seefelder vor zusätzlichem Güteverlust durch Dürre. An der Staumauer ist eine Entscheidung je Quartal frei: Bei Dürre hebt eine Abgabe von ${BALANCE.dam.release} Speicherpunkten für ein Quartal den Pegel ab dem Mittellauf um bis zu ${BALANCE.dam.boost} Punkte und spart 1 € bei der Bewässerung. Sonst kannst du auf ${BALANCE.dam.reserve} % absenken. Freier Platz nimmt jeder Flutwelle unterhalb der Mauer bis zu ${BALANCE.dam.hold} Punkte, den Oberlauf schützt er nicht. Ein voller See reicht für zwei Abgaben, ein abgesenkter nur für eine. Der Ausbau senkt den Verbrauch je Abgabe. Vergleiche vor jedem Quartal die Prognose für Regen und Dürre.`
  },
  {
    title: 'Kosten und Einnahmen',
    text: 'Jede weitere gleiche Maßnahme kostet 3 € mehr. Je Typ zählt der höchste aktive Ertrag. Ausbau und Rückbau bewegen die Baukarte.'
  },
  {
    title: 'Ausbau und Wartung',
    text: `Höfe, Wasserkraft und Besucherzentrum kosten pro Quartal 1 € auf Stufe 2 und 2 € auf Stufe 3. Beim Polder trägt das Land die Hälfte, beim Klärwerk werden die Kosten erstattet, solange es Schadstoffe filtert. Ein arbeitendes Klärwerk verbessert auch die nächsten ${BALANCE.plant.rows} Flussreihen dahinter. Die Staumauer kostet im Winter 1 oder 2 € und 1 € je Schleusenaktion. Ab ${BALANCE.dam.drinking} % Füllung verkauft eine ausgebaute Mauer Trinkwasser: ${BALANCE.dam.fee[1]} € pro Quartal auf Stufe 2, ${BALANCE.dam.fee[2]} € auf Stufe 3. Nach 20 Betriebsquartalen ist Wartung fällig, sonst arbeitet die Anlage wie auf Stufe 1. Ab 85 % Verschleiß kommt eine Warnung. In der Bilanz kannst du die automatische Wartung einschalten. Pausierte Anlagen kosten nichts und verschleißen nicht.`
  },
  {
    title: 'Aufträge und Förderung',
    text: `Unter „Missionen“ nimmst du Regionalaufträge mit Frist an, immer nur einen zur Zeit. Umweltförderung gibt es je Flussabschnitt: ${BALANCE.nature.kinds} verschiedene Naturmaßnahmen bringen dort 1 € pro Quartal, jede weitere Art 1 € mehr, höchstens ${BALANCE.nature.most} €. Dafür braucht der Abschnitt ${BALANCE.nature.quality} % Gewässergüte und darf keinen laufenden Intensivbetrieb haben.`
  },
  {
    title: 'Die Region entwickelt sich',
    text: `Orte wachsen, wenn genug Wasser da ist und die Akzeptanz bei 60 % oder höher liegt. An sauberen Abschnitten ab ${BALANCE.development.clean} % Güte kommen Ausflügler ans Ufer, mit Tourismusangebot schneller. Felder brauchen Wasser, Gewerbe braucht Forschung und erneuerbare Energie, Naturflächen brauchen Zeit; im Fluss verbessern gereifte Maßnahmen die Gewässergüte. Ein Hochwasser wirft alle anderen betroffenen Felder zurück. Ist ein Bereich im Durchschnitt weit genug, bringt er 1 € pro Quartal. Den Stand siehst du in der Bilanz.`
  },
  {
    title: 'Das Hex-Spielfeld',
    text: 'Die Karte folgt dem echten Lauf der Rur: vom Rursee in der Eifel (unten) über Heimbach, Kreuzau und Düren nach Jülich und Linnich (oben links). Schoellershammer liegt am rechten Ufer südlich von Düren. „Tal“ unten rechts zeigt die ganze Karte, ein Klick auf die Minikarte springt an jeden Ort. Kartendaten: © OpenStreetMap-Mitwirkende.'
  },
  {
    title: 'Spielstand',
    text: 'Deine Partie wird nach jedem Zug in diesem Browser gespeichert. Beim nächsten Start kannst du sie im Hauptmenü fortsetzen. Das öffnest du auch jederzeit über das Logo oben links. „Rückgängig“ gilt nur bis zum Schließen des Spiels.'
  },
  {
    title: 'Standorte und Gewässergüte',
    text: 'Maßnahmen im Fluss verbessern auch die Flussfelder daneben ein wenig. Wasser und Pflanzen bieten spezialisierte Maßnahmen. Bauen umfasst alle Kategorien. Helle Felder sind geeignet. Tippst du zuerst ein Feld an, zeigt „Passende Maßnahmen“ nur, was dort gebaut werden kann. Eine niedrigere Güteklasse bedeutet saubereres Wasser.'
  }
];
