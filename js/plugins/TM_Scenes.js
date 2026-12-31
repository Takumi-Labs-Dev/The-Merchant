//=============================================================================
// TM_Scenes.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.1 Patron heat, regulars, Strain and private scenes.
 * @author Takumi Labs
 * @base TM_Decisions
 * @orderAfter TM_Decisions
 *
 * @help TM_Scenes.js
 *
 * Load order: below TM_Decisions, above TM_UI. Needs data/TM_Scenes.json,
 * TM_Lily v0.6 and TM_Skills v0.3. It activates Lily's five 18+ branches.
 * Every character is an adult. All scene text and art are placeholders.
 *
 * HEAT, 0 to 100, one number per tavern patron. It starts low, rises while
 * Lily works the room and when she serves them, and fades a little each tick.
 * It is spent when they pay. Hidden until she learns Read the Room.
 * A hot patron (70 or more) can cause an incident: it costs mood,
 * reputation and Strain.
 *
 * FLIRTING: now and then she earns 10 to 40G from a patron. Each one in a
 * day pays less than the last. A Submissive Lily only does it when you
 * encourage it (House rules, at Dawn).
 *
 * REGULARS (skill Familiar Face): a patron she served well may come back on
 * the same weekdays. Served 5 times, they are devoted. Mark favorites on
 * her page in the menu.
 *
 * STRAIN, 0 to 100, starts at 0
 *   up:    an incident +4, a patron scene (see the data), a pushed order.
 *          A Submissive Lily gains 50% more when pushed, a Dominant one 20%
 *          less.
 *   down:  5 every night, time together, and a day off.
 *   Every 10 points lower her starting mood and max stamina by 2, and her
 *   Charm and Comfort by 1. At 50 or more she loses 1 trust each day.
 *
 * PRIVATE SCENES are data in TM_Scenes.json, with gates for the skill, time,
 * affection, trust, Strain, stats, outfit, heat and the regular.
 *   With a patron: needs your permission, given at Dawn and taken back at any
 *   time. She can always decline, at no cost. Scenes during her shift advance
 *   one line per tick and never touch your message window. Scenes after
 *   closing wait on the side panel badge.
 *   With you: talk to her (TM_Story) or use her page, when no shift runs.
 *   Any scene can be stopped, at no cost.
 *
 * SETTING: Options > Private scenes. Off: no scene is ever offered. Heat,
 * regulars, the story and everything else keep working.
 *
 * Script calls
 *   TM.Scenes.on()                  false while the setting is off
 *   TM.Scenes.strain()  addStrain(n, pushed)
 *   TM.Scenes.penalty(stat)         StrainPenalty, used by TM_Traits
 *   TM.Scenes.roomHeat()  addHeat(n)    for her waiting tavern patrons
 *   TM.Scenes.regulars()
 *   TM.Scenes.whyNot(sceneId)       for scenes with you: null or the reason
 *   TM.Scenes.start(sceneId)        plays one with you, on the map
 *   TM.Scenes.seen(sceneId)         times it was finished
 *   TM.Scenes.busy()                a patron scene is playing at her station
 *
 * Saved data: $gameSystem.tm.scenes. The setting is in the options file.
 *
 * @param startOn
 * @text Private scenes on by default
 * @type boolean
 * @default true
 *
 * @param optionName
 * @text Name in Options
 * @type string
 * @default Private scenes
 *
 * @command testOpen
 * @text TEST: open all scenes
 * @desc Testing only. Learns every 18+ skill, sets affection and trust to 90, adds two regulars and gives permission for all.
 */

var TM = TM || {};
TM.Scenes = TM.Scenes || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Scenes";
    const params = PluginManager.parameters(PLUGIN);
    const START_ON = String(params.startOn || "true") !== "false";
    const OPTION_NAME = String(params.optionName || "Private scenes");

    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmScenes", "TM_Scenes.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmScenes;
    };

    const config = () => window.$dataTmScenes;
    const sceneOf = id => config().scenes.list.find(s => s.id === id) || null;
    const mod = key => TM.Skills.mod("lily", key);
    const trait = key => TM.Traits.effect(key);
    const chance = percent => Math.random() * 100 < percent;
    const clamp = (n, min = 0, max = 100) => Math.max(min, Math.min(max, n));
    const randomOf = list => list[Math.floor(Math.random() * list.length)];
    const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g,
        (all, key) => vars[key] === undefined ? all : vars[key]);
    const signed = n => (n > 0 ? "+" : "") + n;

    //-------------------------------------------------------------------------
    // The setting, kept with the player's options
    //-------------------------------------------------------------------------
    ConfigManager.tmPrivate = START_ON;

    const _makeData = ConfigManager.makeData;
    ConfigManager.makeData = function() {
        const config = _makeData.call(this);
        config.tmPrivate = this.tmPrivate;
        return config;
    };

    const _applyData = ConfigManager.applyData;
    ConfigManager.applyData = function(config) {
        _applyData.call(this, config);
        this.tmPrivate = this.readFlag(config, "tmPrivate", START_ON);
    };

    const _addGeneralOptions = Window_Options.prototype.addGeneralOptions;
    Window_Options.prototype.addGeneralOptions = function() {
        _addGeneralOptions.call(this);
        this.addCommand(OPTION_NAME, "tmPrivate");
    };

    const _maxCommands = Scene_Options.prototype.maxCommands;
    Scene_Options.prototype.maxCommands = function() {
        return _maxCommands.call(this) + 1;
    };

    TM.Scenes.on = () => !!ConfigManager.tmPrivate;

    //-------------------------------------------------------------------------
    // Saved data (plain objects only). Never calls TM_Lily: she reads Strain
    // while her own data is being made.
    //-------------------------------------------------------------------------
    const state = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const d = $gameSystem.tm.scenes = $gameSystem.tm.scenes || {};
        const add = (key, value) => {
            if (d[key] === undefined) d[key] = value;
        };
        add("day", TM.Time.day());
        add("strain", 0);
        add("regulars", []);
        add("serial", 0);
        add("allowed", {});     // scene id: true, your permission
        add("flirt", "hers");   // hers, yes or no
        add("cap", 100);        // Queen of Her Floor
        add("flirts", 0);       // today
        add("talk", 0);         // extra heat from yesterday's rumors
        add("done", {});        // scene id: true, today
        add("patronCount", 0);  // patron scenes today
        add("seen", {});        // scene id: times finished
        add("active", null);    // the scene at her station now
        add("evening", null);   // the one waiting for closing time
        add("booking", null);   // Evening Booking for today
        add("invite", null);    // Her Initiative
        add("practice", 0);     // the day Practice Run helps
        add("guarded", "");     // the shift Guard's Friend was used
        add("news", []);
        return d;
    };

    const tell = text => {
        const d = state();
        d.news = [{ day: TM.Time.day(), text }].concat(d.news).slice(0, 6);
        if (!d.active && TM.Lily.queue() &&
            !(TM.Decisions.pending && TM.Decisions.pending())) {
            TM.Lily.play([text]);
        }
    };

    const notice = text => {
        if (TM.SplitScreen && TM.SplitScreen.notice) {
            TM.SplitScreen.notice(text);
        }
    };

    //-------------------------------------------------------------------------
    // Affection and trust belong to TM_Story. STAND-IN without it: two plain
    // numbers, so scenes can be tested.
    //-------------------------------------------------------------------------
    const standIn = key => ({
        get: () => state()[key] === undefined ? 10 : state()[key],
        add: n => { state()[key] = clamp(standIn(key).get() + n); }
    });

    const hookStory = () => {
        const story = TM.Story = TM.Story || {};
        if (!story.affection) {
            story.affection = standIn("standInAffection").get;
            story.addAffection = standIn("standInAffection").add;
        }
        if (!story.trust) {
            story.trust = standIn("standInTrust").get;
            story.addTrust = standIn("standInTrust").add;
        }
        const add = story.addAffection;
        story.addAffection = function(n, reason) {
            let amount = n;
            if (n > 0 && reason === "talk" && mod("sweetWords")) amount += 1;
            if (n < 0 && mod("vow")) { // never below the tier she is in
                const now = story.affection();
                amount = Math.max(n, Math.floor(now / 20) * 20 - now);
            }
            return add.call(this, amount, reason);
        };
    };

    // Care counts more for an Easily tired Lily, less for a Tireless one
    const addCare = n => {
        const extra = TM.Skills.carry("care", n * (1 + trait("carePct") / 100));
        if (extra) TM.Story.addAffection(extra, "care");
    };

    //-------------------------------------------------------------------------
    // Strain
    //-------------------------------------------------------------------------
    TM.Scenes.strain = () => Math.round(state().strain);

    TM.Scenes.addStrain = (n, pushed = false) => {
        const percent = trait("strainPct");
        const scale = n > 0 && (pushed || percent < 0)
            ? 1 + percent / 100 : 1;
        state().strain = clamp(state().strain + n * scale);
    };

    TM.Scenes.penalty = name =>
        (config().strain.penalty[name] || 0) * state().strain;

    //-------------------------------------------------------------------------
    // Regulars
    //-------------------------------------------------------------------------
    const weekday = day => (day - 1) % 7;
    const regularOf = id => state().regulars.find(r => r.id === id) || null;
    const isDevoted = r => r.visits >= config().regulars.devotedAt;
    const maxFavorites = () => config().regulars.favorites + mod("favorites");
    TM.Scenes.regulars = () => state().regulars.slice();

    const addRegular = (type, sheet, index) => {
        const d = state();
        const rule = config().regulars;
        const free = rule.names.filter(
            name => !d.regulars.some(r => r.name === name));
        if (d.regulars.length >= rule.max || free.length === 0) return null;
        const days = [];
        while (days.length < rule.days) {
            const day = Math.floor(Math.random() * 7);
            if (!days.includes(day)) days.push(day);
        }
        d.serial += 1;
        const regular = { id: "R" + d.serial, name: randomOf(free), type,
            sheet, index, days, visits: 1, last: TM.Time.day(),
            favorite: false, spent: 0, heat: 0,
            nameDay: 1 + Math.floor(Math.random() * rule.month),
            gifted: 0 };
        d.regulars.push(regular);
        return regular;
    };

    // Devoted (the skill) adds one more day a week
    const visitsOn = (r, day) => {
        const today = weekday(day);
        return r.days.includes(today) || (mod("devoted") > 0 &&
            today === (r.days[0] + 3) % 7) ||
            (!!state().booking && state().booking.regular === r.id);
    };

    // Her tavern forecast: who comes today takes the place of a stranger
    const placeRegulars = customers => {
        if (!customers[0] || customers[0].checked) return;
        customers[0].checked = true;
        const today = TM.Time.day();
        const guests = state().regulars.filter(
            r => visitsOn(r, today) && r.last !== today);
        for (const r of guests) {
            const open = customers.filter(c => !c.regular);
            const seat = open.find(c => c.type === r.type) || open[0];
            if (!seat) return;
            Object.assign(seat, { regular: r.id, name: r.name, type: r.type,
                sheet: r.sheet, index: r.index });
            if (chance(mod("bigSpender"))) seat.budgetRate *= 2;
        }
    };

    const _forecast = TM.Shift.forecast;
    TM.Shift.forecast = function(start, length, station, who) {
        const list = _forecast.apply(this, arguments);
        if (station === "tavern" && who === "lily") placeRegulars(list);
        return list;
    };

    // After she has served them
    const visit = (c, gold) => {
        const d = state();
        const rule = config().regulars;
        const today = TM.Time.day();
        const r = c.regular && regularOf(c.regular);
        if (!r) {
            if (mod("regulars") && chance(rule.chance)) {
                const fresh = addRegular(c.type, c.sheet, c.index);
                if (fresh) tell(fresh.name + " says they'll be back. A new regular.");
            }
            return;
        }
        const devoted = isDevoted(r);
        r.visits += 1;
        r.last = today;
        r.spent += gold;
        if (!devoted && isDevoted(r)) tell(r.name + " never sits anywhere else now.");
        if (chance(mod("regularGift"))) {
            const id = randomOf(rule.gifts.filter(i => TM.Stock.item(i)));
            if (id) {
                TM.Stock.give(id);
                tell(r.name + " brings a present for the house: " +
                    TM.Stock.item(id).name + ".");
            }
        }
        const month = Math.floor((today - 1) / rule.month) + 1;
        const dayOfMonth = (today - 1) % rule.month + 1;
        if (mod("nameDay") && r.gifted < month && dayOfMonth >= r.nameDay) {
            r.gifted = month;
            TM.Lily.earn(0, mod("nameDay"));
            tell("It's " + r.name + "'s name day. Lily gets the gift: " +
                mod("nameDay") + "G.");
        }
        if (chance(mod("friend")) && d.regulars.length < rule.max) {
            const friend = addRegular(c.type, c.sheet, c.index);
            if (friend) tell(r.name + " brought a friend, " + friend.name + ".");
        }
    };

    //-------------------------------------------------------------------------
    // Heat
    //-------------------------------------------------------------------------
    // Her tavern queue, also while she works beside you
    const roomQueue = () => {
        const hers = TM.Lily.queue();
        const own = TM.Shift.queue();
        const queue = hers || (own && own.helper === "lily" ? own : null);
        return queue && queue.station === "tavern" ? queue : null;
    };

    const heatCap = () => mod("heatCap") ? state().cap : 100;

    const heatOf = c => {
        if (c.heat === undefined) {
            const r = c.regular && regularOf(c.regular);
            c.heat = Math.random() * config().heat.start + state().talk +
                (r ? r.heat + mod("regularHeat") : 0) +
                (state().practice === TM.Time.day() ? 10 : 0);
            c.generous = Math.random();
        }
        return c.heat;
    };

    const warm = (c, amount) => {
        const percent = amount > 0 ? Math.max(0, 100 + mod("heatPct") +
            trait("heatPct") + (TM.Outfit && TM.Outfit.effect
            ? TM.Outfit.effect("heatPct") : 0)) : 100;
        c.heat = clamp(heatOf(c) + amount * percent / 100, 0, heatCap());
    };

    TM.Scenes.addHeat = n => {
        const queue = roomQueue();
        if (queue) TM.Queue.waiting(queue).forEach(c => warm(c, n));
    };

    TM.Scenes.roomHeat = () => {
        const queue = roomQueue();
        const list = queue ? TM.Queue.waiting(queue).map(heatOf) : [];
        return list.length > 0 ? Math.round(Math.max(...list)) : 0;
    };

    // One tick of her working the room
    const warmRoom = () => {
        const queue = roomQueue();
        if (!queue) return;
        const rule = config().heat;
        let amount = 0;
        if (mod("slowDance") && queue.danced !== queue.slot) { // once a wave
            queue.danced = queue.slot;
            amount = mod("slowDance");
        }
        for (const c of TM.Queue.waiting(queue)) {
            warm(c, rule.room + amount);
            if (!mod("heatKeeps")) warm(c, -rule.fade);
        }
    };

    const typeName = c => c.name || { townsfolk: "townsman",
        adventurer: "adventurer", guard: "guard", mage: "mage" }[c.type] ||
        "patron";
    // A regular's name needs no article
    const say = (text, c, vars = {}) => fill(c.name
        ? text.replace(/\b(the|a) \{type\}/gi, "{type}") : text,
        Object.assign({ type: typeName(c), name: typeName(c) }, vars));

    //-------------------------------------------------------------------------
    // Flirting: a light tier 1 event
    //-------------------------------------------------------------------------
    const flirtChance = () => {
        const rule = config().flirt;
        const encouraged = state().flirt === "yes";
        if (state().flirt === "no" ||
            (TM.Traits.is("submissive") && !encouraged)) return 0;
        return rule.base + TM.Traits.lily("Autonomy") * rule.autonomy +
            TM.Traits.lily("Allure") * rule.allure + trait("flirt") +
            (encouraged ? rule.encourage : 0);
    };

    const flirt = c => {
        const rule = config().flirt;
        if (TM.Lily.view().stamina < rule.stamina * 5 ||
            !chance(flirtChance())) return;
        const d = state();
        const pay = Math.max(1, Math.round((rule.payMin +
            c.generous * (rule.payMax - rule.payMin)) *
            Math.pow(rule.repeatPct / 100, d.flirts) *
            (1 + trait("payoffPct") / 100)));
        d.flirts += 1;
        warm(c, rule.heat);
        TM.Lily.earn(0, pay);
        TM.Lily.boost(-rule.stamina, 0);
        tell(say(randomOf(rule.lines), c, { gold: pay }));
    };

    //-------------------------------------------------------------------------
    // Serving a patron: heat rises, is spent, and may cause trouble
    //-------------------------------------------------------------------------
    let serving = null; // the patron she is serving right now
    let lastServed = null; // for scene requests in the same tick

    const beforeServe = c => {
        if (c.warmed) return;
        c.warmed = true;
        const drinkPct = c.order && c.order.drink ? mod("drinkHeat") : 0;
        warm(c, config().heat.serve * (1 + drinkPct / 100));
        flirt(c);
    };

    const isHigh = c => c.heat >= config().heat.high;
    const isWarm = c => c.heat >= config().heat.warm;

    const _autoOutcome = TM.Shift.autoOutcome;
    TM.Shift.autoOutcome = function(queue, customer, choice) {
        if (queue.station !== "tavern") {
            return _autoOutcome.apply(this, arguments);
        }
        beforeServe(customer);
        const rate = customer.budgetRate;
        if (isHigh(customer)) { // Irresistible
            customer.budgetRate = rate * (1 + mod("heatBudget") / 100);
        }
        serving = customer;
        try {
            return _autoOutcome.apply(this, arguments);
        } finally {
            serving = null;
            customer.budgetRate = rate;
        }
    };

    const _quoteMods = TM.Skills.quoteMods;
    TM.Skills.quoteMods = function(who, context) {
        const mods = _quoteMods.apply(this, arguments);
        if (who === "lily" && serving && isHigh(serving)) {
            mods.overchargeChance += mod("heatOvercharge");
        }
        return mods;
    };

    // One more thing from the kitchen or the cellar, at the list price
    const orderMore = (category, outcome) => {
        const slot = TM.Time.slotKey();
        const item = randomOf(TM.Stock.items("tavern").filter(i =>
            i.category === category && TM.Stock.unlocked(i.id) &&
            TM.Stock.has(i.id) && (!i.slots || i.slots.includes(slot))));
        if (!item || !TM.Stock.take(item.id)) return;
        const price = TM.Stock.price(item.id);
        outcome.gold += price;
        TM.Stock.recordItem("tavern", item.id, price);
    };

    const incident = (queue, c, outcome) => {
        const rule = config().incident;
        const mood = TM.Lily.view().mood;
        const r = c.regular && regularOf(c.regular);
        const base = Math.max(0, rule.base + trait("incident") +
            state().talk * rule.talkPct + (TM.Outfit && TM.Outfit.effect
            ? TM.Outfit.effect("incident") : 0));
        const percent = base * (1 - mod("incidentLess") / 100);
        if (mod("untouchable") && mood > mod("untouchable")) return;
        if (!isHigh(c) || !chance(percent)) return;
        if (mod("redirect")) {
            const extra = Math.max(1,
                Math.round(outcome.gold * rule.redirectPct / 100));
            outcome.tip += extra;
            tell(say(randomOf(rule.redirect), c));
            return;
        }
        const shift = queue.customers[0].id;
        const guard = mod("guardFriend") && state().guarded !== shift &&
            state().regulars.find(g => g.type === "guard" && g !== r);
        if (guard) {
            state().guarded = shift;
            tell(fill(randomOf(rule.guard), { name: guard.name }));
            return;
        }
        TM.Lily.boost(0, rule.mood * (1 - mod("coolHead") / 100));
        TM.Scenes.addStrain(rule.strain);
        if (mod("politeNo")) {
            tell(say(randomOf(rule.calm), c));
        } else {
            TM.Stock.addReputation("tavern", rule.reputation);
            tell(say(randomOf(rule.lines), c));
        }
    };

    const _settle = TM.Skills.settle;
    TM.Skills.settle = function(queue, customer, outcome, who, pool) {
        const fresh = !outcome.settled && outcome.result === "sale";
        const result = _settle.apply(this, arguments);
        if (!fresh || who !== "lily" || queue.station !== "tavern") {
            return result;
        }
        beforeServe(customer);
        const rule = config().heat;
        const r = customer.regular && regularOf(customer.regular);
        if (isWarm(customer) && mod("heatDrink")) orderMore("cellar", outcome);
        if (isWarm(customer) && chance(mod("heatOrder"))) {
            orderMore("kitchen", outcome);
        }
        if (!outcome.sour) {
            let percent = mod("heatTip")
                ? customer.heat * rule.tipPctPerHeat : 0;
            if (r && mod("regularTip")) percent += 10 + Math.random() * 40;
            if (outcome.tip > 0) {
                outcome.tip += TM.Skills.carry("heatTip",
                    outcome.tip * percent / 100);
                if (r && r.favorite && mod("favoriteTip")) outcome.tip *= 2;
            }
            if (mod("fullHeatTip") && customer.heat >= heatCap()) {
                outcome.tip = Math.max(outcome.tip,
                    Math.round(outcome.gold * rule.fullTipPct / 100));
            }
        }
        incident(queue, customer, outcome);
        lastServed = { id: customer.id, heat: customer.heat,
            type: customer.type, regular: r ? r.id : null,
            name: typeName(customer) };
        if (!outcome.sour) visit(customer, outcome.gold + outcome.tip);
        if (r) r.heat = Math.round(customer.heat * rule.payerKeeps);
        customer.heat = 0; // spent
        return result;
    };

    // Names of regulars, and heat with Read the Room
    const _view = TM.Lily.view;
    TM.Lily.view = function() {
        const view = _view.apply(this, arguments);
        const queue = TM.Lily.queue();
        if (queue && queue.station === "tavern") {
            const lines = TM.Queue.waiting(queue).slice(0, 4).map((c, i) => {
                const old = i === 0 ? view.now : view.next[i - 1] || "";
                const text = c.name ? c.name + ": " +
                    TM.Lily.wantsText("tavern", c) : old;
                return mod("showHeat") && c.heat !== undefined
                    ? "[" + Math.round(c.heat) + "] " + text : text;
            });
            view.now = lines[0] || view.now;
            view.next = lines.slice(1);
        }
        return view;
    };

    //=========================================================================
    // Private scenes: the gates
    //=========================================================================
    const WHEN = { shift: "during her shift", after: "after closing" };

    const slotNames = slots => slots.map(s => TM.Time.slotName(s)).join(" or ");

    const trustNeeded = scene => {
        const ease = config().scenes.traitTrust;
        return Math.max(0, (scene.gate.trust || 0) + (scene.gate.trust
            ? TM.Traits.tags().reduce((n, id) => n + (ease[id] || 0), 0) : 0));
    };

    // What does not depend on the patron or the time
    const whyLocked = scene => {
        const gate = scene.gate;
        if (!TM.Scenes.on()) return "Turned off in Options";
        if (!mod(scene.mod)) return "Needs her skill";
        if (gate.affection && TM.Story.affection() < gate.affection) {
            return "Affection " + gate.affection;
        }
        if (TM.Story.trust() < trustNeeded(scene)) {
            return "Trust " + trustNeeded(scene);
        }
        if (gate.strainMax !== undefined && state().strain > gate.strainMax) {
            return "She needs rest first";
        }
        for (const [name, n] of Object.entries(gate.stats || {})) {
            if (TM.Traits.lily(name) < n) return name + " " + n;
        }
        if (gate.outfit && TM.Outfit && TM.Outfit.id() !== gate.outfit) {
            return "Needs the " + gate.outfit + " outfit";
        }
        return null;
    };

    const whyNow = scene => {
        const slots = scene.gate.slots;
        if (slots && !slots.includes(TM.Time.slotKey())) {
            return "At " + slotNames(slots);
        }
        if (state().done[scene.id]) return "Already today";
        if (scene.stamina > 0 &&
            TM.Lily.view().stamina < scene.stamina + 5) return "She is tired";
        return null;
    };

    // Patron scenes in a day: one during her shift and one after closing.
    // Long Night adds one at Midnight.
    const roomFor = when => {
        const d = state();
        const had = config().scenes.list.filter(s => s.with === "patron" &&
            s.when === when && d.done[s.id]).length;
        return config().scenes.patronPerDay - had -
            (when === "after" && d.evening ? 1 : 0) +
            (TM.Time.slotKey() === "midnight" ? mod("longNight") : 0) > 0;
    };

    const fitsPatron = (scene, p) => {
        const gate = scene.gate;
        const r = p.regular && regularOf(p.regular);
        const booked = r && state().booking && state().booking.regular === r.id;
        return (!gate.regular || !!r) && (!gate.type || gate.type === p.type) &&
            (!gate.favorite || (r && r.favorite)) &&
            (!gate.devoted || (r && isDevoted(r))) &&
            (booked || p.heat >= (gate.heat || 0));
    };

    const willing = () => {
        const rule = config().willing;
        const traits = TM.Traits.tags().reduce(
            (n, id) => n + (rule.traits[id] || 0), 0);
        return clamp(rule.base + (TM.Story.trust() - 20) * rule.trust +
            (TM.Lily.view().mood - 60) * rule.mood +
            state().strain * rule.strain + traits, 0, rule.max);
    };

    //-------------------------------------------------------------------------
    // A patron asks. She answers, never you.
    //-------------------------------------------------------------------------
    const agree = (scene, p) => {
        const rule = config().scenes;
        const d = state();
        const r = p.regular && regularOf(p.regular);
        const booked = r && d.booking && d.booking.regular === r.id;
        const swing = mod("clearTerms") ? rule.termsPct
            : rule.feeMin + Math.random() * (rule.feeMax - rule.feeMin);
        const fee = Math.round(scene.pay * swing / 100 *
            (1 + mod("scenePay") / 100) * (1 + trait("payoffPct") / 100) *
            (booked ? rule.bookingPct / 100 : 1));
        if (booked) d.booking = null;
        return { scene: scene.id, name: r ? r.name : "the " + p.name,
            regular: r ? r.id : null, fee, step: 0, day: TM.Time.day() };
    };

    const linesOf = deal => {
        const lines = sceneOf(deal.scene).lines.map(
            line => fill(line, { name: deal.name }));
        return lines.map(l => l.charAt(0).toUpperCase() + l.slice(1));
    };

    const askForScene = () => {
        const p = lastServed;
        lastServed = null;
        const d = state();
        if (!p || !TM.Scenes.on() || d.active || d.evening) return;
        const wanted = config().scenes.list.filter(s => s.with === "patron" &&
            roomFor(s.when) && !whyLocked(s) && !whyNow(s) && fitsPatron(s, p));
        if (wanted.length === 0 || !chance(config().scenes.askChance)) return;
        const allowed = wanted.filter(s => d.allowed[s.id]);
        const scene = randomOf(allowed.length > 0 ? allowed : wanted);
        const name = p.regular ? p.name : "A " + p.name;
        const hears = !mod("ownRules"); // Her Own Rules: no refusals to make
        if (!d.allowed[scene.id]) {
            if (hears) {
                tell(name + " asks for " + scene.ask +
                    ". You haven't allowed that, so Lily says no.");
            }
            return;
        }
        if (!chance(willing())) {
            if (hears) {
                tell(name + " asks for " + scene.ask +
                    ". Lily says no, and that is that.");
            }
            return;
        }
        const deal = agree(scene, p);
        if (mod("clearTerms")) { // paid before it starts
            deal.paid = true;
            TM.Lily.earn(0, deal.fee);
        }
        if (scene.when === "after") {
            d.evening = deal;
            tell(name + " asks for " + scene.ask + ". Lily says: after closing.");
        } else {
            d.active = deal;
            TM.Lily.play([linesOf(deal)[0]], "leaning");
            TM.Lily.setState("scene", "leaning");
        }
    };

    //-------------------------------------------------------------------------
    // How a patron scene ends
    //-------------------------------------------------------------------------
    const finishDeal = deal => {
        const scene = sceneOf(deal.scene);
        const d = state();
        const calm = 1 - mod("calmScenes") / 100;
        const hands = mod("trustedHands")
            ? Math.floor(TM.Story.trust() / config().scenes.trustedPer) : 0;
        if (!deal.paid) TM.Lily.earn(0, deal.fee);
        TM.Lily.boost(-scene.stamina * calm,
            scene.mood < 0 ? scene.mood * calm : scene.mood);
        TM.Scenes.addStrain(Math.max(0, scene.strain - hands));
        d.patronCount += 1;
        d.done[scene.id] = true;
        d.seen[scene.id] = (d.seen[scene.id] || 0) + 1;
        const text = scene.name + " with " + deal.name + ": " + deal.fee + "G.";
        d.news = [{ day: TM.Time.day(), text }].concat(d.news).slice(0, 6);
        notice(text);
    };

    // Stopping costs nothing. Money paid up front goes back, unless the
    // terms were clear: then she keeps part of it.
    const stopDeal = deal => {
        const rule = config().scenes;
        if (deal.paid) {
            const back = Math.round(deal.fee *
                (1 - (mod("clearTerms") ? rule.termsKeepPct : 0) / 100));
            $gameParty.loseGold(Math.min(back, $gameParty.gold()));
        }
        if (mod("signalWord")) TM.Scenes.addStrain(rule.signalStrain);
        state().done[deal.scene] = true;
        const text = "You call a stop. Lily nods, and it is over.";
        state().news = [{ day: TM.Time.day(), text }]
            .concat(state().news).slice(0, 6);
        notice(text);
    };

    const endActive = stopped => {
        const d = state();
        const deal = d.active;
        if (!deal) return;
        d.active = null;
        if (stopped) stopDeal(deal);
        else finishDeal(deal);
        if (TM.Lily.queue()) TM.Lily.setState("serving", "serving");
    };

    TM.Scenes.busy = () => !!state().active;

    //-------------------------------------------------------------------------
    // Her tick: one line of the scene, or her usual work
    //-------------------------------------------------------------------------
    const _tick = TM.Lily.tick;
    TM.Lily.tick = function() {
        const d = state();
        if (d.active) {
            const lines = linesOf(d.active);
            d.active.step += 1;
            if (d.active.step < lines.length) {
                TM.Lily.play([lines[d.active.step]], "leaning", true);
                TM.Lily.setState("scene", "leaning");
            } else {
                endActive(false);
            }
            return;
        }
        lastServed = null;
        _tick.apply(this, arguments);
        warmRoom();
        if (!(TM.Decisions.pending && TM.Decisions.pending())) askForScene();
    };

    // In a joined tavern she serves without her own tick
    TM.Shift.onTick(info => {
        if (info.joined && info.station === "tavern") warmRoom();
    });

    // The shift ends before the scene does: it runs its course
    const _finishShift = TM.Time.finishShift;
    TM.Time.finishShift = function() {
        if (TM.Time.shift()) endActive(false);
        const ok = _finishShift.apply(this, arguments);
        lastServed = null; // nobody asks while the last ones are paying
        return ok;
    };

    //-------------------------------------------------------------------------
    // A new day
    //-------------------------------------------------------------------------
    const newDay = d => {
        const today = TM.Time.day();
        const rule = config();
        const scenes = d.patronCount;
        d.day = today;
        if (d.evening && d.evening.paid) { // it never happened
            $gameParty.loseGold(Math.min(d.evening.fee, $gameParty.gold()));
        }
        TM.Scenes.addStrain(rule.strain.sleep +
            (d.rested ? rule.strain.dayOff : 0));
        if (d.rested) TM.Lily.boost(0, 20);
        if (d.strain >= rule.strain.drainsTrustFrom) {
            TM.Story.addTrust(-1, "strain");
        }
        Object.assign(d, { flirts: 0, done: {}, patronCount: 0, rested: false,
            active: null, evening: null, booking: null, invite: null,
            talk: mod("discretion") ? 0 : scenes * rule.scenes.talk });
        // Generous Patron: a favorite first, then whoever comes most
        const payer = d.regulars.filter(
            r => today - r.last <= rule.regulars.allowanceDays)
            .sort((a, b) => b.favorite - a.favorite || b.visits - a.visits)[0];
        if (payer && mod("allowance")) {
            $gameParty.gainGold(mod("allowance"));
            TM.Stock.recordSale("tavern", 0, mod("allowance"));
            notice(payer.name + " sends an allowance: " +
                mod("allowance") + "G.");
        }
        const guests = d.regulars.filter(isDevoted);
        if (mod("booking") && TM.Scenes.on() && guests.length > 0 &&
            chance(50)) {
            d.booking = { regular: randomOf(guests).id };
        }
        if (mod("initiative") && chance(rule.scenes.initiativeChance)) {
            d.invite = { day: today };
        }
    };

    const _updateMap = Game_Map.prototype.update;
    Game_Map.prototype.update = function(sceneActive) {
        _updateMap.call(this, sceneActive);
        const d = state();
        if (d.day !== TM.Time.day()) newDay(d);
        if (d.active && (!TM.Scenes.on() || !TM.Lily.queue())) endActive(true);
        if (d.evening && !TM.Scenes.on()) {
            const deal = d.evening;
            d.evening = null;
            stopDeal(deal);
        }
    };

    //=========================================================================
    // Scenes in the main window: with you, or looked in on. No shift runs.
    //=========================================================================
    const play = (sceneId, lines, onEnd) => {
        $gameTemp._tmScene = { id: sceneId, lines, step: 0, onEnd };
    };

    const updatePlay = () => {
        const run = $gameTemp._tmScene;
        if (!run || $gameMessage.isBusy()) return;
        if (run.step >= run.lines.length || run.stopped) {
            $gameTemp._tmScene = null;
            run.onEnd(!!run.stopped);
            return;
        }
        TM.Decisions.say([run.lines[run.step]]);
        run.step += 1;
        if (run.step < run.lines.length) {
            $gameMessage.setChoices(["Go on", "Stop here"], 0, 1);
            $gameMessage.setChoiceCallback(n => { run.stopped = n === 1; });
        }
    };

    const together = () => config().scenes.list.filter(s => s.with === "you");
    const countToday = () => together().filter(s => state().done[s.id]).length;

    TM.Scenes.whyNot = id => {
        const scene = sceneOf(id);
        if (!scene || scene.with !== "you") return "Unknown scene";
        const locked = whyLocked(scene);
        if (locked) return locked;
        if (TM.Time.shift()) return "After the shift";
        if (TM.Time.isDayOver() && scene.time === "day") return "Too late";
        const now = whyNow(scene);
        if (now) return now;
        return countToday() >= config().scenes.youPerDay
            ? "Enough for today" : null;
    };

    const endTogether = (scene, stopped) => {
        const d = state();
        if (stopped) {
            TM.Decisions.say(["Lily: All right. Another time."]);
            return;
        }
        d.done[scene.id] = true;
        d.seen[scene.id] = (d.seen[scene.id] || 0) + 1;
        d.invite = null;
        TM.Lily.boost(-scene.stamina, scene.mood);
        TM.Scenes.addStrain(scene.strain);
        addCare(scene.affection || 0);
        if (scene.trust) TM.Story.addTrust(scene.trust, "care");
        if (scene.after === "practice") d.practice = TM.Time.day() + 1;
        const said = ["Mood " + signed(scene.mood)];
        if (scene.stamina < 0) said.push("Stamina " + signed(-scene.stamina));
        if (scene.strain) said.push("Strain " + signed(scene.strain));
        TM.Decisions.say([said.join(",  ")]);
        if (scene.time === "day") {
            d.rested = true;
            $gameTemp._tmSleep = { stage: "lie", t: 0, bed: 0 }; // TM_Shift
        } else if (scene.time) {
            TM.Time.advance();
        }
    };

    TM.Scenes.start = id => {
        if (TM.Scenes.whyNot(id)) return false;
        const scene = sceneOf(id);
        play(id, scene.lines, stopped => endTogether(scene, stopped));
        return true;
    };

    TM.Scenes.seen = id => state().seen[id] || 0;

    //-------------------------------------------------------------------------
    // Badges: call a stop, the evening's appointment, her invitation
    //-------------------------------------------------------------------------
    const askChoices = (lines, labels, runs) => {
        TM.Decisions.say(lines);
        $gameMessage.setChoices(labels, 0, labels.length - 1);
        $gameMessage.setChoiceCallback(n => {
            if (runs[n]) TM.Decisions.later(runs[n]);
        });
    };

    const askStop = () => askChoices(["Call a stop? It costs nothing."],
        ["Let it go on", "Stop it now", "Back"],
        [null, () => endActive(true)]);

    const askEvening = () => {
        const deal = state().evening;
        const scene = sceneOf(deal.scene);
        const end = stopped => {
            if (state().evening !== deal) return;
            state().evening = null;
            if (stopped) stopDeal(deal);
            else finishDeal(deal);
        };
        askChoices([deal.name.charAt(0).toUpperCase() + deal.name.slice(1) +
            " is waiting for Lily: " + scene.name + ", " + deal.fee + "G.",
            "Lily: I said yes, and I still mean it. Unless you'd rather not."],
            ["Leave them to it", "Look in", "Call it off", "Not yet"],
            [() => end(false), () => play(deal.scene, linesOf(deal), end),
                () => end(true)]);
    };

    const openTogether = () =>
        together().filter(s => !TM.Scenes.whyNot(s.id));

    const askTogether = () => {
        const list = openTogether().slice(0, 7);
        askChoices(["Lily: I have the evening. What did you have in mind?"],
            list.map(s => s.name).concat("Not now"),
            list.map(s => () => TM.Scenes.start(s.id)));
    };

    const askInvite = () => {
        const list = openTogether().filter(s => s.time !== "day");
        const scene = list[state().invite.day % list.length];
        askChoices(["Lily: Are you busy? ...I thought we could have an " +
            "evening. " + scene.name + ", if you like."],
            ["I'd like that", "Not tonight"],
            [() => TM.Scenes.start(scene.id),
                () => { state().invite = null; }]);
    };

    TM.Decisions.addBadge(() => state().active
        ? { text: "Call a stop", run: askStop } : null);
    TM.Decisions.addBadge(() => state().evening && !TM.Time.shift() &&
        !$gameTemp._tmScene ? { text: "Lily's evening", run: askEvening }
        : null);
    TM.Decisions.addBadge(() => {
        const d = state();
        return d.invite && !d.evening && !TM.Time.shift() &&
            TM.Time.slot() >= 4 && !$gameTemp._tmScene &&
            openTogether().some(s => s.time !== "day")
            ? { text: "Lily asks for you", run: askInvite } : null;
    });

    //-------------------------------------------------------------------------
    // The map while a scene plays, with a placeholder picture
    //-------------------------------------------------------------------------
    class Sprite_TmScene extends Sprite {
        constructor() {
            super(new Bitmap(TM.SplitScreen ? TM.SplitScreen.mapWidth()
                : Graphics.width, Graphics.height));
            this._stamp = "";
            this.visible = false;
        }

        update() {
            super.update();
            const run = $gameTemp._tmScene;
            this.visible = !!run;
            if (!run) return;
            const scene = sceneOf(run.id);
            const file = scene.image && ImageManager.loadBitmap(
                "img/tm_scenes/", scene.image);
            const stamp = run.id + (file ? file.isReady()
                : TM.CG && TM.CG.stamp ? TM.CG.stamp("lily", "scene") : "");
            if (stamp === this._stamp) return;
            this._stamp = stamp;
            this.draw(scene, file);
        }

        draw(scene, file) {
            const b = this.bitmap;
            b.clear();
            b.fillRect(0, 0, b.width, b.height, "rgba(16,10,8,0.85)");
            if (file) {
                if (file.isReady()) {
                    b.blt(file, 0, 0, file.width, file.height, 0, 0,
                        b.width, b.height);
                }
                return;
            }
            const height = 460;
            if (TM.SplitScreen) {
                TM.SplitScreen.drawLily(b, (b.width - 350) / 2, 50, 350,
                    height, "scene");
            }
            b.fontFace = $gameSystem.mainFontFace();
            b.fontSize = 22;
            b.textColor = "#ffffff";
            b.drawText("PLACEHOLDER: " + scene.name, 0, 12, b.width, 30,
                "center");
        }
    }

    const _createSpriteset = Scene_Map.prototype.createSpriteset;
    Scene_Map.prototype.createSpriteset = function() {
        _createSpriteset.call(this);
        this.addChild(new Sprite_TmScene());
    };

    const _update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _update.call(this);
        if (!this.isActive()) return;
        const asked = $gameTemp._tmStartScene; // picked in the menu
        if (asked && TM.Decisions.isFree()) {
            $gameTemp._tmStartScene = null;
            TM.Scenes.start(asked);
        }
        updatePlay();
    };

    const _canMove = Game_Player.prototype.canMove;
    Game_Player.prototype.canMove = function() {
        return !$gameTemp._tmScene && _canMove.call(this);
    };

    const _isMenuCalled = Scene_Map.prototype.isMenuCalled;
    Scene_Map.prototype.isMenuCalled = function() {
        return !$gameTemp._tmScene && _isMenuCalled.call(this);
    };

    //=========================================================================
    // Her pages in the menu
    //=========================================================================
    const isDawn = () => TM.Time.slot() === 0 && !TM.Time.shift() &&
        !TM.Time.isDayOver();
    const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const FLIRT = { hers: "Her choice", yes: "Encouraged", no: "None" };

    TM.Traits.addPage({
        id: "regulars", name: "Regulars",
        lines: () => {
            const d = state();
            if (d.regulars.length === 0) {
                return [mod("regulars") ? "No regulars yet."
                    : "Learn Familiar Face, and patrons may come back."];
            }
            return ["Favorites " + d.regulars.filter(r => r.favorite).length +
                " of " + maxFavorites() + ". Served " +
                config().regulars.devotedAt + " times, a regular is devoted.",
                ""].concat(d.regulars.map(r => r.name + " (" + r.type + "): " +
                r.days.slice().sort().map(n => DAYS[n]).join(", ") +
                ", served " + r.visits + (isDevoted(r) ? ", devoted" : "")));
        },
        actions: () => state().regulars.map(r => ({
            name: (r.favorite ? "Unmark " : "Mark ") + r.name,
            right: r.favorite ? "Favorite" : "",
            enabled: r.favorite || state().regulars.filter(
                o => o.favorite).length < maxFavorites(),
            run: () => { r.favorite = !r.favorite; }
        }))
    });

    TM.Traits.addPage({
        id: "rules", name: "House rules",
        lines: () => {
            const d = state();
            const lines = ["Strain " + TM.Scenes.strain() + " of 100",
                "Flirting: " + FLIRT[d.flirt] + "." +
                (TM.Traits.is("submissive") && d.flirt === "hers"
                    ? " She waits for your word." : "")];
            if (mod("heatCap")) lines.push("Heat limit: " + d.cap);
            if (!isDawn()) lines.push("Rules are set at Dawn.");
            return lines.concat("", d.news.length ? "Lately:" : "",
                d.news.slice(0, 3).map(n => "Day " + n.day + ": " + n.text));
        },
        actions: () => {
            const d = state();
            const list = Object.keys(FLIRT).map(key => ({
                name: "Flirting: " + FLIRT[key],
                right: d.flirt === key ? "Now" : "",
                enabled: isDawn() || key === "no",
                run: () => { d.flirt = key; }
            }));
            return !mod("heatCap") ? list : list.concat([50, 65, 100].map(
                n => ({ name: "Heat limit " + n, right: d.cap === n ? "Now"
                    : "", enabled: isDawn(), run: () => { d.cap = n; } })));
        }
    });

    TM.Traits.addPage({
        id: "patrons", name: "Permissions", rows: 8,
        lines: () => {
            if (!TM.Scenes.on()) return ["Private scenes are off (Options)."];
            const d = state();
            const booked = d.booking && regularOf(d.booking.regular);
            return ["What patrons may ask Lily for. She decides each time, " +
                "and can always say no.",
                isDawn() ? "Give permission now, for as long as you like."
                    : "You give permission at Dawn. You can take it back now.",
                ""].concat(booked ? [booked.name + " has asked for an " +
                "evening today."] : [], d.evening
                ? ["After closing: " + sceneOf(d.evening.scene).name + "."]
                : []);
        },
        actions: () => !TM.Scenes.on() ? [] : config().scenes.list
            .filter(s => s.with === "patron").map(s => {
                const ok = !!state().allowed[s.id];
                const locked = whyLocked(s);
                return {
                    name: s.name + " (" + WHEN[s.when] + ")",
                    right: ok ? "Allowed" : locked || "Not allowed",
                    enabled: ok || (isDawn() && !!mod(s.mod)),
                    run: () => { state().allowed[s.id] = !ok; }
                };
            })
    });

    TM.Traits.addPage({
        id: "together", name: "Together", rows: 8,
        lines: () => TM.Scenes.on()
            ? ["Quiet time for the two of you, when no shift is running.",
                "", "Affection " + TM.Story.affection() + ",  Trust " +
                TM.Story.trust() + ",  Strain " + TM.Scenes.strain()]
            : ["Private scenes are off (Options)."],
        actions: () => !TM.Scenes.on() ? [] : together().map(s => {
            const reason = TM.Scenes.whyNot(s.id);
            return { name: s.name, right: reason || "", enabled: !reason,
                run: () => {
                    $gameTemp._tmStartScene = s.id;
                    SceneManager.goto(Scene_Map);
                } };
        })
    });

    //-------------------------------------------------------------------------
    // Start-up, and the test command
    //-------------------------------------------------------------------------
    const _bootStart = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        hookStory();
        if (TM.Story.addTalkOption) {
            TM.Story.addTalkOption(() => openTogether().length === 0 ? []
                : [{ name: "Spend some time together", run: askTogether }]);
        }
        _bootStart.call(this);
    };

    PluginManager.registerCommand(PLUGIN, "testOpen", () => {
        TM.Skills.xp("lily"); // makes the data if it is missing
        for (const branch of TM.Skills.branches("lily")) {
            if (branch.adult) {
                $gameSystem.tm.skills.own.lily[branch.name] =
                    branch.skills.length;
            }
        }
        TM.Story.addAffection(90 - TM.Story.affection(), "test");
        TM.Story.addTrust(90 - TM.Story.trust(), "test");
        for (const type of ["guard", "adventurer"]) {
            const r = addRegular(type, "People1", 0);
            if (r) Object.assign(r, { visits: 5, favorite: true,
                last: 0, days: [0, 1, 2, 3, 4, 5, 6] });
        }
        for (const s of config().scenes.list) state().allowed[s.id] = true;
        $gameMessage.add("TEST: 18+ skills, affection, trust, regulars and " +
            "permissions are set.");
    });
})();
