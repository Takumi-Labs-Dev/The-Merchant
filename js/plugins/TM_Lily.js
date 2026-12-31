//=============================================================================
// TM_Lily.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.6 Lily's station: saved state, tick, choices, pose.
 * @author Takumi Labs
 * @base TM_Shift
 * @orderAfter TM_Shift
 *
 * @help TM_Lily.js
 *
 * While you work one station, Lily works the other. Her customers are saved
 * data. Each time one of your customers is finished, she serves one of hers
 * from the wave that is on her map. Anyone she has not reached when your
 * shift ends is served then. Her sales use the real stock, gold, cash box
 * and tavern reputation.
 *
 * When there is no shift she roams the shop or the tavern, one of them per
 * time slot. After a shift she starts where she worked. Paint her area with
 * TM_Shift's roaming region: if only one station's map for the time has it,
 * she is at that station.
 *
 * Her price choice depends on her skills, stamina, mood and outfit. Mood and
 * outfit also change her tips. Numbers and poses are in data/TM_Lily.json.
 * Every dice roll that matters is made at tick time and saved.
 *
 * Load order: below TM_Shift. TM_Skills and TM_CG are optional.
 *
 * TRAITS AND OUTFITS come from TM_Traits and TM_Outfit. Without them traits
 * are neutral, and the outfit is the one set in TM_CG with its numbers from
 * data/TM_Lily.json.
 *
 * Saved data: $gameSystem.tm.lily
 *
 * Script calls
 *   TM.Lily.boost(stamina, mood)   adds to today's values
 *   TM.Lily.view()     everything the panels show
 *   TM.Lily.queue()    her queue, or null
 *   TM.Lily.room()     where she roams when there is no shift
 *   TM.Lily.pose()     the saved pose of her shift, or null
 *   TM.Lily.play(lines, pose)   shows lines on her side, one per tick
 *   TM.Lily.setState(state, pose)   what she is doing, for her picture
 *   TM.Lily.earn(gold, tip)     gold she makes besides her sales
 *
 * @command testSupplies
 * @text TEST: fill stock and gold
 * @desc Testing only. Tops up every item and your gold.
 *
 * @param lilyLook
 * @text Lily on the map
 * @desc Character sheet:index. Leave empty to hide her.
 * @type string
 * @default Actor1:1
 *
 * @param haggleChance
 * @text Lily haggles %
 * @type number
 * @max 100
 * @default 25
 *
 * @param overchargeChance
 * @text Lily overcharges %
 * @type number
 * @max 100
 * @default 10
 *
 * @param staminaBase
 * @text Stamina
 * @type number
 * @default 100
 *
 * @param staminaPerCustomer
 * @text Stamina lost per customer
 * @type number
 * @default 4
 *
 * @param staminaPerFatigue
 * @text Stamina lost per fatigue point
 * @type number
 * @default 10
 *
 * @param tiredBelow
 * @text Too tired to upsell below
 * @type number
 * @default 20
 *
 * @param moodBase
 * @text Mood at the start of a day
 * @type number
 * @default 70
 *
 * @param moodSale
 * @text Mood gained per sale
 * @type number
 * @default 2
 *
 * @param moodLoss
 * @text Mood lost per lost customer
 * @type number
 * @default 5
 *
 * @param beatChance
 * @text Chance of an event per tick %
 * @type number
 * @max 100
 * @default 25
 *
 * @param beatsShop
 * @text Shop events
 * @desc One line per tick. Separate the lines of one event with |
 * @type string[]
 * @default ["A regular asks Lily about the inheritance.|She keeps it short and gets back to the counter.","A child counts coins for an apple.|Lily lets them have the best one."]
 *
 * @param beatsTavern
 * @text Tavern events
 * @desc One line per tick. Separate the lines of one event with |
 * @type string[]
 * @default ["A patron starts telling Lily a long story.|She laughs politely and slips away with her tray.","Two guards argue over who pays.|Lily suggests they both do."]
 *
 * @param testStock
 * @text TEST: stock to fill up to
 * @type number
 * @default 12
 *
 * @param testGold
 * @text TEST: gold to top up to
 * @type number
 * @default 300
 */

var TM = TM || {};
TM.Lily = TM.Lily || {};
TM.Traits = TM.Traits || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Lily";
    const params = PluginManager.parameters(PLUGIN);
    const num = (key, fallback) =>
        params[key] === undefined || params[key] === ""
            ? fallback : Number(params[key]);

    const LOOK = params.lilyLook === undefined
        ? "Actor1:1" : String(params.lilyLook).trim();

    const readBeats = (key, fallback) => {
        let list = fallback;
        try {
            if (params[key]) list = JSON.parse(params[key]);
        } catch (error) {
            console.error("TM_Lily: cannot read " + key, error);
        }
        return list.map(text => String(text).split("|").map(t => t.trim()))
            .filter(lines => lines[0]);
    };
    const BEATS = {
        shop: readBeats("beatsShop", [
            "A regular asks Lily about the inheritance.|" +
                "She keeps it short and gets back to the counter.",
            "A child counts coins for an apple.|" +
                "Lily lets them have the best one."
        ]),
        tavern: readBeats("beatsTavern", [
            "A patron starts telling Lily a long story.|" +
                "She laughs politely and slips away with her tray.",
            "Two guards argue over who pays.|Lily suggests they both do."
        ])
    };

    //-------------------------------------------------------------------------
    // STAND-IN for TM_Traits: the one stat formula. TM_Traits replaces it.
    //-------------------------------------------------------------------------
    TM.Traits.stat = TM.Traits.stat ||
        ((base, outfitFlat = 0, traitMult = 1, strain = 0,
            min = 0, max = 100) =>
            Math.max(min, Math.min(max,
                (base + outfitFlat) * traitMult - strain)));

    // Her skill tree. 0 without TM_Skills.
    const skill = key =>
        TM.Skills && TM.Skills.mod ? TM.Skills.mod("lily", key) : 0;
    const skillFlat = stat =>
        TM.Skills && TM.Skills.flat ? TM.Skills.flat("lily", stat) : 0;

    // Her traits and Strain. Neutral without TM_Traits.
    const traitMult = name => TM.Traits.mult ? TM.Traits.mult(name) : 1;
    const trait = key => TM.Traits.effect ? TM.Traits.effect(key) : 0;
    const penalty = name => TM.Traits.penalty ? TM.Traits.penalty(name) : 0;

    const maxStamina = () => Math.round(TM.Traits.stat(
        num("staminaBase", 100), skillFlat("Stamina"),
        traitMult("Stamina"), penalty("Stamina"), 0, 999));
    const clampStamina = value =>
        Math.max(0, Math.min(maxStamina(), value));

    //-------------------------------------------------------------------------
    // Data file
    //-------------------------------------------------------------------------
    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmLily", "TM_Lily.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmLily;
    };

    const rules = () => window.$dataTmLily;
    const randomOf = list => list[Math.floor(Math.random() * list.length)];
    const poseFor = state =>
        randomOf(rules().poses[state] || rules().poses.idle);

    // What her outfit changes (from TM_Lily.json without TM_Outfit)
    const wears = key => TM.Outfit && TM.Outfit.effect
        ? TM.Outfit.effect(key) : outfit()[key] || 0;
    const outfit = () => {
        const id = TM.CG && TM.CG.outfit ? TM.CG.outfit("lily") : "work";
        return rules().outfits[id] || rules().outfits.work;
    };

    //-------------------------------------------------------------------------
    // Saved data (plain objects only)
    //-------------------------------------------------------------------------
    const data = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const d = $gameSystem.tm.lily = $gameSystem.tm.lily || { day: 0 };
        if (d.day !== TM.Time.day()) { // a new day: rested
            Object.assign(d, {
                day: TM.Time.day(), serial: null, station: null, queue: null,
                state: "idle", pose: "standing",
                stamina: maxStamina(), wind: false,
                mood: TM.Traits.stat(num("moodBase", 70),
                    skill("moodStart") + wears("mood"), traitMult("Mood"),
                    penalty("Mood")),
                takings: 0, events: [],
                beat: null, last: "", summary: null
            });
        }
        if (d.version !== 2) { // saved by the stand-in: add what is new
            d.version = 2;
            d.pose = d.pose || "standing";
            d.events = d.events || [];
            d.takings = d.takings || 0;
            d.last = d.last || "";
            d.summary = d.summary || null;
            if (d.beat) d.beat.pose = d.beat.pose || d.pose;
        }
        return d;
    };

    const clearShift = d => {
        d.serial = null;
        d.station = null;
        d.queue = null;
        d.beat = null;
        d.state = "idle";
        d.pose = "standing";
        d.last = "";
    };

    const nextCustomer = queue =>
        queue.customers.find(c => !c.result) || null;

    // Puts her current wave in place, so her map is already full on a visit
    const showWave = queue => {
        const next = nextCustomer(queue);
        const slot = TM.Time.slot();
        queue.slot = next ? Math.min(next.slot, slot) : slot;
        for (const c of TM.Queue.waiting(queue)) {
            if (c.inside) continue;
            c.inside = true;
            c.emotive = Math.random() < 0.45;
        }
    };

    // skip: customers you had already finished (a shift saved by v0.7)
    const startShift = (d, serial, skip) => {
        clearShift(d);
        d.serial = serial;
        const shift = TM.Time.shift();
        d.summary = null;
        const station = TM.Time.lilyStation();
        if (!station) return;
        d.station = station;
        // She works only the slots in which her station is open
        let length = 0;
        while (length < shift.length &&
            TM.Time.isOpen(station, shift.start + length)) length += 1;
        if (length === 0) {
            d.state = "closed";
            d.pose = "seated";
            return;
        }
        const tired = TM.Time.fatigue("lily") * num("staminaPerFatigue", 10);
        d.stamina = Math.min(d.stamina, clampStamina(maxStamina() - tired));
        const customers = JSON.parse(JSON.stringify(
            TM.Shift.forecast(shift.start, length, station, "lily")));
        if (TM.Skills) TM.Skills.prepare(customers, station, "lily");
        customers.forEach((c, i) => {
            c.id = "L" + serial + "-" + i;
            if (i < skip) c.result = "skipped";
        });
        const queue = TM.Queue.create(station, customers);
        queue.by = "lily";
        queue.mapId = TM.Shift.stationMap(station);
        if (TM.Skills) TM.Skills.startFeast(queue, "lily");
        d.queue = queue;
        showWave(queue);
        d.state = TM.Queue.current(queue) ? "serving" : "idle";
        d.pose = d.state === "serving" ? "serving" : "standing";
    };

    // Matches her data to the player's shift. ticking: during the player's
    // tick, when the customer just finished is already counted.
    TM.Lily.sync = (ticking = false) => {
        const d = data();
        const own = TM.Shift.queue();
        if (!own) {
            if (d.serial !== null) clearShift(d);
            return d;
        }
        if (own.helper === "lily") { // she works beside you now
            d.station = null;
            d.queue = null;
            d.beat = null;
            d.summary = null;
            d.state = "joined";
            return d;
        }
        const serial = own.customers[0].id.split("-")[0];
        if (d.serial !== serial) {
            startShift(d, serial, own.served - (ticking ? 1 : 0));
        }
        if (d.queue) {
            d.queue.mapId = d.queue.mapId || TM.Shift.stationMap(d.station);
            if (!TM.Time.isOpen(d.station, TM.Time.slot())) {
                // Closing time: whoever is left goes home
                for (const c of d.queue.customers) {
                    if (!c.result) c.result = "closed";
                }
                d.state = "closed";
                d.pose = "seated";
            }
            showWave(d.queue);
            // A new wave has arrived while she was waiting
            if (d.state === "idle" && TM.Queue.current(d.queue)) {
                d.state = "serving";
                d.pose = "serving";
            }
        }
        return d;
    };

    TM.Lily.queue = () => data().queue;

    TM.Lily.boost = (stamina, mood) => {
        const d = data();
        d.stamina = clampStamina(d.stamina + stamina);
        d.mood = TM.Traits.stat(d.mood + mood);
    };

    TM.Lily.look = () => {
        const saved = data().look; // from a <tm:lily> event with a picture
        if (saved) return saved.slice();
        if (!LOOK) return null;
        const [name, index] = LOOK.split(":");
        return [name, Number(index || 0)];
    };

    TM.Lily.setLook = (name, index) => {
        data().look = [name, index];
    };

    //-------------------------------------------------------------------------
    // Where she is when there is no shift
    //-------------------------------------------------------------------------
    const roamState = () => {
        const d = data();
        const when = TM.Time.day() + ":" + TM.Time.slot();
        if (!d.roam || d.roam.when !== when) {
            d.roam = { when,
                station: Math.random() < 0.5 ? "shop" : "tavern" };
        }
        return d.roam;
    };

    // If only one station has a painted area for this time, she is there
    TM.Lily.room = () => {
        const painted = TM.Shift.roamStations
            ? TM.Shift.roamStations() : [];
        return painted.length === 1 ? painted[0] : roamState().station;
    };
    TM.Lily.setRoom = station => {
        if (station) roamState().station = station;
    };

    // After a shift she is still in the room she worked in
    const followShift = d => {
        const own = TM.Shift.queue();
        if (own) {
            d.working = own.helper === "lily" ? own.station
                : TM.Time.lilyStation() || d.working;
        } else if (d.working) {
            roamState().station = d.working;
            d.working = null;
        }
    };

    //-------------------------------------------------------------------------
    // Balloons: 1 !, 3 note, 4 heart, 6 sweat, 8 silence, 9 bulb, 10 zzz
    //-------------------------------------------------------------------------
    const feel = (d, id) => {
        d.emote = id;
        d.emoteSerial = (d.emoteSerial || 0) + 1;
    };

    TM.Lily.mood = () => {
        const d = data();
        return { id: d.emote || 0, serial: d.emoteSerial || 0 };
    };

    const isTired = d => d.stamina < num("tiredBelow", 20);

    TM.Lily.idleEmote = () => {
        const d = data();
        if (isTired(d)) return 10;
        const list = d.mood >= 75 ? [3, 3, 4] : d.mood >= 45 ? [3, 9, 8]
            : [8, 6];
        return list[Math.floor(Math.random() * list.length)];
    };

    //-------------------------------------------------------------------------
    // Choices and stats
    //-------------------------------------------------------------------------
    // Chances of haggle and overcharge, from skill, stamina, mood and outfit
    const choiceChances = d => {
        const { mood, stamina, skill: perPoint } = rules();
        const feeling = d.mood >= mood.high.from ? mood.high
            : d.mood < mood.low.below ? mood.low : {};
        const weary = d.stamina < stamina.wearyBelow
            ? stamina.wearyChoicePct / 100 : 1;
        const chance = (key, base) => Math.max(0, base + (feeling[key] || 0) +
            wears(key) + trait(key) + perPoint[key + "ChoicePerPoint"] *
            skill(key + "Chance")) * weary;
        return {
            haggle: chance("haggle", num("haggleChance", 25)),
            overcharge: chance("overcharge", num("overchargeChance", 10))
        };
    };

    // Rolled when the sale is made. Too tired means the fair price.
    TM.Lily.pickPrice = () => {
        const d = data();
        if (isTired(d)) return "fair";
        const { haggle, overcharge } = choiceChances(d);
        const roll = Math.random() * 100;
        if (roll < overcharge) return "overcharge";
        return roll < overcharge + haggle ? "haggle" : "fair";
    };

    TM.Lily.worked = (outcome, station) => {
        const d = data();
        const sale = outcome.result === "sale";
        const saved = skill("staminaSaved") +
            (station === "tavern" ? skill("carrySave") : 0);
        d.stamina = clampStamina(d.stamina -
            Math.max(1, num("staminaPerCustomer", 4) - saved +
                trait("staminaCost")) - wears("staminaCost"));
        if (isTired(d) && !d.wind && skill("secondWind")) { // once a day
            d.wind = true;
            d.stamina = clampStamina(d.stamina + skill("secondWind"));
        }
        let mood = num("moodSale", 2);
        if (!sale || outcome.sour) {
            // Iron Will: no mood lost while she is still fresh
            const calm = skill("ironWill") && d.stamina > skill("ironWill");
            mood = calm ? 0
                : -Math.max(0, num("moodLoss", 5) - skill("moodSave") -
                    trait("moodSave"));
        }
        d.mood = TM.Traits.stat(d.mood + mood);
        if (sale) d.takings += outcome.gold + outcome.tip;
        feel(d, sale && !outcome.sour ? 3 : 6);
    };

    //-------------------------------------------------------------------------
    // Events on her side: data beats, one line per tick
    //-------------------------------------------------------------------------
    const advanceBeat = (d, watched, mayStart) => {
        if (d.beat) {
            d.beat.step += 1;
            if (d.beat.step < d.beat.lines.length) return;
            d.beat = null;
        }
        const list = BEATS[d.station] || [];
        if (mayStart && list.length > 0 &&
            Math.random() * 100 < num("beatChance", 25)) {
            const lines = randomOf(list);
            d.beat = { lines, step: 0, pose: poseFor("interaction") };
            if (!watched) {
                d.events.push(lines[0]);
                if (d.events.length > 20) d.events.shift();
            }
        }
    };

    // You have looked at her station: nothing is "missed" any more
    TM.Lily.markSeen = () => {
        data().events = [];
    };

    //-------------------------------------------------------------------------
    // Tick: one of hers for each one of yours
    //-------------------------------------------------------------------------
    // One sale: the choice, the dice, the books and her own state
    const serve = (d, queue, customer) => {
        const choice = TM.Lily.pickPrice();
        const outcome = TM.Shift.autoOutcome(queue, customer, choice);
        TM.Queue.resolve(queue, outcome, customer);
        TM.Lily.worked(outcome, queue.station);
        const wanted = TM.Lily.wantsText(queue.station, customer);
        d.last = outcome.result === "sale"
            ? "Sold " + wanted + " for " + (outcome.gold + outcome.tip) + "G."
            : outcome.result === "soldout" ? "Sold out of " + wanted + "."
                : "Lost a sale of " + wanted + ".";
        return { outcome, upsold: choice !== "fair" &&
            outcome.result !== "soldout" };
    };

    TM.Lily.tick = () => {
        const d = TM.Lily.sync(true);
        const queue = d.queue;
        if (!queue || d.state === "closed") return;
        const customer = TM.Queue.current(queue); // only who is on her map
        if (!customer && !d.beat) {
            d.state = "idle";
            d.pose = poseFor("idle");
            return;
        }
        if (TM.SplitScreen && TM.SplitScreen.notice) {
            TM.SplitScreen.notice(""); // old news
        }
        advanceBeat(d, !!($gameTemp && $gameTemp._tmSwapView), !!customer);
        const done = customer && serve(d, queue, customer);
        showWave(queue);
        if (done) {
            if (d.beat) feel(d, 2);
            else if (done.upsold && done.outcome.result === "sale") feel(d, 9);
            if (isTired(d)) feel(d, 10);
        }
        d.state = d.beat ? "interaction" : done && done.upsold ? "upselling"
            : TM.Queue.current(queue) ? "serving" : "idle";
        d.pose = d.beat ? d.beat.pose : poseFor(d.state);
    };

    TM.Shift.onTick(info => {
        if (info.by === "player") TM.Lily.tick();
    });

    //-------------------------------------------------------------------------
    // The end of your shift: nobody of hers is forgotten
    //-------------------------------------------------------------------------
    const summaryOf = queue => [
        "Lily (" + TM.Time.stationName(queue.station) + "): sales " +
        queue.sales + ", lost " + queue.walkouts + ", " +
        (queue.gold + queue.tips) + "G."
    ];

    const wrapUp = () => {
        const d = data();
        const queue = d.queue;
        if (!queue) return;
        let customer;
        while ((customer = queue.customers.find(c => !c.result))) {
            if (!TM.Time.isOpen(queue.station, customer.slot)) {
                customer.result = "closed";
                continue;
            }
            queue.slot = customer.slot;
            serve(d, queue, customer);
        }
        // Kept, because the message can come after her shift is cleared
        d.summary = summaryOf(queue);
    };

    const _finishShift = TM.Time.finishShift;
    TM.Time.finishShift = function() {
        if (TM.Time.shift()) wrapUp();
        return _finishShift.apply(this, arguments);
    };

    //-------------------------------------------------------------------------
    // Mood and outfit on her tips. TM_Skills loads later, so this waits for
    // the game to boot.
    //-------------------------------------------------------------------------
    const moodTips = () => {
        const d = data();
        const { high, low } = rules().mood;
        return d.mood >= high.from ? high.tipChance
            : d.mood < low.below ? low.tipChance : 0;
    };

    let hooked = false;
    const hookSkills = () => {
        if (hooked || !(TM.Skills && TM.Skills.quoteMods)) return;
        hooked = true;
        const quoteMods = TM.Skills.quoteMods;
        TM.Skills.quoteMods = function(who, context) {
            const mods = quoteMods.call(this, who, context);
            if (who === "lily") {
                mods.tipChance += moodTips() + wears("tipChance") +
                    trait("tipChance");
            }
            return mods;
        };
        const settle = TM.Skills.settle;
        TM.Skills.settle = function(queue, customer, outcome, who, pool) {
            const fresh = !outcome.settled;
            settle.call(this, queue, customer, outcome, who, pool);
            const percent = Math.max(-100,
                wears("tipSizePct") + trait("tipSizePct"));
            if (who === "lily" && fresh && outcome.tip > 0 && percent) {
                outcome.tip += TM.Skills.carry("lilyOutfitTip",
                    outcome.tip * percent / 100);
            }
            return outcome;
        };
    };

    const _bootStart = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        hookSkills();
        _bootStart.call(this);
    };

    //-------------------------------------------------------------------------
    // What the panels show
    //-------------------------------------------------------------------------
    const STATES = {
        idle: "Idle", serving: "Serving", upselling: "Upselling",
        interaction: "With a patron", closed: "Closed this slot",
        joined: "Working with you", scene: "In private",
        waiting: "Waiting for your word"
    };

    TM.Lily.wantsText = (station, customer) => {
        const ids = station === "tavern"
            ? [customer.order.food, customer.order.drink]
            : [customer.request];
        return ids.filter(id => id)
            .map(id => (TM.Stock.item(id) || { name: id }).name)
            .join(" and ");
    };

    const TYPE_NAMES = { townsfolk: "Townsfolk", adventurer: "Adventurer",
        guard: "Guard", mage: "Mage" };

    const describe = (station, c) => (TYPE_NAMES[c.type] || c.type) + ": " +
        TM.Lily.wantsText(station, c);

    TM.Lily.view = () => {
        const d = data();
        const queue = d.queue;
        const open = queue ? TM.Queue.waiting(queue) : []; // as on the map
        const roaming = !TM.Shift.queue();
        return {
            roaming: roaming ? TM.Lily.room() : null,
            emote: d.emote || 0,
            station: d.station,
            state: d.state,
            pose: d.pose,
            stateName: STATES[d.state] || d.state,
            now: open[0] ? describe(d.station, open[0]) : "",
            next: open.slice(1, 4).map(c => describe(d.station, c)),
            left: open.length,
            beat: d.beat ? d.beat.lines[d.beat.step] : "",
            last: d.last,
            money: d.takings,
            stamina: Math.round(d.stamina),
            maxStamina: maxStamina(),
            mood: Math.round(d.mood),
            missed: d.events.slice()
        };
    };

    // For TM_Decisions and TM_Scenes
    TM.Lily.play = (lines, pose, quiet = false) => {
        const d = data();
        d.beat = { lines: lines.slice(), step: 0,
            pose: pose || poseFor("interaction") };
        if (!quiet && !$gameTemp._tmSwapView) {
            d.events.push(lines[0]);
            if (d.events.length > 20) d.events.shift();
        }
    };

    TM.Lily.setState = (state, pose) => {
        const d = data();
        d.state = state;
        d.pose = pose || poseFor(state);
    };

    TM.Lily.earn = (gold, tip = 0) => {
        const d = data();
        const queue = d.queue || (TM.Shift.queue() || {}).helper &&
            TM.Shift.queue();
        $gameParty.gainGold(gold + tip);
        d.takings += gold + tip;
        TM.Stock.recordSale(queue ? queue.station : "tavern", gold, tip);
        if (queue) {
            queue.gold += gold;
            queue.tips += tip;
        }
    };

    TM.Lily.pose = () => {
        const d = data();
        return d.queue || d.state === "closed" ? d.pose : null;
    };

    // Extra line for the end-of-shift message
    TM.Lily.summaryLines = () => {
        const d = data();
        return d.summary ? d.summary.slice()
            : d.queue ? summaryOf(d.queue) : [];
    };

    const _updateForLily = Game_Map.prototype.update;
    Game_Map.prototype.update = function(sceneActive) {
        followShift(data());
        TM.Lily.sync();
        _updateForLily.call(this, sceneActive);
    };

    //-------------------------------------------------------------------------
    // TEST DATA
    //-------------------------------------------------------------------------
    PluginManager.registerCommand(PLUGIN, "testSupplies", () => {
        const target = Math.min(num("testStock", 12), TM.Stock.maxStock());
        for (const item of TM.Stock.items()) {
            while (TM.Stock.count(item.id) < target) TM.Stock.give(item.id);
        }
        const missing = num("testGold", 300) - $gameParty.gold();
        if (missing > 0) $gameParty.gainGold(missing);
        $gameMessage.add("TEST: stock filled to " + target +
            ", gold at least " + num("testGold", 300) + ".");
    });
})();
