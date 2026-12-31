//=============================================================================
// TM_Skills.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.4.1 Skill trees, XP, points and your Stamina.
 * @author Takumi Labs
 * @base TM_Lily
 * @orderAfter TM_Lily
 *
 * @help TM_Skills.js
 *
 * Load order: TM_SplitScreen, TM_Time, TM_TimeButton, TM_Stock, TM_Shift,
 * TM_Lily, TM_Skills, TM_UI.
 * Needs data/TM_Skills.json (every skill, its cost and its effect values).
 *
 * Open the tree from the main menu, or with the plugin command. You can look
 * at any time; learning a skill works at Dawn only.
 *
 * MAP CONTROLS
 *   Every skill is an icon. Its name and details show in a small card when
 *   you point at it or pick it.
 *   Mouse: drag to move, wheel to zoom, click a skill to pick it, click it
 *   again or press Learn. A click on an empty spot lets go of it. Right click
 *   closes.
 *   Keyboard: arrows pick a skill, OK learns it, Q / W (Page Up / Down)
 *   zoom, Tab switches between you and Lily, Esc closes.
 *
 * ICONS: img/tm_icons/TM_SkillIcons.png, cells of 96x96, 12 to a row. A
 * branch uses the row in its "iconRow" (0 is the top one), and its skills go
 * from left to right. If the file is missing the circles stay empty.
 *
 * XP: 1 for each paid customer, counted separately. In a joined tavern you
 * both get it. 5 XP (xpPerPoint in the JSON) makes 1 point.
 *
 * YOUR STAMINA: 100 plus skills. A customer costs 4 and a fatigue point 10.
 * Sleep fills it, a bed rest gives 10 back. Below 20 you can only charge the
 * fair price.
 *
 * STATS: every Charm point adds 0.5% tip chance and every Allure point 1% tip
 * size (statEffects in the JSON). Other named stats are only listed for now.
 *
 * Lily's 18+ branches need TM_Scenes. Without it you can learn them and their
 * plain stats count, but their effects do nothing.
 *
 * Saved data: $gameSystem.tm.skills
 *
 * Script calls ("player" or "lily")
 *   TM.Skills.xp(who)  points(who)  gainXp(who, n)
 *   TM.Skills.owned(who, branch)  unlock(who, branch)  whyNotBuy(who, branch)
 *   TM.Skills.mod(who, key)       sum of an effect value over active skills
 *   TM.Skills.both(key)           the same for both trees
 *   TM.Skills.flat(who, stat)     SkillFlat for a stat
 *   TM.Skills.stat(who, name)     that stat through TM.Traits.stat
 *   TM.Skills.stamina()  maxStamina(who)  tired()
 *   TM.Skills.useStamina(amount)  for work other than customers. False, and
 *                                 nothing is spent, if you have too little.
 *
 * Used by TM_Shift, TM_Stock and TM_Lily
 *   TM.Skills.quoteMods(who, context)   bonuses to price and tip rolls
 *   TM.Skills.settle(queue, customer, outcome, who, pool)  bonus gold and tips
 *   TM.Skills.reputationChange(queue, outcome, who, gain, loss)
 *   TM.Skills.spared(queue, who)        true: nobody loses patience this time
 *   TM.Skills.prepare(customers, station, who)   patience bonuses
 *   TM.Skills.useStock(id, who)         takes stock: false, true or "free"
 *   TM.Skills.odds(budget, price, station)       for the Appraiser
 *
 * @command openSkills
 * @text Open skill trees
 *
 * @command testXp
 * @text TEST: give XP to both
 * @desc Testing only.
 *
 * @arg amount
 * @type number
 * @default 50
 *
 * @param menuLabel
 * @text Main menu name
 * @desc Leave empty to keep it out of the main menu.
 * @type string
 * @default Skills
 */

var TM = TM || {};
TM.Skills = TM.Skills || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Skills";
    const params = PluginManager.parameters(PLUGIN);
    const MENU_LABEL = params.menuLabel === undefined
        ? "Skills" : String(params.menuLabel);

    const PEOPLE = ["player", "lily"];
    const TREE = { player: "you", lily: "lily" };
    const STATS = ["Stamina", "Mood", "Patience", "Charm", "Allure",
        "Practicality", "Comfort", "Modesty", "Hospitality", "Cooking",
        "Bargaining", "Seduction"];
    const TYPE_IDS = ["townsfolk", "adventurer", "guard", "mage"];
    const TYPE_NAMES = { townsfolk: "Townsfolk", adventurer: "Adventurers",
        guard: "Guards", mage: "Mages" };

    //-------------------------------------------------------------------------
    // Data file
    //-------------------------------------------------------------------------
    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmSkills", "TM_Skills.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmSkills;
    };

    const config = () => window.$dataTmSkills;

    TM.Skills.branches = who => config().branches.filter(
        b => b.trees.includes(TREE[who]));
    const branchNamed = (who, name) =>
        TM.Skills.branches(who).find(b => b.name === name) || null;

    // A skill as it reads in one tree (the JSON may override text and effect)
    const entry = (skill, who) =>
        Object.assign({}, skill, skill[TREE[who]] || {});
    TM.Skills.entry = entry;

    // Alpha branches are data only. Adult branches wait for TM_Scenes.
    const isAlpha = branch => branch.release !== "beta";
    const isWaiting = branch => branch.adult && !TM.Scenes;

    //-------------------------------------------------------------------------
    // Saved data (plain objects only)
    //-------------------------------------------------------------------------
    const state = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const d = $gameSystem.tm.skills = $gameSystem.tm.skills || {
            xp: { player: 0, lily: 0 }, own: { player: {}, lily: {} },
            carry: {}, feast: {}, sign: null, day: 0
        };
        if (d.day !== TM.Time.day()) { // a new day: rested, choices cleared
            d.day = TM.Time.day();
            d.special = {};
            d.waveUsed = false;
            d.wind = false;
            d.stamina = null;
            d.stamina = dayStamina(d);
        }
        return d;
    };

    //-------------------------------------------------------------------------
    // Effects and stats
    //-------------------------------------------------------------------------
    // owned skills of one person. Reads saved data without calling state(),
    // so the new-day reset can use it.
    const eachOwned = (who, fn) => {
        const d = $gameSystem.tm && $gameSystem.tm.skills;
        if (!d) return;
        for (const branch of TM.Skills.branches(who)) {
            const count = d.own[who][branch.name] || 0;
            for (let i = 0; i < count; i++) {
                fn(entry(branch.skills[i], who), branch);
            }
        }
    };

    TM.Skills.mod = (who, key) => {
        let total = 0;
        eachOwned(who, (skill, branch) => {
            if (!isWaiting(branch)) total += (skill.mods || {})[key] || 0;
        });
        return total;
    };
    const mod = TM.Skills.mod;
    TM.Skills.both = key => mod("player", key) + mod("lily", key);

    // Plain stats count even while the skill's effect is waiting
    TM.Skills.flat = (who, stat) => {
        let total = 0;
        eachOwned(who, skill => { total += (skill.stats || {})[stat] || 0; });
        return total;
    };

    // Her traits multiply hers (TM_Traits)
    const traitMult = (who, name) => who === "lily" && TM.Traits.mult
        ? TM.Traits.mult(name) : 1;

    TM.Skills.stat = (who, name) => TM.Traits.stat(
        0, TM.Skills.flat(who, name), traitMult(who, name), 0, 0, 999);

    // Percent added by a stat, for example Charm to tip chance
    const fromStats = (who, effect) => {
        let total = 0;
        for (const [name, list] of Object.entries(config().statEffects || {})) {
            if (list[effect]) total += list[effect] * TM.Skills.stat(who, name);
        }
        return total;
    };

    const roll = percent => percent > 0 && Math.random() * 100 < percent;

    // Keeps the fractions of small percentages until they make a whole 1
    TM.Skills.carry = (key, amount) => {
        const d = state();
        const total = (d.carry[key] || 0) + amount;
        const whole = Math.floor(total + 1e-9);
        d.carry[key] = total - whole;
        return whole;
    };

    //-------------------------------------------------------------------------
    // XP and points
    //-------------------------------------------------------------------------
    TM.Skills.xp = who => state().xp[who];
    TM.Skills.gainXp = (who, amount) => { state().xp[who] += amount; };

    TM.Skills.owned = (who, name) => state().own[who][name] || 0;

    const spent = who => {
        let total = 0;
        for (const count of Object.values(state().own[who])) {
            for (let i = 0; i < count; i++) total += config().costs[i];
        }
        return total;
    };

    TM.Skills.points = who =>
        Math.floor(TM.Skills.xp(who) / config().xpPerPoint) - spent(who);

    const canLearnNow = () => TM.Time.slot() === 0 && !TM.Time.shift() &&
        !TM.Time.isDayOver();

    // null when the next skill of a branch can be learned, else the reason
    TM.Skills.whyNotBuy = (who, name) => {
        const branch = branchNamed(who, name);
        if (!branch) return "Unknown branch.";
        if (isAlpha(branch)) return "Opens in a later version.";
        const count = TM.Skills.owned(who, name);
        if (count >= branch.skills.length) return "Branch complete.";
        if (!canLearnNow()) return "Skills can be learned at Dawn.";
        const cost = config().costs[count];
        return TM.Skills.points(who) < cost
            ? "Needs " + cost + (cost === 1 ? " point." : " points.") : null;
    };

    TM.Skills.unlock = (who, name) => {
        if (TM.Skills.whyNotBuy(who, name)) return false;
        const d = state();
        const branch = branchNamed(who, name);
        const count = TM.Skills.owned(who, name);
        const skill = entry(branch.skills[count], who);
        d.own[who][name] = count + 1;
        // What would normally arrive tomorrow arrives now
        const stamina = (skill.stats || {}).Stamina || 0;
        const mods = isWaiting(branch) ? {} : skill.mods || {};
        if (who === "player") {
            d.stamina += stamina + (mods.dayStamina || 0);
        } else if (TM.Lily && TM.Lily.boost) {
            TM.Lily.boost(stamina, mods.moodStart || 0);
        }
        if (TM.Shift.clearForecasts) TM.Shift.clearForecasts();
        return true;
    };

    //-------------------------------------------------------------------------
    // Your Stamina
    //-------------------------------------------------------------------------
    const rule = () => config().stamina;

    TM.Skills.maxStamina = who => TM.Traits.stat(rule().base,
        TM.Skills.flat(who, "Stamina"), traitMult(who, "Stamina"), 0, 0, 999);

    // Full stamina for a fresh day (Bright Morning goes above the maximum)
    const dayStamina = () =>
        TM.Skills.maxStamina("player") + mod("player", "dayStamina");

    TM.Skills.stamina = () => Math.round(state().stamina);

    const tiredLine = () => rule().tiredBelow - mod("player", "tiredLine");
    TM.Skills.tired = () => state().stamina < tiredLine();

    const spendStamina = info => {
        const d = state();
        const saved = mod("player", "staminaSaved") +
            (info.station === "tavern" ? mod("player", "carrySave") : 0);
        d.stamina = Math.max(0,
            d.stamina - Math.max(1, rule().perCustomer - saved));
        if (info.tip > 0) {
            d.stamina = Math.min(dayStamina(),
                d.stamina + mod("player", "tipStamina"));
        }
        if (d.stamina < tiredLine() && !d.wind &&
            mod("player", "secondWind") > 0) {
            d.wind = true;
            d.stamina += mod("player", "secondWind");
        }
    };

    // Work other than customers, for example crafting
    TM.Skills.useStamina = amount => {
        const d = state();
        if (d.stamina < amount) return false;
        d.stamina -= amount;
        return true;
    };

    // A bed rest
    TM.Skills.rest = () => {
        const d = state();
        d.stamina = Math.max(d.stamina, Math.min(dayStamina(),
            d.stamina + rule().bedRest + mod("player", "catnap")));
        if (TM.Lily && TM.Lily.boost) {
            TM.Lily.boost(mod("lily", "catnap"), 0);
        }
    };

    // One XP each for whoever did the work
    TM.Shift.onTick(info => {
        if (!info.sale) return;
        const workers = info.joined && info.station === "tavern" ? PEOPLE
            : [info.by === "lily" ? "lily" : "player"];
        for (const who of workers) TM.Skills.gainXp(who, 1);
        if (workers.includes("player")) spendStamina(info);
    });

    //-------------------------------------------------------------------------
    // TM_Time rules changed by skills (TM_Time.js itself is not edited)
    //-------------------------------------------------------------------------
    const _startShift = TM.Time.startShift;
    TM.Time.startShift = function(station, start, length) {
        const ok = _startShift.call(this, station, start, length);
        if (ok) {
            const d = state();
            d.stamina = Math.min(d.stamina, Math.max(0, dayStamina() -
                TM.Time.fatigue("player") * rule().perFatigue));
        }
        return ok;
    };

    const _finishShift = TM.Time.finishShift;
    TM.Time.finishShift = function() {
        const shift = TM.Time.shift();
        const before = PEOPLE.map(who => TM.Time.fatigue(who));
        const ok = _finishShift.call(this);
        if (ok && shift.length === 3) { // Iron Feet
            PEOPLE.forEach((who, i) => {
                const fatigue = $gameSystem.tm.time.fatigue;
                fatigue[who] = Math.max(before[i],
                    fatigue[who] - mod(who, "lessFatigue"));
            });
        }
        return ok;
    };

    const _canRestock = TM.Time.canRestock;
    TM.Time.canRestock = function() {
        return _canRestock.call(this) || (mod("player", "noonRestock") > 0 &&
            TM.Time.slotKey() === "noon" && !TM.Time.shift() &&
            !TM.Time.isDayOver());
    };

    const _endDay = TM.Time.endDay;
    TM.Time.endDay = function() {
        const ok = _endDay.call(this);
        if (ok && (TM.Time.day() - 1) % 7 === 0) { // Good Name, each week
            TM.Stock.addReputation("tavern", TM.Skills.both("weeklyRep"));
        }
        return ok;
    };

    //-------------------------------------------------------------------------
    // Sales
    //-------------------------------------------------------------------------
    // context: {station, bell}
    TM.Skills.quoteMods = (who, context = {}) => ({
        tipChance: mod(who, "tipChance") + fromStats(who, "tipChance") +
            (context.bell ? mod(who, "bellTipChance") : 0),
        haggleChance: mod(who, "haggleChance"),
        overchargeChance: mod(who, "overchargeChance"),
        haggleSafety: mod(who, "haggleSafety") > 0,
        doubleTip: mod(who, "doubleTip") > 0
    });

    TM.Skills.special = who => state().special[who] || null;

    // Adds skill gold and tips to a sale, once. Changes the outcome.
    TM.Skills.settle = (queue, customer, outcome, who, pool) => {
        if (outcome.settled || outcome.result !== "sale") return outcome;
        outcome.settled = true;
        const tavern = queue.station === "tavern";
        const cook = queue.by === "lily" ? "lily" : "player";
        const ids = outcome.items || (tavern
            ? Object.values(customer.got || {}) : [customer.request]);
        const listPrice = ids.reduce((sum, id) => sum + TM.Stock.price(id), 0);
        const ratio = listPrice > 0 ? outcome.gold / listPrice : 0;

        let bonus = outcome.gold * mod(who, "goldPct") / 100;
        const maker = tavern ? cook : who;
        for (const id of ids) {
            const category = (TM.Stock.item(id) || {}).category;
            let percent = 0;
            if (category === "kitchen") {
                percent += mod(maker, "foodPct") + (queue.feast
                    ? mod(queue.feast, "feastPct") : 0);
            }
            if (category === "cellar") percent += mod(maker, "drinkPct");
            if (TM.Skills.special(maker) === id) {
                percent += mod(maker, "dailySpecial");
            }
            bonus += TM.Stock.price(id) * ratio * percent / 100;
        }
        outcome.gold += TM.Skills.carry("gold", bonus);

        if (!outcome.sour) {
            if (!outcome.tip && !outcome.noTip && tavern && ids.length === 2 &&
                mod(who, "wellFedTip") > 0) { // Master Cook
                outcome.tip = Math.max(1, Math.round(listPrice *
                    TM.Stock.pricing().tipRate *
                    TM.Time.tipMultiplier(queue.station, customer.slot)));
            }
            if (outcome.tip > 0) {
                const tough = customer.type === "guard" ||
                    customer.type === "adventurer";
                const percent = mod(who, "tipSize") + fromStats(who, "tipSize") +
                    (tough ? mod(who, "toughTipSize") : 0);
                outcome.tip += TM.Skills.carry("tip",
                    outcome.tip * percent / 100);
            }
        }

        // A second item, shop only, at the fair price
        if (!tavern && pool &&
            roll(mod(who, "secondItem") + mod(who, "shopSecondItem"))) {
            const stocked = pool.filter(id => TM.Stock.has(id));
            if (stocked.length > 0) {
                const id = stocked[Math.floor(Math.random() * stocked.length)];
                TM.Stock.take(id);
                outcome.extra = { id, gold: TM.Stock.price(id) };
                outcome.gold += outcome.extra.gold;
                TM.Stock.recordItem(queue.station, id, outcome.extra.gold);
            }
        }
        const main = outcome.gold - (outcome.extra ? outcome.extra.gold : 0);
        for (const id of ids) {
            TM.Stock.recordItem(queue.station, id, listPrice > 0
                ? Math.round(main * TM.Stock.price(id) / listPrice) : 0);
        }
        return outcome;
    };

    // How much the tavern reputation changes for one finished patron
    TM.Skills.reputationChange = (queue, outcome, who, gain, loss) => {
        if (outcome.result === "sale" && !outcome.sour) {
            return TM.Skills.carry("repGain",
                gain * (1 + mod(who, "repGainPct") / 100) +
                (outcome.tip > 0 ? mod(who, "tipRep") : 0));
        }
        if (outcome.result === "soldout" && !queue.apologized &&
            mod(who, "softApology") > 0) {
            queue.apologized = true;
            return 0;
        }
        const lost = TM.Skills.carry("repLoss",
            loss * Math.max(0, 1 - mod(who, "repLossPct") / 100));
        return lost ? -lost : 0;
    };

    // Call once each time the waiting customers would lose patience
    TM.Skills.spared = (queue, who) => {
        if (mod(who, "smallTalk") > 0 && queue.talked !== queue.slot) {
            queue.talked = queue.slot;
            return true;
        }
        return roll(mod(who, "freePatience"));
    };

    TM.Skills.prepare = (customers, station, who) => {
        const all = mod(who, "patience") +
            (station === "tavern" ? mod(who, "tavernPatience") : 0);
        const first = mod(who, "firstPatience");
        const seen = new Set();
        for (const c of customers) {
            c.patience += all + (seen.has(c.slot) ? 0 : first);
            seen.add(c.slot);
        }
        return customers;
    };

    // Feast Night: the first tavern shift of the week
    TM.Skills.startFeast = (queue, who) => {
        const d = state();
        const week = Math.floor((TM.Time.day() - 1) / 7);
        if (queue.station !== "tavern" || !mod(who, "feastPct") ||
            d.feast[who] === week) return;
        d.feast[who] = week;
        queue.feast = who;
    };

    // Takes one from stock. Kitchen skills may give it back: "free".
    TM.Skills.useStock = (id, who) => {
        if (!TM.Stock.take(id)) return false;
        const category = (TM.Stock.item(id) || {}).category;
        const chance = category === "kitchen" ? mod(who, "freeDish")
            : category === "cellar" ? mod(who, "freeDrink") : 0;
        if (!roll(chance)) return true;
        TM.Stock.give(id);
        return "free";
    };

    // Sale chance % and average gold of each price choice (your skills)
    TM.Skills.odds = (budget, price, station) => {
        const p = TM.Stock.pricing();
        const q = TM.Skills.quoteMods("player", { station });
        const high = Math.round(price * p.haggleWin);
        const low = Math.round(price * p.haggleLose);
        const win = high <= budget
            ? Math.min(100, p.haggleChance + q.haggleChance) : 0;
        const rest = 100 - win;
        const safe = q.haggleSafety && station === "shop";
        const lowSells = low <= budget;
        const haggle = {
            chance: Math.round(win + (lowSells || safe ? rest : 0)),
            average: Math.round((win * high +
                rest * (lowSells ? low : safe ? price : 0)) / 100)
        };
        const amount = Math.round(price * p.overcharge);
        const chance = amount <= budget
            ? Math.min(100, p.overchargeChance + q.overchargeChance) : 0;
        return { haggle, over: { chance: Math.round(chance),
            average: Math.round(chance * amount / 100) } };
    };

    //-------------------------------------------------------------------------
    // Choices some skills give you (made at Dawn on the skill map)
    //-------------------------------------------------------------------------
    TM.Skills.secondWaveSize = () =>
        state().waveUsed ? 0 : mod("player", "secondWave");
    TM.Skills.useSecondWave = () => { state().waveUsed = true; };
    TM.Skills.signType = () =>
        mod("player", "signboard") > 0 ? state().sign : null;

    // The choice a skill offers, or null
    const choiceFor = (who, skill) => {
        const mods = skill.mods || {};
        if (mods.dailySpecial) {
            const items = TM.Stock.items().filter(
                i => TM.Stock.unlocked(i.id));
            return {
                title: "Today's special",
                current: TM.Skills.special(who),
                options: items.map(i => ({ name: i.name, value: i.id })),
                apply: value => { state().special[who] = value; }
            };
        }
        if (mods.signboard) {
            return {
                title: "Signboard",
                current: state().sign,
                options: TYPE_IDS.map(
                    t => ({ name: TYPE_NAMES[t], value: t })),
                apply: value => {
                    state().sign = value;
                    TM.Shift.clearForecasts();
                }
            };
        }
        return null;
    };

    //=========================================================================
    // The map scene
    //=========================================================================
    const MAP_W = 960;
    const PANEL_W = 320;
    const HEIGHT = 720;
    const FIRST = 120; // distance of the first skill from the center
    const STEP = 74;
    const RADIUS = 32;
    const WHOLE_TREE = 0.355; // zoom that shows every branch
    const CARD_W = 330;
    const ICON_CELL = 96;
    const ZOOM_MIN = 0.3;
    const ZOOM_MAX = 1.5;

    // Kept here because MZ empties its own image cache between scenes
    let iconSheet = null;
    const icons = () => iconSheet = iconSheet ||
        Bitmap.load("img/tm_icons/TM_SkillIcons.png");

    const _Scene_Boot_start = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        icons(); // ready long before the tree opens
        _Scene_Boot_start.call(this);
    };

    // The icon of a node, centered on x, y
    const drawNodeIcon = (bitmap, node, x, y, size) => {
        const row = node.branch.iconRow;
        if (row === undefined || !icons().isReady()) return;
        bitmap.context.imageSmoothingQuality = "high";
        bitmap.context.drawImage(icons().canvas,
            node.index * ICON_CELL, row * ICON_CELL, ICON_CELL, ICON_CELL,
            x - size / 2, y - size / 2, size, size);
    };

    const write = (bitmap, text, x, y, width, size, color, align) => {
        if (TM.Theme) TM.Theme.ink(bitmap);
        bitmap.fontFace = $gameSystem.mainFontFace();
        bitmap.fontSize = size;
        bitmap.textColor = TM.Theme
            ? TM.Theme.color(color || "#ffffff") : color || "#ffffff";
        bitmap.drawText(text, x, y, width, size + 8, align);
        bitmap.textColor = "#ffffff";
    };

    const breakLines = (bitmap, text, width, size) => {
        bitmap.fontFace = $gameSystem.mainFontFace();
        bitmap.fontSize = size;
        const lines = [];
        let line = "";
        for (const word of String(text).split(" ")) {
            const longer = line ? line + " " + word : word;
            if (line && bitmap.measureTextWidth(longer) > width) {
                lines.push(line);
                line = word;
            } else {
                line = longer;
            }
        }
        if (line) lines.push(line);
        return lines;
    };

    const wrap = (bitmap, text, x, y, width, size, maxLines, color) => {
        const lines = breakLines(bitmap, text, width, size);
        lines.slice(0, maxLines).forEach((t, i) =>
            write(bitmap, t, x, y + i * (size + 5), width, size, color));
        return y + Math.min(lines.length, maxLines) * (size + 5);
    };

    // Every skill of one tree with its place on the map
    const layout = who => {
        const branches = TM.Skills.branches(who);
        const nodes = [];
        branches.forEach((branch, b) => {
            const angle = -Math.PI / 2 + b * Math.PI * 2 / branches.length;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            branch.skills.forEach((skill, i) => {
                const r = FIRST + i * STEP;
                const side = i % 2 ? 13 : -13;
                nodes.push({ branch, index: i, angle,
                    skill: entry(skill, who),
                    x: cos * r - sin * side, y: sin * r + cos * side });
            });
        });
        return nodes;
    };

    class Window_TmPick extends Window_Command {
        setOptions(options) {
            this._options = options;
            this.refresh();
            this.select(0);
        }

        makeCommandList() {
            for (const option of this._options || []) {
                this.addCommand(option.name, "pick", true, option.value);
            }
        }
    }

    class Scene_TmSkills extends Scene_MenuBase {
        create() {
            Scene_Base.prototype.create.call(this);
            this.createBackground();
            this._map = new Sprite(new Bitmap(MAP_W, HEIGHT));
            this._panel = new Sprite(new Bitmap(PANEL_W, HEIGHT));
            this._panel.x = MAP_W;
            this.addChild(this._map);
            this._card = new Sprite(); // name and details of one skill
            this.addChild(this._card);
            this.addChild(this._panel);
            this.createWindowLayer();
            this.createPickWindow();
            this._who = "player";
            this._press = null;
            this.showTree("player");
        }

        createPickWindow() {
            const rect = new Rectangle(280, 120, 400, 0);
            const window = this._pick = new Window_TmPick(rect);
            window.setHandler("pick", this.onPicked.bind(this));
            window.setHandler("cancel", this.closePick.bind(this));
            window.hide();
            window.deactivate();
            this.addWindow(window);
            const titleRect = new Rectangle(280, 48, 400,
                this.calcWindowHeight(1, false));
            this._pickTitle = new Window_Help(titleRect);
            this._pickTitle.hide();
            this.addWindow(this._pickTitle);
        }

        openPick(title, options, onPick) {
            const rows = Math.min(8, options.length);
            this._pick.height = this.calcWindowHeight(rows, true);
            this._pick.createContents();
            this._pick.setOptions(options);
            this._onPick = onPick;
            this._pickTitle.setText(title);
            this._pickTitle.show();
            this._pick.show();
            this._pick.activate();
            this._card.visible = false;
        }

        closePick() {
            this._pick.hide();
            this._pick.deactivate();
            this._pickTitle.hide();
            this.drawCard();
        }

        onPicked() {
            const value = this._pick.currentExt();
            this.closePick();
            this._onPick(value);
            this.redraw();
        }

        showTree(who) {
            this._who = who;
            this._nodes = layout(who);
            this._selected = null;
            this._hover = null;
            this._camera = { x: 0, y: 0 };
            this._zoom = WHOLE_TREE;
            this.redraw();
        }

        screenX(x) {
            return MAP_W / 2 + (x - this._camera.x) * this._zoom;
        }

        screenY(y) {
            return HEIGHT / 2 + (y - this._camera.y) * this._zoom;
        }

        nodeAt(x, y) {
            const reach = Math.max(13, RADIUS * this._zoom);
            return this._nodes.find(n => Math.hypot(
                this.screenX(n.x) - x, this.screenY(n.y) - y) <= reach) || null;
        }

        status(node) {
            const count = TM.Skills.owned(this._who, node.branch.name);
            if (isAlpha(node.branch)) return "alpha";
            if (node.index < count) return "owned";
            if (node.index > count) return "locked";
            return TM.Skills.whyNotBuy(this._who, node.branch.name)
                ? "next" : "ready";
        }

        redraw() {
            this.drawMap();
            this.drawPanel();
            this.drawCard();
        }

        // What the card says about a skill: [text, size, color, space above]
        cardLines(node) {
            const who = this._who;
            const skill = node.skill;
            const status = this.status(node);
            const cost = config().costs[node.index];
            const lines = [[skill.effect, 18, "#ffffff", 8]];
            const stats = Object.entries(skill.stats || {})
                .map(([name, value]) => name + " +" + value).join(", ");
            if (stats) lines.push([stats, 16, "#c9a86a", 6]);
            if (status === "alpha") {
                lines.push(["Opens in a later version.", 17, "#ffd24a", 8]);
                return lines;
            }
            if (status === "owned") lines.push(["Learned.", 17, "#ffffff", 8]);
            else lines.push(["Cost: " + cost + (cost === 1 ? " point"
                : " points"), 17, "#ffffff", 8]);
            if (isWaiting(node.branch)) {
                lines.push(["Effect not yet active. Its stats still count.",
                    16, "#ffd24a", 4]);
            }
            const why = status === "locked"
                ? "Learn the skills before it first."
                : status === "next"
                    ? TM.Skills.whyNotBuy(who, node.branch.name)
                    : status === "ready" ? "Ready to learn." : "";
            if (why) lines.push([why, 16, "#ffd24a", 4]);
            return lines;
        }

        // The skill under the pointer, else the picked one
        drawCard() {
            const node = this._hover || this._selected;
            const x = node && this.screenX(node.x);
            const y = node && this.screenY(node.y);
            const onMap = node && x >= 0 && x <= MAP_W &&
                y >= 0 && y <= HEIGHT;
            this._card.visible = !!onMap;
            if (!onMap) return;
            if (!this._card.bitmap) {
                this._card.bitmap = new Bitmap(CARD_W, 420);
            }
            const bitmap = this._card.bitmap;
            const left = 18;
            const width = CARD_W - left * 2 - 4;
            const beside = 82; // the name starts right of the icon
            const title = breakLines(bitmap, node.skill.name,
                width - beside, 22).slice(0, 2);
            let height = 16 + Math.max(76, title.length * 27 + 24);
            const rows = [];
            for (const [text, size, color, gap] of this.cardLines(node)) {
                height += gap;
                for (const line of breakLines(bitmap, text, width, size)) {
                    rows.push([line, size, color, height]);
                    height += size + 5;
                }
            }
            height = Math.min(bitmap.height, height + 20);
            bitmap.clear();
            if (TM.Theme) TM.Theme.card(bitmap, 0, 0, CARD_W - 4, height - 4);
            else bitmap.fillRect(0, 0, CARD_W - 4, height - 4, "#1e1a17");
            const context = bitmap.context;
            context.save();
            context.beginPath();
            context.arc(left + 34, 52, 34, 0, Math.PI * 2);
            context.fillStyle = this.status(node) === "owned"
                ? node.branch.color : "#f4e6c4";
            context.fill();
            context.lineWidth = 4;
            context.strokeStyle = this.status(node) === "owned"
                ? "#7a5530" : node.branch.color;
            context.stroke();
            context.restore();
            drawNodeIcon(bitmap, node, left + 34, 52, 66);
            title.forEach((line, i) => write(bitmap, line, left + beside,
                16 + i * 27, width - beside, 22));
            write(bitmap, node.branch.name + " " + (node.index + 1) + " of " +
                node.branch.skills.length, left + beside,
                18 + title.length * 27, width - beside, 16, "#c9a86a");
            for (const [line, size, color, top] of rows) {
                write(bitmap, line, left, top, width, size, color);
            }
            // Beside the skill, on the side with room, always inside the map
            const away = Math.max(13, RADIUS * this._zoom) + 12;
            this._card.x = Math.round(x + away + CARD_W <= MAP_W
                ? x + away : Math.max(4, x - away - CARD_W + 4));
            this._card.y = Math.round(Math.max(6,
                Math.min(HEIGHT - height - 6, y - height / 2)));
        }

        drawMap() {
            const bitmap = this._map.bitmap;
            const context = bitmap.context;
            const zoom = this._zoom;
            bitmap.clear();
            if (TM.Theme) TM.Theme.wood(bitmap, 0, 0, MAP_W, HEIGHT);
            else bitmap.fillRect(0, 0, MAP_W, HEIGHT, "#3a2a1c");
            const circle = (x, y, r, fill, stroke, line) => {
                context.beginPath();
                context.arc(x, y, r, 0, Math.PI * 2);
                if (fill) {
                    context.fillStyle = fill;
                    context.fill();
                }
                if (stroke) {
                    context.lineWidth = line;
                    context.strokeStyle = stroke;
                    context.stroke();
                }
            };
            const cx = this.screenX(0);
            const cy = this.screenY(0);
            context.save();
            // Paths from the center
            let previous = null;
            for (const node of this._nodes) {
                const from = node.index === 0 ? { x: 0, y: 0 } : previous;
                const status = this.status(node);
                context.beginPath();
                context.moveTo(this.screenX(from.x), this.screenY(from.y));
                context.lineTo(this.screenX(node.x), this.screenY(node.y));
                context.lineWidth = Math.max(2, 7 * zoom);
                context.strokeStyle = status === "owned" ? node.branch.color
                    : "rgba(234, 215, 171, 0.28)";
                context.stroke();
                previous = node;
            }
            const r = Math.max(7, RADIUS * zoom);
            for (const node of this._nodes) {
                const x = this.screenX(node.x);
                const y = this.screenY(node.y);
                if (x < -40 || y < -40 || x > MAP_W + 40 || y > HEIGHT + 40) {
                    continue;
                }
                const status = this.status(node);
                context.globalAlpha = status === "locked" ? 0.75 : 1;
                if (status === "ready") {
                    circle(x, y, r + 6, "rgba(255, 210, 74, 0.45)");
                }
                const fill = status === "owned" ? node.branch.color
                    : status === "alpha" ? "#8c8172" : "#ead7ab";
                const edge = status === "alpha" ? "#574d42"
                    : status === "owned" ? "#fff3d6" : node.branch.color;
                circle(x, y, r, fill, edge, Math.max(2, 4 * zoom));
                context.globalAlpha = status === "alpha" ? 0.4
                    : context.globalAlpha;
                drawNodeIcon(bitmap, node, x, y, r * 2);
                if (status === "alpha") { // a small lock in the corner
                    context.globalAlpha = 1;
                    const s = r * 0.6;
                    const lx = x + r * 0.55;
                    const ly = y + r * 0.55;
                    context.fillStyle = "#3b342c";
                    context.fillRect(lx - s * 0.5, ly - s * 0.1, s, s * 0.7);
                    context.lineWidth = Math.max(1, s * 0.2);
                    context.strokeStyle = "#3b342c";
                    context.beginPath();
                    context.arc(lx, ly - s * 0.1, s * 0.3, Math.PI, 0);
                    context.stroke();
                }
                if (isWaiting(node.branch)) {
                    context.setLineDash([4, 3]);
                    circle(x, y, r + 3, null, "#f4e6c4", 1.5);
                    context.setLineDash([]);
                }
                if (node === this._selected) {
                    circle(x, y, r + 6, null, "#ffffff", 3);
                }
                context.globalAlpha = 1;
            }
            circle(cx, cy, Math.max(24, 56 * zoom), "#ead7ab", "#7a5530", 4);
            context.restore();
            bitmap._baseTexture.update();
            this.drawLabels();
        }

        drawLabels() {
            const bitmap = this._map.bitmap;
            write(bitmap, this._who === "player" ? "You" : "Lily",
                this.screenX(0) - 40, this.screenY(0) - 14, 80, 20,
                "#ffffff", "center");
            const end = FIRST + 12 * STEP;
            const seen = new Set();
            for (const node of this._nodes) {
                const branch = node.branch;
                if (seen.has(branch.name)) continue;
                seen.add(branch.name);
                const name = branch.name + (branch.adult ? " (18+)" : "") +
                    (isAlpha(branch) ? " - later" : "");
                bitmap.fontSize = 16;
                const half = bitmap.measureTextWidth(name) / 2;
                const cos = Math.cos(node.angle);
                this.tag(name, this.screenX(cos * end) + cos * half,
                    this.screenY(Math.sin(node.angle) * end) - 12, 16);
            }
        }

        // Text on its own little parchment strip
        tag(text, x, y, size) {
            const bitmap = this._map.bitmap;
            bitmap.fontSize = size;
            const width = bitmap.measureTextWidth(text) + 14;
            const left = Math.max(4,
                Math.min(MAP_W - width - 4, x - width / 2));
            if (y < -20 || y > HEIGHT || x < -60 || x > MAP_W + 60) return;
            const top = Math.max(2, Math.min(HEIGHT - size - 10, y));
            if (TM.Theme && TM.Theme.label) {
                TM.Theme.label(bitmap, left, top, width, size + 8);
            } else {
                bitmap.fillRect(left, top, width, size + 8, "#ead7ab");
            }
            write(bitmap, text, left, top, width, size, "#ffffff", "center");
        }

        button(label, x, y, width, enabled, action) {
            const bitmap = this._panel.bitmap;
            if (TM.Theme) {
                TM.Theme.button(bitmap, x, y, width, 40, label, enabled, false);
            } else {
                bitmap.fillRect(x, y, width, 40,
                    enabled ? "#5a4c3a" : "#332d26");
                write(bitmap, label, x, y + 6, width, 18, "#ffffff", "center");
            }
            this._buttons.push({ x, y, width, height: 40, action });
        }

        drawPanel() {
            const bitmap = this._panel.bitmap;
            const who = this._who;
            const width = PANEL_W - 40;
            this._buttons = [];
            bitmap.clear();
            if (TM.Theme) {
                TM.Theme.wood(bitmap, 0, 0, PANEL_W, HEIGHT);
                TM.Theme.card(bitmap, 8, 8, PANEL_W - 16, HEIGHT - 16);
            } else {
                bitmap.fillRect(0, 0, PANEL_W, HEIGHT, "#1e1a17");
            }
            this.button(who === "player" ? "[ You ]" : "You", 20, 20, 134,
                true, () => this.showTree("player"));
            this.button(who === "lily" ? "[ Lily ]" : "Lily", 166, 20, 134,
                true, () => this.showTree("lily"));
            const xp = TM.Skills.xp(who);
            const per = config().xpPerPoint;
            write(bitmap, "Points: " + TM.Skills.points(who), 20, 70, width, 24);
            write(bitmap, "XP " + xp + " (next point in " +
                (per - xp % per) + ")", 20, 104, width, 17);
            write(bitmap, canLearnNow() ? "It is Dawn: you can learn."
                : "Learn at Dawn.", 20, 130, width, 17, "#ffd24a");

            const node = this._selected;
            const y = wrap(bitmap, node ? node.skill.name
                : "Point at an icon to read about the skill.", 20, 172,
                width, node ? 22 : 18, 3);
            wrap(bitmap, !node ? "Click it to pick it."
                : this.status(node) === "ready"
                    ? "Click it again or press Learn." : "", 20, y + 8,
                width, 16, 2, "#c9a86a");

            const totals = STATS.map(
                name => [name, Math.round(TM.Skills.stat(who, name))])
                .filter(([, value]) => value > 0)
                .map(([name, value]) => name + " +" + value).join(", ");
            write(bitmap, "Stats from skills", 20, 470, width, 17, "#c9a86a");
            wrap(bitmap, totals || "None yet.", 20, 496, width, 16, 4);
            if (who === "player") {
                write(bitmap, "Stamina " + TM.Skills.stamina() + "/" +
                    TM.Skills.maxStamina(who), 20, 582, width, 17);
            }

            const choice = node && this.status(node) === "owned" &&
                choiceFor(who, node.skill);
            if (choice) {
                this.button(choice.title + "...", 20, 612, width,
                    canLearnNow(), () => this.askChoice(choice));
            } else {
                this.button("Learn", 20, 612, width,
                    !!node && this.status(node) === "ready",
                    () => this.askLearn());
            }
            this.button("Close", 20, 662, width, true, () => this.popScene());
        }

        askChoice(choice) {
            if (!canLearnNow()) return SoundManager.playBuzzer();
            this.openPick(choice.title, choice.options, choice.apply);
        }

        askLearn() {
            const node = this._selected;
            if (!node || this.status(node) !== "ready") {
                SoundManager.playBuzzer();
                return;
            }
            const cost = config().costs[node.index];
            this.openPick("Learn " + node.skill.name + " (" + cost + ")?",
                [{ name: "Learn", value: true },
                    { name: "Not yet", value: false }],
                yes => {
                    if (yes && TM.Skills.unlock(this._who, node.branch.name)) {
                        SoundManager.playShop();
                    }
                });
        }

        // OK on a skill, or a second click on it
        use() {
            const node = this._selected;
            if (!node) return;
            const choice = this.status(node) === "owned" &&
                choiceFor(this._who, node.skill);
            if (choice) this.askChoice(choice);
            else this.askLearn();
        }

        zoomBy(factor, x = MAP_W / 2, y = HEIGHT / 2) {
            const before = this._zoom;
            this._zoom = Math.max(ZOOM_MIN,
                Math.min(ZOOM_MAX, before * factor));
            // The point under the pointer stays where it is
            const shift = 1 / before - 1 / this._zoom;
            this._camera.x += (x - MAP_W / 2) * shift;
            this._camera.y += (y - HEIGHT / 2) * shift;
            this.redraw();
        }

        // Nearest skill in the pressed direction
        move(dx, dy) {
            const from = this._selected || { x: 0, y: 0 };
            let best = null;
            for (const node of this._nodes) {
                const x = node.x - from.x;
                const y = node.y - from.y;
                const distance = Math.hypot(x, y);
                if (!distance) continue;
                const cos = (x * dx + y * dy) / distance;
                if (cos < 0.4) continue;
                const score = distance * (1 + 3 * (1 - cos));
                if (!best || score < best.score) best = { node, score };
            }
            if (!best) return;
            this._selected = best.node;
            this._hover = null;
            const sx = this.screenX(best.node.x);
            const sy = this.screenY(best.node.y);
            if (sx < 80 || sx > MAP_W - 80 || sy < 80 || sy > HEIGHT - 80) {
                this._camera = { x: best.node.x, y: best.node.y };
            }
            SoundManager.playCursor();
            this.redraw();
        }

        click(x, y) {
            if (x >= MAP_W) {
                const hit = this._buttons.find(b => x - MAP_W >= b.x &&
                    x - MAP_W < b.x + b.width &&
                    y >= b.y && y < b.y + b.height);
                if (hit) {
                    SoundManager.playOk();
                    hit.action();
                }
                return;
            }
            const node = this.nodeAt(x, y);
            if (!node && !this._selected) return;
            if (node && node === this._selected) return this.use();
            this._selected = node;
            SoundManager.playCursor();
            this.redraw();
        }

        update() {
            // A key that closed a window must not also act on the map
            const busy = this._pick.active;
            super.update();
            if (busy || this._pick.active) {
                this._press = null;
                return;
            }
            this.updateKeys();
            this.updatePointer();
        }

        updateKeys() {
            if (Input.isTriggered("cancel") || TouchInput.isCancelled()) {
                SoundManager.playCancel();
                this.popScene();
            } else if (Input.isTriggered("ok")) {
                this.use();
            } else if (Input.isTriggered("tab")) {
                SoundManager.playCursor();
                this.showTree(this._who === "player" ? "lily" : "player");
            } else if (Input.isRepeated("pageup")) {
                this.zoomBy(1 / 1.2);
            } else if (Input.isRepeated("pagedown")) {
                this.zoomBy(1.2);
            } else if (Input.isRepeated("left")) {
                this.move(-1, 0);
            } else if (Input.isRepeated("right")) {
                this.move(1, 0);
            } else if (Input.isRepeated("up")) {
                this.move(0, -1);
            } else if (Input.isRepeated("down")) {
                this.move(0, 1);
            }
        }

        // Shows the card of the skill under a moving pointer
        updateHover(x, y) {
            if (x === this._pointerX && y === this._pointerY) return;
            this._pointerX = x;
            this._pointerY = y;
            const node = x < MAP_W ? this.nodeAt(x, y) : null;
            if (node === this._hover) return;
            this._hover = node;
            this.drawCard();
        }

        updatePointer() {
            const x = TouchInput.x;
            const y = TouchInput.y;
            if (!this._press) this.updateHover(x, y);
            if (TouchInput.wheelY && x < MAP_W) {
                this.zoomBy(TouchInput.wheelY > 0 ? 1 / 1.15 : 1.15, x, y);
            }
            if (TouchInput.isTriggered()) {
                this._press = { x, y, lastX: x, lastY: y, moved: false };
            }
            const press = this._press;
            if (!press) return;
            if (TouchInput.isPressed()) {
                if (Math.hypot(x - press.x, y - press.y) > 8) {
                    press.moved = true;
                }
                if (press.moved && press.x < MAP_W &&
                    (x !== press.lastX || y !== press.lastY)) {
                    const limit = FIRST + 12 * STEP;
                    const clamp = v => Math.max(-limit, Math.min(limit, v));
                    this._camera.x = clamp(this._camera.x -
                        (x - press.lastX) / this._zoom);
                    this._camera.y = clamp(this._camera.y -
                        (y - press.lastY) / this._zoom);
                    this._hover = null;
                    this.drawMap();
                    this.drawCard();
                }
                press.lastX = x;
                press.lastY = y;
            } else {
                this._press = null;
                if (!press.moved) this.click(press.x, press.y);
            }
        }
    }

    TM.Skills.Scene = Scene_TmSkills;

    //-------------------------------------------------------------------------
    // Main menu, plugin commands
    //-------------------------------------------------------------------------
    if (MENU_LABEL) {
        const _addOriginal = Window_MenuCommand.prototype.addOriginalCommands;
        Window_MenuCommand.prototype.addOriginalCommands = function() {
            _addOriginal.call(this);
            this.addCommand(MENU_LABEL, "tmSkills", true);
        };

        const _createCommand = Scene_Menu.prototype.createCommandWindow;
        Scene_Menu.prototype.createCommandWindow = function() {
            _createCommand.call(this);
            this._commandWindow.setHandler("tmSkills",
                () => SceneManager.push(Scene_TmSkills));
        };
    }

    PluginManager.registerCommand(PLUGIN, "openSkills", () => {
        SceneManager.push(Scene_TmSkills);
    });

    PluginManager.registerCommand(PLUGIN, "testXp", function(args) {
        const amount = Number(args.amount || 50);
        for (const who of PEOPLE) TM.Skills.gainXp(who, amount);
        $gameMessage.add("TEST: +" + amount + " XP for you and Lily.");
    });

    //-------------------------------------------------------------------------
    // Your Stamina, on the clock box of the side panel
    //-------------------------------------------------------------------------
    function Sprite_TmStamina() {
        this.initialize(...arguments);
    }

    Sprite_TmStamina.prototype = Object.create(Sprite.prototype);
    Sprite_TmStamina.prototype.constructor = Sprite_TmStamina;

    Sprite_TmStamina.prototype.initialize = function(width) {
        Sprite.prototype.initialize.call(this);
        const onCalendar = TM.Theme && TM.Theme.stamina;
        this.bitmap = new Bitmap(width, onCalendar ? 118 : 34);
        this.y = onCalendar ? 0 : 42;
        this._text = "";
    };

    Sprite_TmStamina.prototype.update = function() {
        Sprite.prototype.update.call(this);
        const line = !!TM.Time.shift() || TM.Time.isDayOver();
        const text = "Stamina " + TM.Skills.stamina() +
            (TM.Skills.tired() ? " (tired)" : "");
        if (text + line === this._text) return;
        this._text = text + line;
        this.bitmap.clear();
        if (TM.Theme && TM.Theme.stamina) { // a bar on TM_UI's calendar
            TM.Theme.stamina(this.bitmap, this.bitmap.width, line);
            return;
        }
        write(this.bitmap, text, 16, 3, this.bitmap.width - 32, 18,
            "#ffffff", "right");
    };

    const _createPanel = Scene_Map.prototype.createTmSidePanel;
    if (_createPanel) {
        Scene_Map.prototype.createTmSidePanel = function() {
            _createPanel.call(this);
            this._tmSidePanel.addChild(
                new Sprite_TmStamina(TM.SplitScreen.panelWidth()));
        };
    }
})();
