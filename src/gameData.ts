/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BuildingType, ActionCard, Difficulty, ResearchNode, Quest, ClimateEvent, Species, TerrainType, TileData } from './types';

/** Central tuning values. Check changes with `npm run balance`. */
export const BALANCE = {
  /** All three must hold at the end of 2040. */
  goals: { water: 65, acceptance: 55, continuity: 60 },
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
  riverPressure: 0.00006,
  /** Chance of an event per quarter: base + climate risk (in %) * perRisk. */
  events: { base: 0.15, perRisk: 0.004 },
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
  }
> = {
  easy: {
    label: 'Leicht',
    note: 'Viel Geld, und der Fluss verzeiht Fehler.',
    startBudget: 35,
    baseIncome: 5,
    pressure: 0.5,
  },
  normal: {
    label: 'Normal',
    note: 'Das Geld reicht, wenn du regelmäßig baust.',
    startBudget: 25,
    baseIncome: 3,
    pressure: 1,
  },
  hard: {
    label: 'Schwer',
    note: 'Das Geld ist knapp, du brauchst einen Plan.',
    startBudget: 20,
    baseIncome: 2,
    pressure: 1.5,
  },
  expert: {
    label: 'Experte',
    note: 'Ohne frühe Einnahmen kaum zu schaffen.',
    startBudget: 20,
    baseIncome: 0,
    pressure: 2,
  },
};

export const BUILDINGS_CATALOG: BuildingType[] = [
  // 🌿 ecology
  {
    id: 'altarm',
    name: 'Altarm-Anschluss',
    cost: 8,
    category: 'ecology',
    icon: '〰️',
    description: 'Verbindet alte Flussschleifen wieder mit der Rur.',
    effect: 'FFH +15 vor Ort, Durchgängigkeit +8 Punkte.',
    allowedTerrain: ['Water', 'Auwald', 'Wiese'] as TerrainType[]
  },
  {
    id: 'auenwald',
    name: 'Auenwald',
    cost: 5,
    category: 'ecology',
    icon: '🌲',
    description: 'Pflanzt standortgerechte Erlen & Eschen am See/Flussufer.',
    effect: 'FFH +15, Feuchtigkeit +5, bindet CO₂.',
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
    effect: 'FFH +15, Bachforelle +10 Punkte.',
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
    cost: 10,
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
    effect: 'Ab dem nächsten Quartal: Klimarisiko −15 Punkte. Hilft bei Hochwasser.',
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
    cost: 6,
    category: 'water',
    icon: '⚗️',
    description: 'Puffert Schmutz- & Regenwassereintrag bei Extremwetter.',
    effect: 'Biotopsicherheit +5 Punkte.',
    allowedTerrain: ['Wiese', 'Acker', 'Gewerbe'] as TerrainType[]
  },

  // 🦫 fauna
  {
    id: 'biber_station',
    name: 'Biber-Schutzstation',
    cost: 5,
    category: 'fauna',
    icon: '🦫',
    description: 'Schafft Ruhezonen für den eurasischen Baumeister.',
    effect: 'Biberbestand +20 Punkte.',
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
    effect: 'Eisvogel +15, Akzeptanz +4 Punkte.',
    allowedTerrain: ['Auwald', 'Water'] as TerrainType[]
  },
  {
    id: 'insektenhotel',
    name: 'Insektenhotel & Blühstreifen',
    cost: 2,
    category: 'fauna',
    icon: '🌸',
    description: 'Nahrungs- & Nistplätze für heimische Bestäuber.',
    effect: 'Feuerfalter +15 Punkte.',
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
    effect: '+1 €/Quartal, Akzeptanz +4 Punkte.',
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
    effect: '+2 €/Quartal, Erneuerbare +10, lokale Gewässergüte sinkt.',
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
    effect: '+2 €/Quartal, belastet das Wasser auf gleicher Höhe.',
    allowedTerrain: ['Acker', 'Wiese'] as TerrainType[]
  },
  {
    id: 'extensive_weide',
    name: 'Extensive Viehweide',
    cost: 4,
    category: 'economy',
    icon: '🐄',
    description: 'Robustes Glanvieh erhält Offenländer ohne Kunstdünger.',
    effect: '+1 €/Quartal, FFH +5, Feuerfalter +12.',
    allowedTerrain: ['Wiese', 'Acker', 'Auwald'] as TerrainType[]
  },
  {
    id: 'klaerwerk_upgrade',
    name: 'Kläranlagen-Upgrade',
    cost: 14,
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
    effect: 'Biberbestand +10 Punkte. Voraussetzung für die Auen-Vitalisierung.',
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
        effectText: 'Ufernahe Weiden stehen unter Wasser. Akzeptanz −10 Punkte, FFH −3 Punkte.',
        effect: { acceptanceChange: -10, ffhChange: -3, natureChange: -4 }
      },
      {
        text: 'Notdeiche errichten lassen (6 €)',
        cost: 6,
        effectText: 'Schützt die Siedlungen. Die Akzeptanz bleibt stabil.',
        effect: { budgetChange: -6 }
      },
      {
        text: 'Eigene Flutpolder aktivieren (2 €)',
        cost: 2,
        requiredBuildingId: 'polder',
        effectText: 'Das Hochwasser weicht in deine Polder aus. Akzeptanz +2 Punkte, FFH +1 Punkt.',
        effect: { budgetChange: -2, acceptanceChange: 2, ffhChange: 1, natureChange: 4 }
      }
    ]
  },
  {
    id: 'duerre',
    title: 'Jahrhundert-Dürresommer',
    type: 'Klimakrise',
    description: 'Die Pegel der Rur fallen auf Rekordtiefststände! Das Wasser erwärmt sich rapide, Fische drohen zu ersticken.',
    choices: [
      {
        text: 'Tiefenwasser-Zuleitung anordnen (5 €)',
        cost: 5,
        effectText: 'Kühles Talsperrenwasser stabilisiert den Fluss. Gewässergüte +1 Punkt.',
        effect: { budgetChange: -5, wrrlChange: 1 }
      },
      {
        text: 'Wasserentnahme beschränken (kostenlos)',
        cost: 0,
        effectText: 'Industrie und Landwirte klagen lautstark. Akzeptanz −7 Punkte, FFH +1 Punkt.',
        effect: { acceptanceChange: -7, ffhChange: 1 }
      },
      {
        text: 'Not-Abfischung & Beschattung (3 🧪)',
        cost: 0,
        researchCost: 3,
        effectText: 'Dank Forschung überleben die Bachforellen. FFH +1 Punkt, 5 Naturpunkte.',
        effect: { researchChange: -3, ffhChange: 1, natureChange: 5 }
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
        text: 'Wissenschaftlicher Vortragsabend (3 🧪)',
        cost: 0,
        researchCost: 3,
        effectText: 'Fakten entkräften die Sorgen. Akzeptanz +1 Punkt.',
        effect: { researchChange: -3, acceptanceChange: 1 }
      }
    ]
  }
];

export const STAKEHOLDER_QUESTS_DATA: Quest[] = [
  {
    id: 'quest_schoellershammer',
    title: 'Schoellershammer Pfad',
    description: 'Beende den Vollbetrieb der Papierfabrik Schoellershammer in der Bilanz.',
    rewardText: '6 Forschungspunkte · 15 Naturpunkte · 5 % Akzeptanz',
    status: 'active',
    reward: { research: 6, nature: 15, acceptance: 5 }
  },
  {
    id: 'quest_mikroschadstoffe',
    title: 'Mikroschadstoffe drosseln',
    description: 'Baue ein Kläranlagen-Upgrade im mittleren Flusssegment, um pharmazeutische Rückstände abzufangen.',
    rewardText: '4 € · 2 Forschungspunkte · 20 Naturpunkte · 5 % Akzeptanz',
    status: 'available',
    requiredBuildingId: 'klaerwerk_upgrade',
    reward: { budget: 4, research: 2, nature: 20, acceptance: 5 }
  },
  {
    id: 'quest_rurtalbahn',
    title: 'Rurtalbahn Ausbau',
    description: 'Errichte einen Rurtalbahn-Haltepunkt südlich von Schoellershammer, etwa bei Kreuzau, Nideggen oder Heimbach.',
    rewardText: '2 € · 1 Forschungspunkt · 10 Naturpunkte · 8 % Akzeptanz',
    status: 'available',
    requiredBuildingId: 'rurtalbahn_halt',
    reward: { budget: 2, research: 1, nature: 10, acceptance: 8 }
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

export const TUTORIAL_STEPS = [
  {
    title: 'Willkommen bei RurNova!',
    text: 'Renaturiere die Rur bis Ende 2040. Für den Sieg brauchst du am Ende mindestens 65 % Gewässergüte, 60 % Durchgängigkeit und 55 % Akzeptanz. Du hast 60 Quartale Zeit.'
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
    title: 'Kosten und Einnahmen',
    text: 'Jede weitere gleiche Maßnahme kostet 3 € mehr, Abwechslung lohnt sich also. Einnahmen bringt je Art nur die erste Maßnahme.'
  },
  {
    title: 'Das Hex-Spielfeld',
    text: 'Die Karte folgt dem echten Lauf der Rur: vom Rursee in der Eifel (unten) über Heimbach, Kreuzau und Düren nach Jülich und Linnich (oben links). Schoellershammer liegt am rechten Ufer südlich von Düren. Das Kartensymbol unten rechts zeigt das ganze Tal, ein Klick auf die Minikarte springt an jeden Ort. Kartendaten: © OpenStreetMap-Mitwirkende.'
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
