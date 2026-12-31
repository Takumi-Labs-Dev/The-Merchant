//=============================================================================
// TM_Story.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.1.7 Quests, talks with Lily, journal, affection, trust.
 * @author Takumi Labs
 * @base TM_Shift
 * @base TM_Lily
 * @orderAfter TM_Craft
 * @orderAfter TM_Mercs
 * @orderAfter TM_Battle
 *
 * @help TM_Story.js
 *
 * Load order: ..., TM_Craft, TM_Mercs, TM_Battle, TM_Story, TM_UI.
 * Needs data/TM_Story.json (every quest, talk, name and reward) and
 * TM_Shift v0.13.1 or later. TM_Craft, TM_Mercs and TM_Traits are optional.
 *
 * TALKING: face Lily and press OK (or tap her) when no shift is running. A
 * quest talk starts if one is ready. Otherwise you can choose small talk, a
 * favor, or what other plugins add. She sparkles when she has something to
 * say, and goes to the room where a quest needs her.
 *
 * QUESTS: one main quest at a time, shown in one line on the side panel. The
 * journal in the menu has the rest. Nothing expires. What you have already
 * done counts at once.
 *
 * NEW GAME: the workbench, special orders and notice board stay closed until
 * the story opens them. A save from before this plugin keeps them open.
 *
 * ADD A QUEST (no code): add it to "quests" in the JSON.
 *   id, chapter, name    "day": earliest day (the chapter has one too)
 *   why                  the journal text while it is active
 *   after                the journal text when done (lines, may have "if")
 *   steps                done in order, see below
 *   reward               effects, see below
 * A step has "type" and "line" (the side panel, about 34 letters):
 *   talk     talk (id under "talks"), slots, place: "shop" or "tavern"
 *   bring    the same, and items: she takes the first one you have
 *   scene    talk: plays by itself
 *   shift    finish count shifts, station
 *   craft    recipe, quality, count
 *   sell     recipe or item, count. With neither: anything you crafted
 *   order    recipe, count. The letter comes again until you fill it
 *   floor    dungeon, floor. "home": true waits for the crew's report
 *   choice   flag: done once a talk has set it
 *   all      goals: a list of the goals above
 * Any step may have
 *   since: true    count only from the start of this step
 *   wait: 1        days to wait before it can happen
 *   already        for scene: the talk to play when the step after which it
 *                  comes was done before you were asked
 *   do             effects when the step is done
 *   weaken         {dungeon, perTry, max}: its guardian loses Health for each
 *                  failed try while this step is active
 * FAVORS are the same, with "offer" (lines) and "needs" (a quest that must be
 * done first).
 * Effects ("do", "reward", and on a line or an answer)
 *   affection, trust, gold, give {material: amount}, learn [recipes],
 *   supply [materials], open ["bench", "orders", "board"], dungeon,
 *   set {flag: value}, keep {id, name, text}, trip [trip report entries]
 *
 * LINES: {"who": "lily", "text": "..."}. No "who" means a narrator. A trait
 * version has the trait as its key: shy, bold, submissive, dominant,
 * teasing, reserved, tired, tireless, or two, such as "shy+submissive".
 *   "face"      her expression (see TM_CG.json)
 *   "if"        {flag: value}, or minAffection, minTrust: skip it otherwise
 *   "choices"   answers: text, set, do, beats (the lines that follow)
 *   "image"     a full picture over the map from this line on, until the talk
 *               ends or a line has another. "" takes it away. A 960x720 file
 *               in img/tm_cg/story/, without .png. The file has to exist.
 * {uncle}, {brother} and the other "names" in the JSON are filled in, so a
 * name is changed in one place.
 *
 * Script calls
 *   TM.Story.affection()  trust()          0 to 100
 *   TM.Story.addAffection(n, reason)       n may be negative. Returns the
 *   TM.Story.addTrust(n, reason)           change. Reasons: talk, quest,
 *                                          favor, choice
 *   TM.Story.flag(key)  setFlag(key, value)
 *   TM.Story.quest()                       id of the main quest, or null
 *   TM.Story.questDone(id)  chapter()
 *   TM.Story.addTalkOption(fn)             fn() returns [{name, run}]
 *   TM.Story.play(lines, onEnd)            plays lines when nothing else is
 *                                          happening
 *   TM.Story.text(line)                    its text for her traits
 *   TM.Story.talkWaits()                   a quest talk could happen now, in
 *                                          either room
 *   TM.Story.panelLine()                   the line on the side panel
 *   TM.Story.skip()                        testing: ends the current step
 *
 * Saved data: $gameSystem.tm.story
 *
 * @command openJournal
 * @text Open journal
 *
 * @command talkToLily
 * @text Talk to Lily
 * @desc For your own events. Facing her works without it.
 *
 * @command testSkip
 * @text TEST: finish the current quest step
 * @desc Testing only. Also skips waiting for a day.
 *
 * @param openEverything
 * @text TEST: everything open
 * @desc New games start with bench, orders, board and dungeons open.
 * @type boolean
 * @default false
 *
 * @param menuLabel
 * @text Journal in the menu
 * @desc Leave empty for no menu entry.
 * @type string
 * @default Journal
 *
 * @param wrapAt
 * @text Letters per line in talks
 * @type number
 * @default 66
 *
 * @param pictureHold
 * @text Picture alone, before its line
 * @desc In frames (60 is a second). OK or a tap skips it.
 * @type number
 * @default 75
 *
 * @param showSign
 * @text Show the shop sign on the shop map
 * @type boolean
 * @default true
 *
 * @param signX
 * @text Sign: middle, x
 * @type number
 * @default 480
 *
 * @param signY
 * @text Sign: top, y
 * @type number
 * @default 6
 */

var TM = TM || {};
TM.Story = TM.Story || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Story";
    const params = PluginManager.parameters(PLUGIN);
    const num = (key, fallback) =>
        params[key] === undefined || params[key] === ""
            ? fallback : Number(params[key]);
    const OPEN_ALL = String(params.openEverything || "false") === "true";
    const MENU_LABEL = params.menuLabel === undefined
        ? "Journal" : String(params.menuLabel).trim();
    const SHOW_SIGN = String(params.showSign || "true") !== "false";

    //-------------------------------------------------------------------------
    // Data file
    //-------------------------------------------------------------------------
    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmStory", "TM_Story.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmStory;
    };

    const config = () => window.$dataTmStory;
    const questOf = id => config().quests.find(q => q.id === id) || null;
    const favorOf = id => config().favors.find(f => f.id === id) || null;
    const chapterOf = id => config().chapters.find(c => c.id === id);
    const mercs = () => TM.Mercs && TM.Mercs.deepest ? TM.Mercs : null;
    const asList = value => value === undefined || value === null ? []
        : Array.isArray(value) ? value : [value];
    const clamp = value => Math.max(0, Math.min(100, value));

    //-------------------------------------------------------------------------
    // Saved data (plain objects only)
    //-------------------------------------------------------------------------
    const state = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const d = $gameSystem.tm.story = $gameSystem.tm.story || {};
        const fill = (key, make) => {
            if (d[key] === undefined) d[key] = make();
        };
        fill("affection", () => config().start.affection);
        fill("trust", () => config().start.trust);
        fill("flags", () => ({}));
        fill("done", () => ({}));       // quest id: day
        fill("favorsDone", () => ({})); // favor id: day
        fill("main", () => null);       // {id, step, day, base, early}
        fill("favor", () => null);      // the same, for the favor you do
        fill("nextFavor", () => config().favorFrom);
        fill("shifts", () => ({ shop: 0, tavern: 0 }));
        fill("sold", () => ({}));       // stock item id: amount
        fill("smallTold", () => ({}));  // small talk id: times
        fill("smallDay", () => 0);      // the last day it gave affection
        fill("waiting", () => []);      // reactions she has not said yet
        fill("reacted", () => ({}));    // reaction id: {day, times}
        fill("takings", () => []);      // gold of the last days
        fill("keepsakes", () => []);
        fill("pin", () => null);        // where she stays after a talk
        fill("weakened", () => 0);
        return d;
    };

    const setOpen = (what, open) => {
        if (what === "board") {
            if (mercs() && TM.Mercs.setOpen) TM.Mercs.setOpen("board", open);
        } else if (TM.Craft && TM.Craft.setOpen) {
            TM.Craft.setOpen(what, open);
        }
    };

    // Only a new game starts closed. Older saves keep what they had.
    const _setupNewGame = DataManager.setupNewGame;
    DataManager.setupNewGame = function() {
        _setupNewGame.call(this);
        pending = [];
        talk = null;
        state();
        for (const what of ["bench", "orders", "board"]) {
            setOpen(what, OPEN_ALL);
        }
        if (OPEN_ALL && mercs() && TM.Mercs.openDungeon) {
            ["cave", "mine"].forEach(id => TM.Mercs.openDungeon(id));
        }
    };

    const _extractSaveContents = DataManager.extractSaveContents;
    DataManager.extractSaveContents = function(contents) {
        _extractSaveContents.call(this, contents);
        pending = [];
        talk = null;
    };

    //-------------------------------------------------------------------------
    // Affection, trust, flags
    //-------------------------------------------------------------------------
    const change = (key, amount) => {
        const d = state();
        const before = d[key];
        d[key] = clamp(before + (Number(amount) || 0));
        return d[key] - before;
    };
    TM.Story.affection = () => state().affection;
    TM.Story.trust = () => state().trust;
    // reason is for plugins that wrap these
    TM.Story.addAffection = (amount, reason) => change("affection", amount);
    TM.Story.addTrust = (amount, reason) => change("trust", amount);

    TM.Story.flag = key => state().flags[key];
    TM.Story.setFlag = (key, value) => { state().flags[key] = value; };

    TM.Story.questDone = id => !!state().done[id];

    // A choice you skipped with the testing tool reads as its default
    const flagOr = key => state().flags[key] === undefined
        ? config().defaults[key] : state().flags[key];
    const fits = test => !test || Object.entries(test).every(([key, value]) =>
        key === "minAffection" ? TM.Story.affection() >= value
            : key === "minTrust" ? TM.Story.trust() >= value
                : flagOr(key) === value);

    //-------------------------------------------------------------------------
    // Lines
    //-------------------------------------------------------------------------
    const fillNames = text => String(text).replace(/\{(\w+)\}/g, (all, key) =>
        key === "sign" ? fillNames(flagOr("sign"))
            : config().names[key] || all);

    const TRAITS = ["shy", "bold", "submissive", "dominant", "teasing",
        "reserved", "tired", "tireless"];
    const hasTrait = id => !!(TM.Traits && TM.Traits.is && TM.Traits.is(id));

    // The version with the most matching traits, else the neutral text
    TM.Story.text = line => {
        if (typeof line === "string") return fillNames(line);
        let best = line.text || "";
        let score = 0;
        for (const key of Object.keys(line)) {
            const parts = key.split("+");
            if (parts.length > score && parts.every(
                p => TRAITS.includes(p) && hasTrait(p))) {
                best = line[key];
                score = parts.length;
            }
        }
        return fillNames(best);
    };

    const wrap = (text, width) => {
        const rows = [""];
        for (const word of text.split(" ")) {
            const last = rows[rows.length - 1];
            if (last && last.length + 1 + word.length > width) rows.push(word);
            else rows[rows.length - 1] = last ? last + " " + word : word;
        }
        return rows;
    };

    //-------------------------------------------------------------------------
    // Effects. Returns what to tell the player.
    //-------------------------------------------------------------------------
    const recipeName = id => {
        const r = window.$dataTmCraft &&
            window.$dataTmCraft.recipes.find(x => x.id === id);
        return r ? r.name : id;
    };
    const materialName = id => {
        const m = window.$dataTmCraft &&
            window.$dataTmCraft.materials.find(x => x.id === id);
        return m ? m.name : id;
    };

    const apply = (effects, reason) => {
        const news = [];
        const signed = n => (n < 0 ? "" : "+") + n;
        for (const e of asList(effects).filter(x => fits(x.if))) {
            if (e.affection) {
                news.push("Affection " + signed(
                    TM.Story.addAffection(e.affection, reason)));
            }
            if (e.trust) {
                news.push("Trust " + signed(
                    TM.Story.addTrust(e.trust, reason)));
            }
            if (e.gold) {
                $gameParty.gainGold(e.gold);
                news.push(e.gold + TextManager.currencyUnit);
            }
            if (TM.Craft && TM.Craft.give) {
                for (const [id, n] of Object.entries(e.give || {})) {
                    const added = TM.Craft.give(id, n);
                    if (added > 0) news.push(added + " " + materialName(id));
                }
                for (const id of asList(e.learn)) {
                    if (TM.Craft.learn(id)) {
                        news.push("Recipe: " + recipeName(id));
                    }
                }
                for (const id of asList(e.supply)) {
                    TM.Craft.supply(id);
                    news.push("The supplier now sells " + materialName(id));
                }
            }
            for (const what of asList(e.open)) {
                setOpen(what, true);
                news.push(config().openNews[what]);
            }
            if (e.dungeon && mercs()) {
                TM.Mercs.openDungeon(e.dungeon);
                news.push(config().openNews[e.dungeon]);
            }
            for (const [key, value] of Object.entries(e.set || {})) {
                TM.Story.setFlag(key, value);
            }
            if (e.keep && !state().keepsakes.some(k => k.id === e.keep.id)) {
                state().keepsakes.push(Object.assign({}, e.keep));
                news.push("Keepsake: " + fillNames(e.keep.name));
            }
            if (mercs() && TM.Mercs.addStory) {
                for (const trip of asList(e.trip).filter(t => fits(t.if))) {
                    TM.Mercs.addStory(trip.key, {
                        dungeon: trip.dungeon, floor: trip.floor,
                        when: trip.when || "clear", repeat: !!trip.repeat,
                        lines: trip.lines.map(fillNames) });
                }
                asList(e.endTrip).forEach(key => TM.Mercs.removeStory(key));
            }
        }
        return news.filter(Boolean);
    };

    //=========================================================================
    // Quests
    //=========================================================================
    // What a goal counts. Totals since the start of the game.
    const COUNTS = {
        shift: g => g.station ? state().shifts[g.station]
            : state().shifts.shop + state().shifts.tavern,
        craft: g => TM.Craft ? TM.Craft.crafted(g.recipe, g.quality) : 0,
        sell: g => g.item ? state().sold[g.item] || 0
            : TM.Craft ? TM.Craft.sold(g.recipe) : 0,
        order: g => TM.Craft ? TM.Craft.ordered(g.recipe) : 0,
        choice: g => state().flags[g.flag] === undefined ? 0 : 1,
        // Without "home" the crew only has to be out of the dungeon
        floor: g => !mercs() ? 0
            : g.home || !TM.Mercs.away() ? TM.Mercs.reported(g.dungeon)
                : TM.Mercs.deepest(g.dungeon)
    };
    const TALKS = ["talk", "bring", "scene"];

    const goalsOf = step => step.type === "all" ? step.goals : [step];
    const needOf = goal => goal.type === "floor" ? goal.floor
        : goal.count || 1;
    const snapshot = step => step.since
        ? goalsOf(step).map(g => COUNTS[g.type](g)) : null;
    const goalLeft = (goal, i, track) => COUNTS[goal.type](goal) -
        (track.base ? track.base[i] || 0 : 0) < needOf(goal);
    const goalsMet = (step, track) => !TALKS.includes(step.type) &&
        !goalsOf(step).some((g, i) => goalLeft(g, i, track));

    const defOf = (kind, track) =>
        kind === "main" ? questOf(track.id) : favorOf(track.id);
    const stepOf = (kind, track) => {
        const def = track && track.step >= 0 ? defOf(kind, track) : null;
        return def ? def.steps[track.step] || null : null;
    };

    const enterStep = (kind, track, index) => {
        const step = defOf(kind, track).steps[index];
        track.step = index;
        track.day = TM.Time.day();
        track.base = snapshot(step);
        if (!TALKS.includes(step.type)) track.early = goalsMet(step, track);
    };

    const nextQuest = () => config().quests.find(q => !state().done[q.id]);
    const dayOf = quest =>
        Math.max(quest.day || 1, chapterOf(quest.chapter).day || 1);

    // The main quest. step is -1 while it waits for its day.
    const mainTrack = () => {
        const d = state();
        if (d.main && !d.done[d.main.id] && questOf(d.main.id)) return d.main;
        const next = nextQuest();
        d.main = next ? { id: next.id, step: -1, day: TM.Time.day(),
            base: null, early: false } : null;
        return d.main;
    };
    const trackOf = kind => kind === "main" ? mainTrack() : state().favor;

    const startQuest = track => {
        const quest = questOf(track.id);
        apply(quest.start, "quest");
        enterStep("main", track, 0);
    };

    TM.Story.quest = () => { const t = mainTrack(); return t && t.id; };
    TM.Story.chapter = () => {
        const next = nextQuest();
        return next ? next.chapter
            : config().chapters[config().chapters.length - 1].id;
    };

    const tell = lines => {
        const text = lines.filter(Boolean).flatMap(
            line => wrap(fillNames(line), num("wrapAt", 66))).join("\n");
        if (text) pending.push(() => begin([{ plain: text }], null, false));
    };

    const finishTrack = (kind, track) => {
        const d = state();
        const def = defOf(kind, track);
        const news = apply(def.reward, kind === "main" ? "quest" : "favor");
        if (kind === "main") {
            d.done[track.id] = TM.Time.day();
            d.main = null;
        } else {
            d.favorsDone[track.id] = TM.Time.day();
            d.favor = null;
        }
        const next = kind === "main" ? nextQuest() : null;
        if (TM.Sound) TM.Sound.play("page");
        tell([(kind === "main" ? "Quest complete: " : "Favor done: ") +
            fillNames(def.name) + ".",
            news.length ? news.join(", ") + "." : "",
            !next ? "" : dayOf(next) > TM.Time.day()
                ? "The story goes on from day " + dayOf(next) + "."
                : next.chapter !== def.chapter
                    ? "Chapter " + next.chapter + ": " + fillNames(
                        chapterOf(next.chapter).name) + "."
                    : "New quest: " + fillNames(next.name) + "."]);
    };

    const finishStep = (kind, track) => {
        const def = defOf(kind, track);
        const step = def.steps[track.step];
        if (step.weaken && mercs()) {
            TM.Mercs.weaken(step.weaken.dungeon, 0);
            state().weakened = 0;
        }
        const news = apply(step.do, kind === "main" ? "quest" : "favor");
        if (track.step + 1 < def.steps.length) {
            if (news.length) tell([news.join(", ") + "."]);
            enterStep(kind, track, track.step + 1);
        } else {
            finishTrack(kind, track);
        }
    };

    // Can this talk happen now? here: does it also match the room you are in
    const talkReady = (step, track, here) => {
        if (!step || !TALKS.includes(step.type)) return false;
        if (track.day + (step.wait || 0) > TM.Time.day()) return false;
        if (step.slots && !step.slots.includes(TM.Time.slotKey())) return false;
        if (step.type === "bring" && !carried(step)) return false;
        return !here || !step.place ||
            step.place === TM.Shift.stationHere();
    };
    const carried = step =>
        step.items.find(id => TM.Stock.count(id) > 0) || null;

    // Quest letters come back until you have filled one
    const keepOrder = goal => {
        if (!TM.Craft || !TM.Craft.addOrder || !goal.recipe) return;
        const open = (($gameSystem.tm.craft || {}).orders || []);
        if (!open.some(o => o.recipe === goal.recipe)) {
            TM.Craft.addOrder(goal.recipe, goal.quality || "plain");
        }
    };

    const updateGuardian = step => {
        const rule = step.weaken;
        if (!rule || !mercs() || !TM.Mercs.failed) return;
        const percent = Math.min(rule.max,
            rule.perTry * TM.Mercs.failed(rule.dungeon, 3));
        if (percent !== state().weakened) {
            state().weakened = percent;
            TM.Mercs.weaken(rule.dungeon, percent);
        }
    };

    const beatsOf = (step, track) => config().talks[
        step.already && track.early ? step.already : step.talk] || [];

    // Moves the story on by at most one thing. True if it did something.
    const updateTrack = kind => {
        const track = trackOf(kind);
        if (!track) return false;
        if (track.step < 0) {
            if (dayOf(questOf(track.id)) > TM.Time.day()) return false;
            startQuest(track);
            return true;
        }
        const step = stepOf(kind, track);
        if (!step) { // the data file has fewer steps than this save
            finishTrack(kind, track);
            return true;
        }
        if (step.type === "scene") {
            if (!talkReady(step, track, true)) return false;
            begin(beatsOf(step, track), () => finishStep(kind, track), false);
            return true;
        }
        if (TALKS.includes(step.type)) return false;
        if (goalsMet(step, track)) {
            finishStep(kind, track);
            return true;
        }
        updateGuardian(step);
        goalsOf(step).forEach((g, i) => {
            if (g.type === "order" && goalLeft(g, i, track)) keepOrder(g);
        });
        return false;
    };

    //-------------------------------------------------------------------------
    // The line on the side panel
    //-------------------------------------------------------------------------
    const lineOf = (kind, track) => {
        const step = stepOf(kind, track);
        if (!step) return "";
        if (track.day + (step.wait || 0) > TM.Time.day()) {
            return step.waitLine || step.line;
        }
        if (step.type === "all") {
            const goal = step.goals.find((g, i) => goalLeft(g, i, track));
            return goal && goal.line || step.line;
        }
        return step.type === "bring" && !carried(step) && step.needLine ||
            step.line;
    };

    TM.Story.panelLine = () => {
        const main = mainTrack();
        const favor = state().favor;
        const ready = main && main.step >= 0 &&
            main.day + ((stepOf("main", main) || {}).wait || 0) <=
                TM.Time.day();
        if (ready) return fillNames(lineOf("main", main));
        if (favor) return fillNames(lineOf("favor", favor));
        if (!main) return "";
        const day = main.step < 0 ? dayOf(questOf(main.id)) : 0;
        return fillNames(day > TM.Time.day() ? "Story: from day " + day
            : lineOf("main", main));
    };

    //=========================================================================
    // Playing lines. It runs on the map's event interpreter, so walking, the
    // menu, saving, customers and the clock all wait like for any event.
    //=========================================================================
    let talk = null;    // {list, onEnd, lily, face, image, hold}
    let pending = [];   // functions for the next quiet moment

    const ownFace = () => {
        const cg = ($gameSystem.tm.cg || {}).lily;
        return cg && cg.expression || null;
    };

    const picture = name =>
        ImageManager.loadBitmap("img/tm_cg/story/", name);

    const begin = (beats, onEnd, lily) => {
        beats.forEach(b => b.image && picture(b.image)); // ready in time
        talk = { list: beats.slice(), onEnd, lily, face: ownFace() };
        const interpreter = $gameMap._interpreter;
        interpreter.setup([{ code: 0, indent: 0, parameters: [] }], 0);
        interpreter.setWaitMode("tmStory");
        $gameTemp.clearDestination();
    };

    TM.Story.play = (beats, onEnd) => {
        pending.push(() => begin(beats, onEnd, false));
    };

    const ask = beat => {
        const list = beat.choices.filter(c => fits(c.if));
        const stop = list.findIndex(c => c.leave);
        $gameMessage.setChoices(list.map(c => fillNames(c.text)), 0, stop);
        $gameMessage.setChoiceCallback(n => {
            const pick = list[n];
            if (!pick) return;
            for (const [key, value] of Object.entries(pick.set || {})) {
                TM.Story.setFlag(key, value);
            }
            apply(pick.do, "choice");
            if (pick.beats) talk.list.unshift(...pick.beats);
            if (pick.run) pending.push(pick.run);
        });
    };

    // Shows the next line. False when there is none.
    const nextBeat = () => {
        const list = talk.list;
        while (list.length > 0) {
            const beat = list.shift();
            if (!fits(beat.if)) continue;
            if (beat.image !== undefined && beat.image !== talk.image) {
                talk.image = beat.image;
                if (talk.image) { // first the picture alone, then the line
                    talk.hold = num("pictureHold", 75);
                    list.unshift(beat);
                    return true;
                }
            }
            apply(beat.do, "talk");
            if (beat.face && TM.CG && TM.CG.setExpression) {
                TM.CG.setExpression("lily", beat.face);
            }
            const text = beat.plain || (beat.text
                ? wrap(TM.Story.text(beat), num("wrapAt", 66)).join("\n") : "");
            if (text) {
                if (beat.who) {
                    $gameMessage.setSpeakerName(
                        config().names[beat.who] || beat.who);
                }
                $gameMessage.add(text);
                const next = list[0];
                if (!beat.choices && next && next.choices && !next.text &&
                    fits(next.if)) ask(list.shift());
            }
            if (beat.choices) ask(beat);
            if ($gameMessage.isBusy()) return true;
        }
        return false;
    };

    const _updateWaitMode = Game_Interpreter.prototype.updateWaitMode;
    Game_Interpreter.prototype.updateWaitMode = function() {
        if (this._waitMode !== "tmStory") return _updateWaitMode.call(this);
        if ($gameMessage.isBusy()) return true;
        if (talk && talk.hold > 0) {
            talk.hold = Input.isTriggered("ok") || TouchInput.isTriggered()
                ? 0 : talk.hold - 1;
            return true;
        }
        if (talk && nextBeat()) return true;
        const done = talk;
        talk = null;
        this._waitMode = "";
        if (done) {
            if (TM.CG && TM.CG.setExpression) {
                TM.CG.setExpression("lily", done.face);
            }
            if (done.onEnd) done.onEnd();
        }
        return false;
    };

    //=========================================================================
    // Talking to Lily
    //=========================================================================
    // Nothing else is going on
    const quiet = () => {
        const scene = SceneManager._scene;
        const t = $gameTemp;
        return scene instanceof Scene_Map && !scene._tmFade && !talk &&
            !TM.Time.shift() && !$gameMessage.isBusy() &&
            !$gameMap.isEventRunning() && !$gamePlayer.isTransferring() &&
            !SceneManager.isSceneChanging() &&
            !t._tmSwapView && !t._tmSwap && !t._tmJoin && !t._tmCall &&
            !t._tmAfter && !t._tmLater && !t._tmDialog &&
            !t._tmScene && !t._tmDecide && // TM_Scenes, TM_Decisions
            (!t._tmSleep || t._tmSleep.stage === "beside") &&
            TM.Shift.variantMap($gameMap.mapId()) === $gameMap.mapId();
    };

    const KINDS = ["main", "favor"];
    const readyKind = here => KINDS.find(kind => {
        const track = trackOf(kind);
        const step = stepOf(kind, track);
        return !!step && step.type !== "scene" && talkReady(step, track, here);
    });

    TM.Story.talkWaits = () => !!readyKind(false);

    const nextFavor = () => {
        const d = state();
        if (d.favor || d.nextFavor > TM.Time.day()) return null;
        return config().favors.find(f => !d.favorsDone[f.id] &&
            (!f.needs || d.done[f.needs])) || null;
    };

    const hasNews = () => !TM.Time.shift() && (!!readyKind(true) ||
        state().waiting.length > 0 || !!nextFavor());

    // The least told one for this time of day
    const pickSmallTalk = () => {
        const told = id => state().smallTold[id] || 0;
        return config().smallTalk
            .filter(s => s.slot === TM.Time.slotKey())
            .reduce((a, b) => !a || told(b.id) < told(a.id) ? b : a, null);
    };

    const smallTalk = () => {
        const one = pickSmallTalk();
        if (!one) return;
        begin(one.beats, () => {
            const d = state();
            d.smallTold[one.id] = (d.smallTold[one.id] || 0) + 1;
            if (d.smallDay === TM.Time.day()) return;
            d.smallDay = TM.Time.day();
            TM.Story.addAffection(config().smallTalkAffection, "talk");
        }, true);
    };

    const takeFavor = favor => begin(favor.offer, () => {
        const d = state();
        d.favor = { id: favor.id, step: 0, day: 0, base: null, early: false };
        d.nextFavor = TM.Time.day() + config().favorEvery;
        enterStep("favor", d.favor, 0);
        tell(["Favor: " + fillNames(favor.name) + ".",
            lineOf("favor", d.favor) + "."]);
    }, true);

    const options = [];
    TM.Story.addTalkOption = option => {
        options.push(typeof option === "function" ? option : () =>
            !option.when || option.when() ? [{ name: option.label ||
                option.name, run: option.run }] : []);
    };
    const nameOf = value => typeof value === "function" ? value() : value;

    const talkMenu = () => {
        const favor = nextFavor();
        const lines = config().greetings[TM.Time.slotKey()];
        const rows = [{ text: "Small talk", run: smallTalk }];
        if (favor) {
            rows.push({ text: "Need a hand with anything?",
                run: () => takeFavor(favor) });
        }
        for (const o of options.flatMap(fn => fn() || [])) {
            rows.push({ text: nameOf(o.name), run: o.run });
        }
        rows.push({ text: "Never mind", leave: true });
        begin([Object.assign({ who: "lily" },
            lines[TM.Time.day() % lines.length], { choices: rows })],
            null, true);
    };

    const openTalk = () => {
        const d = state();
        const here = TM.Shift.stationHere();
        if (here) { // she stays here until the time of day changes
            d.pin = { when: TM.Time.day() + ":" + TM.Time.slot(),
                station: here };
        }
        const kind = readyKind(true);
        if (kind) {
            const track = trackOf(kind);
            const step = stepOf(kind, track);
            begin(beatsOf(step, track), () => {
                if (step.type === "bring") TM.Stock.take(carried(step));
                finishStep(kind, track);
            }, true);
        } else if (d.waiting.length > 0) {
            const { id, version } = d.waiting.shift();
            const reaction = config().reactions[id];
            begin(reaction ? reaction.talks[version] || reaction.talks[0]
                : [], null, true);
        } else {
            talkMenu();
        }
    };

    const lilyActor = () =>
        TM.Shift.lilyActor ? TM.Shift.lilyActor() : null;

    const lilyAt = (x, y) => {
        const actor = lilyActor();
        return !!actor && actor.x === x && actor.y === y;
    };

    // OK or a tap toward tile x, y
    const talkTo = (x, y) => {
        if (!lilyAt(x, y) || !quiet()) return false;
        $gameTemp.clearDestination();
        openTalk();
        return true;
    };

    // Across a counter or table: the tile beyond the one in front
    const talkAcross = (x, y) => {
        const closed = $gameMap.isCounter(x, y) ||
            ![2, 4, 6, 8].some(d => $gameMap.isPassable(x, y, d));
        return closed && $gameMap.eventsXy(x, y).length === 0 &&
            talkTo(2 * x - $gamePlayer.x, 2 * y - $gamePlayer.y);
    };

    const _triggerButtonAction = Game_Player.prototype.triggerButtonAction;
    Game_Player.prototype.triggerButtonAction = function() {
        if (Input.isTriggered("ok")) {
            const d = this.direction();
            const x = $gameMap.roundXWithDirection(this.x, d);
            const y = $gameMap.roundYWithDirection(this.y, d);
            if (talkTo(x, y) || talkAcross(x, y)) return true;
            // Right beside you, or on your tile, also counts, as long as
            // you do not face something else you can use
            const lily = lilyActor();
            const near = !!lily && Math.abs(lily.x - this.x) +
                Math.abs(lily.y - this.y) <= 1;
            const other = [[this.x, this.y], [x, y]].some(([ex, ey]) =>
                $gameMap.eventsXy(ex, ey).some(e =>
                    e.page() && e.list().length > 1));
            if (near && !other && talkTo(lily.x, lily.y)) return true;
        }
        return _triggerButtonAction.call(this);
    };

    for (const [name, reach] of [["triggerTouchActionD2", talkTo],
        ["triggerTouchActionD3", talkAcross]]) {
        const original = Game_Player.prototype[name];
        Game_Player.prototype[name] = function(x, y) {
            return reach(x, y) || original.call(this, x, y);
        };
    }

    //-------------------------------------------------------------------------
    // Where she is, and standing still while you talk
    //-------------------------------------------------------------------------
    const wantedRoom = () => {
        for (const kind of KINDS) {
            const track = trackOf(kind);
            const step = stepOf(kind, track);
            if (step && step.talk === "intro") return "shop"; // day 1
            if (step && step.place && step.type !== "scene" &&
                talkReady(step, track, false)) return step.place;
        }
        const pin = state().pin;
        return pin && pin.when === TM.Time.day() + ":" + TM.Time.slot()
            ? pin.station : null;
    };

    const _room = TM.Lily.room;
    TM.Lily.room = function() {
        const wanted = !TM.Time.shift() && wantedRoom();
        return wanted && TM.Shift.stationMap(wanted) > 0
            ? wanted : _room.apply(this, arguments);
    };

    TM.Shift.lilyWaits = () => hasNews();

    // While she walks she is drawn between two tiles: a tap on either is her
    const lilyDrawnAt = (x, y) => {
        const actor = lilyActor();
        return !!actor && Math.abs(actor._realX - x) < 1 &&
            Math.abs(actor._realY - y) < 1;
    };

    const _setDestination = Game_Temp.prototype.setDestination;
    Game_Temp.prototype.setDestination = function(x, y) {
        this._tmToLily = !!$gameMap && lilyDrawnAt(x, y);
        const actor = this._tmToLily ? lilyActor() : { x, y };
        _setDestination.call(this, actor.x, actor.y);
    };

    const NEAR = 3;
    const holdLily = () => {
        const actor = lilyActor();
        if (!actor || TM.Time.shift()) return;
        const dx = $gamePlayer.x - actor.x;
        const dy = $gamePlayer.y - actor.y;
        const talking = !!talk && talk.lily;
        // You tapped her and are on your way: she stops where she is
        const coming = !!$gameTemp._tmToLily && $gameTemp.isDestinationValid();
        if (!coming) {
            $gameTemp._tmToLily = false;
        } else if (!lilyAt($gameTemp.destinationX(),
            $gameTemp.destinationY())) {
            $gameTemp.setDestination(actor.x, actor.y);
        }
        // She lets you come to her when she has something to say
        if (talking || coming ||
            (hasNews() && Math.abs(dx) + Math.abs(dy) <= NEAR)) {
            actor._roamWait = Math.max(actor._roamWait || 0, 60);
        }
        if (coming && !actor.isMoving()) {
            actor._path = [];
            actor._goal = null;
            actor._claim = actor.x + "," + actor.y;
        }
        if (talking && !actor.isMoving()) {
            actor._path = [];
            actor._goal = null;
            actor._claim = actor.x + "," + actor.y;
            actor.setDirection(Math.abs(dx) > Math.abs(dy)
                ? (dx > 0 ? 6 : 4) : (dy > 0 ? 2 : 8));
        }
        // Needed in the other room: she leaves through the door
        if (!$gameTemp._tmSleep && TM.Shift.stationHere() &&
            TM.Lily.room() !== TM.Shift.stationHere()) actor._woke = true;
    };

    const _updateMap = Game_Map.prototype.update;
    Game_Map.prototype.update = function(sceneActive) {
        _updateMap.call(this, sceneActive);
        if (!TM.Time || !config()) return;
        holdLily();
        if (!sceneActive || !quiet()) return;
        if (pending.length > 0) {
            pending.shift()();
            return;
        }
        if (!updateTrack("main")) updateTrack("favor");
    };

    //=========================================================================
    // What she notices: sales, days, masterworks, injuries
    //=========================================================================
    const react = id => {
        const d = state();
        const rule = config().reactions[id];
        const last = d.reacted[id];
        if (!rule || d.waiting.some(w => w.id === id)) return;
        if (last && (!rule.every || last.day + rule.every > TM.Time.day())) {
            return;
        }
        const times = last ? last.times : 0;
        d.waiting.push({ id, version: times % rule.talks.length });
        d.reacted[id] = { day: TM.Time.day(), times: times + 1 };
    };

    const _recordItem = TM.Stock.recordItem;
    TM.Stock.recordItem = function(station, id) {
        _recordItem.apply(this, arguments);
        const d = state();
        d.sold[id] = (d.sold[id] || 0) + 1;
        d.sellout = d.sellout || {};
        if (station === "shop") d.sellout[id] = true;
    };

    // While the story waits for a crafted sale, one shopper per shift comes
    // for something you made. Otherwise luck could hold it up for days.
    const randomOf = list => list[Math.floor(Math.random() * list.length)];
    const sendBuyer = customers => {
        const step = stepOf("main", trackOf("main"));
        if (!step || step.type !== "sell") return;
        const fits = i => step.item ? i.id === step.item
            : i.recipe && (!step.recipe || i.recipe === step.recipe);
        const wares = TM.Stock.shelf("shop").filter(
            i => fits(i) && TM.Stock.has(i.id));
        const open = customers.filter(c => !c.result);
        if (wares.length === 0 || open.length === 0 ||
            open.some(c => wares.some(i => i.id === c.request))) return;
        const item = randomOf(wares);
        const display = item.joins || item.id;
        const fans = open.filter(c =>
            TM.Shift.browses(c.type).includes(display));
        const c = randomOf(fans.length > 0 ? fans : open);
        const price = TM.Stock.price;
        const budget = Math.round(
            c.budget * price(display) / price(c.request));
        c.display = { id: display, budget };
        c.budget = Math.round(budget * price(item.id) / price(display));
        c.request = item.id;
    };

    const _createQueue = TM.Queue.create;
    TM.Queue.create = function(station, customers) {
        if (station === "shop") sendBuyer(customers);
        return _createQueue.apply(this, arguments);
    };

    const _finishShift = TM.Time.finishShift;
    TM.Time.finishShift = function() {
        const shift = TM.Time.shift();
        const ok = _finishShift.apply(this, arguments);
        if (ok && shift) {
            const d = state();
            d.shifts[shift.station] += 1;
            if (TM.Stock.items("shop").some(i => (d.sellout || {})[i.id] &&
                TM.Stock.count(i.id) === 0)) react("soldOut");
            d.sellout = {};
        }
        return ok;
    };

    const goldToday = () => {
        const book = ($gameSystem.tm.stock || {}).ledger;
        if (!book || book.day !== TM.Time.day()) return 0;
        return ["shop", "tavern"].reduce((sum, key) =>
            sum + book.today[key].sales + book.today[key].tips, 0);
    };

    // Compared to your own last days, so it still fits later in the game
    const judgeDay = gold => {
        const d = state();
        const rule = config().dayRule;
        if (gold <= 0) return; // you did not open
        const usual = d.takings.reduce((sum, n) => sum + n, 0) /
            Math.max(1, d.takings.length);
        if (d.takings.length >= rule.afterDays) {
            if (gold >= usual * rule.good) react("goodDay");
            else if (gold <= usual * rule.bad) react("badDay");
        }
        d.takings.push(gold);
        if (d.takings.length > rule.remember) d.takings.shift();
    };

    const _endDay = TM.Time.endDay;
    TM.Time.endDay = function() {
        const gold = goldToday();
        const ok = _endDay.apply(this, arguments);
        if (ok) judgeDay(gold);
        return ok;
    };

    const noticeMasterwork = () => {
        if (TM.Craft && TM.Craft.crafted &&
            TM.Craft.crafted(undefined, "master") > 0) react("masterwork");
    };

    const _bootStart = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        if (mercs() && TM.Mercs.onEvent) {
            TM.Mercs.onEvent(info => {
                if (info.type === "report" && info.injured &&
                    info.injured.length > 0) react("injured");
            });
        }
        _bootStart.call(this);
    };

    const _startMap = Scene_Map.prototype.start;
    Scene_Map.prototype.start = function() {
        _startMap.call(this);
        noticeMasterwork(); // you come back here from the workbench
    };

    //=========================================================================
    // Side panel line, sparkle, shop sign
    //=========================================================================
    const STRIP = 36;
    const tone = color => TM.Theme ? TM.Theme.color(color) : color;

    // The panel card starts below this, so the line gets its own strip
    let stripTop = 118;
    const _ordersBottom = TM.Shift.ordersBottom;
    TM.Shift.ordersBottom = function() {
        const bottom = _ordersBottom.apply(this, arguments);
        if (!TM.Story.panelLine()) return bottom;
        // TM_Mercs shows its crew tag under the clock, down to y 132
        const tag = mercs() && TM.Mercs.crewOut && TM.Mercs.crewOut();
        stripTop = Math.max(tag ? 126 : 110, bottom) + 8;
        return stripTop - 8 + STRIP;
    };

    class Sprite_TmQuest extends Sprite {
        initialize(width) {
            super.initialize();
            this.bitmap = new Bitmap(width, STRIP);
            this._text = null;
        }

        update() {
            super.update();
            const text = TM.Story.panelLine();
            if (text) TM.Shift.ordersBottom(); // sets stripTop
            this.y = stripTop;
            if (text === this._text) return;
            this._text = text;
            const bitmap = this.bitmap;
            bitmap.clear();
            if (!text) return;
            const pinned = TM.Theme && TM.Theme.note ? 14 : 0;
            if (pinned) { // TM_UI: a note held by a pin
                TM.Theme.note(bitmap, 6, 0, bitmap.width - 12, STRIP);
            } else if (TM.Theme) {
                TM.Theme.card(bitmap, 4, 0, bitmap.width - 8, STRIP - 4);
            }
            if (TM.Theme) TM.Theme.ink(bitmap);
            bitmap.fontFace = $gameSystem.mainFontFace();
            bitmap.fontSize = 17;
            bitmap.textColor = tone("#ffd24a");
            bitmap.drawText(text, 16 + pinned, 2, bitmap.width - 30 - pinned,
                STRIP - 10);
        }
    }

    const _createPanel = Scene_Map.prototype.createTmSidePanel;
    if (_createPanel) {
        Scene_Map.prototype.createTmSidePanel = function() {
            _createPanel.call(this);
            this._tmSidePanel.addChild(
                new Sprite_TmQuest(TM.SplitScreen.panelWidth()));
        };
    }

    // Looks like an event to TM_UI's sparkle
    const shineOn = {
        get _pageIndex() { return lilyActor() && hasNews() ? 0 : -1; },
        _erased: false,
        screenX: () => lilyActor() ? lilyActor().screenX() : 0,
        screenY: () => lilyActor() ? lilyActor().screenY() : 0
    };

    const _createCharacters = Spriteset_Map.prototype.createCharacters;
    Spriteset_Map.prototype.createCharacters = function() {
        _createCharacters.call(this);
        if (TM.Shine) this._tilemap.addChild(new TM.Shine(shineOn, 0, -16));
    };

    // PLACEHOLDER ART: a drawn plank with the name you chose
    class Sprite_TmSign extends Sprite {
        initialize() {
            super.initialize();
            this.bitmap = new Bitmap(340, 40);
            this.x = num("signX", 480) - 170;
            this.y = num("signY", 6);
            this._text = "";
        }

        update() {
            super.update();
            const text = TM.Story.questDone(config().signQuest) &&
                TM.Shift.stationHere() === "shop"
                ? fillNames("{sign}") : "";
            if (text === this._text) return;
            this._text = text;
            const bitmap = this.bitmap;
            bitmap.clear();
            if (!text) return;
            if (TM.Theme) TM.Theme.wood(bitmap, 0, 0, 340, 36);
            else bitmap.fillRect(0, 0, 340, 36, "#5c3b22");
            bitmap.fontFace = $gameSystem.mainFontFace();
            bitmap.fontSize = 20;
            bitmap.textColor = "#fff1d2";
            bitmap.drawText(text, 10, 0, 320, 36, "center");
        }
    }

    // The picture of a line with "image": over the map, under the message
    class Sprite_TmPicture extends Sprite {
        initialize() {
            super.initialize();
            this.opacity = 0;
        }

        update() {
            super.update();
            const name = talk && talk.image || "";
            if (name && name !== this._name) {
                this._name = name;
                this.bitmap = picture(name);
            }
            const ready = !!this.bitmap && this.bitmap.isReady();
            this.opacity += name && ready ? 24 : -24;
            this.visible = this.opacity > 0;
            if (!name && !this.visible) {
                this._name = "";
                this.bitmap = null;
            }
            if (!ready || !this.visible) return;
            this.scale.x = (TM.SplitScreen ? TM.SplitScreen.mapWidth()
                : Graphics.width) / this.bitmap.width;
            this.scale.y = Graphics.height / this.bitmap.height;
        }
    }

    const _createSpriteset = Scene_Map.prototype.createSpriteset;
    Scene_Map.prototype.createSpriteset = function() {
        _createSpriteset.call(this);
        if (SHOW_SIGN) this._spriteset.addChild(new Sprite_TmSign());
        this.addChild(new Sprite_TmPicture());
    };

    //=========================================================================
    // Journal
    //=========================================================================
    const SLOTS = () => config().slotNames;
    const whenWhere = step => {
        const parts = [];
        if (step.slots) {
            parts.push("When: " + step.slots.map(s => SLOTS()[s]).join(" or "));
        }
        if (step.place) parts.push("Where: the " + step.place);
        return parts.length ? parts.join(".   ") + "." : "";
    };

    const activePage = (kind, track) => {
        const def = defOf(kind, track);
        const step = stepOf(kind, track);
        const lines = [def.name, def.why || ""];
        if (!step) {
            return lines.concat("From day " + dayOf(def) + ".");
        }
        lines.push("", "Now: " + lineOf(kind, track) + ".");
        const wait = track.day + (step.wait || 0);
        if (wait > TM.Time.day()) lines.push("From day " + wait + ".");
        goalsOf(step).forEach((g, i) => {
            if (step.type === "all") {
                lines.push((goalLeft(g, i, track) ? "- " : "+ ") + g.line +
                    (goalLeft(g, i, track) ? "" : " (done)"));
            }
        });
        return lines.concat(whenWhere(step), step.hint || "");
    };

    const donePage = def => [def.name].concat(asList(def.after)
        .filter(line => typeof line === "string" || fits(line.if))
        .map(line => typeof line === "string" ? line : TM.Story.text(line)));

    const journalPages = () => {
        const d = state();
        const pages = [];
        const main = mainTrack();
        if (main) {
            pages.push({ name: "> " + questOf(main.id).name,
                lines: activePage("main", main) });
        }
        if (d.favor) {
            pages.push({ name: "> " + favorOf(d.favor.id).name,
                lines: activePage("favor", d.favor) });
        }
        pages.push({ name: "Lily", lines: ["Lily",
            "Affection " + TM.Story.affection() + " of 100",
            "Trust " + TM.Story.trust() + " of 100", ""].concat(
            d.favor || !nextFavor() ? [] : "She could use a hand. Ask her.") });
        for (let i = 0; i < d.keepsakes.length; i += 4) {
            pages.push({ name: "Keepsakes" + (i ? " " + (i / 4 + 1) : ""),
                lines: ["Keepsakes"].concat(d.keepsakes.slice(i, i + 4)
                    .flatMap(k => ["", k.name + ": " + k.text])) });
        }
        for (const chapter of config().chapters.slice().reverse()) {
            for (const q of config().quests.filter(x =>
                x.chapter === chapter.id && d.done[x.id]).reverse()) {
                pages.push({ name: q.name,
                    lines: ["Chapter " + chapter.id + ": " + chapter.name]
                        .concat(donePage(q)) });
            }
        }
        for (const f of config().favors.filter(x => d.favorsDone[x.id])) {
            pages.push({ name: f.name,
                lines: ["A favor"].concat(donePage(f)) });
        }
        return pages.map(p => ({ name: fillNames(p.name),
            lines: p.lines.map(fillNames) }));
    };

    class Window_TmJournalList extends Window_Selectable {
        setPages(pages) {
            this._pages = pages;
            this.refresh();
        }

        maxItems() {
            return this._pages ? this._pages.length : 0;
        }

        drawItem(index) {
            const rect = this.itemLineRect(index);
            this.drawText(this._pages[index].name, rect.x, rect.y, rect.width);
        }

        select(index) {
            super.select(index);
            if (this._onMove && this._pages) this._onMove(this._pages[index]);
        }
    }

    class Window_TmJournalPage extends Window_Base {
        showPage(page) {
            this.contents.clear();
            if (!page) return;
            // Letters across, by the average width of real text
            const sample = "Lily has the keys, and probably the answers.";
            const width = Math.max(10, Math.floor(this.innerWidth * 0.95 /
                Math.max(1, this.textWidth(sample) / sample.length)));
            let y = 0;
            for (const line of page.lines.flatMap(l => wrap(l, width))) {
                this.drawText(line, 0, y, this.innerWidth);
                y += line ? this.lineHeight() : this.lineHeight() / 2;
            }
        }
    }

    class Scene_TmJournal extends Scene_MenuBase {
        create() {
            super.create();
            const width = Math.min(940, Graphics.boxWidth);
            const x = Math.floor((Graphics.boxWidth - width) / 2);
            const y = this.mainAreaTop();
            const height = this.mainAreaHeight();
            this._list = new Window_TmJournalList(
                new Rectangle(x, y, 340, height));
            this._page = new Window_TmJournalPage(
                new Rectangle(x + 340, y, width - 340, height));
            this._list._onMove = page => this._page.showPage(page);
            this._list.setHandler("cancel", () => this.popScene());
            this.addWindow(this._list);
            this.addWindow(this._page);
            this._list.setPages(journalPages());
            this._list.select(0);
            this._list.activate();
        }
    }
    TM.Story.Scene = Scene_TmJournal;
    TM.Story.Parts = { Page: Window_TmJournalPage };

    if (MENU_LABEL) {
        const _addOriginal = Window_MenuCommand.prototype.addOriginalCommands;
        Window_MenuCommand.prototype.addOriginalCommands = function() {
            _addOriginal.call(this);
            this.addCommand(MENU_LABEL, "tmJournal", true);
        };

        const _createCommand = Scene_Menu.prototype.createCommandWindow;
        Scene_Menu.prototype.createCommandWindow = function() {
            _createCommand.call(this);
            this._commandWindow.setHandler("tmJournal",
                () => SceneManager.push(Scene_TmJournal));
        };
    }

    //-------------------------------------------------------------------------
    // Plugin commands
    //-------------------------------------------------------------------------
    PluginManager.registerCommand(PLUGIN, "openJournal", () => {
        SceneManager.push(Scene_TmJournal);
    });

    PluginManager.registerCommand(PLUGIN, "talkToLily", () => {
        if (!TM.Time.shift()) pending.push(openTalk);
    });

    TM.Story.skip = () => {
        const track = mainTrack();
        if (!track) return false;
        if (track.step < 0) startQuest(track);
        else finishStep("main", track);
        return true;
    };

    PluginManager.registerCommand(PLUGIN, "testSkip", () => {
        $gameMessage.add(TM.Story.skip()
            ? "TEST: story moved on.\n" + TM.Story.panelLine()
            : "TEST: the story is finished.");
    });
})();
