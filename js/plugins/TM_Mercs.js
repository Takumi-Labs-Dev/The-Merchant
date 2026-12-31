//=============================================================================
// TM_Mercs.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.2.2 Mercenaries: notice board, hiring, trips and reports.
 * @author Takumi Labs
 * @base TM_Craft
 * @orderAfter TM_Craft
 *
 * @help TM_Mercs.js
 *
 * Load order: ..., TM_Skills, TM_Craft, TM_Mercs, TM_Battle, ..., TM_UI.
 * Needs data/TM_Mercs.json (every person, skill, monster, dungeon, number and
 * line) and TM_Craft v0.1.4 or later.
 *
 * EVENT (on every tavern map)
 *   Notice board: plugin command "Open notice board".
 * It works in any slot while no shift is running. One crew can be out.
 *
 * A TRIP: pick a dungeon, hire up to 3 people, loan each one a weapon or
 * armor from the shop, pack up to 2 supplies, choose Wage or Share. Then play
 * the floors: two battles each, and after each floor go deeper or call them
 * home. You cannot save during it.
 *
 * WALKING HOME takes 2 or 3 time slots. Slots you sleep through count. The
 * clock card on the side panel shows how many are left. If they arrive during
 * a shift, it shows a badge and the report waits for the end of the shift.
 *
 * The luck of a trip (monster groups, loot, injuries) is already in the save,
 * so loading a save does not change it. Only the battles are rolled live.
 *
 * What does not fit in material storage goes on the goods display. Nothing
 * is thrown away.
 *
 * BATTLES come from TM_Battle. Without it, or with "Pick battle results" on,
 * a TEST list lets you choose win or lose.
 *
 * Script calls (dungeons: "cave", "mine"; people and more are in the JSON)
 *   TM.Mercs.setOpen("board", true or false)   isOpen("board")
 *   TM.Mercs.openDungeon(id)    dungeonOpen(id)
 *   TM.Mercs.deepest(id)        deepest floor ever cleared, 0 to 3
 *   TM.Mercs.reported(id)       the same, once the report has been read
 *   TM.Mercs.failed(id, floor)  tries lost or fled on that floor
 *   TM.Mercs.weaken(id, percent)  the guardian has this much less Health
 *   TM.Mercs.addStory(key, {dungeon, floor, when, lines, item, repeat})
 *       Adds lines (a list) and an item ({id, name}) to a trip report.
 *       when: "clear" (default), "fail" or "try" (either). Used once, unless
 *       repeat is true. The same key replaces it.
 *   TM.Mercs.removeStory(key)   hasItem(id)
 *   TM.Mercs.crewOut()          a crew is on a trip or walking home
 *   TM.Mercs.away()             slots until they are home
 *   TM.Mercs.list()             people on the board: {id, name, role, rank,
 *                               away, resting}
 *   TM.Mercs.injured()          names of those resting
 *   TM.Mercs.onEvent(fn)        fn({type, dungeon, floor, crew, injured,
 *       outcome}). type: "leave", "clear", "fail", "home" (at the door),
 *       "report" (read). Register from a plugin, not from a saved event.
 *
 * Saved data: $gameSystem.tm.mercs
 *
 * @command openBoard
 * @text Open notice board
 *
 * @command testMercs
 * @text TEST: mercenaries
 * @desc Testing only.
 *
 * @arg everyone
 * @text Everyone joins the board
 * @type boolean
 * @default true
 *
 * @arg rank
 * @text Raise everyone to
 * @type select
 * @option No change
 * @value
 * @option Iron
 * @value iron
 * @option Silver
 * @value silver
 * @default iron
 *
 * @arg dungeons
 * @text Open every dungeon
 * @type boolean
 * @default true
 *
 * @arg home
 * @text Bring the crew home now
 * @type boolean
 * @default true
 *
 * @param pickResults
 * @text TEST: Pick battle results
 * @desc Skip the battles and choose win or lose. Turn off for release.
 * @type boolean
 * @default false
 */

var TM = TM || {};
TM.Mercs = TM.Mercs || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Mercs";
    const PICK = String(
        PluginManager.parameters(PLUGIN).pickResults) === "true";
    const SLOTS = 6; // time slots in a day

    //-------------------------------------------------------------------------
    // Data file
    //-------------------------------------------------------------------------
    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmMercs", "TM_Mercs.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmMercs;
    };

    const config = () => window.$dataTmMercs;
    const find = (list, id) => config()[list].find(x => x.id === id) || null;
    const person = id => find("mercenaries", id);
    const dungeon = id => find("dungeons", id);
    const family = id => find("families", id);
    const material = id => window.$dataTmCraft.materials.find(
        m => m.id === id);
    TM.Mercs.find = find;

    const mod = key => TM.Skills.mod("player", key); // your skills only
    const gold = amount => amount + TextManager.currencyUnit;
    const sfx = key => { if (TM.Sound) TM.Sound.play(key); };
    const many = (n, word) => n + " " + word + (n === 1 ? "" : "s");
    const listNames = names => names.length < 2 ? names.join("")
        : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];

    //-------------------------------------------------------------------------
    // Saved data (plain objects only)
    //-------------------------------------------------------------------------
    const newSeed = () => Math.floor(Math.random() * 0x7fffffff);

    const state = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const d = $gameSystem.tm.mercs = $gameSystem.tm.mercs || {};
        const fill = (key, make) => {
            if (d[key] === undefined) d[key] = make();
        };
        fill("open", () => ({}));      // board: set by the story
        fill("dungeons", () => ({}));  // dungeon id: true, opened by script
        fill("cleared", () => ({}));   // dungeon id: deepest floor
        fill("reported", () => ({}));  // the same, after the report
        fill("failed", () => ({}));    // dungeon id: {floor: times}
        fill("weak", () => ({}));      // dungeon id: percent
        fill("people", () => ({}));    // id: {floors, rest}, once they join
        fill("story", () => ({}));     // key: lines and items to come
        fill("items", () => ({}));     // story item id: name
        fill("trip", () => null);
        fill("seed", newSeed);
        return d;
    };

    // The same key gives the same rolls until the next trip
    const dice = key => {
        let h = state().seed ^ 0x9e3779b9;
        for (const c of String(key)) {
            h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
        }
        return () => {
            h = (h + 0x6d2b79f5) | 0;
            let t = Math.imul(h ^ (h >>> 15), 1 | h);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    };
    const pickOf = (list, roll) => list[Math.floor(roll() * list.length)];
    const weighted = (table, roll) => {
        const rows = Object.entries(table);
        let at = roll() * rows.reduce((sum, [, n]) => sum + n, 0);
        return (rows.find(([, n]) => (at -= n) < 0) || rows[0])[0];
    };
    const shuffled = (list, roll) => {
        const copy = list.slice();
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(roll() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    };

    const listeners = [];
    TM.Mercs.onEvent = fn => listeners.push(fn);
    const emit = (type, trip, more = {}) => {
        const info = Object.assign({ type, dungeon: trip.dungeon,
            floor: trip.floor, crew: trip.crew.map(m => person(m.id).short),
            injured: (trip.injured || []).map(id => person(id).short),
            outcome: trip.outcome }, more);
        listeners.forEach(fn => fn(info));
    };

    //-------------------------------------------------------------------------
    // The board, dungeons and story hooks
    //-------------------------------------------------------------------------
    TM.Mercs.isOpen = key => {
        const set = state().open[key];
        return set === undefined ? !!config().openAtStart[key] : set;
    };
    TM.Mercs.setOpen = (key, open) => { state().open[key] = !!open; };

    TM.Mercs.deepest = id => state().cleared[id] || 0;
    TM.Mercs.reported = id => state().reported[id] || 0;
    TM.Mercs.failed = (id, floor) =>
        (state().failed[id] || {})[floor] || 0;
    TM.Mercs.openDungeon = id => {
        if (dungeon(id)) state().dungeons[id] = true;
    };
    TM.Mercs.dungeonOpen = id => {
        const d = dungeon(id);
        if (!d) return false;
        const [other, floor] = d.opensAfter || [];
        return !!d.openAtStart || !!state().dungeons[id] ||
            (!!other && TM.Mercs.reported(other) >= floor);
    };
    TM.Mercs.weaken = (id, percent) => {
        state().weak[id] = Math.max(0, Math.min(100, percent));
    };

    TM.Mercs.addStory = (key, story) => {
        state().story[key] = { dungeon: story.dungeon, floor: story.floor,
            when: story.when || "clear", lines: (story.lines || []).slice(),
            item: story.item ? { id: story.item.id, name: story.item.name }
                : null,
            repeat: !!story.repeat };
    };
    TM.Mercs.removeStory = key => { delete state().story[key]; };
    TM.Mercs.hasItem = id => !!state().items[id];

    //-------------------------------------------------------------------------
    // People: joining, rank, rest and stats
    //-------------------------------------------------------------------------
    const ranks = () => config().ranks;
    const rankIndex = id => ranks().findIndex(r => r.id === id);

    const join = p => {
        state().people[p.id] = {
            floors: ranks()[rankIndex(p.rank)].floors, rest: 0 };
    };

    // Joining is kept, even if the tavern's name gets worse later
    const updateJoined = () => {
        const fresh = config().mercenaries.filter(p =>
            !state().people[p.id] &&
            TM.Stock.reputation("tavern") >= p.reputation);
        fresh.forEach(join);
        return fresh.filter(p => p.reputation > 0);
    };

    const rankOf = id => {
        const floors = (state().people[id] || { floors: 0 }).floors;
        return ranks().reduce((at, r, i) => floors >= r.floors ? i : at, 0);
    };
    const restDays = id => Math.max(0,
        ((state().people[id] || {}).rest || 0) - TM.Time.day());
    const onTrip = id => !!state().trip &&
        state().trip.crew.some(m => m.id === id);
    const board = () => config().mercenaries.filter(
        p => state().people[p.id]);

    TM.Mercs.list = () => {
        updateJoined();
        return board().map(p => ({ id: p.id, name: p.name, role: p.role,
            rank: ranks()[rankOf(p.id)].id, away: onTrip(p.id),
            resting: restDays(p.id) > 0 }));
    };
    TM.Mercs.injured = () => board().filter(p => restDays(p.id) > 0)
        .map(p => p.short);

    // {kind, bonus, name} of a loaned piece, or null
    const gearInfo = stockId => {
        const item = stockId ? TM.Stock.item(stockId) : null;
        if (!item) return null;
        const kind = Object.keys(config().gear).find(
            k => config().gear[k].joins === (item.joins || item.id));
        if (!kind) return null;
        const g = config().gear[kind];
        const bonus = !item.recipe ? g.bought
            : g.recipes[item.recipe] || g[item.quality] || g.bought;
        return { kind, bonus, name: item.name, icon: item.icon || 0 };
    };

    // Everything goes through the one stat formula
    const stat = (base, flat, mult) =>
        Math.round(TM.Traits.stat(base, flat, mult, 0, 0, 999));

    TM.Mercs.stats = (id, dungeonId, gearId, rankAt = rankOf(id)) => {
        const p = person(id);
        const r = ranks()[rankAt];
        const gear = gearInfo(gearId);
        const home = p.favorite === dungeonId
            ? 1 + config().favoriteBonus / 100 : 1;
        const power = (1 + r.power / 100) * home;
        const plus = kind => gear && gear.kind === kind ? gear.bonus : 0;
        return {
            health: stat(p.stats.health, 0, power),
            attack: stat(stat(p.stats.attack, 0,
                power * (1 + mod("crewAttack") / 100)), plus("weapon"), 1),
            defense: stat(p.stats.defense, r.defense + plus("armor"), 1),
            speed: p.stats.speed, wits: p.stats.wits, carry: p.stats.carry
        };
    };

    // The skills this rank has, as entries from the JSON
    TM.Mercs.skillsOf = (id, rankAt = rankOf(id)) =>
        person(id).skills.slice(0, 2 + rankAt).map(s => find("skills", s));

    const feeOf = id => person(id).fee + config().rankFee *
        Math.max(0, rankOf(id) - rankIndex(person(id).rank));
    const suits = (id, d) => person(id).favorite === d.id ||
        d.families.includes(person(id).strong);
    const isMadeFor = (id, d) => d.families.includes(person(id).strong);

    //-------------------------------------------------------------------------
    // Time. A plain count of slots, so sleeping and shifts are included.
    //-------------------------------------------------------------------------
    const clock = () => (TM.Time.day() - 1) * SLOTS + TM.Time.slot();
    const walking = () => state().trip && state().trip.phase === "walking";

    TM.Mercs.crewOut = () => !!state().trip;
    TM.Mercs.away = () => {
        const trip = state().trip;
        if (!trip) return 0;
        return walking() ? Math.max(0, trip.homeAt - clock()) : walkTime(
            dungeon(trip.dungeon));
    };
    const walkTime = d => Math.max(1, d.walk - mod("walkHome"));
    const running = () => !!state().trip && state().trip.phase !== "walking";

    const _isSaveEnabled = Game_System.prototype.isSaveEnabled;
    Game_System.prototype.isSaveEnabled = function() {
        return _isSaveEnabled.call(this) && !running();
    };

    //=========================================================================
    // The trip
    //=========================================================================
    // Which monsters wait there: ids, the guardian last
    const encounter = (d, floor, battle) => {
        const f = d.floors[floor - 1];
        if (battle === 1 && f.guardian) return [f.guardian];
        // The second battle is never the same group as the first
        const order = shuffled(f.groups.map((_, i) => i),
            dice("group:" + d.id + floor));
        return f.groups[order[battle % order.length]];
    };

    const planFee = plan => {
        const c = config().contracts.find(x => x.id === plan.contract);
        return Math.ceil(plan.crew.reduce((sum, id) => sum + feeOf(id), 0) *
            c.pay / 100);
    };
    const carryOf = ids => ids.length === 0 ? 0 : mod("crewCarry") +
        ids.reduce((sum, id) => sum + person(id).stats.carry, 0);

    // null when the person can go, else the reason
    const whyNotHire = (id, d) => {
        if (restDays(id) > 0) {
            return "Rests " + many(restDays(id), "more day");
        }
        return rankOf(id) < rankIndex(d.rank)
            ? "Needs " + ranks()[rankIndex(d.rank)].name : null;
    };

    const whyNotLeave = plan => {
        if (TM.Time.shift()) return "Finish the shift first";
        if (state().trip) return "A crew is already out";
        if (plan.crew.length === 0) return "Hire someone first";
        return $gameParty.gold() < planFee(plan) ? "Not enough gold" : null;
    };

    const leave = plan => {
        if (whyNotLeave(plan)) return false;
        const fee = planFee(plan);
        $gameParty.loseGold(fee);
        const crew = plan.crew.map(id => {
            const gear = plan.gear[id] && TM.Stock.take(plan.gear[id])
                ? plan.gear[id] : null;
            const hp = TM.Mercs.stats(id, plan.dungeon, gear).health;
            return { id, gear, hp, fp: config().focus.max, down: false,
                rank: rankOf(id), dealt: 0 };
        });
        const supplies = plan.supplies.filter(id => TM.Stock.take(id))
            .map(id => ({ id, used: false }));
        state().trip = { dungeon: plan.dungeon, contract: plan.contract, fee,
            crew, supplies, floor: 1, battle: 0, cleared: 0, loot: [],
            blueprints: [], tried: [], phase: "camp", outcome: null,
            dull: false, last: null, log: [] };
        emit("leave", state().trip);
        return true;
    };

    const maxHealth = m => TM.Mercs.stats(
        m.id, state().trip.dungeon, m.gear, m.rank).health;
    const standing = trip => trip.crew.filter(m => !m.down);
    const witsOf = trip => trip.crew.reduce(
        (sum, m) => sum + person(m.id).stats.wits, 0);

    const rollLoot = trip => {
        const d = dungeon(trip.dungeon);
        const floor = d.floors[trip.floor - 1];
        const roll = dice("loot:" + trip.floor);
        const table = Object.assign({}, floor.loot);
        if (table.core) table.core *= 1 + mod("coreChance") / 100;
        const findChance = 10 + 2 * witsOf(trip) + mod("findChance");
        const items = [];
        for (let i = 0; i < floor.items; i++) {
            const lucky = roll() * 100 < findChance;
            items.push(weighted(lucky ? d.finds : table, roll));
        }
        for (let i = 0; i < mod("forage"); i++) {
            items.push(weighted(table, roll));
        }
        return items;
    };

    const clearFloor = trip => {
        const d = dungeon(trip.dungeon);
        const first = TM.Mercs.deepest(d.id) < trip.floor;
        trip.cleared = trip.floor;
        trip.tried.push([trip.floor, "clear"]);
        state().cleared[d.id] = Math.max(TM.Mercs.deepest(d.id), trip.floor);
        const items = rollLoot(trip);
        trip.loot.push(...items);
        trip.log.push("They pack " + countList(items) + ".");
        const recipe = (d.blueprints || {})[trip.floor];
        if (recipe && first && !TM.Craft.knows(recipe)) {
            trip.blueprints.push(recipe);
            trip.log.push("Under a loose stone: a blueprint.");
        }
        for (const m of standing(trip)) {
            const max = maxHealth(m);
            m.hp = Math.min(max, m.hp +
                Math.round(max * config().recoverPercent / 100));
            m.fp = Math.min(config().focus.max,
                m.fp + config().focus.perFloor);
        }
        emit("clear", trip);
        trip.phase = "choice";
        if (trip.floor >= d.floors.length) goHome(trip, "cleared");
    };

    const failFloor = (trip, outcome) => {
        const failed = state().failed[trip.dungeon] =
            state().failed[trip.dungeon] || {};
        failed[trip.floor] = (failed[trip.floor] || 0) + 1;
        trip.tried.push([trip.floor, "fail"]);
        emit("fail", trip, { outcome });
        goHome(trip, outcome);
    };

    // result: {result: "win", "lose" or "flee", crew: [{id, hp, fp, dealt}],
    //          used: supply numbers, stolen: how many, dull: true if most
    //          hits hardly hurt, best: id}
    const settle = result => {
        const trip = state().trip;
        for (const r of result.crew) {
            const m = trip.crew.find(x => x.id === r.id);
            m.hp = Math.max(0, Math.round(r.hp));
            m.fp = r.fp;
            m.down = m.hp <= 0;
            m.dealt += r.dealt || 0;
        }
        for (const i of result.used || []) trip.supplies[i].used = true;
        trip.dull = trip.dull || !!result.dull;
        trip.log = [];
        if (result.result === "lose") {
            failFloor(trip, "beaten");
        } else if (result.result === "flee") {
            failFloor(trip, "fled");
        } else {
            const floor = dungeon(trip.dungeon).floors[trip.floor - 1];
            const roll = dice("stolen:" + trip.floor + trip.battle);
            for (let i = 0; i < (result.stolen || 0); i++) {
                trip.loot.push(weighted(floor.loot, roll));
            }
            if (trip.battle === 0) {
                trip.battle = 1;
                trip.phase = "camp";
            } else {
                if (floor.guardian) trip.beat = result.best || null;
                clearFloor(trip);
            }
        }
    };

    const goDeeper = () => {
        const trip = state().trip;
        trip.floor += 1;
        trip.battle = 0;
        trip.phase = "camp";
        trip.log = [];
    };

    // What they keep, who is hurt and what is lost. Rolled once.
    const goHome = (trip, outcome) => {
        const d = dungeon(trip.dungeon);
        const beaten = outcome === "beaten";
        const value = id => material(id).value;
        trip.outcome = outcome;
        let loot = trip.loot.slice().sort((a, b) => value(b) - value(a));
        const room = carryOf(trip.crew.map(m => m.id));
        trip.left = Math.max(0, loot.length - room);
        loot = loot.slice(0, room); // the cheapest stays behind
        if (beaten && !mod("safeRetreat")) {
            loot = shuffled(loot, dice("half"))
                .slice(0, Math.floor(loot.length / 2));
        }
        const c = config().contracts.find(x => x.id === trip.contract);
        trip.kept = [];
        if (c.keepEvery) {
            const pile = shuffled(loot, dice("share"));
            trip.kept = pile.splice(0, Math.floor(loot.length / c.keepEvery));
            loot = pile;
        }
        trip.loot = loot;
        const hurt = dice("hurt");
        trip.injured = trip.crew.filter(m => m.down &&
            hurt() * 100 >= mod("injuryLuck")).map(m => m.id);
        trip.lost = null;
        const loaned = trip.crew.filter(m => m.gear);
        if (beaten && loaned.length > 0) {
            const m = pickOf(loaned, dice("gear"));
            trip.lost = m.gear;
            m.gear = null;
        }
        trip.phase = "walking";
        trip.homeAt = clock() + walkTime(d);
    };

    //-------------------------------------------------------------------------
    // The report
    //-------------------------------------------------------------------------
    const countList = ids => {
        const count = {};
        for (const id of ids) count[id] = (count[id] || 0) + 1;
        return Object.entries(count).map(([id, n]) =>
            n + " " + material(id).name).join(", ");
    };

    const restFor = trip => {
        const medic = trip.crew.some(m => m.id === config().medic);
        return Math.max(0, (medic ? config().medicRestDays
            : config().restDays) - mod("injuryDays"));
    };

    const reportLines = trip => {
        const d = dungeon(trip.dungeon);
        const text = config().report;
        const roll = dice("report");
        const best = trip.crew.slice().sort((a, b) => b.dealt - a.dealt)[0];
        const floors = trip.cleared === 1 ? "one floor"
            : trip.cleared === 2 ? "two floors" : "three floors";
        const guardian = d.floors.map(f => f.guardian).find(Boolean);
        const words = {
            dungeon: d.name, floors,
            Floors: floors[0].toUpperCase() + floors.slice(1),
            next: trip.floor, best: person(trip.beat || best.id).short,
            guardian: find("monsters", guardian).name,
            families: listNames(d.families.map(f => family(f).name))
        };
        const fill = (line, more = {}) => line.replace(/\{(\w+)\}/g,
            (_, key) => Object.assign({}, words, more)[key]);
        const key = trip.outcome === "home" && !trip.cleared
            ? "homeNone" : trip.outcome;
        const lines = [fill(pickOf(text[key], roll))];
        if (trip.outcome === "cleared") lines.push(fill(text.guardian));
        else if (trip.dull) lines.push(fill(text.wrongCrew));
        else if (best.dealt > 0) lines.push(fill(text.best));
        const speaker = person(pickOf(trip.crew, roll).id);
        const bad = trip.outcome === "beaten" || trip.outcome === "fled";
        lines.push(pickOf(bad ? speaker.bad : speaker.good, roll));
        const rest = restFor(trip);
        if (trip.injured.length > 0 && rest > 0) {
            lines.push(fill(trip.injured.length > 1 ? text.hurtMany
                : text.hurt, { days: many(rest, "day"),
                names: listNames(trip.injured.map(i => person(i).short)) }));
        } else {
            lines.push(text.unhurt);
        }
        if (trip.lost) {
            lines.push(fill(text.gearLost,
                { gear: TM.Stock.item(trip.lost).name }));
        }
        return lines;
    };

    // Story lines and items that belong to this trip
    const takeStory = trip => {
        const lines = [];
        const all = state().story;
        for (const key of Object.keys(all)) {
            const s = all[key];
            if (s.dungeon !== trip.dungeon || !trip.tried.some(([f, how]) =>
                f === s.floor && (s.when === "try" || s.when === how))) {
                continue;
            }
            lines.push(...s.lines);
            if (s.item) {
                state().items[s.item.id] = s.item.name;
                lines.push("They brought back: " + s.item.name + ".");
            }
            if (!s.repeat) delete all[key];
        }
        return lines;
    };

    // Puts everything away and returns the pages to read
    const finishTrip = () => {
        const d = state();
        const trip = d.trip;
        const pages = [reportLines(trip)];
        const story = takeStory(trip);
        if (story.length > 0) pages.push(story);

        const loot = [trip.loot.length > 0
            ? "They bring: " + countList(trip.loot) + "."
            : "They bring nothing you can sell."];
        let shelved = 0;
        for (const id of trip.loot) {
            if (TM.Craft.give(id) > 0) continue;
            TM.Stock.put("mat:" + id, 1);
            shelved += 1;
        }
        if (shelved > 0) {
            loot.push("Storage is full: " + many(shelved, "item") +
                " went on the goods display.");
        }
        if (trip.kept.length > 0) {
            loot.push("Their share: " + countList(trip.kept) + ".");
        }
        if (trip.left > 0) {
            loot.push(many(trip.left, "item") + " would not fit in the " +
                "packs.");
        }
        for (const id of trip.blueprints) {
            const r = window.$dataTmCraft.recipes.find(x => x.id === id);
            if (r && TM.Craft.learn(id)) {
                loot.push("Blueprint: you can craft the " + r.name +
                    " now.");
            }
        }
        const back = trip.crew.filter(m => m.gear);
        back.forEach(m => TM.Stock.put(m.gear, 1));
        const unused = trip.supplies.filter(s => !s.used);
        unused.forEach(s => TM.Stock.put(s.id, 1));
        if (back.length + unused.length > 0) {
            loot.push("Back in stock: " + [
                back.length > 0 ? "loaned gear" : "",
                unused.length > 0 ? "unused supplies" : ""
            ].filter(Boolean).join(" and ") + ".");
        }
        for (const m of trip.crew) {
            const p = d.people[m.id];
            const before = rankOf(m.id);
            p.floors += trip.cleared;
            if (trip.injured.includes(m.id)) {
                p.rest = TM.Time.day() + restFor(trip);
            }
            if (rankOf(m.id) > before) {
                loot.push(config().report.rankUp
                    .replace("{name}", person(m.id).short)
                    .replace("{rank}", ranks()[rankOf(m.id)].name));
            }
        }
        if (trip.cleared > 0) {
            const xp = trip.cleared * config().xpPerFloor;
            TM.Skills.gainXp("player", xp);
            loot.push("You gain " + xp + " XP.");
        }
        pages.push(loot);
        const opened = config().dungeons.filter(
            x => !TM.Mercs.dungeonOpen(x.id));
        d.reported[trip.dungeon] = Math.max(
            TM.Mercs.reported(trip.dungeon), trip.cleared);
        for (const x of opened.filter(o => TM.Mercs.dungeonOpen(o.id))) {
            loot.push("New on the notice board: " + x.name + ".");
        }
        d.trip = null;
        d.seed = newSeed();
        return { trip, pages };
    };

    // Splits long lines and shows four to a page
    const LINE = 66;
    const wrapText = text => {
        const rows = [""];
        for (const word of text.split(" ")) {
            const last = rows[rows.length - 1];
            if (last && last.length + 1 + word.length > LINE) rows.push(word);
            else rows[rows.length - 1] = last ? last + " " + word : word;
        }
        return rows;
    };
    const sayPages = pages => {
        pages.forEach((lines, n) => {
            const rows = lines.flatMap(wrapText);
            if (n > 0) $gameMessage.newPage();
            rows.forEach((row, i) => {
                if (i > 0 && i % 4 === 0) $gameMessage.newPage();
                $gameMessage.add(row);
            });
        });
    };

    //-------------------------------------------------------------------------
    // On the map: arrival, report and new faces
    //-------------------------------------------------------------------------
    const mapIsFree = () => !TM.Time.shift() && !$gameMessage.isBusy() &&
        !$gameMap.isEventRunning() && !$gamePlayer.isTransferring() &&
        !$gameTemp._tmSwap && !$gameTemp._tmAfter && !$gameTemp._tmSwapView &&
        !$gameTemp._tmScene && !$gameTemp._tmDecide && // TM_Scenes, TM_Decisions
        !($gameTemp._tmSleep && $gameTemp._tmSleep.stage !== "beside") &&
        $gameScreen.brightness() === 255;

    const isHome = () => walking() && clock() >= state().trip.homeAt;

    const updateMercs = () => {
        const told = $gameTemp._tmMercsTold; // the report being read
        if (told && !$gameMessage.isBusy()) {
            $gameTemp._tmMercsTold = null;
            emit("report", told);
            return;
        }
        if (Graphics.frameCount % 15 !== 0) return;
        // A trip cannot be saved while it runs. Should it happen, they walk.
        if (running()) goHome(state().trip, "home");
        if (isHome() && !state().trip.back) {
            state().trip.back = true;
            sfx("door");
            emit("home", state().trip);
        }
        if (isHome() && mapIsFree() && !told) {
            const done = finishTrip();
            sfx("bell");
            sayPages(done.pages);
            $gameTemp._tmMercsTold = done.trip;
            return;
        }
        if (TM.Mercs.isOpen("board")) {
            const fresh = updateJoined();
            if (fresh.length > 0 && TM.SplitScreen.notice) {
                TM.SplitScreen.notice("A new name is on the notice board: " +
                    listNames(fresh.map(p => p.name)) + ".");
            }
        }
    };

    const _Scene_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _Scene_Map_update.call(this);
        if (this.isActive()) updateMercs();
    };

    // A tag pinned to the clock card: how long they still walk
    const TAG = { width: 150, height: 27, y: 106 };

    class Sprite_TmCrew extends Sprite {
        constructor(width) {
            super(new Bitmap(TAG.width, TAG.height));
            this.x = width - TAG.width - 18;
            this.y = TAG.y;
            this._text = "";
            this.update();
        }

        update() {
            super.update();
            const text = !walking() ? "" : isHome() ? "The crew is back!"
                : "Crew home in " + TM.Mercs.away();
            if (text === this._text) return;
            this._text = text;
            const bitmap = this.bitmap;
            bitmap.clear();
            if (!text) return;
            if (TM.Theme && TM.Theme.label) { // TM_UI
                TM.Theme.label(bitmap, 2, 1, TAG.width - 8, TAG.height - 6,
                    isHome() ? "#f0c25c" : "");
            } else {
                bitmap.fillRect(0, 0, TAG.width, TAG.height, "#7a5530");
                bitmap.fillRect(2, 2, TAG.width - 4, TAG.height - 4,
                    isHome() ? "#f2b83c" : "#f4e6c4");
            }
            bitmap.fontFace = $gameSystem.mainFontFace();
            bitmap.fontSize = 16;
            bitmap.outlineWidth = 0;
            bitmap.textColor = "#3b2a1a";
            bitmap.drawText(text, 6, -2, TAG.width - 16, TAG.height, "center");
        }
    }

    const _createPanel = Scene_Map.prototype.createTmSidePanel;
    if (_createPanel) {
        Scene_Map.prototype.createTmSidePanel = function() {
            _createPanel.call(this);
            this._tmSidePanel.addChild(
                new Sprite_TmCrew(TM.SplitScreen.panelWidth()));
        };
    }

    //=========================================================================
    // The notice board
    //=========================================================================
    const { TwoPane } = TM.Craft.Parts;
    const STAR = "\u2605 ";

    class Scene_TmBoard extends TwoPane {
        create() {
            super.create();
            updateJoined();
            this._plan = null; // set once a dungeon is picked
            this._sub = null;  // "gear" while choosing a loan
            this.createPanes(false);
            this._list.setHandler("cancel", () => this.back());
            this._list._onMove = () => this.refreshPage();
            this.refresh();
            this._list.select(0);
            this._list.activate();
        }

        back() {
            if (!this._plan) {
                this.popScene();
                return;
            }
            const at = config().dungeons.findIndex(
                d => d.id === this._plan.dungeon);
            this._plan = null;
            this.refresh();
            this._list.select(at);
            this._list.activate();
        }

        refresh() {
            const plan = this._plan;
            this._title.setText(plan
                ? dungeon(plan.dungeon).name + "      Fee " +
                    gold(planFee(plan)) + "      Carry " +
                    carryOf(plan.crew) + "      Gold " +
                    gold($gameParty.gold())
                : "Notice board      Gold " + gold($gameParty.gold()));
            this._list.setRows(plan ? this.crewRows(plan)
                : config().dungeons.map(d => ({
                    left: TM.Mercs.dungeonOpen(d.id) ? d.name : "A blank spot",
                    right: TM.Mercs.dungeonOpen(d.id)
                        ? ranks()[rankIndex(d.rank)].name : "",
                    enabled: TM.Mercs.dungeonOpen(d.id) && !state().trip,
                    value: d })));
            this.refreshPage();
        }

        crewRows(plan) {
            const d = dungeon(plan.dungeon);
            const rows = board().map(p => {
                const hired = plan.crew.includes(p.id);
                return { left: (suits(p.id, d) ? STAR : "") + p.name,
                    right: hired ? "Hired" : gold(feeOf(p.id)),
                    enabled: !whyNotHire(p.id, d), value: { person: p } };
            });
            const c = config().contracts.find(x => x.id === plan.contract);
            rows.push({ left: "Contract", right: c.name,
                value: { contract: c } });
            rows.push({ left: "Supplies", right: plan.supplies.length + " of " +
                config().suppliesMax, value: { supplies: true } });
            rows.push({ left: "Send them out", right: "",
                enabled: !whyNotLeave(plan), value: { send: true } });
            return rows;
        }

        refreshPage() {
            if (!this._page || !this._list._rows) return;
            const row = this._list.picked() || this._list._rows[0];
            if (!row) return;
            if (!this._plan) this.showDungeon(row.value);
            else if (row.value.person) this.showPerson(row.value.person);
            else if (row.value.contract) this.showContract(row.value.contract);
            else if (row.value.supplies) this.showSupplies();
            else this.showSend();
        }

        show(lines, actions = []) {
            this._page.setLines(lines);
            this._actions.setRows(actions);
        }

        //------------------------------------------------------- dungeons
        showDungeon(d) {
            if (state().trip) {
                const n = TM.Mercs.away();
                this.show(["A crew is out: " + listNames(
                    state().trip.crew.map(m => person(m.id).short)) + ".",
                    n > 0 ? "They are home in " + many(n, "slot") + "."
                        : "They are at the door."]);
                return;
            }
            if (!TM.Mercs.dungeonOpen(d.id)) {
                this.show(["The paper has been torn off here.",
                    "Perhaps a crew hears something further in."]);
                return;
            }
            const lines = [d.name, d.about,
                "Monsters: " + listNames(d.families.map(f => family(f).name)) +
                    ". " + weakLine(d),
                "Everyone needs " + ranks()[rankIndex(d.rank)].name +
                    " rank. The walk home takes " + many(walkTime(d), "slot") +
                    ".",
                TM.Mercs.deepest(d.id) ? "Deepest floor cleared: " +
                    TM.Mercs.deepest(d.id) + " of " + d.floors.length + "."
                    : "No crew of yours has cleared a floor yet."];
            const tough = d.families.filter(f => family(f).others < 100);
            if (tough.length > 0) {
                lines.push(listNames(tough.map(f => family(f).name)) +
                    " hardly feel a blow that is not made for them.");
            }
            if (mod("dungeonSight")) {
                d.floors.forEach((f, i) => lines.push("Floor " + (i + 1) +
                    ": " + [0, 1].map(b => monsterNames(
                    encounter(d, i + 1, b))).join(", then ") + "."));
            }
            this.show(lines);
        }

        //------------------------------------------------------- people
        showPerson(p) {
            const plan = this._plan;
            const d = dungeon(plan.dungeon);
            const at = rankOf(p.id);
            const s = TM.Mercs.stats(p.id, d.id, plan.gear[p.id]);
            const next = ranks()[at + 1];
            const reasons = [];
            if (p.favorite === d.id) reasons.push("favorite dungeon");
            if (isMadeFor(p.id, d)) {
                reasons.push("strong against " + family(p.strong).name);
            }
            const floors = state().people[p.id].floors;
            const lines = [p.name + ", " + p.role + ", " + ranks()[at].name +
                " rank. " + p.about,
                reasons.length ? STAR + "Suits this place: " +
                    reasons.join(", ") + "."
                    : "Strong against " + family(p.strong).name +
                        ". Prefers the " + dungeon(p.favorite).name + ".",
                "Health " + s.health + "  Attack " + s.attack + "  Defense " +
                    s.defense + "  Speed " + s.speed,
                "Wits " + s.wits + "  Carry " + s.carry + (next ? "  " +
                    next.name + " in " + many(next.floors - floors, "floor")
                    : ""),
                "Skills: " + TM.Mercs.skillsOf(p.id).map(k => k.name +
                    (k.family ? " (" + [family(k.family).name].concat(
                        k.element || []).join(", ") + ")" : ""))
                    .join(", ") + "."];
            this.show(lines, this._sub === "gear" ? this.gearRows(p)
                : this.personRows(p, d));
        }

        personRows(p, d) {
            const plan = this._plan;
            const hired = plan.crew.includes(p.id);
            const why = whyNotHire(p.id, d) || (plan.crew.length >=
                config().crewMax ? "The crew is full" : null);
            const gear = gearInfo(plan.gear[p.id]);
            if (!hired) {
                return [{ left: "Hire", right: why || gold(feeOf(p.id)),
                    enabled: !why, run: () => plan.crew.push(p.id) },
                    { left: "Back", run: "close" }];
            }
            return [
                { left: gear ? "Loaned: " + gear.name : "Loan gear",
                    icon: gear ? gear.icon : 0,
                    right: gear ? bonusText(gear) : "",
                    run: () => { this._sub = "gear"; } },
                { left: "Let go", run: () => {
                    plan.crew = plan.crew.filter(id => id !== p.id);
                    delete plan.gear[p.id];
                } },
                { left: "Back", run: "close" }];
        }

        gearRows(p) {
            const plan = this._plan;
            const loaned = id => Object.keys(plan.gear).filter(
                k => k !== p.id && plan.gear[k] === id).length;
            const rows = TM.Stock.shelf("shop").filter(i => gearInfo(i.id) &&
                TM.Stock.count(i.id) - loaned(i.id) > 0).map(i => ({
                left: i.name, icon: i.icon || 0,
                right: bonusText(gearInfo(i.id)),
                order: gearInfo(i.id).bonus,
                run: () => {
                    plan.gear[p.id] = i.id;
                    this._sub = null;
                    sfx("metal");
                } })).sort((a, b) => b.order - a.order);
            return [{ left: rows.length ? "Nothing" : "No gear in stock",
                run: () => {
                    delete plan.gear[p.id];
                    this._sub = null;
                } }].concat(rows);
        }

        //------------------------------------------------------- the rest
        showContract(c) {
            this.show(config().contracts.map(
                x => x.name + ": " + x.text), config().contracts.map(x => ({
                left: x.name, right: x.id === c.id ? "Chosen" : "",
                run: () => { this._plan.contract = x.id; }, close: true })));
        }

        showSupplies() {
            const plan = this._plan;
            const packed = id => plan.supplies.filter(s => s === id).length;
            const full = plan.supplies.length >= config().suppliesMax;
            const rows = []; // no row moves when you pack one
            for (const item of supplyItems()) {
                const n = TM.Stock.count(item.id) - packed(item.id);
                if (n > 0 || packed(item.id) > 0) {
                    rows.push({ left: item.name, icon: item.icon || 0,
                        right: "x" + n + (isRemedy(item.id) ? " +" : ""),
                        enabled: !full && n > 0, run: () => {
                            plan.supplies.push(item.id);
                            sfx("cloth");
                        } });
                }
            }
            plan.supplies.forEach((id, i) => rows.push({
                left: "Unpack " + TM.Stock.item(id).name,
                icon: TM.Stock.item(id).icon || 0,
                run: () => plan.supplies.splice(i, 1) }));
            rows.push({ left: "Back", run: "close" });
            const heal = config().supplyHeal;
            this.show(["Pack up to " + config().suppliesMax + " supplies.",
                "Food heals " + heal + " Health. A Potion or Healing Salve " +
                    "(+) also gets a fallen friend up.",
                "What they do not use comes back.",
                "Packed: " + (plan.supplies.map(id =>
                    TM.Stock.item(id).name).join(", ") || "nothing") + "."],
            rows);
        }

        showSend() {
            const plan = this._plan;
            const d = dungeon(plan.dungeon);
            const why = whyNotLeave(plan);
            const c = config().contracts.find(x => x.id === plan.contract);
            const lines = [plan.crew.length === 0 ? "Nobody is hired yet."
                : "Crew: " + listNames(plan.crew.map(id =>
                    person(id).short)) + ".",
                "Fee " + gold(planFee(plan)) + ", contract " + c.name +
                    ". They can carry " + carryOf(plan.crew) + " items."];
            const missing = d.families.filter(f => family(f).others < 100 &&
                !plan.crew.some(id => person(id).strong === f));
            if (plan.crew.length > 0 && missing.length > 0) {
                lines.push("Nobody here is made for " + listNames(
                    missing.map(f => family(f).name)) +
                    ". That will be hard.");
            }
            lines.push("You cannot save until they start the walk home.");
            this.show(lines, [
                { left: "Light the lantern", right: why || "",
                    enabled: !why, run: "leave" },
                { left: "Back", run: "close" }]);
        }

        //------------------------------------------------------- input
        onList() {
            if (!this._plan) {
                this._plan = { dungeon: this._list.picked().value.id, crew: [],
                    gear: {}, supplies: [], contract: config().contracts[0].id };
                this.refresh();
                this._list.select(0);
                this._list.activate();
                return;
            }
            this.openActions();
        }

        onAction() {
            const row = this._actions.picked();
            if (row.run === "close") {
                this.closeActions();
            } else if (row.run === "leave") {
                if (!leave(this._plan)) return;
                sfx("magic");
                SceneManager.goto(Scene_TmTrip);
            } else {
                const sub = this._sub;
                row.run();
                this.refresh();
                if (row.close) {
                    this.closeActions();
                    return;
                }
                if (sub !== this._sub ||
                    !this._actions.isCurrentItemEnabled()) {
                    this._actions.select(0);
                }
                this._actions.activate();
            }
        }

        closeActions() {
            if (this._sub) {
                this._sub = null;
                this.refresh();
                this._actions.select(0);
                this._actions.activate();
                return;
            }
            super.closeActions();
        }
    }

    const bonusText = gear => "+" + gear.bonus +
        (gear.kind === "weapon" ? " Attack" : " Defense");
    const isRemedy = id => {
        const item = TM.Stock.item(id);
        return !!item && (item.joins || item.id) === "potion";
    };
    TM.Mercs.isRemedy = isRemedy;
    // Dishes from the tavern, and what stands on the potion display
    const supplyItems = () => TM.Stock.shelf("shop").filter(
        i => isRemedy(i.id)).concat(TM.Stock.shelf("tavern").filter(
        i => i.category === "kitchen" && TM.Stock.unlocked(i.id)));

    const monsterNames = ids => {
        const count = {};
        for (const id of ids) count[id] = (count[id] || 0) + 1;
        return Object.entries(count).map(([id, n]) => (n > 1 ? n + " " : "") +
            (n > 1 && find("monsters", id).plural ||
                find("monsters", id).name + (n > 1 ? "s" : "")))
            .join(" and ");
    };

    // The elements (Database > Types) that hurt what lives there
    const weakLine = d => {
        const ids = d.floors.flatMap(f => f.groups.flat().concat(
            f.guardian || []));
        const names = [...new Set(ids.flatMap(
            id => find("monsters", id).weak || []))].filter(
            name => $dataSystem.elements.includes(name));
        return names.length ? "Weak to " + listNames(names) + "." : "";
    };

    //=========================================================================
    // The trip, seen through the lantern
    //=========================================================================
    class Scene_TmTrip extends TwoPane {
        create() {
            super.create();
            this.createPanes(false);
            this._actions.setHandler("cancel", () => this._actions.activate());
            const result = $gameTemp._tmBattleResult;
            $gameTemp._tmBattleResult = null;
            if (result && state().trip) settle(result);
            this.refresh();
            this.openActions();
        }

        // There is no way back but the choices
        needsCancelButton() {
            return false;
        }

        refresh() {
            const trip = state().trip;
            if (!trip) return;
            const d = dungeon(trip.dungeon);
            const room = carryOf(trip.crew.map(m => m.id));
            this._title.setText(d.name + "      Floor " + trip.floor + " of " +
                d.floors.length + "      Packs " +
                Math.min(room, trip.loot.length) + " of " + room);
            const crew = trip.crew.map(m => ({ left: person(m.id).short,
                right: m.down ? "Fallen" : "HP " + m.hp + "/" + maxHealth(m) +
                    "  FP " + m.fp, enabled: !m.down }));
            const kit = trip.supplies.map(s => ({
                left: TM.Stock.item(s.id).name,
                icon: TM.Stock.item(s.id).icon || 0,
                right: s.used ? "Used" : "", enabled: !s.used }));
            this._list.setRows(crew.concat(kit));
            this._list.deselect();
            this._page.setLines(this.story(trip, d));
            this._actions.setRows(this.choices(trip, d));
        }

        story(trip, d) {
            const floor = d.floors[trip.floor - 1];
            if (trip.phase === "walking") {
                const words = { cleared: "They did it. " + d.name +
                    " is quiet behind them.",
                home: "You call them home, and they come.",
                fled: "They are out, and running.",
                beaten: "They are carrying each other home." };
                return trip.log.concat([words[trip.outcome],
                    "They will be here in " + many(TM.Mercs.away(), "slot") +
                        "."]);
            }
            if (trip.phase === "choice") {
                return ["Floor " + trip.floor + ", " + floor.name +
                    ", is clear."].concat(trip.log, [
                    "Everyone standing catches their breath.",
                    "Do they go deeper?"]);
            }
            const guardian = trip.battle === 1 && floor.guardian;
            return ["Floor " + trip.floor + ": " + floor.name + ".",
                trip.battle === 0 ? "Something moves ahead."
                    : guardian ? "The guardian is awake: " +
                        find("monsters", floor.guardian).name + "."
                        : "One more group stands between them and the stairs."];
        }

        choices(trip) {
            if (trip.phase === "walking") {
                return [{ left: "Put out the lantern", run: "end" }];
            }
            const home = { left: "Call them home", run: () =>
                goHome(trip, "home") };
            if (trip.phase === "choice") {
                return [{ left: "Go deeper", right: "Floor " +
                    (trip.floor + 1), run: goDeeper }, home];
            }
            if (TM.Battle && TM.Battle.begin && !PICK) {
                return [{ left: "Fight", run: "fight" }, home];
            }
            // STAND-IN: choose the result until TM_Battle does the fighting
            const test = (label, result, change) => ({ left: "TEST: " + label,
                run: () => settle({ result, crew: trip.crew.map((m, i) =>
                    Object.assign({ id: m.id, hp: m.hp, fp: m.fp, dealt: 10 },
                        change(m, i))) }) });
            return [test("win", "win", m => ({ hp: Math.ceil(m.hp * 0.8) })),
                test("win, the first one falls", "win",
                    (m, i) => i === 0 ? { hp: 0 } : {}),
                test("lose", "lose", () => ({ hp: 0 })),
                test("flee", "flee", () => ({})), home];
        }

        onList() {}
        closeActions() {}

        onAction() {
            const run = this._actions.picked().run;
            if (run === "fight") {
                const trip = state().trip;
                const d = dungeon(trip.dungeon);
                const monsters = encounter(d, trip.floor, trip.battle);
                TM.Battle.begin({ dungeon: d.id, floor: trip.floor,
                    battle: trip.battle, monsters,
                    crew: trip.crew.map(m => Object.assign({}, m)),
                    supplies: trip.supplies.map(s => Object.assign({}, s)),
                    weaken: 1 - (1 - (state().weak[d.id] || 0) / 100) *
                        (1 - mod("guardianWeak") / 100),
                    easy: TM.Mercs.deepest(d.id) >= trip.floor,
                    first: mod("crewFirst") > 0 });
                return;
            }
            if (run === "end") {
                sfx("cancel");
                this.popScene();
                return;
            }
            run();
            this.refresh();
            this._actions.select(0);
            this._actions.activate();
        }

        terminate() {
            super.terminate();
            // The trip counts from here, as after any MZ battle
            if (SceneManager.isNextScene(Scene_Map) && this.isAutosaveEnabled())
                this.requestAutosave();
        }
    }

    TM.Mercs.Scenes = { board: Scene_TmBoard, trip: Scene_TmTrip };
    // Used by the balance test only
    TM.Mercs.test = { state, leave, settle, goDeeper, goHome, encounter,
        finishTrip, join, maxHealth, carryOf };

    //-------------------------------------------------------------------------
    // Event commands
    //-------------------------------------------------------------------------
    const say = (interpreter, text) => {
        $gameMessage.add(text);
        interpreter.setWaitMode("message");
    };

    PluginManager.registerCommand(PLUGIN, "openBoard", function() {
        if (!TM.Mercs.isOpen("board")) say(this, "The notice board is empty.");
        else if (TM.Time.shift()) say(this, "Finish the shift first.");
        else SceneManager.push(Scene_TmBoard);
    });

    PluginManager.registerCommand(PLUGIN, "testMercs", args => {
        const on = key => String(args[key]) !== "false";
        const done = [];
        updateJoined();
        if (on("everyone")) {
            config().mercenaries.filter(p => !state().people[p.id])
                .forEach(join);
            done.push("everyone is on the board");
        }
        const at = rankIndex(args.rank);
        if (at > 0) {
            for (const p of board()) {
                const s = state().people[p.id];
                s.floors = Math.max(s.floors, ranks()[at].floors);
            }
            done.push("at least " + ranks()[at].name + " rank");
        }
        if (on("dungeons")) {
            config().dungeons.forEach(d => TM.Mercs.openDungeon(d.id));
            done.push("every dungeon is open");
        }
        if (on("home") && walking()) {
            state().trip.homeAt = clock();
            done.push("the crew is home");
        }
        $gameMessage.add("TEST: " + (done.join(", ") || "nothing changed") +
            ".");
    });
})();
