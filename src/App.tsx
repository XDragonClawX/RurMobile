/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initialDesign, storeDesign, type Design } from './design';
import { sfx } from './audio';
import {
  BuildingType,
  ActionCard,
  TileData,
  Difficulty,
  GameStats,
  ResearchNode,
  Quest,
  Species,
  ClimateEvent,
  ClimateEventChoice,
} from './types';
import {
  BALANCE,
  buildingPrice,
  BUILDINGS_CATALOG,
  INITIAL_ACTION_CARDS,
  RESEARCH_TECH_TREE,
  BIOTOP_SPECIES,
  STAKEHOLDER_QUESTS_DATA,
  FACTORY_MODES,
  rotateActionCard,
} from './gameData';
import { GameEndScreen } from './components/GameEndScreen';
import { Playfield } from './components/Playfield';
import type { MapImpact } from './components/RurMap';
import { developmentNames } from './components/Development';
import { regionalDevelopment } from './development';
import { EventModal } from './components/EventModal';
import { MainMenu } from './components/MainMenu';
import { PlayerFeedback } from './components/PlayerFeedback';
import { Intro } from './components/Intro';
import { remember, seen } from './seen';
import { SALMON_CALL, SCENES, stageCall, valleys } from './story';
import { clearSave, hasOldSave, loadGame, saveGame, type Rolls } from './save';
import { reach, START } from './rurtal';
import { riverFlow } from './river';
import { seasonYear } from './seasons';
import { selectContract } from './regional';
import {
  beaverFloodStats,
  choiceAvailable,
  riverLosses,
  irrigationSurcharge,
  freeStorage,
  continuityScore,
  createGrid,
  emissions,
  endTurn,
  eventStrikes,
  extraIncome,
  fundingReward,
  researchReward,
  income,
  initialStats,
  neighbors,
  percent,
  placementProblem,
  manageFacility,
  pickEvent,
  preview,
  openQuests,
  operateDam,
  questProgress,
  rememberEvent,
  resolveChoice,
  rewardLabel,
  settleQuests,
  stageOf,
  starCount,
  withReward,
  switchFactory,
  terrainName,
  tileName,
  waterScore,
} from './rules';
import {
  GameFeedbackOverlay,
  GameNotification,
  GameNotificationDetail,
} from './components/GameFeedbackOverlay';
import { rememberTour, tourHints, tourSeen } from './components/Tour';


export default function App() {
  const [design, setDesign] = useState(initialDesign);
  const chooseDesign = (next: Design) => {
    setDesign(next);
    storeDesign(next);
    const url = new URL(location.href);
    url.searchParams.set('design', next);
    history.replaceState(null, '', url);
  };
  // ── States ──
  const [grid, setGrid] = useState<TileData[][]>([]);
  const [stats, setStats] = useState<GameStats>(initialStats);

  const [cards, setCards] = useState<ActionCard[]>(INITIAL_ACTION_CARDS);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [selectedCoord, setSelectedCoord] = useState<{ gx: number; gy: number } | null>({ gx: START.x, gy: START.y });

  const [researchNodes, setResearchNodes] = useState<ResearchNode[]>(RESEARCH_TECH_TREE);
  const [speciesList, setSpeciesList] = useState<Species[]>(BIOTOP_SPECIES);
  const [quests, setQuests] = useState<Quest[]>(STAKEHOLDER_QUESTS_DATA);
  const [activeOverlay, setActiveOverlay] = useState<'none' | 'wrrl' | 'ffh' | 'flood'>('none');

  const [series, setSeries] = useState(false);
  const [instantBuild, setInstantBuild] = useState(false);
  const [lastBuilt, setLastBuilt] = useState<{ gx: number; gy: number; at: number } | null>(null);
  const [lastImpact, setLastImpact] = useState<MapImpact | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<BuildingType | null>(null);

  // Undo Cache Stack
  const [undoHistory, setUndoHistory] = useState<
    {
      stats: GameStats;
      grid: TileData[][];
      cards: ActionCard[];
      researchNodes: ResearchNode[];
      speciesList: Species[];
      quests: Quest[];
    }[]
  >([]);

  // Modals / Overlays
  const [activeEvent, setActiveEvent] = useState<ClimateEvent | null>(null);
  const [notice, setNotice] = useState('');
  const [speciesToast, setSpeciesToast] = useState<{
    id: number;
    name: string;
    badge: string;
    note: string;
    pct: number;
    color: string;
  } | null>(null);
  const [pendingFeedback, setPendingFeedback] = useState<GameNotification | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const openFeedback = () => setFeedbackOpen(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.key === 'f' || e.key === 'F') && !feedbackOpen) {
        e.preventDefault();
        setFeedbackOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedbackOpen]);
  const [stagedAction, setStagedAction] = useState<
    | {
        type: 'play_card';
        payload: { cardId: string; reward: number; type: 'FUNDING' | 'RESEARCH' };
      }
    | {
        type: 'build_direct';
        payload: ReturnType<typeof preview>;
        projectedBudget: number;
      }
    | null
  >(null);
  useEffect(() => {
    // A dialog hides the notice, so its time starts afterwards.
    if (!notice || pendingFeedback) return;
    const timeout = setTimeout(() => setNotice(''), Math.max(3200, notice.length * 80));
    return () => clearTimeout(timeout);
  }, [notice, pendingFeedback]);
  useEffect(() => {
    if (!speciesToast || pendingFeedback) return;
    const timeout = setTimeout(() => setSpeciesToast(null), 5400);
    return () => clearTimeout(timeout);
  }, [speciesToast, pendingFeedback]);

  useEffect(() => setGrid(createGrid()), []);

  // ── Main menu and saved game ──
  const [menu, setMenu] = useState<'start' | 'open' | null>('start');
  const [oldSave] = useState(hasOldSave);
  /** A new number for every introduction, 0 while there is none. */
  const [tour, setTour] = useState(0);
  const endTour = () => {
    rememberTour();
    setTour(0);
  };
  /** The story: told once before the first new game, and again on request from the menu. */
  const [intro, setIntro] = useState<{ replay: boolean; guided: boolean } | null>(null);
  const [scene, setScene] = useState(0);
  const tellStory = (replay: boolean, guided = false) => {
    setScene(0);
    setIntro({ replay, guided });
  };
  const endStory = () => {
    remember('rurnova-intro');
    if (intro?.guided) setTour(Date.now());
    setIntro(null);
  };
  const begin = (guided: boolean) => {
    if (seen('rurnova-intro')) setTour(guided ? Date.now() : 0);
    else tellStory(false, guided);
  };
  /** A stored game other than the one on the map. */
  const [offer, setOffer] = useState(loadGame);
  /** False until this game may replace the stored one. */
  const ownsSave = useRef(false);
  const saveFailed = useRef(false);
  /** Undo keeps these. Otherwise it would be a way to get rid of bad events. */
  const rolls = useRef<Rolls>({});
  const speciesMilestones = useRef<Record<string, number>>({});
  const started = ownsSave.current || stats.round > 1 || undoHistory.length > 0;
  const openMenu = () => {
    setSelectedBuilding(null);
    // Before the first move, the previous game is still there.
    setOffer(started ? null : loadGame());
    setMenu('open');
  };
  const closeMenu = () => {
    setOffer(null);
    setMenu(null);
  };
  const newGame = (difficulty: Difficulty) => {
    setTour(0);
    ownsSave.current = false;
    rolls.current = {};
    setGrid(createGrid());
    setSelectedCoord({ gx: START.x, gy: START.y });
    setActiveOverlay('none');
    setNotice('');
    setSpeciesToast(null);
    setStats(initialStats(difficulty));
    setCards(INITIAL_ACTION_CARDS);
    setSelectedCardId(null);
    setSelectedBuilding(null);
    setSeries(false);
    setLastBuilt(null);
    setLastImpact(null);
    speciesMilestones.current = {};
    setResearchNodes(RESEARCH_TECH_TREE);
    setSpeciesList(BIOTOP_SPECIES);
    setQuests(STAKEHOLDER_QUESTS_DATA);
    setUndoHistory([]);
    closeMenu();
  };
  const handleContinue = () => {
    closeMenu();
    if (!offer) return;
    ownsSave.current = true;
    rolls.current = offer.rolls;
    // Whoever left during the first quarter gets the introduction again.
    setTour(offer.stats.round === 1 && !tourSeen() ? Date.now() : 0);
    setGrid(offer.grid);
    setStats(offer.stats);
    setCards(offer.cards);
    setResearchNodes(offer.researchNodes);
    setQuests(offer.quests);
    setActiveEvent(offer.event);
  };

  const film = useMemo(
    // The story shows the valley as it was handed over, not what the player has built since.
    () => intro && valleys(started ? createGrid(() => 0.5) : grid),
    [intro],
  );

  // Recalculates stats whenever grid changes
  useEffect(() => {
    if (grid.length === 0) return;

    const cells = grid.flat();
    const totalForests = cells.filter((t) => t.terrain === 'Auwald').length;
    const globalWrrlPerc = waterScore(grid);
    const avgFfh = Math.round(cells.reduce((sum, t) => sum + t.ffh_value, 0) / cells.length);

    const currentContinuity = continuityScore(grid);

    // Update species populations based on biotope goals
    const updatedSpecies = speciesList.map((sp) => {
      let pct = sp.pct;
      let locked = false;

      if (sp.name.includes('Bachforelle')) {
        // Boosted by Gravel Kieslaichbett & water quality of Upper segment
        const upperWaterCells = cells.filter((t) => reach(t.y) === 'Oberlauf' && t.terrain === 'Water');
        const avgUpperWrrl =
          upperWaterCells.reduce((acc, c) => acc + c.wrrl_quality, 0) / (upperWaterCells.length || 1);
        const wrrlCheck = avgUpperWrrl < 2.5;

        let countKiesbett = 0;
        grid.forEach((row) =>
          row.forEach((c) => {
            if (c.buildingId === 'kiesbett') countKiesbett++;
          }),
        );

        pct = Math.min(100, Math.max(10, 45 + (wrrlCheck ? 15 : -5) + countKiesbett * 10));
      }

      if (sp.name.includes('Biber')) {
        // Boosted by Auenwald count (>3) and Biber protector station
        let countForest = totalForests;
        let countBiberStation = 0;
        grid.forEach((row) =>
          row.forEach((c) => {
            if (c.buildingId === 'biber_station') countBiberStation++;
          }),
        );

        const isBiberManagementUnlocks = researchNodes.find((n) => n.id === 'biber_management')?.unlocked;

        pct = Math.min(
          100,
          Math.max(
            5,
            30 + (countForest >= 5 ? 15 : 0) + countBiberStation * 20 + (isBiberManagementUnlocks ? 10 : 0),
          ),
        );
      }

      if (sp.name.includes('Feuerfalter')) {
        // Boosted by Insektenhotel and extensive pastures
        let countHotels = 0;
        let countWeide = 0;
        grid.forEach((row) =>
          row.forEach((c) => {
            if (c.buildingId === 'insektenhotel') countHotels++;
            if (c.buildingId === 'extensive_weide') countWeide++;
          }),
        );

        pct = Math.min(100, Math.max(5, 20 + countHotels * 15 + countWeide * 12));
      }

      if (sp.name.includes('Eisvogel')) {
        // Boosted by Nisthilfen and Uferentfesselungen
        let countNisthilfe = 0;
        let countEntfesselung = 0;
        grid.forEach((row) =>
          row.forEach((c) => {
            if (c.buildingId === 'eisvogel_nist') countNisthilfe++;
            if (c.buildingId === 'ufer_entfesselung') countEntfesselung++;
          }),
        );

        pct = Math.min(100, Math.max(10, 55 + countNisthilfe * 15 + countEntfesselung * 10));
      }

      if (sp.name.includes('Lachs')) {
        // Unlock if continuity >= 60% & Zuchtstation built & factory transformed/modernized
        const zuchtBuilt = grid.some((row) => row.some((c) => c.buildingId === 'lachs_zucht'));
        const lachsForschung = researchNodes.find((n) => n.id === 'lachs_nrw')?.unlocked;
        const acceptableFactory = stats.paperFactoryMode !== 'Vollbetrieb';

        const satisfiesLocked = currentContinuity >= 60 && zuchtBuilt && acceptableFactory && lachsForschung;

        locked = !satisfiesLocked;
        pct = satisfiesLocked
          ? Math.min(
              100,
              Math.max(
                5,
                10 + (currentContinuity - 60) * 1.5 + (stats.paperFactoryMode === 'Renaturierung' ? 25 : 0),
              ),
            )
          : 2; // stays locked at 2% if criteria not met
      }

      return {
        ...sp,
        pct,
        locked,
      };
    });

    setSpeciesList(updatedSpecies);

    // Celebrate species sighting milestones once the player has started acting.
    const tierOf = (pct: number) => (pct >= 100 ? 100 : pct >= 75 ? 75 : pct >= 50 ? 50 : 0);
    if (stats.round > 1 || undoHistory.length > 0) {
      let milestone: { name: string; badge: string; note: string; pct: number; color: string } | null = null;
      for (const sp of updatedSpecies) {
        if (sp.locked) continue;
        const clean = sp.name.replace(' 🔒', '').split(' /')[0];
        const prev = speciesMilestones.current[clean] ?? 0;
        const isUnlock = sp.name.includes('Lachs') && prev === 0;
        const tier = isUnlock ? Math.max(10, tierOf(sp.pct)) : tierOf(sp.pct);
        if (tier > prev) {
          speciesMilestones.current[clean] = tier;
          if (isUnlock) {
            milestone = {
              name: clean,
              badge: 'Zurück in der Rur',
              note: 'Erste Junglachse ziehen wieder flussaufwärts!',
              pct: sp.pct,
              color: sp.dotColor,
            };
          } else if (tier === 100) {
            milestone = {
              name: clean,
              badge: 'Vollständig erholt',
              note: 'Die Art fühlt sich im gesamten Rurtal wieder heimisch.',
              pct: sp.pct,
              color: sp.dotColor,
            };
          } else if (tier === 75) {
            milestone = {
              name: clean,
              badge: 'Starker Bestand',
              note: 'Mehrere stabile Vorkommen entlang des Flusses bestätigt.',
              pct: sp.pct,
              color: sp.dotColor,
            };
          } else if (tier === 50) {
            milestone = {
              name: clean,
              badge: 'Wieder gesichtet',
              note: 'Erfolgreiche Sichtung dank deiner Renaturierungsmaßnahmen.',
              pct: sp.pct,
              color: sp.dotColor,
            };
          }
        }
      }
      if (milestone) {
        setSpeciesToast({ id: Date.now(), ...milestone });
        sfx.milestone();
      }
    } else {
      const seed: Record<string, number> = {};
      for (const sp of updatedSpecies) {
        if (!sp.locked) {
          const clean = sp.name.replace(' 🔒', '').split(' /')[0];
          seed[clean] = tierOf(sp.pct);
        }
      }
      speciesMilestones.current = seed;
    }

    // In the story she asked for this call.
    if (!stats.salmonHome && updatedSpecies.some((sp) => sp.name.includes('Lachs') && !sp.locked)) {
      setStats((prev) => ({ ...prev, salmonHome: true }));
      setPendingFeedback({
        type: 'call',
        title: 'Der Lachs ist da',
        subtitle: 'Die Rur ist frei genug für ihn. Du rufst Marlene Esser an, wie sie es wollte.',
        icon: '',
        call: SALMON_CALL,
        details: [],
      });
    }

    // Compute nature points from restoration benchmarks
    let computedNaturePoints = Math.round(globalWrrlPerc * 1.2 + avgFfh * 1.5 + currentContinuity * 0.8);

    setStats((prev) => ({
      ...prev,
      globalWrrl: globalWrrlPerc,
      globalFfh: avgFfh,
      continuity: currentContinuity,
      co2Footprint: emissions(grid, researchNodes),
      naturePoints: computedNaturePoints + prev.bonusNature,
    }));

    // Check Quests triggers
    const settled = settleQuests(quests, grid, { ...stats, co2Footprint: emissions(grid, researchNodes) });
    const { completed } = settled;
    if (completed.length) {
      setQuests(settled.quests);
      setStats((prev) => completed.reduce((state, q) => withReward(state, q.reward), prev));
      const before = openQuests(quests, stats.year).map((q) => q.id);
      const added = openQuests(settled.quests, stats.year).filter((q) => !before.includes(q.id));
      setNotice(
        (completed.length > 1 ? 'Missionen erfüllt: ' : 'Mission erfüllt: ') +
          completed.map((q) => q.title).join(', ') +
          (added.length ? '. Neu: ' + added.map((q) => q.title).join(', ') : ''),
      );
    }
  }, [grid, stats.paperFactoryMode, researchNodes]);

  // Runs after the recalculation above, so the last pass stores the settled values.
  useEffect(() => {
    if (offer || !grid.length) return;
    if (stats.gamePhase !== 'playing') {
      ownsSave.current = false;
      clearSave();
      return;
    }
    // Opening the game is not a move yet and must not replace an older save.
    if (!ownsSave.current && stats.round === 1 && !undoHistory.length) return;
    ownsSave.current = true;
    const saved = saveGame({
      grid,
      stats,
      cards,
      researchNodes,
      quests,
      event: activeEvent,
      rolls: rolls.current,
    });
    if (!saved && !saveFailed.current)
      setNotice('Dein Browser blockiert den Speicher. Die Partie wird nicht gespeichert.');
    saveFailed.current = !saved;
  }, [offer, grid, stats, cards, researchNodes, quests, activeEvent, undoHistory]);

  // ── Save Current State to Undo Cache ──
  const recordUndo = () => {
    // State updates replace arrays and objects, so snapshots can share unchanged data.
    setUndoHistory((prev) => [...prev, { stats, grid, cards, researchNodes, speciesList, quests }]);
  };

  const handleUndo = () => {
    if (undoHistory.length === 0) return;
    const previous = undoHistory[undoHistory.length - 1];

    setNotice('Aktion rückgängig gemacht');
    setSelectedCardId(null);
    setStats(previous.stats);
    setGrid(previous.grid);
    setCards(previous.cards);
    setResearchNodes(previous.researchNodes);
    setSpeciesList(previous.speciesList);
    setQuests(previous.quests);
    setSelectedBuilding(null);
    setLastImpact(null);

    setUndoHistory((prev) => prev.slice(0, -1));
    sfx.undo();
  };

  // ── Arche Nova Action Cards Slide Handler ──
  const handlePlayCard = (cardId: string) => {
    const card = cards.find((c) => c.id === cardId);
    if (!card || card.usedInRound === stats.round) return;

    if (['BUILD', 'HYDROLOGY', 'PLANT'].includes(card.type)) {
      setSelectedCardId(cardId);
      setSelectedBuilding(null);
      return;
    }

    const strength = card.strength;

    if (card.type === 'FUNDING') {
      const reward = fundingReward(card);
      setStagedAction({
        type: 'play_card',
        payload: { cardId, reward, type: 'FUNDING' },
      });
      setPendingFeedback({
        type: 'card',
        title: 'Finanzierung freigeben?',
        subtitle: `Stärke ${strength} · Einmal pro Quartal`,
        icon: card.emoji || '💶',
        badgeText: 'AKTION BESTÄTIGEN',
        requiresConfirmation: true,
        details: [{ label: 'Erwartetes Budget erhalten', value: `+${reward} €`, changeType: 'positive' }],
        flavorText:
          'Über Fördertöpfe der Europäischen Union und des Landes NRW fließen finanzielle Mittel in dein Projektbudget.',
      });
    } else if (card.type === 'RESEARCH') {
      const reward = researchReward(card);
      setStagedAction({
        type: 'play_card',
        payload: { cardId, reward, type: 'RESEARCH' },
      });
      setPendingFeedback({
        type: 'card',
        title: 'Forschungskampagne starten?',
        subtitle: `Stärke ${strength} · Einmal pro Quartal`,
        icon: card.emoji || '🧪',
        badgeText: 'AKTION BESTÄTIGEN',
        requiresConfirmation: true,
        details: [{ label: 'Erwartete Forschungspunkte', value: `+${reward}`, changeType: 'positive' }],
        flavorText:
          'Bürgerwissenschaftler und Institute erfassen wichtige Daten an der Rur zur Optimierung von Renaturierungsansätzen.',
      });
    }
  };

  // ── Execute Constructing / Building Measure on Map (Unified API for both direct click and button trigger) ──
  const handleBuildDirectly = (gx: number, gy: number, building: BuildingType): boolean => {
    const cell = grid[gy]?.[gx];
    if (!cell) return false;

    const reason = placementProblem(cell, building);
    if (reason) {
      setNotice(reason);
      sfx.alert();
      return false;
    }
    if (
      building.researchRequired &&
      !researchNodes.some((n) => n.id === building.researchRequired && n.unlocked)
    )
      return false;
    const result = preview(grid, stats, researchNodes, cell, building, activeBuildCard.strength);
    if (stats.budget < result.cost) {
      setNotice('Budget reicht nicht aus.');
      sfx.alert();
      return false;
    }
    const { cost, refund, target, changes } = result;
    if (instantBuild) {
      recordUndo();
      setGrid(result.next);
      setStats((prev) => ({ ...prev, ...changes }));
      const rotated = rotateActionCard(cards, activeBuildCard.id);
      setCards(rotated);
      const strength = rotated.find((c) => c.id === activeBuildCard.id)!.strength;
      const { stats: projected } = settleQuests(quests, result.next, { ...stats, ...changes });
      const repeat =
        series &&
        buildingPrice(building, strength, researchNodes, result.next).cost <= projected.budget;
      setLastBuilt({ gx, gy, at: Date.now() });
      const passBefore = stats.continuity;
      const passAfter = continuityScore(result.next);
      const dw = Number((target.wrrl_quality - cell.wrrl_quality).toFixed(1));
      const df = target.ffh_value - cell.ffh_value;
      const dc = passAfter - passBefore;
      const impactDeltas: MapImpact['deltas'] = [];
      if (dw !== 0) impactDeltas.push({ text: `Güte ${dw > 0 ? '+' : ''}${String(dw).replace('.', ',')}`, tone: dw > 0 ? 'pos' : 'neg' });
      if (df !== 0) impactDeltas.push({ text: `Biotop ${df > 0 ? '+' : ''}${df}`, tone: df > 0 ? 'pos' : 'neg' });
      if (dc > 0) impactDeltas.push({ text: `Durchg. +${dc}%`, tone: 'pos' });
      if (cost > 0) impactDeltas.push({ text: `−${cost} €`, tone: 'neutral' });
      const links = result.synergies.length
        ? neighbors(grid, gx, gy)
            .filter((n) => n.buildingId || n.cityName)
            .map((n) => ({ gx: n.x, gy: n.y }))
        : undefined;
      setLastImpact({ gx, gy, at: Date.now(), label: building.name.split(' /')[0], deltas: impactDeltas, links });
      const summary = [
        `${building.name} errichtet`,
        `−${cost} €` + (refund ? ` (+${refund} € Rabatt)` : ''),
        passAfter > passBefore ? `Durchgängigkeit +${passAfter - passBefore} %` : '',
        result.synergies.filter((s) => !s.startsWith('Rurtalbahn')).join(' · '),
      ]
        .filter(Boolean)
        .join(' · ');
      setNotice(summary);
      sfx.build(building.category);
      if (!repeat) {
        setSelectedBuilding(null);
        setSelectedCardId(null);
        setSeries(false);
      }
      return true;
    }
    const { surcharge, strDiscount, researchDiscount } = buildingPrice(
      building, activeBuildCard.strength, researchNodes, grid,
    );
    const calculation = [
      'Basis ' + building.cost,
      surcharge && 'Wiederholung +' + surcharge,
      strDiscount && 'Karte −' + strDiscount,
      researchDiscount && 'Forschung −' + researchDiscount,
    ].filter(Boolean).join(' · ');
    const details: GameNotificationDetail[] = [
      { label: calculation, value: cost + ' €' },
    ];
    if (refund) details.push({ label: 'Rurtalbahn-Rabatt', value: '+1 €', changeType: 'positive' });
    const delta = (label: string, before: number, after: number, suffix = '%') => {
      if (before !== after) details.push({ label, value: before + suffix + ' → ' + after + suffix });
    };
    // The grid effect grants these rewards after construction, never while previewing.
    const { completed, stats: projected } = settleQuests(quests, result.next, { ...stats, ...changes });
    for (const q of completed) {
      details.push({ label: 'Mission: ' + q.title, value: q.reward.budget ? '+' + q.reward.budget + ' €' : 'Erfüllt' });
    }
    for (const q of openQuests(quests, stats.year)) {
      if (q.task.type === 'value' || completed.some((c) => c.id === q.id)) continue;
      const [before, after] = [grid, result.next].map((map) => questProgress(q, map, stats));
      if (after.value > before.value)
        details.push({ label: 'Mission: ' + q.title, value: after.value + ' von ' + after.target });
    }
    delta('Budget', stats.budget, projected.budget, ' €');
    delta('Forschungspunkte', stats.researchPoints, projected.researchPoints, '');
    delta('Missionspunkte', stats.bonusNature, projected.bonusNature, '');
    const section = reach(gy);
    const beforeFlow = riverFlow(grid, stats)[section];
    const afterFlow = riverFlow(result.next, projected)[section];
    delta('Speicherkapazität · ' + section, beforeFlow.capacity, afterFlow.capacity, ' P.');
    delta('Entnahme · ' + section, beforeFlow.demand, afterFlow.demand, ' P.');
    delta('Abfluss · ' + section, beforeFlow.volume, afterFlow.volume);
    const improved = neighbors(grid, gx, gy).filter(
      (t) => t.terrain === 'Water' && result.next[t.y][t.x].wrrl_quality < t.wrrl_quality,
    );
    if (improved.length) details.push({ label: 'Nachbarfelder mit besserer Güte', value: String(improved.length) });
    if (building.id === 'biber_station') {
      const riskOrder = ['Niedrig', 'Mittel', 'Hoch'];
      const sheltered = result.next
        .flat()
        .filter((t) => riskOrder.indexOf(t.flood_risk) < riskOrder.indexOf(grid[t.y][t.x].flood_risk)).length;
      delta('Rückstau vor Ort', cell.impound ?? 0, target.impound ?? 0);
      delta('Feuchtigkeit vor Ort', cell.moisture, target.moisture);
      details.push({
        label: 'Lokal reduziertes Flutrisiko',
        value: sheltered ? sheltered + (sheltered === 1 ? ' Feld sofort' : ' Felder sofort') : 'Wächst ab nächstem Quartal',
        changeType: 'positive',
      });
    }
    const pass = continuityScore(result.next);
    delta('Durchgängigkeit', stats.continuity, pass);
    const goal = stageOf(stats).goals.continuity;
    if (pass > stats.continuity && pass < goal) {
      const remaining = Math.ceil((goal - pass) / BALANCE.continuityPerMeasure);
      details.push({ label: 'Bis zum Ziel der Durchgängigkeit', value: 'Noch ' + remaining });
    }
    delta('FFH vor Ort', cell.ffh_value, target.ffh_value);
    delta('Gewässerqualität gesamt', stats.globalWrrl, waterScore(result.next));
    delta('Akzeptanz', stats.citizenAcceptance, projected.citizenAcceptance);
    delta('Erneuerbare Energien', stats.renewableEnergy, changes.renewableEnergy);
    delta('CO₂', stats.co2Footprint, changes.co2Footprint, ' t');
    if (income[building.id])
      details.push(extraIncome(grid, building.id)
        ? { label: 'Einnahmen je Quartal', value: '+' + extraIncome(grid, building.id) + ' €' }
        : { label: 'Nur der erste Bau bringt Einnahmen', value: '+0 €' });
    setNotice('');
    setStagedAction({ type: 'build_direct', payload: result, projectedBudget: projected.budget });
    setPendingFeedback({
      type: 'build',
      title: building.name,
      subtitle: 'Standort: ' + (cell.cityName || 'Feld ' + gx + ' / ' + gy),
      icon: building.icon,
      requiresConfirmation: true,
      synergies: result.synergies,
      details,
      flavorText: income[building.id] ? building.description : building.effect,
    });
    return true;
  };

  const handleConfirmStagedAction = () => {
    if (!stagedAction) return;

    let repeat = false;
    if (stagedAction.type === 'play_card') {
      const { cardId, reward, type } = stagedAction.payload;
      const card = cards.find((c) => c.id === cardId);
      if (!card || card.usedInRound === stats.round) return;
      recordUndo();

      // Apply effects
      if (type === 'FUNDING') {
        setStats((prev) => ({
          ...prev,
          budget: prev.budget + reward,
        }));
      } else if (type === 'RESEARCH') {
        setStats((prev) => ({
          ...prev,
          researchPoints: prev.researchPoints + reward,
        }));
      }

      // Card sliding sequence (Arche Nova rule via rotateActionCard helper)
      setCards(
        rotateActionCard(cards, cardId).map((c) =>
          c.id === cardId ? { ...c, usedInRound: stats.round } : c,
        ),
      );
      setNotice(type === 'FUNDING' ? 'Förderung: +' + reward + ' €' : 'Forschungspunkte: +' + reward);
      sfx.card(type);
    } else {
      recordUndo();
      const { next, changes, target } = stagedAction.payload;
      const prevTile = grid[target.y]?.[target.x];
      const passBefore = stats.continuity;
      const passAfter = continuityScore(next);
      setGrid(next);
      setStats((prev) => ({ ...prev, ...changes }));
      const stamp = Date.now();
      setLastBuilt({ gx: target.x, gy: target.y, at: stamp });
      const bInfo = BUILDINGS_CATALOG.find((b) => b.id === target.buildingId);
      const bName = bInfo?.name ?? 'Maßnahme';
      const impactDeltas: MapImpact['deltas'] = [];
      if (prevTile) {
        const dw = Number((target.wrrl_quality - prevTile.wrrl_quality).toFixed(1));
        const df = target.ffh_value - prevTile.ffh_value;
        if (dw !== 0) impactDeltas.push({ text: `Güte ${dw > 0 ? '+' : ''}${String(dw).replace('.', ',')}`, tone: dw > 0 ? 'pos' : 'neg' });
        if (df !== 0) impactDeltas.push({ text: `Biotop ${df > 0 ? '+' : ''}${df}`, tone: df > 0 ? 'pos' : 'neg' });
      }
      if (passAfter > passBefore) impactDeltas.push({ text: `Durchg. +${passAfter - passBefore}%`, tone: 'pos' });
      if (stagedAction.payload.cost > 0) impactDeltas.push({ text: `−${stagedAction.payload.cost} €`, tone: 'neutral' });
      const links = stagedAction.payload.synergies.length
        ? neighbors(grid, target.x, target.y)
            .filter((n) => n.buildingId || n.cityName)
            .map((n) => ({ gx: n.x, gy: n.y }))
        : undefined;
      setLastImpact({ gx: target.x, gy: target.y, at: stamp, label: bName.split(' /')[0], deltas: impactDeltas, links });
      const rotated = rotateActionCard(cards, activeBuildCard.id);
      setCards(rotated);
      const strength = rotated.find((c) => c.id === activeBuildCard.id)!.strength;
      repeat = series && !!selectedBuilding &&
        buildingPrice(selectedBuilding, strength, researchNodes, next).cost <= stagedAction.projectedBudget;
      setNotice(bName + ' errichtet');
      sfx.build(bInfo?.category);
    }
    if (!repeat) {
      setSelectedBuilding(null);
      setSelectedCardId(null);
      setSeries(false);
    }
    setPendingFeedback(null);
    setStagedAction(null);
  };

  const handleCancelStagedAction = () => {
    setStagedAction(null);
    setPendingFeedback(null);
  };

  // ── Factory Mode Selection ──
  const handleFactoryModeChange = (mode: 'Vollbetrieb' | 'Umrüstung' | 'Stilllegung' | 'Renaturierung') => {
    const modeDef = FACTORY_MODES[mode];
    if (mode === stats.paperFactoryMode || stats.factoryCooldown > 0 || stats.budget < modeDef.switchCost)
      return;
    if (mode === 'Renaturierung' && !researchNodes.some((n) => n.id === 'schoeller_renat' && n.unlocked))
      return;
    recordUndo();

    setStats(switchFactory(stats, mode));

    setNotice('Schoellershammer: ' + mode);
  };

  // ── Research Node Unlock ──
  const handleUnlockResearch = (id: string) => {
    const node = researchNodes.find((n) => n.id === id);
    if (
      !node ||
      node.unlocked ||
      stats.researchPoints < node.cost ||
      !node.requirements.every((r) => researchNodes.some((n) => n.id === r && n.unlocked))
    )
      return;

    recordUndo();

    const updatedNodes = researchNodes.map((n) => {
      if (n.id === id) {
        return {
          ...n,
          unlocked: true,
          progress: 100,
        };
      }
      return n;
    });

    setResearchNodes(updatedNodes);
    setStats((prev) => {
      // Energiewende or other research effects
      let renewAdd = 0;
      if (id === 'green_energy_tech') renewAdd = 15;

      return {
        ...prev,
        researchPoints: prev.researchPoints - node.cost,
        renewableEnergy: percent(prev.renewableEnergy + renewAdd),
        citizenAcceptance: percent(prev.citizenAcceptance + (id === 'zerkall_faserzentrum' ? 10 : 0)),
      };
    });

    setNotice('Erforscht: ' + node.name);
    sfx.unlock();
  };

  // ── Turn Change Loop (Season increment, budgets, climate storms trigger) ──
  const handleEndTurn = () => {
    recordUndo();

    const turn = endTurn(grid, stats, researchNodes);
    const { mode, baseIncome, measures, protest, irrigationCost, waterLevel, net, stage } = turn.report;
    const { climateRisk, co2Footprint } = turn.stats;
    setSelectedBuilding(null);
    setSelectedCardId(null);
    // The report would only pause a notice of the old quarter. New ones follow after this.
    setNotice('');
    setGrid(turn.grid);
    setStats(turn.stats);
    if (turn.over) {
      if (turn.stats.gamePhase === 'end_win') sfx.win();
      else sfx.loss();
      return;
    }
    sfx.turn(turn.stats.season, turn.stats.storm || turn.report.flooded > 0);
    if (stage?.met) setTimeout(() => sfx.milestone(), 260);

    // Trigger seasonal report popup
    const seasonIcons = ['🌸', '☀️', '🍂', '❄️'];
    const currentSeasonIcon = seasonIcons[stats.season];

    const signed = (value: number) => (value < 0 ? '−' : '+') + Math.abs(value) + ' €';
    const breakdown: GameNotificationDetail[] = [
      { label: 'Einnahmen Basis', value: signed(baseIncome), changeType: baseIncome ? 'positive' : 'neutral' },
    ];
    const entry = (label: string, value: number) => {
      if (value) breakdown.push({ label, value: signed(value), changeType: value > 0 ? 'positive' : 'negative' });
    };
    entry(`Schoellershammer (${mode.label})`, mode.roundIncome);
    entry('Einkünfte aus Maßnahmen', measures);
    entry('Betriebskosten', -turn.report.upkeep);
    entry('Zuschuss für Reinigung', turn.report.subsidy);
    entry('Umweltförderung', turn.report.nature);
    entry('Trinkwasser aus Obermaubach', turn.report.drinking);
    entry('Regionalentwicklung', turn.report.development);
    entry('Automatische Wartung', -turn.report.service);
    const order = turn.report.order;
    if (order?.won) entry(order.contract.name, order.budget);
    entry('Protestgebühr', -protest);
    const { losses } = turn.report;
    entry('Bewässerungskosten (Dürre)', -irrigationCost);
    entry('Reparaturen nach Hochwasser', -losses.repairs);
    entry('Ernte- und Produktionsausfall', -losses.production);
    entry('Ausfälle bei Niedrigwasser', -losses.shortage);
    const details: GameNotificationDetail[] = [];
    if (order) details.push({
      label: order.contract.name,
      value: order.won ? 'Erfüllt · +' + order.budget + ' €' + (order.research ? ' · +' + order.research + ' FP' : '')
        : order.expired ? 'Frist abgelaufen' : order.progress + ' / ' + order.contract.target,
      changeType: order.won ? 'positive' : order.expired ? 'negative' : 'neutral',
    });
    if (turn.report.service) details.push({
      label: 'Automatische Wartung', value: signed(-turn.report.service), changeType: 'neutral',
    });
    if (turn.report.flooded) details.push({
      label: 'Überflutete Felder',
      value: String(turn.report.flooded) + (losses.acceptance ? ' · Akzeptanz −' + losses.acceptance : ''),
      changeType: losses.cost || losses.acceptance ? 'negative' : 'neutral',
    });
    if (turn.report.unpaid) details.push({
      label: 'Unbezahlte Schäden', value: turn.report.unpaid + ' € · Akzeptanz −' + turn.report.unpaid, changeType: 'negative',
    });
    // Only when a kind starts to pay, not every quarter it does.
    const paid = regionalDevelopment(grid);
    regionalDevelopment(turn.grid).forEach((d, i) => {
      const more = d.income - paid[i].income;
      if (more > 0) details.push({
        label: developmentNames[d.kind] + ' gewachsen', value: '+' + more + ' € je Quartal', changeType: 'positive',
      });
    });
    const held = turn.report.river.Mittellauf.dam;
    if (held) details.push({
      label: 'Flut in Obermaubach gehalten', value: held + ' Punkte', changeType: 'positive',
    });
    if (losses.habitat) details.push({
      label: 'Überflutete Auen', value: losses.habitat + ' · je +3 Biotoppunkte', changeType: 'positive',
    });
    const evaporated = Object.values(turn.report.river).reduce((sum,r) => sum + r.evaporation, 0);
    if (evaporated) details.push({ label: 'Verdunstung', value: evaporated + ' Punkte', changeType: 'neutral' });
    const stored = Object.values(turn.report.river).reduce((sum, r) => sum + r.captured - r.discharge, 0);
    if (stored) details.push({
      label: stored > 0 ? 'Wasser zurückgehalten' : 'Aus Rückhalt abgegeben',
      value: Math.abs(stored) + ' Punkte',
      changeType: 'positive',
    });
    const reached = {
      water: waterScore(turn.grid),
      continuity: turn.report.continuity,
      acceptance: Math.max(0, stats.citizenAcceptance - losses.acceptance - turn.report.unpaid),
    };
    if (stage) {
      const goal = (label: string, value: number, target: number) =>
        details.push({
          label,
          value: value + ' % / ' + target + ' %' + (value >= target ? ' ✓' : ' ✗'),
          changeType: value >= target ? 'positive' : 'negative',
        });
      goal('Gewässergüte', reached.water, stage.goals.water);
      goal('Durchgängigkeit', reached.continuity, stage.goals.continuity);
      goal('Akzeptanz', reached.acceptance, stage.goals.acceptance);
      details.push(
        stage.met
          ? { label: 'Belohnung', value: rewardLabel(stage.reward), changeType: 'positive' }
          : { label: 'Enttäuschte Bürger', value: '−' + BALANCE.stageMissed + ' % Akzeptanz', changeType: 'negative' },
      );
      const offered = openQuests(quests, stats.year).length;
      const added = openQuests(quests, turn.stats.year).length - offered;
      if (added > 0) details.push({ label: 'Neue Missionen', value: String(added) });
    }
    const next = stageOf(turn.stats);
    details.push({
      label: 'Netto-Quartalsbudget',
      value: signed(net),
      changeType: net < 0 ? 'negative' : 'positive',
    });
    const earnedResearch=mode.researchPerRound+turn.report.research;
    for (const t of turn.grid.flat()) {
      if ((t.wear === 85 || t.wear === 95) && t.wear !== grid[t.y][t.x].wear) details.push({
        label: 'Wartung bald nötig · ' + t.x + ' / ' + t.y,
        value: t.wear + ' % Verschleiß' + (t.buildingId === 'wasserkraft' && t.level === 3 ? ' · danach −8 Durchgängigkeit' : ''),
        changeType: 'negative',
      });
    }
    const due = turn.grid.flat().filter(t=>t.wear===100 && (grid[t.y][t.x].wear??0)<100);
    if (due.length) details.push({
      label:'Wartung fällig · Bilanz',
      value:due.map(t=>t.x+' / '+t.y).join(', '),
      changeType:'negative',
    });
    if (earnedResearch)
      details.push({ label: 'Forschungspunkte', value: '+' + earnedResearch, changeType: 'positive' });
    const beaver = beaverFloodStats(turn.grid);
    if (beaver.dams > 0 && beaver.protectedTiles > 0)
      details.push({
        label: 'Biber-Rückstau (Flutschutz)',
        value: `${beaver.protectedTiles} Felder · Ø ${beaver.avgImpound} %`,
        changeType: 'positive',
      });
    if (stats.damAction)
      details.push({
        label: 'Stausee Obermaubach',
        value: turn.stats.reservoir + ' %' + ((stats.damLevel ?? 1) > 1 ? ' · 1 € Schleusengebühr' : stats.damAction === 'release' ? ' · 1 € gespart' : ''),
      });
    if (waterLevel < 100 || (turn.stats.droughtRounds ?? 0) > 0)
      details.push({
        label: 'Rur-Pegel (Dürre)',
        value:
          waterLevel +
          ' %' +
          ((turn.stats.droughtRounds ?? 0) > 0
            ? ` · noch ${turn.stats.droughtRounds} Quartal${turn.stats.droughtRounds === 1 ? '' : 'e'}`
            : ' · erholt sich'),
        changeType: 'negative',
      });
    // The report on a stage is long enough without these two.
    if (!stage) details.push(
      { label: 'CO₂-Ausstoß', value: co2Footprint + ' t', changeType: co2Footprint < 100 ? 'positive' : 'negative' },
      { label: 'Klimarisiko', value: climateRisk + ' %', changeType: climateRisk < 45 ? 'positive' : 'neutral' },
    );

    setPendingFeedback({
      type: 'season',
      title: stage
        ? 'Etappe ' + turn.stats.stages.length + (stage.met ? ' geschafft!' : ' verpasst')
        : 'Quartal abgeschlossen!',
      subtitle: `${seasonYear(stats)} beendet, jetzt kommt ${seasonYear(turn.stats)}`,
      icon: currentSeasonIcon,
      call: stage ? stageCall(stats.stages.length, stage.goals, reached) : undefined,
      breakdown,
      details,
      flavorText: `${stage ? 'Neue Ziele' : 'Ziele'} bis Ende ${next.year}: ${next.goals.water} % Gewässergüte, ${next.goals.continuity} % Durchgängigkeit und ${next.goals.acceptance} % Akzeptanz.`,
    });

    const [strike, pick] = (rolls.current[stats.round] ??= [Math.random(), Math.random()]);
    if (eventStrikes(climateRisk, strike)) {
      const event = pickEvent(turn.grid, turn.stats, pick);
      setStats(rememberEvent(turn.stats, event.id));
      setActiveEvent(event);
      sfx.alert();
    }
  };

  // ── Handle Climate Event Choice ──
  const handleResolveEvent = (choice: ClimateEventChoice) => {
    if (!activeEvent || !choiceAvailable(grid, stats, choice)) return;
    // The event belongs to this quarter: undo restores the entire turn.
    const result = resolveChoice(grid, stats, choice);
    setGrid(result.grid);
    setStats(result.stats);
    setActiveEvent(null);
    sfx.click();
  };

  const activeBuildCard =
    cards.find((c) => c.id === selectedCardId) ?? cards.find((c) => c.type === 'BUILD')!;
  return (
    <div className="game" data-design={design}>
      {grid.length > 0 && (
        <Playfield
          onFeedback={openFeedback}
          calm={!feedbackOpen && !pendingFeedback && !activeEvent && !menu && !intro}
          film={film && { ...SCENES[scene], grid: film[SCENES[scene].valley] }}
          onMenu={openMenu}
          design={design}
          grid={grid}
          stats={stats}
          cards={cards}
          quests={quests}
          species={speciesList}
          nodes={researchNodes}
          selected={selectedCoord}
          confirming={pendingFeedback?.type === 'build'}
          series={series}
          toggleSeries={() => setSeries(!series)}
          instantBuild={instantBuild}
          toggleInstantBuild={() => setInstantBuild((v) => !v)}
          lastBuilt={lastBuilt}
          lastImpact={lastImpact}
          building={selectedBuilding}
          activeCard={activeBuildCard}
          overlay={activeOverlay}
          setOverlay={setActiveOverlay}
          onUnlock={handleUnlockResearch}
          onMode={handleFactoryModeChange}
          onContract={id => {
            const next = selectContract(stats, id);
            if (next === stats) return;
            recordUndo();
            setStats(next);
          }}
          onReserve={serviceReserve => {
            recordUndo();
            setStats({ ...stats, serviceReserve });
          }}
          onFacility={(tile,action)=>{
            const build=cards.find(c=>c.type==='BUILD')!;
            const result=manageFacility(grid,stats,tile,action,build.strength);
            if(!result) return;
            recordUndo();
            setGrid(result.grid);
            setStats(result.stats);
            if(action==='upgrade'||action==='remove') setCards(rotateActionCard(cards,build.id));
            const stamp=Date.now();
            if(action==='upgrade') setLastBuilt({gx:tile.x,gy:tile.y,at:stamp});
            const actionLabel=({upgrade:'Ausgebaut',remove:'Zurückgebaut',service:'Gewartet',toggle:tile.paused?'In Betrieb':'Pausiert'})[action];
            const nextTile=result.grid[tile.y]?.[tile.x];
            const fDeltas:MapImpact['deltas']=[];
            if(nextTile){
              const dw=Number((nextTile.wrrl_quality-tile.wrrl_quality).toFixed(1));
              const df=nextTile.ffh_value-tile.ffh_value;
              if(dw!==0) fDeltas.push({text:`Güte ${dw>0?'+':''}${String(dw).replace('.',',')}`,tone:dw>0?'pos':'neg'});
              if(df!==0) fDeltas.push({text:`Biotop ${df>0?'+':''}${df}`,tone:df>0?'pos':'neg'});
            }
            if(result.cost>0) fDeltas.push({text:`−${result.cost} €`,tone:'neutral'});
            if(action==='service' && nextTile) fDeltas.push({text:'Zustand 100%',tone:'pos'});
            setLastImpact({gx:tile.x,gy:tile.y,at:stamp,label:actionLabel,deltas:fDeltas});
            setNotice(actionLabel+(result.cost?' · −'+result.cost+' €':''));
            if(action==='upgrade') sfx.upgrade();
            else if(action==='service') sfx.service();
            else if(action==='remove') sfx.remove();
            else sfx.click();
          }}
          onDam={(action) => {
            const next = operateDam(stats, action);
            if (next === stats) return;
            recordUndo();
            setStats(next);
            sfx.dam();
          }}
          onAction={handlePlayCard}
          onBuild={(b) => {
            setSeries(false);
            setSelectedBuilding(b);
          }}
          onPlace={(gx, gy, b) => {
            setSeries(false);
            setSelectedCoord({ gx, gy });
            if (handleBuildDirectly(gx, gy, b)) setSelectedBuilding(b);
          }}
          onNavigate={(gx, gy) => setSelectedCoord({ gx, gy })}
          onSelect={(gx, gy) => {
            setSelectedCoord({ gx, gy });
            // An unsuitable replacement must never leave the old purchase armed.
            if (selectedBuilding && !handleBuildDirectly(gx, gy, selectedBuilding)) {
              handleCancelStagedAction();
            }
          }}
          onTurn={handleEndTurn}
          onUndo={handleUndo}
          canUndo={!!undoHistory.length}
          tour={tour}
          endTour={endTour}
        />
      )}
      {notice && !pendingFeedback && (
        <div role="status" className="notice">
          {notice}
        </div>
      )}
      {speciesToast && !pendingFeedback && !activeEvent && (
        <div role="status">
          <button
            key={speciesToast.id}
            type="button"
            className="rur-species-toast"
            style={{ '--species-color': speciesToast.color } as React.CSSProperties}
            onClick={() => setSpeciesToast(null)}
            title="Meldung ausblenden"
          >
            <span className="rur-species-dot" aria-hidden="true" />
            <span className="rur-species-copy">
              <strong>
                {speciesToast.name} <em>{speciesToast.badge}</em>
              </strong>
              <small>{speciesToast.note}</small>
            </span>
            <b>{speciesToast.pct} %</b>
          </button>
        </div>
      )}
      {activeEvent && !pendingFeedback && (
        <EventModal
          event={activeEvent}
          storageSpace={100 - stats.reservoir}
          impact={(choice) => {
            const next = resolveChoice(grid, stats, choice);
            const flow = riverFlow(next.grid, next.stats);
            const loss = riverLosses(next.grid, next.stats, flow);
            if (choice.effect.droughtRounds) {
              const cost = loss.shortage + irrigationSurcharge(next.grid, next.stats);
              return `Rur-Pegel ${next.stats.waterLevel} % · anfangs −${cost} € je Quartal für Bewässerung und Ausfälle`;
            }
            const space = freeStorage(grid,stats,choice);
            return [
              'Überflutete Felder: ' + loss.flooded,
              flow.Mittellauf.dam && 'Obermaubach hält ' + flow.Mittellauf.dam + ' Punkte zurück',
              space && space + ' Speicherpunkte frei',
              loss.cost && 'Ausfälle und Reparaturen: −' + loss.cost + ' €',
              loss.acceptance && 'Akzeptanz −' + loss.acceptance,
              loss.habitat && 'Auenbonus auf ' + loss.habitat + ' Feldern',
            ].filter(Boolean).join(' · ');
          }}
          budget={stats.budget}
          researchPoints={stats.researchPoints}
          available={(choice) => choiceAvailable(grid, stats, choice)}
          onChoice={handleResolveEvent}
          onFeedback={openFeedback}
          hint={tour ? tourHints.event : undefined}
        />
      )}

      {menu && (
        <MainMenu
          onFeedback={openFeedback}
          design={design}
          chooseDesign={chooseDesign}
          game={offer?.stats ?? (started ? stats : null)}
          unsaved={!offer && saveFailed.current}
          note={
            menu === 'start' && oldSave
              ? 'Neue Karte: Deine alte Partie passt nicht mehr darauf. Du startest ein neues Spiel.'
              : undefined
          }
          onPlay={handleContinue}
          difficulty={stats.difficulty}
          onNew={(next, guided) => {
            // The untouched map behind the menu already is a new game.
            if (started || offer || next !== stats.difficulty) newGame(next);
            else closeMenu();
            begin(guided);
          }}
          onStory={() => tellStory(true)}
          onClose={menu === 'open' ? closeMenu : undefined}
        />
      )}

      {intro && <Intro scene={scene} onScene={setScene} replay={intro.replay} onEnd={endStory} />}

      <GameFeedbackOverlay
        notification={pendingFeedback}
        onClose={() => setPendingFeedback(null)}
        onConfirm={handleConfirmStagedAction}
        onCancel={handleCancelStagedAction}
        hint={tour ? tourHints[pendingFeedback?.type as keyof typeof tourHints] : undefined}
      />

      {(stats.gamePhase === 'end_win' || stats.gamePhase === 'end_collapse') && (
        <GameEndScreen
          onFeedback={openFeedback}
          won={stats.gamePhase === 'end_win'}
          stats={stats}
          speciesList={speciesList}
          quests={quests}
          stars={starCount(grid, stats, quests)}
          onRestart={() => newGame(stats.difficulty)}
        />
      )}
      {feedbackOpen && <PlayerFeedback stats={offer?.stats ?? (started || menu !== 'start' ? stats : null)} design={design}
        close={() => setFeedbackOpen(false)} />}
    </div>
  );
}
