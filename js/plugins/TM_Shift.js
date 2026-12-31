//=============================================================================
// TM_Shift.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.14.4 Shop and tavern shifts: customers, queue and sales.
 * @author Takumi Labs
 * @base TM_Time
 * @orderAfter TM_Time
 * @orderAfter TM_Stock
 *
 * @help TM_Shift.js
 *
 * SHOP MAP SETUP (event Note box, on floor tiles customers can reach)
 *   <tm:door>            entrance and exit. Place one on each door tile.
 *   <tm:counter>         where the served customer stands
 *   <tm:spot:produce>    browsing spots: produce, sword, armor, fabric,
 *                        goods, scrolls, potion, shelves
 * Marker events: no image, priority Below characters, no commands.
 *
 * TAVERN MAP SETUP (event Note box, same on all Tavern_ maps)
 *   <tm:door>            entrance and exit
 *   <tm:counter>         put it on the BELL event. Patrons pay on the floor
 *                        below it and line up to the right.
 *   <tm:chair:down>      chair above a table
 *   <tm:chair:up>        chair below a table
 * Events and commands: bell (Tavern bell), stove (Cooking station),
 * barrel (Drink station), chest (Tavern chest).
 *
 * TAVERN FLOW: patrons sit and show "!". Face one and press OK to take the
 * order. Fetch it, face them again to serve. They eat until your next
 * delivery (or leave at once if nobody else is waiting), line up at the
 * bell, and you charge them there.
 * On your own, "Take orders" on the orders panel walks you to everyone
 * seated and back. A direction key or a tap on the map stops it.
 *
 * WHAT THEY PICK: customers come for a display, such as goods. At the counter
 * they want one item from what is on it: bought, crafted or materials. The
 * more you have of an item, the likelier it is picked. A patron who wants a
 * dish may take a crafted one that shares its place in the same way.
 *
 * SERVING: stand across the counter from the customer (or one tile to the
 * side) and the conversation opens when they arrive. After "Not yet", press
 * OK or tap the customer.
 * In the shop you stay at the counter during a shift: keys only turn you and
 * a tap does not walk. "Leave counter" on the side panel (or its key, see
 * the parameter) lets you walk. You stay again when you come back to it.
 * Dishes and their times of day are in data/TM_Items.json. "src" is the
 * picture's x, y, width, height on the tile sheet.
 *
 * BED: plugin command "Use bed" (next time slot, or sleep). Sleeping puts
 * you and Lily on the bed events, side by side, and you wake there at Dawn.
 *
 * LILY'S ROAMING AREA: paint region 1 (plugin parameter) on the floor where
 * she may walk when there is no shift. Each time-of-day map has its own. If
 * only one station's map for the time is painted, she is at that station.
 *
 * LILY (needs TM_Lily and TM_SplitScreen)
 *   <tm:lily>            optional, on either map: where Lily waits. Without
 *                        it she waits by the stove (tavern) or the counter.
 *
 * JOINED TAVERN (you joined Lily): patrons sit, Lily takes their orders and
 * puts them in the kitchen line. Use the stove or the barrel to make the next
 * thing in the line. Lily carries it out and takes the payment.
 * JOINED SHOP: two customers stand at the counter, one in front of you and
 * one in front of Lily. She takes every second customer and sells to hers
 * about a second and a half after that customer is in front of her. Her spot
 * is picked next to <tm:counter>. To choose it yourself, put <tm:counter2>
 * on the counter tile (or floor tile) where her customer should be served.
 * With no room for two, she serves the next customer after each of yours.
 *
 * JOINED TAVERN: pick the dish or drink for the first order in the kitchen
 * line. A wrong pick is wasted.
 * You join her from the panel, or call her to you (also at the bell).
 *
 * STANDING ROOM: chairs, standing customers and Lily block you like "Same as
 * characters" events, unless that would cut you off from something you need.
 * Face a patron (beside, behind or across the table) to talk. Facing the
 * front of the line charges them, and facing the customer at the shop counter
 * serves them.
 *
 * After a shift Lily stays where she is until the time has changed.
 *
 * NO SHIFT: Lily wanders the shop or the tavern. If a <tm:lily> event has a
 * picture, that picture is Lily and the event itself is hidden.
 *
 * A shift plays one wave of customers per time slot. When a wave has left,
 * time moves on, the map cross-fades and the next wave arrives.
 * A spot holds one customer. Others wait outside until it is free.
 * A marker on furniture means the floor tile beside it (below first).
 *
 * MAPS BY TIME OF DAY: name them in the editor Shop_Dawn, Shop_Morning,
 * Shop_Noon, Shop_Afternoon, Shop_Night (Shop_Midnight is optional). All
 * must be the same size and layout, with the same marker and command events.
 * A missing Dawn or Midnight map uses the Night map. Any transfer to one of
 * these maps goes to the one for the current time.
 *
 * COMMANDS go on your own events: bell (Start shop shift), counter
 * (Serve customer), sacks or crates (Restock).
 *
 * Stock stays between shifts. It rises only when you restock.
 *
 * Script calls
 *   TM.Shift.onTick(fn)   fn({station, result, sale, gold, tip, type, item,
 *                         by, joined})
 *   TM.Shift.forecast(start, length, station, who)    TM.Shift.clearForecasts()
 *                         runs once for every customer who is finished.
 *                         Register from a plugin, not from a saved event.
 *   TM.Shift.forecastNext(start, length, station)   the same for tomorrow. It
 *                         is kept, and becomes the real forecast in the morning
 *   TM.Shift.forecastNote   set by TM_Life: fn(station), one more line for
 *                         the forecast at the bell, or ""
 *   TM.Shift.browses(type)  the displays a customer type goes to
 *   TM.Shift.queue()      the active queue, or null
 *   TM.Queue.waiting(q)   unfinished customers of the current wave
 *   TM.Queue.waveDone(q) / isDone(q)
 *
 * Shared by both stations: TM.Queue.create / current / resolve / quote
 *
 * Station scripts (used by TM_Lily and TM_SplitScreen)
 *   TM.Shift.stationMap("tavern")   map ID of that station now, or 0
 *   TM.Shift.samePlace(a, b)        true for time variants of one map
 *   TM.Shift.whyStay()              why you cannot step away now, or null
 *   TM.Shift.join(lilyQueue)        close your station and take hers
 *   TM.Shift.takeOrders()           walk the tavern and take orders
 *   TM.Shift.callLily()             close her station; she helps at yours
 *   TM.Shift.counterButton()        {label} of the button that leaves or
 *                                   takes the shop counter, or null
 *   TM.Shift.toggleCounter()        does what that button says
 *   TM.Shift.stationHere()          "shop", "tavern" or null for this map
 *   TM.Shift.isOccupied(x, y)       someone or a chair blocks the player
 *   TM.Shift.lilyActor()            Lily as she stands on this map, or null
 *   TM.Shift.lilyWaits              set by TM_Story: true while she has
 *                                   something to say and should not step aside
 *   TM.Shift.autoOutcome(queue, customer, choice)  a sale made without you
 *
 * SKILLS (TM_Skills, optional): without it every bonus is 0.
 *
 * Needs TM_Stock above it.
 * Saved data: $gameSystem.tm.shift
 *
 * @command startShopShift
 * @text Start shop shift (bell)
 *
 * @command serveCustomer
 * @text Serve customer (counter)
 *
 * @command restock
 * @text Restock (shop)
 * @desc Opens the TM_Stock restock menu.
 *
 * @command tavernBell
 * @text Tavern bell (start or serve)
 *
 * @command useBed
 * @text Use bed (skip time or sleep)
 *
 * @command cookStation
 * @text Cooking station (stove)
 *
 * @command drinkStation
 * @text Drink station (barrel)
 *
 * @command tavernChest
 * @text Tavern chest (earnings, restock)
 *
 * @param leaveKey
 * @text Leave the shop counter key
 * @desc An MZ input name: pageup (Q), pagedown (W), shift
 * @type string
 * @default pageup
 *
 * @param foodSheet
 * @text Food picture sheet
 * @desc File in img/tilesets
 * @type string
 * @default Inside_C
 *
 * @param drinkOnlyChance
 * @text Patrons ordering only a drink %
 * @type number
 * @default 20
 *
 * @param bothChance
 * @text Patrons ordering food and drink %
 * @type number
 * @default 50
 *
 * @param reputationSale
 * @text Tavern reputation per sale
 * @type number
 * @default 1
 *
 * @param reputationLoss
 * @text Reputation lost per unpaid patron
 * @type number
 * @default 1
 *
 * @param count1
 * @text Customers, 1 slot
 * @type number
 * @default 4
 *
 * @param count2
 * @text Customers, 2 slots
 * @type number
 * @default 6
 *
 * @param count3
 * @text Customers, 3 slots
 * @type number
 * @default 8
 *
 * @param patienceTownsfolk
 * @type number
 * @default 4
 *
 * @param patienceAdventurer
 * @type number
 * @default 3
 *
 * @param patienceGuard
 * @type number
 * @default 5
 *
 * @param patienceMage
 * @type number
 * @default 2
 *
 * @param lookTownsfolk
 * @desc Character sheet:index, separated by commas
 * @default People1:0,People1:1,People1:2,People1:3
 *
 * @param lookAdventurer
 * @default People2:0,People2:1
 *
 * @param lookGuard
 * @default People3:6,People3:7
 *
 * @param lookMage
 * @default People4:0,People4:1
 *
 * @param roamRegion
 * @text Lily's roaming region
 * @desc Paint this region ID where Lily may roam. One area per map.
 * @type number
 * @min 1
 * @max 255
 * @default 1
 *
 * @param walkSpeed
 * @text Customer walk speed
 * @type number
 * @min 1
 * @max 6
 * @default 3
 *
 * @param entryDelayMin
 * @text Shortest gap between entries
 * @desc Frames (60 = 1 second). Visual only.
 * @type number
 * @default 90
 *
 * @param entryDelayMax
 * @text Longest gap between entries
 * @type number
 * @default 210
 *
 * @param itemsTownsfolk
 * @text Townsfolk buy
 * @desc Item ids, separated by commas
 * @default produce,fabric,goods
 *
 * @param itemsAdventurer
 * @text Adventurers buy
 * @default potion,goods,shelves
 *
 * @param itemsGuard
 * @text Guards buy
 * @default sword,armor
 *
 * @param itemsMage
 * @text Mages buy
 * @default potion,scroll,shelves
 *
 * @param shopMapId
 * @text Shop map (only if not named Shop_...)
 * @desc 0 finds the map by name: Shop_Dawn, Shop_Morning... or Shop.
 * @type number
 * @default 0
 *
 * @param tavernMapId
 * @text Tavern map (only if not named Tavern_...)
 * @desc 0 finds the map by name: Tavern_Dawn, Tavern_Morning... or Tavern.
 * @type number
 * @default 0
 *
 * @param variantMaps
 * @text Maps that change by time
 * @desc Map name prefixes, separated by commas
 * @default Shop,Tavern
 *
 * @param emoteChance
 * @text Customers who emote %
 * @type number
 * @min 0
 * @max 100
 * @default 45
 *
 */

var TM = TM || {};
TM.Shift = TM.Shift || {};
TM.Queue = TM.Queue || {};
TM.Stock = TM.Stock || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Shift";
    const params = PluginManager.parameters(PLUGIN);
    const num = (key, fallback) =>
        params[key] === undefined || params[key] === ""
            ? fallback : Number(params[key]);

    const COUNTS = { 1: num("count1", 4), 2: num("count2", 6), 3: num("count3", 8) };
    const ROAM_REGION = num("roamRegion", 1);
    const WALK_SPEED = num("walkSpeed", 4);
    const ENTRY_MIN = num("entryDelayMin", 90);
    const ENTRY_MAX = Math.max(ENTRY_MIN, num("entryDelayMax", 210));

    const list = (key, fallback) =>
        String(params[key] || fallback).split(",").map(t => t.trim());

    const EMOTE_CHANCE = num("emoteChance", 45) / 100;
    const PLACES = list("variantMaps", "Shop,Tavern");

    const looks = (key, fallback) =>
        String(params[key] || fallback).split(",").map(text => {
            const [name, index] = text.trim().split(":");
            return [name, Number(index || 0)];
        });

    const TYPES = {
        townsfolk: {
            name: "Townsfolk", items: list("itemsTownsfolk", "produce,fabric,goods"),
            patience: num("patienceTownsfolk", 4),
            looks: looks("lookTownsfolk", "People1:0,People1:1,People1:2,People1:3")
        },
        adventurer: {
            name: "Adventurer", items: list("itemsAdventurer", "potion,goods,shelves"),
            patience: num("patienceAdventurer", 3),
            looks: looks("lookAdventurer", "People2:0,People2:1")
        },
        guard: {
            name: "Guard", items: list("itemsGuard", "sword,armor"),
            patience: num("patienceGuard", 5),
            looks: looks("lookGuard", "People3:6,People3:7")
        },
        mage: {
            name: "Mage", items: list("itemsMage", "potion,scroll,shelves"),
            patience: num("patienceMage", 2),
            looks: looks("lookMage", "People4:0,People4:1")
        }
    };

    const randomOf = list => list[Math.floor(Math.random() * list.length)];

    const SHEET = String(params.foodSheet || "Inside_C");
    const DRINK_ONLY = num("drinkOnlyChance", 20) / 100;
    const BOTH = num("bothChance", 50) / 100;
    const REP_SALE = num("reputationSale", 1);
    const REP_LOSS = num("reputationLoss", 1);

    const saved = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const data = $gameSystem.tm.shift = $gameSystem.tm.shift ||
            { queue: null, serial: 0, forecasts: { day: 0, list: {} } };
        if (data.version !== 2) { // old forecasts may ask for removed items
            data.forecasts = { day: 0, list: {} };
            data.version = 2;
        }
        if (data.light !== undefined) { // remove the old v0.2 tint
            if (data.light) $gameScreen.startTint([0, 0, 0, 0], 0);
            delete data.light;
        }
        return data;
    };

    const itemName = id => (TM.Stock.item(id) || { name: id }).name;
    const totalPrice = ids => ids.reduce(
        (sum, id) => sum + TM.Stock.price(id), 0);

    // Lily's parts live in TM_Lily. Everything here works without it.
    const lilyQueue = () =>
        TM.Lily && TM.Lily.queue ? TM.Lily.queue() : null;
    const lilyChoice = station =>
        TM.Lily && TM.Lily.pickPrice ? TM.Lily.pickPrice(station) : "fair";
    const lilyWorked = (outcome, station) => {
        if (TM.Lily && TM.Lily.worked) TM.Lily.worked(outcome, station);
    };
    // Skills are in TM_Skills. Without it every bonus is 0.
    const personOf = by => by === "lily" ? "lily" : "player";
    const skill = (who, key) =>
        TM.Skills && TM.Skills.mod ? TM.Skills.mod(who, key) : 0;
    const spared = (queue, who) =>
        !!TM.Skills && TM.Skills.spared(queue, who);
    const useStock = (id, who) => TM.Skills
        ? TM.Skills.useStock(id, who) : TM.Stock.take(id);
    const quoteMods = (who, context) =>
        TM.Skills ? TM.Skills.quoteMods(who, context) : undefined;
    const tiredNow = () => !!TM.Skills && TM.Skills.tired();
    const extraText = outcome => outcome.extra
        ? " They also buy " + itemName(outcome.extra.id) + "." : "";
    // Sounds are in TM_UI. Everything works without it.
    const sfx = key => { if (TM.Sound) TM.Sound.play(key); };
    const sfxItem = id => {
        if (TM.Sound) TM.Sound.item(id);
        else SoundManager.playOk();
    };
    const playerAway = () => !!TM.SplitScreen && !!TM.SplitScreen.isPeeking &&
        TM.SplitScreen.isPeeking(); // only looking at this room
    const playerOn = tile => !playerAway() &&
        tile.x === $gamePlayer.x && tile.y === $gamePlayer.y;
    // True once Lily and the player work the same station
    const isJoined = queue => !!queue && queue.helper === "lily";

    //=========================================================================
    // QUEUE CORE (shared with the tavern later). Plain data only.
    //=========================================================================
    const listeners = [];
    TM.Shift.onTick = fn => listeners.push(fn);

    const emitTick = info => {
        for (const fn of listeners) {
            try {
                fn(info);
            } catch (error) {
                console.error("TM_Shift tick listener failed", error);
            }
        }
    };

    TM.Queue.create = (station, customers) => ({
        station, customers, served: 0, sales: 0, walkouts: 0,
        gold: 0, tips: 0
    });

    // A queue with a "slot" only shows that slot's customers (one wave).
    // A queue without one shows everyone.
    TM.Queue.waiting = queue => queue.customers.filter(c =>
        !c.result && (queue.slot === undefined || c.slot === queue.slot));
    TM.Queue.current = queue => TM.Queue.waiting(queue)[0] || null;
    TM.Queue.waveDone = queue => !TM.Queue.current(queue);
    TM.Queue.isDone = queue => queue.customers.every(c => c.result);

    // What a price choice would do. Rolls the dice, changes nothing.
    TM.Queue.quote = (customer, choice, price, tipMultiplier, mods) => {
        return TM.Stock.quote(
            customer.budget, choice, price, tipMultiplier, mods);
    };

    const finishCustomer = (queue, customer, outcome) => {
        const sale = outcome.result === "sale";
        const by = outcome.by || queue.by || "player";
        const who = personOf(by);
        if (TM.Skills) { // bonus gold, tips and a possible second item
            TM.Skills.settle(queue, customer, outcome, who,
                TYPES[customer.type].items.flatMap(onDisplay));
        }
        customer.result = outcome.result;
        queue.served += 1;
        if (sale) {
            queue.sales += 1;
            queue.gold += outcome.gold;
            queue.tips += outcome.tip;
            $gameParty.gainGold(outcome.gold + outcome.tip);
            TM.Stock.recordSale(queue.station, outcome.gold, outcome.tip);
        } else {
            queue.walkouts += 1;
        }
        if (queue.station === "tavern") {
            const before = TM.Stock.reputation("tavern");
            const change = TM.Skills ? TM.Skills.reputationChange(
                queue, outcome, who, REP_SALE, REP_LOSS)
                : sale && !outcome.sour ? REP_SALE : -REP_LOSS;
            const after = TM.Stock.addReputation("tavern", change);
            queue.reputation = (queue.reputation || 0) + after - before;
        }
        emitTick({
            station: queue.station, result: outcome.result, sale,
            gold: outcome.gold, tip: outcome.tip,
            type: customer.type, item: customer.request,
            by, joined: isJoined(queue)
        });
    };

    // Finishes a customer (the current one, unless given). Only a sale costs
    // the others patience. Returns the customers who gave up as a result.
    TM.Queue.resolve = (queue, outcome, who) => {
        const customer = who || TM.Queue.current(queue);
        if (!customer) return [];
        finishCustomer(queue, customer, outcome);
        const gaveUp = [];
        if (outcome.result === "sale") {
            // Working side by side: whoever is at the counter does not lose
            // patience
            const served = isJoined(queue) && queue.station === "shop"
                ? ["me", "lily"].map(side => TM.Queue.waiting(queue)
                    .find(c => c.side === side)) : [];
            const server = personOf(outcome.by || queue.by);
            const calm = TM.Queue.waiting(queue).length > 0 &&
                spared(queue, server);
            for (const other of TM.Queue.waiting(queue)) {
                if (calm || served.includes(other)) continue;
                other.patience -= 1;
                if (other.patience <= 0) gaveUp.push(other);
            }
            for (const other of gaveUp) {
                finishCustomer(queue, other,
                    { result: "impatient", gold: 0, tip: 0 });
            }
        }
        return gaveUp;
    };

    //=========================================================================
    // SHIFTS (shop and tavern)
    //=========================================================================
    const shuffle = list => {
        for (let i = list.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
    };

    const menuOf = (items, category, slot) => items
        .filter(i => i.category === category && TM.Stock.unlocked(i.id) &&
            (!i.slots || i.slots.includes(SLOT_KEYS[slot])))
        .map(i => i.id);
    // What patrons ask for, and what you can make (crafted dishes too)
    const menu = (category, slot) =>
        menuOf(TM.Stock.items("tavern"), category, slot);
    const cookMenu = (category, slot) =>
        menuOf(TM.Stock.shelf("tavern").filter(
            i => !i.joins || TM.Stock.has(i.id)), category, slot);

    const rollOrder = (slot, upsell) => {
        const roll = Math.random();
        const food = roll < DRINK_ONLY ? null
            : randomOf(menu("kitchen", slot));
        const drink = roll < DRINK_ONLY + BOTH + upsell
            ? randomOf(menu("cellar", slot)) : null;
        return { food, drink };
    };

    // size: exactly this many, without the forecast bonuses (Second Wave)
    const rollCustomers = (start, length, station, who = "player", size) => {
        const count = size || COUNTS[length] + skill(who, "extraCustomer");
        const ids = Object.keys(TYPES);
        // at least one of each (not for the few added by Second Wave)
        const types = size ? [] : ids.slice(0, count);
        while (types.length < count) types.push(randomOf(ids));
        // Signboard: one more of the chosen type, in place of another
        // Lily's outfit does the same for her customers (TM_Outfit)
        const sign = size ? null : who === "player"
            ? TM.Skills ? TM.Skills.signType() : null
            : TM.Outfit && TM.Outfit.leanType ? TM.Outfit.leanType() : null;
        const outfitPct = who === "lily" && TM.Outfit && TM.Outfit.effect
            ? TM.Outfit.effect("budgetPct") : 0;
        if (sign) {
            const spare = types.map((t, i) => [t, i]).filter(([t]) => t !== sign)
                .sort(([a], [b]) => types.filter(t => t === b).length -
                    types.filter(t => t === a).length)[0];
            if (spare) types[spare[1]] = sign;
        }
        const customers = shuffle(types).map((type, i) => {
            const slot = start + Math.floor((i * length) / count);
            const order = station === "tavern"
                ? rollOrder(slot, skill(who, "upsell") / 100) : null;
            const request = order ? order.food || order.drink
                : randomOf(TYPES[type].items);
            const strength = TM.Time.budgetMultiplier(station, slot) *
                (1 + outfitPct / 100) *
                (type === "townsfolk"
                    ? 1 + skill(who, "townBudgetPct") / 100 : 1);
            const [sheet, index] = randomOf(TYPES[type].looks);
            const extra = order ? {
                order, got: {},
                budgetRate: TM.Stock.rollBudget(100, strength) / 100
            } : {};
            return {
                ...extra,
                type, request, slot, sheet, index,
                budget: TM.Stock.rollBudget(TM.Stock.price(request), strength),
                patience: TYPES[type].patience,
                pick: Math.random(), // decides the item, see pickFrom
                result: null
            };
        });
        // Grand Welcome: now and then a visitor with twice the money
        if (!size && Math.random() * 100 < skill(who, "visitor")) {
            const guest = randomOf(customers);
            guest.budget *= 2;
            if (guest.budgetRate) guest.budgetRate *= 2;
        }
        return customers;
    };

    TM.Shift.clearForecasts = () => { saved().forecasts.list = {}; };

    // The same day, start and length always gives the same customers
    TM.Shift.forecast = (start, length, station = "shop", who = "player") => {
        const data = saved();
        if (data.forecasts.day !== TM.Time.day()) {
            // What you planned the evening before (forecastNext)
            const next = data.planned;
            data.forecasts = { day: TM.Time.day(),
                list: next && next.day === TM.Time.day() ? next.list : {} };
            delete data.planned;
        }
        // Shop keys are unchanged, so older saves keep their forecasts.
        // Lily's customers depend on what she wears.
        const wears = who === "lily" && TM.Outfit && TM.Outfit.id
            ? TM.Outfit.id() + ":" : "";
        const key = (who === "lily" ? "lily:" : "") + wears +
            (station === "shop" ? "" : "orders:") + start + ":" + length;
        data.forecasts.list[key] =
            data.forecasts.list[key] ||
            rollCustomers(start, length, station, who);
        return data.forecasts.list[key];
    };

    TM.Shift.forecastNext = (start, length, station = "shop") => {
        const data = saved();
        const day = TM.Time.day() + 1;
        if (!data.planned || data.planned.day !== day) {
            data.planned = { day, list: {} };
        }
        const key = (station === "shop" ? "" : "orders:") +
            start + ":" + length;
        const list = data.planned.list;
        list[key] = list[key] || rollCustomers(start, length, station);
        return list[key];
    };

    TM.Shift.browses = type => TYPES[type] ? TYPES[type].items.slice() : [];

    TM.Shift.queue = () => {
        const data = saved();
        const shift = TM.Time.shift();
        // Drop a queue whose shift was ended some other way
        if (data.queue && (!shift || shift.station !== data.queue.station)) {
            data.queue = null;
        }
        // A tavern shift saved by v0.5 has no orders: end it
        const old = data.queue;
        if (old && old.station === "tavern" && !old.tray) {
            TM.Time.finishShift();
            data.queue = null;
        }
        return data.queue;
    };

    TM.Shift.start = (start, length, station = "shop", extra = 0) => {
        let customers = TM.Shift.forecast(start, length, station);
        if (!TM.Time.startShift(station, start, length)) return false;
        const data = saved();
        data.serial += 1;
        if (extra > 0) { // Second Wave
            customers = customers
                .concat(rollCustomers(start, length, station, "player", extra))
                .sort((a, b) => a.slot - b.slot);
            TM.Skills.useSecondWave();
        }
        const copy = customers.map((c, i) =>
            Object.assign({}, c, { id: data.serial + "-" + i }));
        if (TM.Skills) TM.Skills.prepare(copy, station, "player");
        data.queue = TM.Queue.create(station, copy);
        if (TM.Skills) TM.Skills.startFeast(data.queue, "player");
        data.queue.mapId = $gameMap.mapId();
        data.queue.slot = start;
        if (station === "tavern") {
            data.queue.tray = { food: null, drink: null };
            data.queue.payCount = 0;
        }
        sfx("bell");
        return true;
    };

    // One tray place back to stock. A free serving was never taken from it.
    const giveBack = (queue, place) => {
        const id = queue.tray && queue.tray[place];
        if (id && !(queue.free || {})[place]) TM.Stock.give(id);
    };
    const emptyTray = queue =>
        Object.keys(queue.tray || {}).forEach(place => giveBack(queue, place));
    // The tray places for "food" or "drink" (Second Tray adds one of each)
    const places = part => [part, part + "2"];

    // Ends the shift once nobody is waiting. Returns the summary or null.
    const closeIfDone = () => {
        const data = saved();
        const queue = data.queue;
        if (!queue || !TM.Queue.isDone(queue)) return null;
        emptyTray(queue);
        TM.Time.finishShift();
        data.queue = null;
        return queue;
    };

    //=========================================================================
    // What they take from the display. Rolled once per customer and saved.
    //=========================================================================
    // The item itself and everything that shares its display
    const onDisplay = id => [id].concat(TM.Stock.shelf()
        .filter(i => i.joins === id).map(i => i.id));

    // left(id): how many are free to take. More of one makes it likelier.
    const pickFrom = (id, customer, left) => {
        if (customer.pick === undefined) customer.pick = Math.random();
        const ids = onDisplay(id).filter(i => left(i) > 0);
        let at = customer.pick * ids.reduce((sum, i) => sum + left(i), 0);
        return ids.find(i => (at -= left(i)) < 0) || ids[ids.length - 1] || id;
    };

    // Shop: once at the counter. Again only if that item sold out meanwhile.
    const chooseItem = c => {
        if (!c || (c.display && TM.Stock.has(c.request))) return;
        c.display = c.display || { id: c.request, budget: c.budget };
        const { id, budget } = c.display;
        c.request = pickFrom(id, c, TM.Stock.count);
        // The same purse, compared to the price of the new item
        c.budget = Math.round(budget * TM.Stock.price(c.request) /
            TM.Stock.price(id));
    };

    // Tavern: when the order is taken. Dishes other patrons still wait for
    // are not promised twice.
    const chooseOrder = (queue, c) => {
        const first = !c.wanted;
        c.wanted = c.wanted || Object.assign({}, c.order);
        for (const part of ["food", "drink"]) {
            const id = c.wanted[part];
            if (!id || (!first && TM.Stock.has(c.order[part]))) continue;
            const promised = i => queue.customers.filter(o => o !== c &&
                !o.result && o.stage === "ordered" && o.order[part] === i &&
                !(o.got || {})[part]).length;
            const others = onDisplay(id).slice(1)
                .some(i => TM.Stock.count(i) > promised(i));
            c.order[part] = others ? pickFrom(id, c, i =>
                Math.max(0, TM.Stock.count(i) - promised(i))) : id;
        }
    };

    //=========================================================================
    // Sales made without the player (Lily), and Join
    //=========================================================================
    // A tavern bill is always paid: a refused price falls back to the fair
    // price with no tip.
    const billOutcome = (price, budget, choice, multiplier, mods) => {
        const outcome = TM.Queue.quote(
            { budget }, choice, price, multiplier, mods);
        return outcome.result === "sale" ? outcome
            : { result: "sale", gold: price, tip: 0, sour: true };
    };

    // Lily's Good Eye: she never asks more than the customer can pay
    const sensible = (choice, price, budget) => choice === "overcharge" &&
        skill("lily", "neverOver") &&
        Math.round(price * TM.Stock.pricing().overcharge) > budget
        ? "fair" : choice;

    // Rolls one sale for a waiting customer and takes the stock. The caller
    // passes the result to TM.Queue.resolve.
    TM.Shift.autoOutcome = (queue, customer, choice) => {
        const multiplier =
            TM.Time.tipMultiplier(queue.station, customer.slot);
        const soldOut = { result: "soldout", gold: 0, tip: 0 };
        if (queue.station === "shop") {
            chooseItem(customer);
            if (!TM.Stock.has(customer.request)) return soldOut;
            const listed = TM.Stock.price(customer.request);
            const outcome = TM.Queue.quote(customer,
                sensible(choice, listed, customer.budget), listed, multiplier,
                quoteMods("lily", { station: "shop" }));
            if (outcome.result === "sale") TM.Stock.take(customer.request);
            return outcome;
        }
        chooseOrder(queue, customer);
        const ids = ["food", "drink"].map(k => customer.order[k])
            .filter(id => id && TM.Stock.has(id));
        if (ids.length === 0) return soldOut;
        ids.forEach(id => useStock(id, "lily"));
        const price = totalPrice(ids);
        const budget = Math.round(price * customer.budgetRate);
        const outcome = billOutcome(price, budget,
            sensible(choice, price, budget), multiplier,
            quoteMods("lily", { station: "tavern", bell: true }));
        outcome.items = ids;
        return outcome;
    };

    // Closes the player's station. Anyone who has food pays the fair price,
    // the rest just leave: no walkout and no reputation loss.
    const closeStation = queue => {
        for (const c of queue.customers) {
            if (c.result) continue;
            const ids = Object.values(c.got || {});
            if (ids.length > 0) {
                finishCustomer(queue, c, { result: "sale",
                    gold: totalPrice(ids), tip: 0, noTip: true, by: "close" });
            } else {
                c.result = "closed";
            }
        }
        emptyTray(queue);
        return { station: queue.station, sales: queue.sales,
            gold: queue.gold + queue.tips };
    };

    // Returns what the closed station earned, or null if it cannot join
    TM.Shift.join = hers => {
        const data = saved();
        const mine = TM.Shift.queue();
        if (!mine || isJoined(mine) || !hers ||
            hers.station === mine.station ||
            !hers.customers.some(c => !c.result)) return null;
        const closed = closeStation(mine);
        const slot = TM.Time.slot();
        for (const c of hers.customers) { // nobody may be left in the past
            if (!c.result && c.slot < slot) c.slot = slot;
        }
        delete hers.by;
        hers.helper = "lily";
        hers.slot = slot;
        if (hers.station === "tavern") {
            hers.tray = { food: null, drink: null };
            hers.payCount = 0;
            hers.line = []; // customer ids, in the order Lily took them
        }
        data.queue = hers;
        TM.Time.moveShift(hers.station);
        return closed;
    };

    //=========================================================================
    // Map variants by time of day, found by map name
    //=========================================================================
    const SLOT_KEYS =
        ["dawn", "morning", "noon", "afternoon", "night", "midnight"];
    const FALLBACK = { dawn: "night", midnight: "night" };

    const mapIdNamed = name => $dataMapInfos.findIndex(info =>
        info && info.name.toLowerCase() === name.toLowerCase());

    const placeOf = mapId => {
        const info = $dataMapInfos[mapId];
        const name = info ? info.name.toLowerCase() : "";
        return PLACES.find(place => SLOT_KEYS.some(key =>
            name === (place + "_" + key).toLowerCase())) || null;
    };

    // The version of this map for the current time (or the map itself)
    TM.Shift.variantMap = mapId => {
        const place = placeOf(mapId);
        if (!place) return mapId;
        const slot = TM.Time.slotKey();
        for (const key of [slot, FALLBACK[slot]]) {
            const id = key ? mapIdNamed(place + "_" + key) : -1;
            if (id > 0) return id;
        }
        return mapId;
    };

    const samePlace = (a, b) =>
        a === b || (!!placeOf(a) && placeOf(a) === placeOf(b));
    TM.Shift.samePlace = samePlace;
    TM.Shift.stationHere = () => ["shop", "tavern"].find(station => {
        const mapId = TM.Shift.stationMap(station);
        return mapId > 0 && samePlace(mapId, $gameMap.mapId());
    }) || null;

    // The map of a station for the current time. 0 if there is none.
    TM.Shift.stationMap = station => {
        const fixed = num(station + "MapId", 0);
        if (fixed > 0) return TM.Shift.variantMap(fixed);
        const place = TM.Time.stationName(station);
        const names = [TM.Time.slotKey()].concat(SLOT_KEYS)
            .map(key => place + "_" + key).concat(place);
        for (const name of names) {
            const id = mapIdNamed(name);
            if (id > 0) return TM.Shift.variantMap(id);
        }
        return 0;
    };

    // The queue shown on this map: the player's, or Lily's on her map
    const onThisMap = queue =>
        !!queue && samePlace(queue.mapId, $gameMap.mapId());
    const viewQueue = () => {
        const own = TM.Shift.queue();
        if (onThisMap(own)) return own;
        const hers = lilyQueue();
        return onThisMap(hers) ? hers : null;
    };
    const lilyIsHere = () => onThisMap(lilyQueue());

    TM.Shift.whyStay = () => {
        if ($gameMessage.isBusy() || $gameTemp._tmLater) {
            return "Finish the conversation first.";
        }
        if ($gamePlayer.isTransferring()) return "You are already moving.";
        const queue = tavernQueue();
        if (queue && !isJoined(queue) && onThisMap(queue)) {
            if (Object.values(queue.tray).some(Boolean)) {
                return "Empty your tray first.";
            }
            if (TM.Queue.waiting(queue).some(c => c.stage === "ordered")) {
                return "Serve the order you took first.";
            }
        }
        return null;
    };

    const needsSwap = () =>
        TM.Shift.variantMap($gameMap.mapId()) !== $gameMap.mapId();

    const _reserveTransfer = Game_Player.prototype.reserveTransfer;
    Game_Player.prototype.reserveTransfer = function(mapId, x, y, d, fade) {
        _reserveTransfer.call(
            this, TM.Shift.variantMap(mapId), x, y, d, fade);
    };

    // A tap anywhere in the room finds its way there. MZ looks only 12 steps
    // ahead, which left you stuck behind counters.
    const REACH = 80;
    Game_Player.prototype.searchLimit = () => REACH;

    // The maps are named Shop_Noon and so on. Players read only "Shop".
    const _displayName = Game_Map.prototype.displayName;
    Game_Map.prototype.displayName = function() {
        return _displayName.call(this).replace(
            /^(shop|tavern)_\w+$/i, "$1");
    };

    // A tap on the pillow counts as a tap on the foot of the bed, the only
    // part of it you can stand next to
    const bedAt = (x, y) => $gameMap.eventsXy(x, y).some(isBed);
    const _tapTo = Game_Temp.prototype.setDestination;
    Game_Temp.prototype.setDestination = function(x, y) {
        _tapTo.call(this, x, bedAt(x, y) && bedAt(x, y + 1) ? y + 1 : y);
    };

    // You wake up on the bed itself. OK or a tap there opens its menu too.
    const useBedHere = player => {
        const bed = $gameMap.eventsXy(player.x, player.y).find(isBed);
        if (!bed || TM.Time.shift()) return false;
        $gameTemp.clearDestination();
        bed.start();
        return $gameMap.setupStartingEvent();
    };
    const _okOnBed = Game_Player.prototype.triggerButtonAction;
    Game_Player.prototype.triggerButtonAction = function() {
        return _okOnBed.call(this) ||
            (Input.isTriggered("ok") && useBedHere(this));
    };
    const _tapOnBed = Game_Player.prototype.triggerTouchActionD1;
    Game_Player.prototype.triggerTouchActionD1 = function(x1, y1) {
        return _tapOnBed.call(this, x1, y1) || useBedHere(this);
    };

    // The tops of the walls can be walked on in MZ's tileset. Nobody should
    // climb them, but whoever stands there in an old save can step off.
    const isWallTop = (x, y) => !!TM.Shift.stationHere() &&
        $gameMap.allTiles(x, y).some(id => Tilemap.isWallTopTile(id));

    const _isMapPassable = Game_CharacterBase.prototype.isMapPassable;
    Game_CharacterBase.prototype.isMapPassable = function(x, y, d) {
        return _isMapPassable.call(this, x, y, d) && !isWallTop(
            $gameMap.roundXWithDirection(x, d),
            $gameMap.roundYWithDirection(y, d));
    };

    const nextWave = queue => {
        if (TM.Time.nextShiftSlot()) queue.slot = TM.Time.slot();
        else delete queue.slot; // safety: release anyone left over
    };

    //=========================================================================
    // Map markers and pathfinding
    //=========================================================================
    const markers = tag => $gameMap.events().filter(event =>
        event.event().note.includes("<tm:" + tag + ">"));
    const marker = tag => markers(tag)[0] || null;
    // The spot tag is the item's "area" in TM_Items.json
    const spotsFor = id => {
        const area = (TM.Stock.item(id) || { area: id }).area;
        const found = markers("spot:" + area);
        return area === "scrolls"
            ? found.concat(markers("spot:scroll")) : found;
    };
    const tileKey = object => object.x + "," + object.y;

    //-------------------------------------------------------------------------
    // Working the shop together: your customer, Lily's customer
    //-------------------------------------------------------------------------
    const SELL_FRAMES = 90; // her customer stands there before she sells

    const stepFrom = (tile, d, n = 1) => {
        let { x, y } = tile;
        for (let i = 0; i < n; i++) {
            const nx = $gameMap.roundXWithDirection(x, d);
            y = $gameMap.roundYWithDirection(y, d);
            x = nx;
        }
        return { x, y };
    };

    const openFloor = t => $gameMap.isValid(t.x, t.y) &&
        !isSolid(t.x, t.y) && !chairAt(t.x, t.y) && !isBlocked(t.x, t.y);

    // Customer tiles and seller tiles for both of you, or null if no room
    const counterSpots = () => {
        const mark = marker("counter");
        if (!mark) return null;
        const mine = standTile(mark);
        // The direction from a customer to the counter
        const toward = mine.face || [8, 2, 4, 6].find(d => {
            const next = stepFrom(mine, d);
            return isSolid(next.x, next.y) &&
                openFloor(stepFrom(mine, d, 2));
        }) || 8;
        const seller = t => stepFrom(t, toward, 2);
        let hers = null;
        const second = marker("counter2");
        if (second) {
            hers = standTile(second);
        } else {
            const beside = (toward === 8 || toward === 2 ? [6, 4] : [2, 8])
                .map(d => stepFrom(mine, d)).filter(openFloor);
            const behindCounter = t => {
                const c = stepFrom(t, toward);
                return isSolid(c.x, c.y) && openFloor(seller(t));
            };
            hers = beside.find(behindCounter) ||
                beside.find(t => openFloor(seller(t))) || null;
        }
        if (!hers || tileKey(hers) === tileKey(mine)) return null;
        let lily = seller(hers);
        if (!openFloor(lily)) {
            lily = freeBeside(hers.x, hers.y, [toward, 4, 6, 2, 8]);
        }
        if (!lily || tileKey(lily) === tileKey(mine)) return null;
        return {
            mine: { x: mine.x, y: mine.y, face: toward },
            hers: { x: hers.x, y: hers.y, face: toward },
            lily: { x: lily.x, y: lily.y, face: 10 - toward },
            seller: seller(mine)
        };
    };

    const sideBySide = queue => isJoined(queue) && queue.station === "shop" &&
        onThisMap(queue) && !!counterSpots();

    // Every second customer is hers, starting with one for you
    const assignSides = queue => {
        for (const c of TM.Queue.waiting(queue)) {
            if (c.side) continue;
            c.side = queue.turn ? "lily" : "me";
            queue.turn = queue.turn ? 0 : 1;
        }
    };

    const sideCustomer = (queue, side) => {
        assignSides(queue);
        return TM.Queue.waiting(queue).find(c => c.side === side) || null;
    };

    // The shop customer you serve
    const myCustomer = queue => sideBySide(queue)
        ? sideCustomer(queue, "me") : TM.Queue.current(queue);

    // What each of you has at the counter, for the panel
    TM.Shift.counterInfo = () => {
        const queue = TM.Shift.queue();
        if (!queue || !sideBySide(queue)) return null;
        const wants = c => {
            chooseItem(c);
            return c ? itemName(c.request) : "";
        };
        return { mine: wants(sideCustomer(queue, "me")),
            hers: wants(sideCustomer(queue, "lily")) };
    };

    // Lily sells once her customer and she are both in place
    const updateCounter = (data, queue) => {
        const spots = queue && sideBySide(queue) ? counterSpots() : null;
        const c = spots && sideCustomer(queue, "lily");
        const actor = c && data.actors[c.id];
        const there = (a, tile) => !!a && a.hasArrived() &&
            a.x === tile.x && a.y === tile.y;
        if (!c || !there(actor, spots.hers)) {
            data.sell = null;
            return;
        }
        if (!there(data.lily, spots.lily)) {
            if (playerOn(spots.lily) && data.blockedFor !== c.id) {
                data.blockedFor = c.id;
                notice("Step aside so Lily can reach the counter.");
            }
            data.sell = null;
            return;
        }
        if (!data.sell || data.sell.id !== c.id) {
            data.sell = { id: c.id, left: SELL_FRAMES };
            emote(data.lily, [1]);
            sfx("order");
            return;
        }
        if (--data.sell.left > 0) return;
        data.sell = null;
        const outcome = TM.Shift.autoOutcome(
            queue, c, lilyChoice(queue.station));
        const wanted = itemName(c.request);
        outcome.by = "lily";
        TM.Queue.resolve(queue, outcome, c);
        lilyWorked(outcome, queue.station);
        const sale = outcome.result === "sale";
        if (sale) {
            sfxItem(c.request);
            sfx("coin");
        } else {
            sfx("cancel");
        }
        emote(actor, [sale ? 4 : 8]);
        notice(sale ? "Lily sold " + wanted + " for " +
            (outcome.gold + outcome.tip) + "G." + extraText(outcome)
            : outcome.result === "soldout" ? "Lily is sold out of " +
                wanted + "." : "Lily lost a sale of " + wanted + ".");
    };

    const isBlocked = (x, y) => $gameMap.eventsXyNt(x, y)
        .some(event => event.isNormalPriority());

    const canStep = (x, y, d) => {
        const x2 = $gameMap.roundXWithDirection(x, d);
        const y2 = $gameMap.roundYWithDirection(y, d);
        return $gameMap.isValid(x2, y2) &&
            $gameMap.isPassable(x, y, d) &&
            $gameMap.isPassable(x2, y2, 10 - d) && !isWallTop(x2, y2);
    };

    const STEPS = [2, 4, 6, 8, 1, 3, 7, 9];
    const horizontal = d => (d % 3 === 1 ? 4 : 6); // for 1, 3, 7, 9
    const vertical = d => (d < 5 ? 2 : 8);

    // Returns the tile reached by one step, or null if it cannot be taken
    const stepTo = (x, y, d, goal, avoid) => {
        const free = (tx, ty) =>
            ty * $gameMap.width() + tx === goal ||
            (!isBlocked(tx, ty) && !(avoid && avoid.has(tx + "," + ty)));
        const move = (px, py, dir) => {
            if (!canStep(px, py, dir)) return null;
            const nx = $gameMap.roundXWithDirection(px, dir);
            const ny = $gameMap.roundYWithDirection(py, dir);
            return free(nx, ny) ? [nx, ny] : null;
        };
        if (d % 2 === 0) return move(x, y, d);
        // Diagonal: both ways round must be open, so no corner is cut
        const h = move(x, y, horizontal(d));
        const v = move(x, y, vertical(d));
        const end = h && move(h[0], h[1], vertical(d));
        return end && v && move(v[0], v[1], horizontal(d)) ? end : null;
    };

    // Shortest route with diagonals. Returns {path, cost} or null.
    const findRoute = (sx, sy, gx, gy, avoid) => {
        const width = $gameMap.width();
        const goal = gy * width + gx;
        const start = sy * width + sx;
        const best = new Map([[start, 0]]);
        const from = new Map();
        const open = [[0, sx, sy]];
        while (open.length > 0) {
            let k = 0;
            for (let i = 1; i < open.length; i++) {
                if (open[i][0] < open[k][0]) k = i;
            }
            const [cost, x, y] = open.splice(k, 1)[0];
            const here = y * width + x;
            if (cost > best.get(here)) continue;
            if (here === goal) {
                const path = [];
                for (let n = goal; n !== start; n = from.get(n)[0]) {
                    path.unshift(from.get(n)[1]);
                }
                return { path, cost };
            }
            for (const d of STEPS) {
                const to = stepTo(x, y, d, goal, avoid);
                if (!to) continue;
                const next = to[1] * width + to[0];
                const total = cost + (d % 2 === 0 ? 10 : 14);
                if (best.has(next) && best.get(next) <= total) continue;
                best.set(next, total);
                from.set(next, [here, d]);
                open.push([total, to[0], to[1]]);
            }
        }
        return null;
    };

    // List of directions (1-9, as on a number pad), or null
    TM.Shift.findPath = (sx, sy, gx, gy) => {
        const route = findRoute(sx, sy, gx, gy);
        return route ? route.path : null;
    };

    //-------------------------------------------------------------------------
    // Chairs. A chair tile may be blocked, so a route ends with one step
    // from the floor onto the chair, and starts with one step off it.
    //-------------------------------------------------------------------------
    const CHAIR = /<tm:chair(?::(up|down))?>/i;
    const chairs = () => $gameMap.events().filter(
        event => CHAIR.test(event.event().note));
    const chairAt = (x, y) => chairs().find(c => c.x === x && c.y === y);

    const chairFace = chair => {
        const side = CHAIR.exec(chair.event().note)[1];
        if (side) return side.toLowerCase() === "down" ? 2 : 8;
        const below = chair.y + 1;
        return $gameMap.isValid(chair.x, below) &&
            isSolid(chair.x, below) ? 2 : 8;
    };

    // Tables are numbered row by row; neighbouring table tiles are one table
    const tableNumber = chair => {
        const tableOf = c => ({
            x: c.x, y: c.y + (chairFace(c) === 2 ? 1 : -1) });
        const tiles = chairs().map(tableOf)
            .sort((p, q) => p.y - q.y || p.x - q.x);
        const mine = tableOf(chair);
        let number = 0;
        let last = null;
        for (const t of tiles) {
            if (!last || t.y !== last.y || t.x - last.x > 1) number += 1;
            last = t;
            if (t.x === mine.x && t.y === mine.y) break;
        }
        return number;
    };

    // Floor tiles beside a chair (never the table side or another chair)
    const besideChair = chair => [4, 6, 2, 8]
        .filter(d => d !== chairFace(chair))
        .map(d => ({
            x: $gameMap.roundXWithDirection(chair.x, d),
            y: $gameMap.roundYWithDirection(chair.y, d),
            out: d
        }))
        .filter(t => $gameMap.isValid(t.x, t.y) && !isSolid(t.x, t.y) &&
            !chairAt(t.x, t.y));

    // Chair and table tiles. Nobody walks across them.
    const furniture = () => {
        const tiles = new Set();
        for (const chair of chairs()) {
            tiles.add(tileKey(chair));
            tiles.add(chair.x + "," +
                (chair.y + (chairFace(chair) === 2 ? 1 : -1)));
        }
        return tiles;
    };

    // findRoute that also works from and to chairs. {path, cost} or null.
    // If furniture closes off every way, the patron walks over it instead
    // of jumping there.
    const routeTo = (sx, sy, gx, gy) =>
        chairRoute(sx, sy, gx, gy, furniture()) ||
        chairRoute(sx, sy, gx, gy, null);

    const chairRoute = (sx, sy, gx, gy, avoid) => {
        const from = chairAt(sx, sy);
        const to = chairAt(gx, gy);
        if ((!from && !to) || (sx === gx && sy === gy)) {
            return findRoute(sx, sy, gx, gy, avoid);
        }
        let best = null;
        for (const a of from ? besideChair(from) : [{ x: sx, y: sy }]) {
            for (const b of to ? besideChair(to) : [{ x: gx, y: gy }]) {
                const route = findRoute(a.x, a.y, b.x, b.y, avoid);
                if (!route) continue;
                const path = (a.out ? [a.out] : []).concat(
                    route.path, b.out ? [10 - b.out] : []);
                const cost = route.cost + (a.out ? 10 : 0) + (b.out ? 10 : 0);
                if (!best || cost < best.cost) best = { path, cost };
            }
        }
        return best;
    };

    const nearestDoor = (actor, doors) => {
        const cost = door => {
            const route = routeTo(actor.x, actor.y, door.x, door.y);
            return route ? route.cost : Infinity;
        };
        return doors.map(door => [cost(door), door])
            .sort((a, b) => a[0] - b[0])[0][1];
    };

    // Face the furniture next to the spot (up first)
    const facingAt = (x, y) =>
        [8, 4, 6, 2].find(d => !canStep(x, y, d)) || 2;

    // Where to stand for a marker. A marker placed on furniture or a counter
    // means the floor tile next to it (below first), facing it.
    const isSolid = (x, y) =>
        [2, 4, 6, 8].every(d => !$gameMap.isPassable(x, y, d));

    const standTile = mark => {
        if (isSolid(mark.x, mark.y)) {
            for (const d of [2, 4, 6, 8]) {
                const x = $gameMap.roundXWithDirection(mark.x, d);
                const y = $gameMap.roundYWithDirection(mark.y, d);
                if ($gameMap.isValid(x, y) && !isSolid(x, y)) {
                    return { x, y, face: 10 - d };
                }
            }
        }
        return { x: mark.x, y: mark.y, face: 0 };
    };

    //=========================================================================
    // Customers on screen (display only, rebuilt from the queue)
    //=========================================================================
    function Game_TmCustomer() {
        this.initialize(...arguments);
    }

    Game_TmCustomer.prototype = Object.create(Game_Character.prototype);
    Game_TmCustomer.prototype.constructor = Game_TmCustomer;

    Game_TmCustomer.prototype.initialize = function(data) {
        Game_Character.prototype.initialize.call(this);
        this.setImage(data.sheet, data.index);
        this.setMoveSpeed(WALK_SPEED);
        this.setThrough(true);
        this._path = [];
        this._goal = null;
        this._claim = null; // tile reserved for stopping on
        this._door = null;
        this._exit = null;
        this._face = 0;
        this._data = data;
        this._emoteWait = 0;
    };

    Game_TmCustomer.prototype.setGoal = function(x, y, instant) {
        const key = x + "," + y;
        if (this._goal === key && !instant) return;
        this._goal = key;
        const route = instant ? null : routeTo(this.x, this.y, x, y);
        const path = route && route.path;
        if (path) {
            this._path = path;
            this._turnWhenStopped = true;
        } else {
            this._path = [];
            this.locate(x, y);
            this.setDirection(this._face || facingAt(x, y));
        }
    };

    Game_TmCustomer.prototype.hasArrived = function() {
        return this._path.length === 0 && !this.isMoving();
    };

    Game_TmCustomer.prototype.update = function() {
        if (!this.isMoving() && this._path.length > 0) {
            const d = this._path.shift();
            if (d % 2 === 0) this.moveStraight(d);
            else this.moveDiagonally(horizontal(d), vertical(d));
        }
        Game_Character.prototype.update.call(this);
        if (this._turnWhenStopped && this.hasArrived()) {
            this._turnWhenStopped = false;
            this.setDirection(this._face || facingAt(this.x, this.y));
        }
    };

    const crowd = () => {
        const mapId = $gameMap.mapId();
        if (!$gameTemp._tmCrowd || $gameTemp._tmCrowd.mapId !== mapId) {
            // trips: plates Lily still has to carry. linger: patrons kept on
            // screen until their plate has arrived. Both are display only.
            $gameTemp._tmCrowd = { mapId, actors: {}, cooldown: 0,
                lily: null, trips: [], linger: {} };
        }
        return $gameTemp._tmCrowd;
    };
    TM.Shift.lilyActor = () => crowd().lily;

    // Taken if another customer reserved the tile or is still on it
    const isTaken = (actors, key, self) => Object.values(actors).some(
        a => a !== self && (a._claim === key || tileKey(a) === key));

    // The tile this actor already holds, or a free one, or null
    const pickTarget = (actors, targets, self) =>
        (self && targets.find(t => tileKey(t) === self._claim)) ||
        targets.find(t => !playerOn(t) &&
            !isTaken(actors, tileKey(t), self)) || null;

    const sendTo = (actor, target, instant) => {
        actor._claim = tileKey(target);
        actor._face = target.face;
        actor.setGoal(target.x, target.y, instant);
    };

    //-------------------------------------------------------------------------
    // Emotes (MZ balloons). Only some customers are the expressive kind.
    //-------------------------------------------------------------------------
    // 1 !, 2 ?, 3 note, 4 heart, 5 anger, 6 sweat, 8 silence, 9 light bulb
    const BROWSING = [2, 3, 8, 9];
    const AT_COUNTER = [1, 2, 3];
    const REACTIONS = {
        sale: [3, 4], refused: [5, 6], soldout: [5, 6],
        turnaway: [5, 8], impatient: [5, 6]
    };

    const emote = (actor, ids) =>
        $gameTemp.requestBalloon(actor, randomOf(ids));

    const updateEmote = (actor, atCounter) => {
        if (!actor._data.emotive || !actor.hasArrived()) return;
        if (actor._emoteWait <= 0) { // first pause after arriving
            actor._emoteWait = 60 + Math.floor(Math.random() * 180);
        } else if (--actor._emoteWait === 0) {
            emote(actor, atCounter ? AT_COUNTER : BROWSING);
            actor._emoteWait = 300 + Math.floor(Math.random() * 300);
        }
    };

    const updateLeaver = (actors, id, doors) => {
        const actor = actors[id];
        actor._claim = null;
        actor._face = 0;
        if (!actor._exit) {
            actor._exit = nearestDoor(actor, doors);
            const reaction = REACTIONS[actor._data.result];
            if (actor._data.emotive && reaction) emote(actor, reaction);
        }
        actor.setGoal(actor._exit.x, actor._exit.y);
        if (actor.hasArrived()) { // fade out in the doorway
            actor.setOpacity(Math.max(0, actor.opacity() - 20));
            if (actor.opacity() === 0) delete actors[id];
        }
    };

    // The patron keeps one random chair, saved with the queue
    const seatFor = (actors, waiting, customer, self) => {
        const all = chairs();
        let chair = all.find(c => tileKey(c) === customer.seat);
        if (!chair) {
            const used = new Set(waiting.map(c => c.seat));
            const free = all.filter(c => !used.has(tileKey(c)) &&
                !isTaken(actors, tileKey(c), self));
            if (free.length === 0) return null;
            chair = randomOf(free);
            customer.seat = tileKey(chair);
            customer.face = chairFace(chair);
            customer.table = tableNumber(chair);
        }
        return { x: chair.x, y: chair.y, face: chairFace(chair) };
    };

    const EAT_FRAMES = 90; // visual pause before getting up to pay

    const tavernQueue = () => {
        const queue = TM.Shift.queue();
        return queue && queue.station === "tavern" ? queue : null;
    };
    const payers = queue => TM.Queue.waiting(queue)
        .filter(c => c.stage === "paying")
        .sort((x, y) => x.payOrder - y.payOrder);

    // The floor below the bell. The line grows to the right.
    const lineSpot = i => {
        const mark = marker("counter");
        if (!mark || i < 0) return null;
        const base = standTile(mark);
        const pages = mark.event().pages || [];
        const onBell = pages.length > 0 && pages[0].list.length > 1;
        if (onBell && base.x === mark.x && base.y === mark.y) base.y += 1;
        // Nobody lines up where you stand, on a chair or inside a wall
        const usable = x => !playerOn({ x, y: base.y }) &&
            !chairAt(x, base.y) && !isSolid(x, base.y);
        let x = base.x;
        for (let left = i; x < $gameMap.width() - 1; x++) {
            if (usable(x) && left-- === 0) break;
        }
        return { x, y: base.y, face: x === base.x ? 8 : 4 };
    };

    const tavernTarget = (actors, queue, waiting, customer, actor) => {
        const seat = seatFor(actors, waiting, customer, actor);
        const atSeat = !!actor && !!seat && tileKey(actor) === tileKey(seat);
        if (!customer.stage && atSeat && actor.hasArrived()) {
            customer.stage = "seated";
        }
        if (customer.stage !== "paying") return seat;
        if (atSeat) {
            actor._eatTime = (actor._eatTime || 0) + 1;
            if (actor._eatTime < EAT_FRAMES) return seat;
        }
        return lineSpot(payers(queue).indexOf(customer)) || seat;
    };

    const updatePatron = actor => {
        if (actor._data.stage !== "seated" || !actor.hasArrived()) return;
        actor._bang = (actor._bang || 0) - 1;
        if (actor._bang <= 0) {
            $gameTemp.requestBalloon(actor, 1); // "!"
            actor._bang = 100;
        }
    };

    //-------------------------------------------------------------------------
    // Lily on screen (display only)
    //-------------------------------------------------------------------------
    // The event that runs "Cooking station", so Lily can wait beside it
    const stoveEvent = () => $gameMap.events().find(event =>
        (event.event().pages || []).some(page => page.list.some(cmd =>
            cmd.code === 357 && /TM_Shift$/.test(cmd.parameters[0]) &&
            cmd.parameters[1] === "cookStation"))) || null;

    // A free floor tile next to x, y, facing it
    const freeBeside = (x, y, directions) => {
        for (const d of directions) {
            const tx = $gameMap.roundXWithDirection(x, d);
            const ty = $gameMap.roundYWithDirection(y, d);
            if ($gameMap.isValid(tx, ty) && !isSolid(tx, ty) &&
                !isBlocked(tx, ty) && !chairAt(tx, ty)) {
                return { x: tx, y: ty, face: 10 - d };
            }
        }
        return null;
    };

    // A free tile for Lily: not yours and not a customer's
    const freeForLily = tile => !playerOn(tile) &&
        !Object.values(crowd().actors).some(
            a => a._claim === tileKey(tile));

    const lilyRest = () => {
        const mark = marker("lily");
        if (mark) return standTile(mark);
        const stove = stoveEvent();
        if (stove) {
            const tile = freeBeside(stove.x, stove.y, [4, 6, 2, 8]);
            if (tile) return tile;
        }
        const counter = marker("counter");
        if (!counter) return null;
        const at = standTile(counter);
        return freeBeside(at.x, at.y, [8, 4, 6, 2]) || at;
    };

    const atChair = seat => {
        const chair = chairs().find(c => tileKey(c) === seat);
        const tile = chair && besideChair(chair).find(freeForLily);
        return tile ? { x: tile.x, y: tile.y, face: 10 - tile.out } : null;
    };

    // Carrying a plate, else (on her own) at the first patron, else waiting
    const lilyTarget = (data, queue, waiting) => {
        if (queue && sideBySide(queue)) return counterSpots().lily;
        while (data.trips.length > 0) {
            const spot = atChair(data.trips[0].seat);
            if (spot) return spot;
            data.trips.shift();
        }
        if (queue && queue.by === "lily" && queue.station === "tavern") {
            const first = waiting.find(c => c.stage === "seated");
            const spot = first && atChair(first.seat);
            if (spot) return spot;
        }
        return lilyRest();
    };

    // A <tm:lily> event with a picture only marks her spot: hide it, and use
    // its picture as her look
    const hideLilyMarker = () => {
        if (!TM.Lily || !TM.Lily.setLook) return;
        for (const event of markers("lily")) {
            const name = event.characterName();
            if (name) TM.Lily.setLook(name, event.characterIndex());
            event.setTransparent(true);
            event.setThrough(true);
        }
    };

    const newLily = (look, tile) => {
        const actor = new Game_TmCustomer({ sheet: look[0], index: look[1] });
        actor._lookKey = look.join();
        actor.locate(tile.x, tile.y);
        return actor;
    };

    //-------------------------------------------------------------------------
    // Roaming while there is no shift (display only)
    //-------------------------------------------------------------------------
    const roamsHere = () => !TM.Time.shift() && !!TM.Lily &&
        !!TM.Lily.room && TM.Shift.stationHere() === TM.Lily.room();

    // Floor without events, chairs or you
    const openForRoam = (x, y) => $gameMap.isValid(x, y) && !isSolid(x, y) &&
        !chairAt(x, y) && !playerOn({ x, y }) &&
        $gameMap.events().every(e => e.x !== x || e.y !== y);

    // Her painted area (region ID in the map editor). Empty if not painted.
    const areaTiles = () => {
        const tiles = [];
        for (let y = 0; y < $gameMap.height(); y++) {
            for (let x = 0; x < $gameMap.width(); x++) {
                if ($gameMap.regionId(x, y) === ROAM_REGION) {
                    tiles.push({ x, y, face: 0 });
                }
            }
        }
        return tiles;
    };
    const canRoam = (x, y) => openForRoam(x, y) &&
        (areaTiles().length === 0 || $gameMap.regionId(x, y) === ROAM_REGION);

    // Stations whose map for this time has a painted area
    const roamScan = () => ["shop", "tavern"].filter(station => {
        const id = TM.Shift.stationMap(station);
        const map = id > 0 && window["$dataTmRoam" + id];
        if (!map) return false;
        const size = map.width * map.height;
        return map.data.slice(size * 5, size * 6).includes(ROAM_REGION);
    });
    TM.Shift.roamStations = roamScan;

    // Unloaded maps are read once, to know which have a painted area
    const _Scene_Boot_start = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        _Scene_Boot_start.call(this);
        for (const info of $dataMapInfos.filter(Boolean)) {
            if (/^(shop|tavern)(_|$)/i.test(info.name) ||
                [num("shopMapId", 0), num("tavernMapId", 0)]
                    .includes(info.id)) {
                DataManager.loadDataFile("$dataTmRoam" + info.id,
                    "Map%1.json".format(info.id.padZero(3)));
            }
        }
    };

    const roamTiles = (cx, cy, reach) => {
        const area = areaTiles().filter(t => (t.x !== cx || t.y !== cy) &&
            openForRoam(t.x, t.y));
        if (area.length > 0) return area;
        const tiles = [];
        for (let y = cy - reach; y <= cy + reach; y++) {
            for (let x = cx - reach; x <= cx + reach; x++) {
                if ((x !== cx || y !== cy) && canRoam(x, y) &&
                    routeTo(cx, cy, x, y)) { // never inside a wall
                    tiles.push({ x, y, face: 0 });
                }
            }
        }
        // She keeps out of doorways and narrow gaps when there is room
        const roomy = tiles.filter(t =>
            [2, 4, 6, 8].filter(d => canStep(t.x, t.y, d)).length > 2);
        return roomy.length > 0 ? roomy : tiles;
    };

    const roamStart = () => {
        const area = areaTiles().filter(t => openForRoam(t.x, t.y));
        if (area.length > 0) return randomOf(area);
        const mark = marker("lily");
        if (mark && !playerOn(standTile(mark))) return standTile(mark);
        const middle = [Math.floor($gameMap.width() / 2),
            Math.floor($gameMap.height() / 2)];
        const tiles = roamTiles(middle[0], middle[1], 8);
        return tiles.length > 0 ? randomOf(tiles) : null;
    };

    // Pushing this long moves her even if she waits for you. With no room to
    // step aside, she lets you squeeze past.
    const PUSH_FRAMES = 45;

    const roam = (data, look) => {
        if (!data.lily) {
            const start = roamStart();
            if (!start) return;
            data.lily = newLily(look, start);
            sendTo(data.lily, start, true);
            data.lily._roamWait = 60;
        }
        const actor = data.lily;
        // She stays while she has something to say, unless you keep pushing
        const pushed = !!$gameTemp._tmBump;
        $gameTemp._tmBump = false;
        actor._pushed = pushed ? (actor._pushed || 0) + 1
            : Math.max(0, (actor._pushed || 0) - 0.1);
        if (actor._yield > 0) actor._yield -= 1;
        const asks = !!TM.Shift.lilyWaits && TM.Shift.lilyWaits();
        if (pushed && (!asks || actor._pushed > PUSH_FRAMES)) {
            const aside = [2, 4, 6, 8].filter(d => canStep(actor.x, actor.y, d))
                .map(d => ({ x: $gameMap.roundXWithDirection(actor.x, d),
                    y: $gameMap.roundYWithDirection(actor.y, d), face: 0 }))
                .filter(t => canRoam(t.x, t.y));
            if (aside.length > 0) sendTo(actor, randomOf(aside));
            else if (actor._pushed > PUSH_FRAMES) actor._yield = 60;
            actor._roamWait = 180; // and stays out of the way for a while
        } else if (actor.hasArrived() && !$gameMap.isEventRunning() &&
            --actor._roamWait <= 0) {
            actor._roamWait = 90 + Math.floor(Math.random() * 180);
            const tiles = roamTiles(actor.x, actor.y, 4);
            if (tiles.length > 0) sendTo(actor, randomOf(tiles));
        }
        // She waits rather than walk through you
        const d = actor._path[0];
        if (d && !actor.isMoving() && playerOn({
            x: actor.x + (d % 3 === 0 ? 1 : d % 3 === 1 ? -1 : 0),
            y: actor.y + (d >= 7 ? -1 : d <= 3 ? 1 : 0) })) {
            actor._path = [];
            actor._goal = null;
            actor._claim = tileKey(actor);
        }
        actor.update();
    };

    // Balloons: what just happened to her, and now and then her mood
    const lilyFeels = data => {
        const actor = data.lily;
        const news = TM.Lily.mood();
        if (actor._seen === undefined) actor._seen = news.serial;
        if (actor._seen !== news.serial) {
            actor._seen = news.serial;
            if (news.id) emote(actor, [news.id]);
        }
        actor._feel = (actor._feel || 240) - 1;
        if (actor._feel <= 0 && actor.hasArrived()) {
            emote(actor, [TM.Lily.idleEmote()]);
            actor._feel = 360 + Math.floor(Math.random() * 360);
        }
    };

    // After a shift she stays put until the time has changed, then roams
    // from where she stands
    const REST_FRAMES = 90;

    const standAfterShift = (data, look, spot) => {
        if (!data.lily) { // the map for the new time
            data.lily = newLily(look, spot);
            data.lily._claim = tileKey(spot);
            data.lily.setDirection(spot.d);
        }
        const actor = data.lily;
        if (data.trips.length > 0) { // the last plate still has to go out
            const table = atChair(data.trips[0].seat);
            if (table && !playerOn(table)) sendTo(actor, table);
            else if (!table) data.trips.shift();
        }
        actor.update();
        if (actor.hasArrived()) {
            if (data.trips.length > 0 && actor._claim === tileKey(actor)) {
                data.trips.shift();
                emote(actor, [4]);
            }
            Object.assign(spot, { x: actor.x, y: actor.y,
                d: actor.direction() });
        }
        lilyFeels(data);
        $gameTemp._tmBump = false;
        const fading = !!(SceneManager._scene && SceneManager._scene._tmFade);
        const calm = !$gameMessage.isBusy() && !$gameMap.isEventRunning() &&
            !needsSwap() && !$gameTemp._tmSwap && !fading &&
            data.trips.length === 0 &&
            Object.keys(data.actors).length === 0;
        spot.calm = calm ? (spot.calm || 0) + 1 : 0;
        if (spot.calm >= REST_FRAMES) {
            $gameTemp._tmLilySpot = null;
            actor._roamWait = 30;
        }
    };

    const sleepingLily = (data, look, tile) => {
        if (!data.lily) data.lily = newLily(look, tile);
        const actor = data.lily;
        if (!actor._woke || tileKey(actor) !== tileKey(tile)) {
            actor.locate(tile.x, tile.y);
            actor.setDirection(2);
            actor._path = [];
            actor._goal = null;
            actor._claim = tileKey(tile);
            actor._woke = true;
            actor._roamWait = 90;
        }
        actor.update();
    };

    // Up for the day but needed in the other room: out through the door
    const leaveRoom = data => {
        const actor = data.lily;
        const door = nearestDoor(actor, markers("door"));
        actor._claim = null;
        actor._face = 0;
        actor.setGoal(door.x, door.y);
        actor.update();
        if (actor.hasArrived()) data.lily = null;
    };

    const updateLily = (data, queue, waiting) => {
        hideLilyMarker();
        const look = TM.Lily && TM.Lily.look ? TM.Lily.look() : null;
        if (data.lily && look && data.lily._lookKey !== look.join()) {
            data.lily = null;
        }
        const sleep = $gameTemp._tmSleep;
        if (sleep && sleep.stage !== "lie") { // beside you in bed
            $gameTemp._tmLilySpot = null;
            if (look && sleep.hers) sleepingLily(data, look, sleep.hers);
            return;
        }
        const spot = $gameTemp._tmLilySpot;
        if (spot && !TM.Time.shift()) {
            if (look && samePlace(spot.mapId, $gameMap.mapId())) {
                standAfterShift(data, look, spot);
                return;
            }
            $gameTemp._tmLilySpot = null;
        }
        const working = !!queue && (queue.by === "lily" || isJoined(queue));
        const busy = data.trips.length > 0 ||
            Object.keys(data.linger).length > 0;
        const target = look && (working || (busy && data.lily))
            ? lilyTarget(data, queue, waiting) : null;
        if (!target) {
            data.trips = [];
            if (TM.Time.shift()) $gameTemp._tmLilySpot = null;
            if (look && roamsHere()) {
                roam(data, look);
                if (data.lily) lilyFeels(data);
            } else if (data.lily && data.lily._woke && markers("door")[0]) {
                leaveRoom(data);
            } else {
                data.lily = null;
            }
            return;
        }
        const appear = !data.lily;
        let walkIn = false;
        if (appear) {
            const door = marker("door");
            walkIn = !!$gameTemp._tmLilyEnters && !!door;
            data.lily = newLily(look, walkIn ? door : target);
        }
        $gameTemp._tmLilyEnters = false;
        // Never onto your tile: she stays where she is until you move
        if (!playerOn(target)) {
            sendTo(data.lily, target, appear && !walkIn);
        }
        data.lily.update();
        if (data.trips.length > 0 && data.lily.hasArrived()) {
            data.trips.shift(); // the plate is on the table
            emote(data.lily, [4]);
        }
        lilyFeels(data);
        if (working && data.lily.hasArrived()) { // where she is if it ends now
            $gameTemp._tmLilySpot = { mapId: $gameMap.mapId(),
                x: data.lily.x, y: data.lily.y, d: data.lily.direction() };
        }
    };

    const updateCrowd = () => {
        const data = crowd();
        const actors = data.actors;
        const doors = markers("door");
        if (doors.length === 0) {
            updateLily(data, null, []);
            return;
        }
        const queue = viewQueue();
        const waiting = queue ? TM.Queue.waiting(queue) : [];
        const stillHere = new Set(waiting.map(c => c.id));
        for (const id of Object.keys(actors)) {
            if (stillHere.has(id)) continue;
            const stay = data.linger[id];
            if (!stay) {
                updateLeaver(actors, id, doors);
            } else if (!data.trips.some(t => t.id === id) && --stay.left <= 0) {
                delete data.linger[id]; // finished eating
            }
        }

        if (data.cooldown > 0) data.cooldown -= 1;
        const hold = needsSwap();
        const shop = !!queue && queue.station === "shop";
        const spots = shop && sideBySide(queue) ? counterSpots() : null;
        const mine = shop ? myCustomer(queue) : null;
        const hers = spots ? sideCustomer(queue, "lily") : null;
        const shopTargets = customer => {
            if (customer === mine) return markers("counter").map(standTile);
            if (customer === hers) return [spots.hers];
            const tiles = spotsFor(customer.request).map(standTile);
            return spots ? tiles.filter(t =>
                [spots.mine, spots.hers, spots.lily]
                    .every(s => tileKey(s) !== tileKey(t))) : tiles;
        };
        waiting.forEach(customer => {
            let actor = actors[customer.id];
            const target = queue.station === "tavern"
                ? tavernTarget(actors, queue, waiting, customer, actor)
                : pickTarget(actors, shopTargets(customer), actor);
            if (actor) {
                if (target && !playerOn(target)) sendTo(actor, target);
                return;
            }
            // Already inside: the map was reloaded, so put them back
            const back = customer.inside;
            if (!target || playerOn(target) ||
                (!back && (hold || data.cooldown > 0))) return;
            actor = actors[customer.id] = new Game_TmCustomer(customer);
            const free = doors.filter(d => !isTaken(actors, tileKey(d), actor));
            actor._door = randomOf(free.length ? free : doors);
            if (!back) {
                actor.locate(actor._door.x, actor._door.y);
                actor.setOpacity(0);
                customer.inside = true;
                customer.emotive = Math.random() < EMOTE_CHANCE;
                sfx("door");
                data.cooldown = ENTRY_MIN +
                    Math.floor(Math.random() * (ENTRY_MAX - ENTRY_MIN + 1));
            }
            sendTo(actor, target, back);
        });

        for (const [id, actor] of Object.entries(actors)) {
            if (stillHere.has(id) && actor.opacity() < 255) {
                actor.setOpacity(Math.min(255, actor.opacity() + 12));
            }
            actor.update();
            if (stillHere.has(id)) {
                if (queue.station !== "tavern") {
                    updateEmote(actor, [mine, hers]
                        .some(c => !!c && c.id === id));
                } else if (!queue.by && !isJoined(queue)) {
                    updatePatron(actor); // "!" only when you take orders
                }
            }
        }
        updateLily(data, queue, waiting);
        updateCounter(data, queue);
    };

    //=========================================================================
    // Standing room: chairs, customers and Lily block the player like "Same
    // as characters" events. Nothing may ever cut the player off.
    //=========================================================================
    const takenTiles = () => {
        const data = crowd();
        const tiles = new Set(chairs().map(tileKey));
        for (const actor of Object.values(data.actors)) {
            if (actor._claim) tiles.add(actor._claim); // where they stop
        }
        if (data.lily) {
            if (data.lily._claim) tiles.add(data.lily._claim);
            if (data.lily.hasArrived()) tiles.add(tileKey(data.lily));
        }
        return tiles;
    };

    // Things the player must be able to get to, each as a list of the tiles
    // it can be used from
    const goals = () => {
        const list = [];
        const tables = furniture();
        // Reaching across works over a counter, and over a table for patrons
        const from = (x, y, patron) => {
            const tiles = [[x, y]];
            for (const d of [2, 4, 6, 8]) {
                const nx = $gameMap.roundXWithDirection(x, d);
                const ny = $gameMap.roundYWithDirection(y, d);
                tiles.push([nx, ny]);
                if ($gameMap.isCounter && $gameMap.isCounter(nx, ny) ||
                    patron && tables.has(nx + "," + ny)) {
                    tiles.push([2 * nx - x, 2 * ny - y]);
                }
            }
            list.push(tiles.filter(([tx, ty]) =>
                $gameMap.isValid(tx, ty) && !isSolid(tx, ty)));
        };
        const queue = TM.Shift.queue();
        for (const event of $gameMap.events()) {
            const data = event.event();
            // With patrons in line you charge by facing them, not the bell
            if (queue && queue.station === "tavern" &&
                data.note.includes("<tm:counter>")) continue;
            if ((data.pages || []).some(page => page.list.length > 1) ||
                data.note.includes("<tm:door>")) {
                from(event.x, event.y);
            }
        }
        if (!queue || isJoined(queue) && queue.station === "tavern") {
            return list;
        }
        // Side by side: your place behind the counter
        if (sideBySide(queue)) {
            const seller = counterSpots().seller;
            if (openFloor(seller)) list.push([[seller.x, seller.y]]);
        }
        // Customers you have to face
        const actors = crowd().actors;
        const front = TM.Queue.waiting(queue).filter(c =>
            queue.station === "shop" ? c === myCustomer(queue)
                : c.stage === "seated" || c.stage === "ordered" ||
                    (c.stage === "paying" && c === payers(queue)[0]));
        for (const c of front) {
            const actor = actors[c.id];
            if (actor && actor._claim) {
                from(...actor._claim.split(",").map(Number), true);
            }
        }
        return list;
    };

    // The taken tiles that really block. A taken tile on the only way to
    // something is left open.
    const blockedTiles = () => {
        const taken = takenTiles();
        if (taken.size === 0) return taken;
        const width = $gameMap.width();
        const start = $gamePlayer.y * width + $gamePlayer.x;
        const cost = new Map([[start, 0]]); // taken tiles crossed
        const from = new Map();
        const open = [start];
        while (open.length > 0) {
            const here = open.shift();
            const x = here % width;
            const y = Math.floor(here / width);
            for (const d of [2, 4, 6, 8]) {
                if (!canStep(x, y, d)) continue;
                const nx = $gameMap.roundXWithDirection(x, d);
                const ny = $gameMap.roundYWithDirection(y, d);
                if (isBlocked(nx, ny)) continue;
                const next = ny * width + nx;
                const step = taken.has(nx + "," + ny) ? 1 : 0;
                const total = cost.get(here) + step;
                if (cost.has(next) && cost.get(next) <= total) continue;
                cost.set(next, total);
                from.set(next, here);
                if (step) open.push(next);
                else open.unshift(next);
            }
        }
        const blocked = new Set(taken);
        for (const tiles of goals()) {
            const reach = tiles.map(([x, y]) => y * width + x)
                .filter(t => cost.has(t))
                .sort((a, b) => cost.get(a) - cost.get(b))[0];
            if (reach === undefined || cost.get(reach) === 0) continue;
            for (let t = reach; t !== undefined && t !== start;
                t = from.get(t)) {
                blocked.delete(t % width + "," + Math.floor(t / width));
            }
        }
        // Off duty she is always solid, even on the only way: walking into
        // her makes her step aside, so she never shuts you in
        const lily = crowd().lily;
        if (lily && !TM.Time.shift() && !$gameTemp._tmSleep &&
            !(lily._yield > 0) && !playerOn(lily)) {
            blocked.add(tileKey(lily));
        }
        return blocked;
    };

    let room = { key: "", blocked: new Set() };
    TM.Shift.isOccupied = (x, y) => {
        const key = [Graphics.frameCount, $gameMap.mapId(),
            $gamePlayer.x, $gamePlayer.y].join();
        if (room.key !== key) room = { key, blocked: blockedTiles() };
        return room.blocked.has(x + "," + y);
    };

    const _isCollidedForRoom =
        Game_Player.prototype.isCollidedWithCharacters;
    Game_Player.prototype.isCollidedWithCharacters = function(x, y) {
        return _isCollidedForRoom.call(this, x, y) ||
            TM.Shift.isOccupied(x, y);
    };

    // Walking into Lily asks her to move
    const _moveStraightForRoom = Game_Player.prototype.moveStraight;
    Game_Player.prototype.moveStraight = function(d) {
        _moveStraightForRoom.call(this, d);
        if (this.isMovementSucceeded()) return;
        const lily = crowd().lily;
        if (lily && !TM.Time.shift() &&
            lily.x === $gameMap.roundXWithDirection(this.x, d) &&
            lily.y === $gameMap.roundYWithDirection(this.y, d)) {
            $gameTemp._tmBump = true;
        }
    };

    //=========================================================================
    // Moving on: next wave, then cross-fade to the map for the new time
    //=========================================================================
    const FADE_FRAMES = 45;

    const updateClock = () => {
        const queue = TM.Shift.queue();
        if ($gameTemp._tmSwapView) return; // nothing moves on while you look
        // Safety: a finished queue must never leave the shift open
        if (queue && TM.Queue.isDone(queue) && !$gameMessage.isBusy() &&
            !$gameMap.isEventRunning()) {
            sayShiftOver(closeIfDone());
            return;
        }
        const waveOver = !!queue &&
            samePlace(queue.mapId, $gameMap.mapId()) &&
            TM.Queue.waveDone(queue) && !TM.Queue.isDone(queue);
        if (!waveOver && !needsSwap()) return;
        if (Object.keys(crowd().actors).length > 0 ||
            $gameMessage.isBusy() || $gameMap.isEventRunning() ||
            $gamePlayer.isMoving() || $gamePlayer.isTransferring()) {
            return;
        }
        if (waveOver) {
            nextWave(queue);
        } else {
            $gameTemp._tmSwap = { bitmap: null };
            $gamePlayer.reserveTransfer($gameMap.mapId(),
                $gamePlayer.x, $gamePlayer.y, $gamePlayer.direction(), 2);
        }
    };

    // Picture of the old map, laid over the new one and faded away
    const _Scene_Map_stop = Scene_Map.prototype.stop;
    Scene_Map.prototype.stop = function() {
        if ($gameTemp._tmSwap && SceneManager.isNextScene(Scene_Map)) {
            $gameTemp._tmSwap.bitmap = Bitmap.snap(this);
        }
        _Scene_Map_stop.call(this);
    };

    const _Scene_Map_create = Scene_Map.prototype.create;
    Scene_Map.prototype.create = function() {
        _Scene_Map_create.call(this);
        const swap = $gameTemp._tmSwap;
        if (swap && swap.bitmap) { // covers the screen while loading
            this._tmFade = new Sprite(swap.bitmap);
            this.addChild(this._tmFade);
        }
    };

    const _createSpriteset = Scene_Map.prototype.createSpriteset;
    Scene_Map.prototype.createSpriteset = function() {
        _createSpriteset.call(this);
        if (this._tmFade) { // above the new map, below the windows
            this.removeChild(this._tmFade);
            this.addChild(this._tmFade);
        }
    };

    const _onTransferEnd = Scene_Map.prototype.onTransferEnd;
    Scene_Map.prototype.onTransferEnd = function() {
        _onTransferEnd.call(this);
        if ($gameTemp._tmSwap) {
            this._mapNameWindow._showCount = 0; // no map name pop-up
            $gameTemp._tmSwap = null;
        }
    };

    const _Scene_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _Scene_Map_update.call(this);
        if (this._tmFade) {
            this._tmFade.opacity -= 255 / FADE_FRAMES;
            if (this._tmFade.opacity <= 0) {
                this.removeChild(this._tmFade);
                this._tmFade = null;
            }
        }
    };

    const _Game_Map_update = Game_Map.prototype.update;
    Game_Map.prototype.update = function(sceneActive) {
        _Game_Map_update.call(this, sceneActive);
        updateClock();
        updateCrowd();
    };

    const _Spriteset_Map_update = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function() {
        this.updateTmCustomers();
        _Spriteset_Map_update.call(this);
    };

    Spriteset_Map.prototype.updateTmCustomers = function() {
        this._tmSprites = this._tmSprites || new Map();
        const actors = new Set(Object.values(crowd().actors));
        if (crowd().lily) actors.add(crowd().lily);
        for (const actor of actors) {
            if (!this._tmSprites.has(actor)) {
                const sprite = new Sprite_Character(actor);
                this._tmSprites.set(actor, sprite);
                this._characterSprites.push(sprite);
                this._tilemap.addChild(sprite);
            }
        }
        for (const [actor, sprite] of this._tmSprites) {
            if (!actors.has(actor)) {
                this._tilemap.removeChild(sprite);
                this._characterSprites.remove(sprite);
                this._tmSprites.delete(actor);
            }
        }
    };

    //=========================================================================
    // Dialogs. A step function shows one message at a time.
    //=========================================================================
    const say = (...lines) => $gameMessage.add(lines.join("\n"));

    const ask = (lines, labels, values, onPick) => {
        say(...lines);
        $gameMessage.setChoices(labels, 0, labels.length - 1);
        $gameMessage.setChoiceCallback(n => onPick(values[n]));
    };

    const openDialog = (interpreter, step) => {
        if ($gameMessage.isBusy()) return;
        interpreter._tmDialog = step;
        interpreter.setWaitMode("tmShiftDialog");
    };

    const _updateWaitMode = Game_Interpreter.prototype.updateWaitMode;
    Game_Interpreter.prototype.updateWaitMode = function() {
        if (this._waitMode === "tmShiftDialog") {
            if ($gameMessage.isBusy()) return true;
            if (this._tmDialog && this._tmDialog()) return true;
            this._tmDialog = null;
            this._waitMode = "";
            return $gameMessage.isBusy();
        }
        return _updateWaitMode.call(this);
    };

    //-------------------------------------------------------------------------
    // Bell: start, length, forecast, confirm
    //-------------------------------------------------------------------------
    const bellDialog = (station = "shop") => {
        const tavern = station === "tavern";
        const pick = {};
        let done = false;
        const choose = key => value => {
            if (value === undefined) done = true;
            else pick[key] = value;
        };
        const slotsFrom = i => TM.Time.canStartShift(station, i, 1);
        return () => {
            if (done) return false;
            if (TM.Time.shift()) {
                say(lilyIsHere() ? "Lily is working here."
                    : "A shift is already running.");
                return (done = true);
            }
            if (!marker("door") || !marker("counter")) {
                say(TM.Time.stationName(station) +
                    " map needs <tm:door> and <tm:counter> events.");
                return (done = true);
            }
            // The largest wave is the whole of a 1-slot shift
            if (tavern && chairs().length < COUNTS[1]) {
                say("Tavern map needs at least " + COUNTS[1] +
                    " <tm:chair> events.");
                return (done = true);
            }
            const missing = tavern ? [] : [...new Set(Object.values(TYPES)
                .flatMap(type => type.items))]
                .filter(id => spotsFor(id).length === 0);
            if (missing.length > 0) {
                say("Shop map is missing spots:", missing.join(", "));
                return (done = true);
            }
            if (pick.start === undefined) {
                const list = [1, 2, 3, 4, 5].filter(slotsFrom);
                if (list.length === 0) {
                    say("The " + station + " cannot open now.");
                    return (done = true);
                }
                ask(["Open the " + station + " from when?"],
                    list.map(i => TM.Time.slotName(i)).concat("Cancel"),
                    list, choose("start"));
            } else if (pick.length === undefined) {
                const list = [1, 2, 3].filter(n =>
                    TM.Time.canStartShift(station, pick.start, n));
                ask(["How long?"],
                    list.map(n => n === 1 ? "1 slot" : n + " slots")
                        .concat("Cancel"),
                    list, choose("length"));
            } else if (pick.ok === undefined) {
                const customers =
                    TM.Shift.forecast(pick.start, pick.length, station);
                const wave = TM.Skills ? TM.Skills.secondWaveSize() : 0;
                if (skill("player", "showWants")) sayWants(customers, station);
                const summary = Object.keys(TYPES).map(type =>
                    TYPES[type].name + " " +
                    customers.filter(c => c.type === type).length);
                const together = TM.Lily ? ["Open with Lily"] : [];
                const labels = ["Open the " + station].concat(together);
                const values = together.length ? [true, "together"] : [true];
                if (wave > 0) {
                    labels.push("Second wave: " + (pick.extra ? "yes" : "no"));
                    values.push("extra");
                }
                ask(["Forecast: " +
                    (customers.length + (pick.extra ? wave : 0)) +
                    (tavern ? " patrons" : " customers"),
                    summary.slice(0, 2).join(", "),
                    summary.slice(2).join(", "),
                    TM.Shift.forecastNote ? TM.Shift.forecastNote(station)
                        : ""].filter(Boolean),
                    labels.concat("Cancel"), values, choose("ok"));
            } else if (pick.ok === "extra") { // switch it, then ask again
                pick.extra = !pick.extra;
                pick.ok = undefined;
            } else {
                if (TM.Shift.start(pick.start, pick.length, station,
                        pick.extra ? TM.Skills.secondWaveSize() : 0) &&
                    pick.ok === "together") TM.Shift.callLily();
                return false;
            }
            return true;
        };
    };

    // Early Bird: what the forecast customers want, on its own pages
    const sayWants = (customers, station) => {
        const count = {};
        for (const c of customers) {
            const ids = station === "tavern"
                ? [c.order.food, c.order.drink] : [c.request];
            for (const id of ids) {
                if (id) count[id] = (count[id] || 0) + 1;
            }
        }
        const parts = Object.keys(count).map(
            id => itemName(id) + " x" + count[id]);
        for (let i = 0; i < parts.length; i += 6) {
            say("They want:", parts.slice(i, i + 3).join(", "),
                parts.slice(i + 3, i + 6).join(", "));
            $gameMessage.newPage();
        }
    };

    //-------------------------------------------------------------------------
    // Summary, and Lily's turn at a joined shop
    //-------------------------------------------------------------------------
    const sayShiftOver = done => {
        if (!done) return;
        const lines = [];
        if (done.station === "shop") {
            lines.push("Shift over. " + done.served + " customers.",
                "Sales " + done.sales + ", left without buying " +
                done.walkouts + ".",
                "Sales gold " + done.gold + ", tips " + done.tips +
                ", total " + (done.gold + done.tips) + ".");
        } else {
            const rating = done.reputation || 0;
            lines.push("Shift over. " + done.served + " patrons.",
                "Paid " + done.sales + ", left without paying " +
                done.walkouts + ".",
                "Sales " + done.gold + "G, tips " + done.tips + "G.",
                "Reputation " + (rating < 0 ? "" : "+") + rating +
                " (now " + TM.Stock.reputation("tavern") + ").");
        }
        say(...lines);
        sfx("bell");
        const hers = TM.Lily && TM.Lily.summaryLines
            ? TM.Lily.summaryLines() : [];
        if (hers.length > 0) {
            $gameMessage.newPage();
            say(...hers);
        }
    };

    // She takes the next customer in line, so you serve every other one
    const lilyTurn = queue => {
        const customer = TM.Queue.current(queue);
        if (!customer) return [];
        const outcome = TM.Shift.autoOutcome(
            queue, customer, lilyChoice(queue.station));
        outcome.by = "lily";
        const name = TYPES[customer.type].name.toLowerCase();
        const gaveUp = TM.Queue.resolve(queue, outcome);
        lilyWorked(outcome, queue.station);
        const line = outcome.result === "sale"
            ? "Lily sells the " + name + " " + itemName(customer.request) +
                " for " + (outcome.gold + outcome.tip) + "G."
            : "Lily: the " + name + " leaves without buying.";
        return gaveUp.length > 0
            ? [line, gaveUp.length + " gave up waiting and left."] : [line];
    };

    //-------------------------------------------------------------------------
    // Counter: serve the current shop customer
    //-------------------------------------------------------------------------
    const purse = (customer, price) => {
        const ratio = customer.budget / price;
        const p = TM.Stock.pricing(); // "heavy" can pay the overcharge
        return ratio < p.haggleWin ? "light"
            : ratio < p.overcharge ? "modest" : "heavy";
    };

    // Good Eye: the exact budget
    const budgetText = budget =>
        skill("player", "showBudget") ? " (" + budget + "G)" : "";

    // Appraiser: how often each price sells and what it brings on average
    const priceHints = (budget, price, station) => {
        if (tiredNow()) return ["You are tired: fair price only."];
        if (!skill("player", "showOdds")) return [];
        const odds = TM.Skills.odds(budget, price, station);
        const line = (label, o) => label + " sells " + o.chance +
            "%, about " + o.average + "G";
        return [line("Haggle", odds.haggle), line("Overcharge", odds.over)];
    };

    const serveDialog = () => {
        let stage = "offer";
        let choice = null;
        let summary = null;

        const report = (lines, gaveUp) => {
            if (gaveUp.length > 0) {
                lines.push(gaveUp.length + " gave up waiting and left.");
            }
            const active = TM.Shift.queue();
            if (isJoined(active) && !sideBySide(active)) {
                lines.push(...lilyTurn(active));
            }
            say(...lines);
            summary = closeIfDone();
            stage = summary ? "summary" : "end";
        };

        return () => {
            if (stage === "end") return false;
            if (stage === "summary") {
                sayShiftOver(summary);
                stage = "end";
                return true;
            }

            const active = TM.Shift.queue();
            const queue = active && active.station === "shop" ? active : null;
            const customer = queue && myCustomer(queue);
            if (!customer) {
                say(queue ? TM.Queue.current(queue)
                    ? "That one is Lily's. Yours is not here yet."
                    : "The next customers are not here yet."
                    : lilyIsHere() ? "Lily is serving here."
                        : "No one is waiting.");
                stage = "end";
                return true;
            }
            const actor = crowd().actors[customer.id];
            const counter = marker("counter");
            if (!actor || !counter || actor._claim !== tileKey(standTile(counter)) ||
                !actor.hasArrived()) {
                say(counter && playerOn(standTile(counter))
                    ? "Step aside so they can reach the counter."
                    : "They are on their way.");
                stage = "end";
                return true;
            }
            if (stage === "offer") chooseItem(customer);
            const name = TYPES[customer.type].name;
            const wants = itemName(customer.request);
            const price = TM.Stock.price(customer.request);

            if (!TM.Stock.has(customer.request)) {
                report([name + " wanted " + wants + ".",
                    "You are sold out. They leave."],
                    TM.Queue.resolve(queue,
                        { result: "soldout", gold: 0, tip: 0 }, customer));
                return true;
            }

            if (stage === "offer") {
                const at = factor => Math.round(price * factor) + "G";
                const tired = tiredNow();
                const upsell = tired ? [] : [
                    "Haggle " + at(TM.Stock.pricing().haggleWin) + " or " +
                        at(TM.Stock.pricing().haggleLose),
                    "Overcharge " + at(TM.Stock.pricing().overcharge)];
                stage = "settle";
                ask([name + " wants " + wants + " (" + price + "G)",
                    "Purse: " + purse(customer, price) +
                    budgetText(customer.budget) +
                    "   Patience: " + customer.patience]
                    .concat(priceHints(customer.budget, price, "shop")),
                    ["Fair " + at(1)].concat(upsell, "Turn away", "Not yet"),
                    (tired ? ["fair"] : ["fair", "haggle", "overcharge"])
                        .concat("turnaway"),
                    value => {
                        choice = value;
                        if (!value) stage = "end";
                    });
                return true;
            }

            // stage "settle": dice are rolled here, once
            const multiplier = TM.Time.tipMultiplier("shop", customer.slot);
            const outcome = TM.Queue.quote(customer, choice, price, multiplier,
                quoteMods("player", { station: "shop" }));
            if (outcome.result === "sale") TM.Stock.take(customer.request);
            const gaveUp = TM.Queue.resolve(queue, outcome, customer);
            const text = {
                sale: "Sold " + wants + " for " + outcome.gold + "G." +
                    (outcome.tip ? " Tip " + outcome.tip + "G." : "") +
                    extraText(outcome),
                refused: name + " refuses that price and leaves.",
                turnaway: "You turn the " + name.toLowerCase() + " away."
            }[outcome.result];
            report([text], gaveUp);
            return true;
        };
    };

    //=========================================================================
    // TAVERN: orders, tray, serving and payment. All data is in the queue.
    //=========================================================================
    const PARTS = ["food", "drink"];

    // Runs fn once the message window is free (a choice clears the window)
    const later = fn => { $gameTemp._tmLater = fn; };

    const talk = (lines, labels, values, onPick) =>
        ask(lines, labels.concat("Not yet"), values, value => {
            if (value !== undefined) later(() => onPick(value));
        });

    const orderText = c => PARTS.filter(k => c.order[k])
        .map(k => itemName(c.order[k])).join(" and ");

    const obtainable = (queue, c, part) =>
        places(part).some(place => queue.tray[place] === c.order[part]) ||
        TM.Stock.has(c.order[part]);

    const startPaying = (queue, c) => {
        c.stage = "paying";
        c.payOrder = ++queue.payCount;
    };

    // Nobody left to serve: everyone still eating gets up to pay
    const release = queue => {
        const waiting = TM.Queue.waiting(queue);
        if (waiting.every(c =>
                c.stage === "eating" || c.stage === "paying")) {
            waiting.filter(c => c.stage === "eating")
                .forEach(c => startPaying(queue, c));
        }
    };

    // Shows the result, and the summary if that was the last patron
    const report = (queue, lines) => {
        release(queue);
        say(...lines);
        const done = closeIfDone();
        if (!done) return;
        $gameMessage.newPage();
        sayShiftOver(done);
    };

    const leave = (queue, c, result) =>
        finishCustomer(queue, c, { result, gold: 0, tip: 0 });

    const takeOrder = (queue, c, actor) => {
        chooseOrder(queue, c);
        const name = TYPES[c.type].name;
        if (!PARTS.some(k => c.order[k] && obtainable(queue, c, k))) {
            leave(queue, c, "soldout");
            report(queue, [name + " wanted " + orderText(c) + ".",
                "You are sold out. They leave without paying."]);
            return;
        }
        talk([name + " (table " + c.table + "):",
            "\"" + orderText(c) + ", please.\""],
            ["Take order", "Turn away"], ["take", "away"], value => {
                if (value === "take") {
                    c.stage = "ordered";
                    sfx("order");
                    emote(actor, [3]);
                } else {
                    leave(queue, c, "turnaway");
                    report(queue, ["You turn the " +
                        name.toLowerCase() + " away."]);
                }
            });
    };

    // Food delivered: others wait a little longer, earlier eaters get up
    const finishServing = (queue, c) => {
        let gaveUp = 0;
        const calm = spared(queue, "player");
        for (const other of TM.Queue.waiting(queue)) {
            if (other === c) continue;
            if (other.stage === "eating") startPaying(queue, other);
            if (!calm &&
                (other.stage === "seated" || other.stage === "ordered")) {
                other.patience -= 1;
                if (other.patience <= 0) {
                    leave(queue, other, "impatient");
                    gaveUp += 1;
                }
            }
        }
        c.stage = "eating";
        return gaveUp;
    };

    const deliver = (queue, c, actor) => {
        const name = TYPES[c.type].name;
        const missing = () => PARTS.filter(k => c.order[k] && !c.got[k]);
        const given = [];
        for (const k of missing()) {
            const place = places(k).find(p => queue.tray[p] === c.order[k]);
            if (!place) continue;
            c.got[k] = queue.tray[place];
            queue.tray[place] = null;
            given.push(k);
        }
        const left = missing();
        if (left.some(k => obtainable(queue, c, k))) {
            const wanted = left.map(k => itemName(c.order[k])).join(" and ");
            if (given.length === 0) emote(actor, [2]); // "?"
            say(name + " is still waiting for " + wanted + ".");
            return;
        }
        if (Object.keys(c.got).length === 0) {
            leave(queue, c, "soldout");
            report(queue, [name + " leaves. You are sold out."]);
            return;
        }
        emote(actor, [4]);
        sfx("serve");
        const gaveUp = finishServing(queue, c);
        const lines = [name + " starts eating."];
        if (gaveUp > 0) lines.push(gaveUp + " gave up waiting and left.");
        report(queue, lines);
    };

    //-------------------------------------------------------------------------
    // Joined tavern: Lily takes orders and payment, you cook from her line
    //-------------------------------------------------------------------------
    const notice = text => {
        if (TM.SplitScreen && TM.SplitScreen.notice) {
            TM.SplitScreen.notice(text);
        }
    };
    const lineTickets = queue => (queue.line || [])
        .map(id => queue.customers.find(c => c.id === id))
        .filter(c => c && !c.result && c.stage === "ordered");
    const missingParts = c => PARTS.filter(k => c.order[k] && !c.got[k]);
    const nextStep = c => {
        const part = missingParts(c).find(k => TM.Stock.has(c.order[k]));
        return part === "food"
            ? "cook the " + itemName(c.order.food) + " at the stove"
            : "pour the " + itemName(c.order.drink) + " at the barrel";
    };

    const lilyCharge = (queue, c) => {
        const ids = Object.values(c.got);
        const price = totalPrice(ids);
        const budget = Math.round(price * c.budgetRate);
        const outcome = billOutcome(price, budget,
            sensible(lilyChoice("tavern"), price, budget),
            TM.Time.tipMultiplier("tavern", c.slot),
            quoteMods("lily", { station: "tavern", bell: true }));
        outcome.by = "lily";
        const data = crowd();
        if (data.actors[c.id] && data.trips.some(t => t.id === c.id)) {
            data.linger[c.id] = { left: EAT_FRAMES, seat: c.seat,
                face: c.face, got: Object.assign({}, c.got) };
        }
        finishCustomer(queue, c, outcome);
        lilyWorked(outcome, "tavern");
        sfx("coin");
        notice("Table " + c.table + " paid " +
            (outcome.gold + outcome.tip) + "G.");
    };

    // Lily carries the order out. Same rules as serving it yourself.
    const serveTicket = (queue, c) => {
        if (c.seat) crowd().trips.push({ id: c.id, seat: c.seat });
        sfx("serve");
        const calm = spared(queue, "lily");
        for (const other of TM.Queue.waiting(queue)) {
            if (other === c) continue;
            if (other.stage === "eating") {
                lilyCharge(queue, other);
            } else if (!calm && (other.stage === "seated" ||
                other.stage === "ordered")) {
                other.patience -= 1;
                if (other.patience <= 0) leave(queue, other, "impatient");
            }
        }
        c.stage = "eating";
        const waiting = TM.Queue.waiting(queue);
        if (waiting.every(o => o.stage === "eating")) {
            waiting.forEach(o => lilyCharge(queue, o));
        }
    };

    // Serves what is ready and drops what is sold out, so the line never
    // stalls. Only the first ticket can change.
    const settleLine = queue => {
        let c;
        while ((c = lineTickets(queue)[0])) {
            if (missingParts(c).some(k => TM.Stock.has(c.order[k]))) return;
            if (Object.keys(c.got).length > 0) {
                serveTicket(queue, c);
            } else {
                leave(queue, c, "soldout");
                notice("Table " + c.table + " left: sold out.");
                if (crowd().lily) emote(crowd().lily, [6]);
            }
        }
    };

    // Nobody left to serve: everyone who has eaten pays her
    const collectIfDone = queue => {
        const waiting = TM.Queue.waiting(queue);
        if (waiting.every(c =>
                c.stage === "eating" || c.stage === "paying")) {
            waiting.forEach(c => lilyCharge(queue, c));
        }
    };

    // Lily closes her station and comes to help at yours
    TM.Shift.callLily = () => {
        const queue = TM.Shift.queue();
        if (!queue || isJoined(queue) || TM.Queue.isDone(queue) ||
            !TM.Time.joinShift()) return false;
        const hers = lilyQueue();
        if (hers) {
            for (const c of hers.customers) {
                if (!c.result) c.result = "closed";
            }
        }
        queue.helper = "lily";
        $gameTemp._tmLilyEnters = true; // she walks in through the door
        if (queue.station === "tavern") {
            // She takes over: your tray goes back, orders join her line
            emptyTray(queue);
            queue.tray = { food: null, drink: null };
            queue.free = {};
            queue.line = TM.Queue.waiting(queue)
                .filter(c => c.stage === "ordered").map(c => c.id);
            payers(queue).forEach(c => lilyCharge(queue, c));
        }
        return true;
    };

    const endKitchenShift = () => {
        const done = closeIfDone();
        if (!done) return;
        if ($gameMessage.isBusy()) $gameMessage.newPage();
        sayShiftOver(done);
    };

    // Lily takes the order of everyone who has sat down
    const updateKitchen = () => {
        const queue = tavernQueue();
        if (!isJoined(queue) || !onThisMap(queue) ||
            $gameMessage.isBusy()) return;
        for (const c of TM.Queue.waiting(queue)) {
            if (c.stage !== "seated") continue;
            chooseOrder(queue, c);
            c.stage = "ordered";
            queue.line.push(c.id);
            sfx("order");
            if (crowd().lily) emote(crowd().lily, [1]);
        }
        settleLine(queue);
        collectIfDone(queue);
        endKitchenShift();
    };

    const afterCooking = queue => {
        settleLine(queue);
        collectIfDone(queue);
        endKitchenShift();
    };

    // You pick from the stove or barrel menu for the first order in the line.
    // The right one goes to Lily. A wrong one is wasted.
    const pickForLily = (queue, part, id, ticketId) => {
        settleLine(queue);
        const c = lineTickets(queue)[0];
        if (!c || c.id !== ticketId || c.got[part]) return; // line moved on
        if (!TM.Stock.has(id)) {
            say("There is no " + itemName(id) + " left.");
            return;
        }
        const used = useStock(id, "player");
        if (id === c.order[part]) {
            c.got[part] = id;
            sfxItem(id);
            notice(itemName(id) + " goes to Lily.");
            if (crowd().lily) emote(crowd().lily, [3]);
        } else {
            SoundManager.playBuzzer();
            if (crowd().lily) emote(crowd().lily, [2]);
            const saved = skill("player", "noWaste") > 0;
            if (saved && used !== "free") TM.Stock.give(id);
            const fate = saved ? " goes back to stock." : " is wasted.";
            notice(itemName(id) + (saved ? " put back." : " wasted."));
            say("That is not the order. The " + itemName(id) + fate);
        }
        afterCooking(queue);
    };

    const cookForLily = (queue, part, category, title) => {
        settleLine(queue);
        const c = lineTickets(queue)[0];
        const wanted = c && !c.got[part] && c.order[part];
        if (!wanted || !TM.Stock.has(wanted)) {
            SoundManager.playBuzzer();
            const thing = part === "food" ? "dish" : "drink";
            notice(!c ? "Lily has no orders for you yet."
                : !c.order[part] ? "Table " + c.table + " ordered no " +
                    thing + "."
                    : c.got[part] ? "Lily already has the " + thing +
                        " for table " + c.table + "."
                        : "No " + itemName(wanted) + " left.");
            afterCooking(queue);
            return;
        }
        const ids = cookMenu(category, queue.slot);
        if (!ids.includes(wanted)) ids.push(wanted);
        talk(["Table " + c.table + ". " + title], ids.map(id =>
            itemName(id) + " (" + TM.Stock.count(id) + ")"), ids.slice(),
        id => {
            const now = tavernQueue();
            if (isJoined(now)) pickForLily(now, part, id, c.id);
        });
    };

    // The player pressed OK (or tapped) toward tile x, y
    const talkToPatron = (x, y) => {
        const queue = tavernQueue();
        if (!queue || isJoined(queue) || $gameMessage.isBusy() ||
            $gameMap.isEventRunning() ||
            !samePlace(queue.mapId, $gameMap.mapId())) {
            return false;
        }
        for (const c of TM.Queue.waiting(queue)) {
            const actor = crowd().actors[c.id];
            if (!actor || actor.x !== x || actor.y !== y ||
                !actor.hasArrived()) continue;
            if (c.stage === "seated") takeOrder(queue, c, actor);
            else if (c.stage === "ordered") deliver(queue, c, actor);
            else if (c.stage === "eating") {
                say(TYPES[c.type].name + " is still eating.");
            } else if (c.stage === "paying") {
                if (payers(queue)[0] === c) charge();
                else say("They are waiting in line.");
            } else continue;
            return true;
        }
        return false;
    };

    // Facing the customer at the shop counter serves them
    const talkToShopper = (x, y) => {
        const queue = TM.Shift.queue();
        if (!queue || queue.station !== "shop" || $gameMessage.isBusy() ||
            $gameMap.isEventRunning() || $gameTemp._tmDialog ||
            !onThisMap(queue)) return false;
        const c = myCustomer(queue);
        const actor = c && crowd().actors[c.id];
        const counter = marker("counter");
        if (!actor || actor.x !== x || actor.y !== y || !actor.hasArrived() ||
            !counter || actor._claim !== tileKey(standTile(counter))) {
            return false;
        }
        $gameTemp._tmDialog = serveDialog();
        return true;
    };

    const talkTo = (x, y) => talkToShopper(x, y) || talkToPatron(x, y);

    // Across a table or counter: the tile beyond the one in front
    const talkAcross = (x, y) => {
        const counter = $gameMap.isCounter && $gameMap.isCounter(x, y);
        if (!counter && !furniture().has(x + "," + y)) return false;
        return talkTo(2 * x - $gamePlayer.x, 2 * y - $gamePlayer.y);
    };

    const _triggerButtonAction = Game_Player.prototype.triggerButtonAction;
    Game_Player.prototype.triggerButtonAction = function() {
        if (Input.isTriggered("ok")) {
            const d = this.direction();
            const x = $gameMap.roundXWithDirection(this.x, d);
            const y = $gameMap.roundYWithDirection(this.y, d);
            if (talkTo(x, y) || talkAcross(x, y)) return true;
        }
        return _triggerButtonAction.call(this);
    };

    // Tapping: MZ calls D1 on your tile, D2 one ahead, D3 two ahead
    const tapped = found => {
        if (found) $gameTemp.clearDestination();
        return found;
    };

    const _triggerTouchActionD1 = Game_Player.prototype.triggerTouchActionD1;
    Game_Player.prototype.triggerTouchActionD1 = function(x1, y1) {
        return tapped(talkTo(x1, y1)) ||
            _triggerTouchActionD1.call(this, x1, y1);
    };

    const _triggerTouchActionD2 = Game_Player.prototype.triggerTouchActionD2;
    Game_Player.prototype.triggerTouchActionD2 = function(x2, y2) {
        return tapped(talkTo(x2, y2)) ||
            _triggerTouchActionD2.call(this, x2, y2);
    };

    const _triggerTouchActionD3 = Game_Player.prototype.triggerTouchActionD3;
    Game_Player.prototype.triggerTouchActionD3 = function(x2, y2) {
        return tapped(talkAcross(x2, y2)) ||
            _triggerTouchActionD3.call(this, x2, y2);
    };

    const _updateForLater = Game_Map.prototype.update;
    Game_Map.prototype.update = function(sceneActive) {
        _updateForLater.call(this, sceneActive);
        const fn = $gameTemp._tmLater;
        if (fn && !$gameMessage.isBusy()) {
            $gameTemp._tmLater = null;
            fn();
        }
        // The counter dialog started by facing a customer
        const dialog = $gameTemp._tmDialog;
        if (dialog && !$gameMessage.isBusy() && !dialog()) {
            $gameTemp._tmDialog = null;
        }
        updateKitchen();
    };

    // Bell: the front of the line pays
    const charge = () => {
        const queue = tavernQueue();
        if (isJoined(queue)) {
            say("Lily is taking the payments.");
            return;
        }
        const c = payers(queue)[0];
        if (!c) {
            say("Nobody is ready to pay yet.");
            return;
        }
        const actor = crowd().actors[c.id];
        if (!actor || !actor.hasArrived() || tileKey(actor) === c.seat) {
            say("They are on their way.");
            return;
        }
        const ids = Object.values(c.got);
        const price = ids.reduce((sum, id) => sum + TM.Stock.price(id), 0);
        const p = TM.Stock.pricing();
        const at = factor => Math.round(price * factor) + "G";
        const budget = Math.round(price * c.budgetRate);
        const upsell = tiredNow() ? [] : [
            "Haggle " + at(p.haggleWin) + " or " + at(p.haggleLose),
            "Overcharge " + at(p.overcharge)];
        talk([TYPES[c.type].name + ": " + ids.map(itemName).join(" and "),
            "Bill " + price + "G   Purse: " + purse({ budget }, price) +
            budgetText(budget)]
            .concat(priceHints(budget, price, "tavern")),
            ["Fair " + at(1)].concat(upsell),
            upsell.length ? ["fair", "haggle", "overcharge"] : ["fair"],
            choice => {
                let outcome = TM.Queue.quote({ budget }, choice, price,
                    TM.Time.tipMultiplier("tavern", c.slot),
                    quoteMods("player", { station: "tavern", bell: true }));
                const refused = outcome.result !== "sale";
                if (refused) { // they have eaten: fair price, no tip
                    outcome = { result: "sale", gold: price, tip: 0,
                        sour: true };
                }
                finishCustomer(queue, c, outcome);
                report(queue, [(refused ? "They grumble and pay only "
                    : "They pay ") + outcome.gold + "G." +
                    (outcome.tip ? " Tip " + outcome.tip + "G." : "")]);
            });
    };

    // Stove and barrel: one dish and one drink fit on the tray
    const station = (part, category, title) => {
        const queue = tavernQueue();
        if (!queue) {
            say(lilyIsHere() ? "Lily is working here."
                : "There is nothing to prepare right now.");
            return;
        }
        if (isJoined(queue)) {
            cookForLily(queue, part, category, title);
            return;
        }
        const own = skill("player", "secondTray") ? places(part) : [part];
        const ids = cookMenu(category, queue.slot);
        const labels = ids.map(id =>
            itemName(id) + " (" + TM.Stock.count(id) + ")");
        const values = ids.slice();
        for (const place of own.filter(p => queue.tray[p])) {
            labels.push("Put back " + itemName(queue.tray[place]));
            values.push("back:" + place);
        }
        talk([title], labels, values, value => {
            const back = value.startsWith("back:") ? value.slice(5) : null;
            if (!back && !TM.Stock.has(value)) {
                say("There is no " + itemName(value) + " left.");
                return;
            }
            // An empty place first, else the first one is swapped
            const place = back || own.find(p => !queue.tray[p]) || own[0];
            giveBack(queue, place);
            queue.tray[place] = null;
            if (!back) {
                queue.free = queue.free || {};
                queue.free[place] = useStock(value, "player") === "free";
                queue.tray[place] = value;
                sfxItem(value);
            }
        });
    };

    const chestDialog = interpreter => {
        let stage = "ask";
        let pick = null;
        return () => {
            if (stage === "ask") {
                stage = "open";
                ask(["Cash box"],
                    ["Earnings", "Restock kitchen", "Restock cellar", "Close"],
                    ["earnings", "kitchen", "cellar"],
                    value => { pick = value; });
                return true;
            }
            if (stage === "open" && pick === "earnings") {
                TM.Stock.sayEarnings();
            } else if (stage === "open" && pick) {
                TM.Stock.openRestock(interpreter, "tavern", pick);
            }
            return false;
        };
    };

    PluginManager.registerCommand(PLUGIN, "cookStation", () => {
        station("food", "kitchen", "Cook what?");
    });

    PluginManager.registerCommand(PLUGIN, "drinkStation", () => {
        station("drink", "cellar", "Pour what?");
    });

    PluginManager.registerCommand(PLUGIN, "tavernChest", function() {
        openDialog(this, chestDialog(this));
    });

    //-------------------------------------------------------------------------
    // Food on the tables
    //-------------------------------------------------------------------------
    const foodBitmap = () => ImageManager.loadTileset(SHEET);
    const srcOf = id => (TM.Stock.item(id) || {}).src;

    const plateList = () => {
        const list = [];
        const add = (seat, face, got) => {
            const [x, y] = seat.split(",").map(Number);
            const down = face === 2;
            for (const part of PARTS) {
                if (!got[part] || !srcOf(got[part])) continue;
                list.push({
                    id: got[part], x, y: y + (down ? 1 : -1),
                    dx: part === "food" ? 18 : 38, dy: down ? 10 : 30,
                    size: part === "food" ? 28 : 20
                });
            }
        };
        const data = crowd();
        // No plate on the table while Lily is still carrying it
        const carried = id => data.trips.some(t => t.id === id);
        const queue = tavernQueue();
        if (queue && samePlace(queue.mapId, $gameMap.mapId())) {
            for (const c of TM.Queue.waiting(queue)) {
                if (!c.seat || !c.got || carried(c.id)) continue;
                const actor = data.actors[c.id];
                if (c.stage === "paying" &&
                    (!actor || tileKey(actor) !== c.seat)) continue;
                add(c.seat, c.face, c.got);
            }
        }
        for (const [id, stay] of Object.entries(data.linger)) {
            if (!carried(id)) add(stay.seat, stay.face, stay.got);
        }
        return list;
    };

    const _updateSpritesetForFood = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function() {
        _updateSpritesetForFood.call(this);
        const plates = plateList();
        const key = JSON.stringify(plates);
        if (key !== this._tmPlateKey) {
            this._tmPlateKey = key;
            for (const sprite of this._tmPlates || []) {
                this._tilemap.removeChild(sprite);
            }
            this._tmPlates = plates.map(plate => {
                const sprite = new Sprite(foodBitmap());
                const [x, y, w, h] = srcOf(plate.id);
                sprite.setFrame(x, y, w, h);
                sprite.anchor.set(0.5);
                const scale = Math.min(1, plate.size / Math.max(w, h));
                sprite.scale.set(scale);
                sprite.z = 2; // above the table, below characters
                sprite._tmPlate = plate;
                this._tilemap.addChild(sprite);
                return sprite;
            });
        }
        for (const sprite of this._tmPlates || []) {
            const plate = sprite._tmPlate;
            sprite.x = Math.floor($gameMap.adjustX(plate.x) *
                $gameMap.tileWidth() + plate.dx);
            sprite.y = Math.floor($gameMap.adjustY(plate.y) *
                $gameMap.tileHeight() + plate.dy);
        }
    };

    //-------------------------------------------------------------------------
    // Side panel: order tickets and tray (below the TM_Time box)
    //-------------------------------------------------------------------------
    function Sprite_TmOrders() {
        this.initialize(...arguments);
    }

    Sprite_TmOrders.prototype = Object.create(Sprite.prototype);
    Sprite_TmOrders.prototype.constructor = Sprite_TmOrders;

    const ORDERS_Y = 122;
    const ROW = 34;
    const MAX_ROWS = 5;

    // Tickets to show: Lily's line when joined, else everyone at a table
    const orderRows = queue => isJoined(queue) ? lineTickets(queue)
        : TM.Queue.waiting(queue).filter(c => c.stage);
    const rowsHeight = rows => 30 + ROW * (Math.min(rows.length, MAX_ROWS) +
        (rows.length > MAX_ROWS ? 1 : 0));
    const trayItems = queue => Object.values(queue.tray).filter(Boolean);
    const ordersHeight = queue => rowsHeight(orderRows(queue)) +
        (isJoined(queue) ? 62 : trayItems(queue).length > 2 ? 70 : 42);

    // Panel y where the tickets end, or 0 when there are none
    TM.Shift.ordersBottom = () => {
        const queue = tavernQueue();
        return queue ? ORDERS_Y + ordersHeight(queue) : 0;
    };

    Sprite_TmOrders.prototype.initialize = function(width) {
        Sprite.prototype.initialize.call(this);
        this.bitmap = new Bitmap(width, 340);
        this.y = ORDERS_Y;
        this._key = "";
    };

    // "Take orders", on the right of the panel heading
    const BUTTON = { y: 3, width: 124, height: 26 };

    Sprite_TmOrders.prototype.updateButton = function() {
        const show = TM.Shift.canTakeOrders() && !$gameMessage.isBusy() &&
            !$gameTemp._tmSwapView;
        const x = this.bitmap.width - BUTTON.width - 12;
        const lx = TouchInput.x - this.parent.x - x;
        const ly = TouchInput.y - this.y - BUTTON.y;
        const over = show && lx >= 0 && lx < BUTTON.width &&
            ly >= 0 && ly < BUTTON.height;
        if (over && TouchInput.isTriggered() && TM.Shift.takeOrders()) {
            SoundManager.playOk();
        }
        return { show, over, x };
    };

    Sprite_TmOrders.prototype.drawButton = function(button) {
        if (!button.show) return;
        const bitmap = this.bitmap;
        if (TM.Theme) {
            TM.Theme.button(bitmap, button.x, BUTTON.y, BUTTON.width,
                BUTTON.height, "Take orders", true, button.over);
        } else {
            bitmap.fillRect(button.x, BUTTON.y, BUTTON.width, BUTTON.height,
                button.over ? "#77654c" : "#5a4c3a");
            bitmap.fontSize = 17;
            bitmap.drawText("Take orders", button.x, BUTTON.y, BUTTON.width,
                BUTTON.height, "center");
        }
    };

    Sprite_TmOrders.prototype.update = function() {
        Sprite.prototype.update.call(this);
        const queue = tavernQueue();
        const button = queue ? this.updateButton() : { show: false };
        const rows = queue ? orderRows(queue) : [];
        const faces = rows.map(c => ImageManager.loadCharacter(c.sheet));
        const key = JSON.stringify([queue && queue.tray, isJoined(queue),
            rows.map(c => [c.id, c.stage, c.got]),
            queue && isJoined(queue) && rows[0] && nextStep(rows[0]),
            faces.every(f => f.isReady()), foodBitmap().isReady(),
            button.show, button.over]);
        if (key === this._key) return;
        this._key = key;
        this.bitmap.clear();
        if (queue) {
            this.drawOrders(queue, rows, faces);
            this.drawButton(button);
        }
    };

    Sprite_TmOrders.prototype.text = function(text, x, y, size, width) {
        this.bitmap.fontFace = $gameSystem.mainFontFace();
        this.bitmap.fontSize = size || 18;
        if (TM.Theme) TM.Theme.ink(this.bitmap);
        this.bitmap.drawText(text, x, y,
            width || this.bitmap.width - x - 14, 26);
    };

    Sprite_TmOrders.prototype.food = function(id, x, y) {
        const src = srcOf(id);
        if (!src || !foodBitmap().isReady()) return;
        const [sx, sy, w, h] = src;
        const scale = Math.min(1, 22 / Math.max(w, h));
        this.bitmap.blt(foodBitmap(), sx, sy, w, h,
            x, y + 2, w * scale, h * scale);
    };

    Sprite_TmOrders.prototype.face = function(image, c, y) {
        if (!image.isReady()) return;
        const big = ImageManager.isBigCharacter(c.sheet);
        const w = image.width / (big ? 3 : 12);
        const h = image.height / (big ? 4 : 8);
        const index = big ? 0 : c.index;
        this.bitmap.blt(image, ((index % 4) * 3 + 1) * w,
            Math.floor(index / 4) * 4 * h, w, h, 8, y - 2, 30, 30);
    };

    // One ordered dish or drink. A made one is dimmed with a green mark.
    Sprite_TmOrders.prototype.part = function(c, part, x, y) {
        if (!c.order[part]) return;
        const done = !!c.got[part];
        this.bitmap.paintOpacity = done ? 110 : 255;
        this.food(c.order[part], x, y);
        this.text(itemName(c.order[part]), x + 26, y, 17, 76);
        this.bitmap.paintOpacity = 255;
        if (done) this.bitmap.fillRect(x + 26, y + 25, 60, 3, "#4f8a3c");
    };

    Sprite_TmOrders.prototype.drawOrders = function(queue, rows, faces) {
        const joined = isJoined(queue);
        if (TM.Theme) {
            TM.Theme.card(this.bitmap, 4, 0, this.bitmap.width - 8,
                ordersHeight(queue));
        }
        this.text(joined ? "Kitchen line" : "Orders", 20, 4, 20);
        const notes = { seated: "ready to order", eating: "eating",
            paying: "going to pay" };
        rows.slice(0, MAX_ROWS).forEach((c, i) => {
            const y = 30 + i * ROW;
            if (joined && i === 0) { // she serves this one first
                this.bitmap.fillRect(12, y - 2, this.bitmap.width - 24,
                    ROW - 2, "rgba(255, 190, 40, 0.35)");
            }
            this.face(faces[i], c, y);
            this.text((joined ? i + 1 + ". T" : "T") + c.table, 42, y, 17, 40);
            if (c.stage !== "ordered") {
                this.text(notes[c.stage], 88, y, 17);
                return;
            }
            this.part(c, "food", 86, y);
            this.part(c, "drink", 196, y);
        });
        if (rows.length > MAX_ROWS) {
            this.text("+" + (rows.length - MAX_ROWS) + " more", 88,
                30 + MAX_ROWS * ROW, 17);
        }
        const y = rowsHeight(rows) + 4;
        if (joined) {
            const first = rows[0];
            this.text(first ? "Next: " + nextStep(first)
                : "Waiting for orders.", 20, y, 18);
            this.text(first ? "Lily serves table " + first.table + " first."
                : "", 20, y + 26, 16);
            return;
        }
        this.text("Tray:", 20, y, 18, 48);
        const held = trayItems(queue);
        if (held.length === 0) this.text("empty", 70, y, 18);
        held.forEach((id, n) => {
            const x = (n % 2) * 122;
            const row = y + Math.floor(n / 2) * 28;
            this.food(id, 70 + x, row);
            this.text(itemName(id), 96 + x, row, 17, 88);
        });
    };

    const _createPanelForOrders = Scene_Map.prototype.createTmSidePanel;
    if (_createPanelForOrders) {
        Scene_Map.prototype.createTmSidePanel = function() {
            _createPanelForOrders.call(this);
            this._tmSidePanel.addChild(
                new Sprite_TmOrders(TM.SplitScreen.panelWidth()));
        };
    }

    //-------------------------------------------------------------------------
    // Bed: skip to the next slot, or sleep
    //-------------------------------------------------------------------------
    const bedDialog = bedId => {
        let done = false;
        return () => {
            if (done) return false;
            done = true;
            if (TM.Time.shift()) {
                say("You cannot rest during a shift.");
                return true;
            }
            const labels = [];
            const values = [];
            if (!TM.Time.isDayOver() && TM.Time.slot() < 5) {
                labels.push("Rest until " +
                    TM.Time.slotName(TM.Time.slot() + 1));
                values.push("rest");
            }
            labels.push("Sleep until tomorrow", "Cancel");
            values.push("sleep");
            ask(["It is " + TM.Time.dayName() + ", " +
                TM.Time.slotName() + "."], labels, values, value => {
                if (value === "rest" && TM.Time.advance() && TM.Skills) {
                    TM.Skills.rest();
                }
                if (value === "sleep") {
                    $gameTemp._tmSleep = { stage: "lie", t: 0, bed: bedId };
                }
            });
            return true;
        };
    };

    //-------------------------------------------------------------------------
    // Sleeping: you both get into bed, the screen fades, you wake at Dawn.
    // Display only, except for the one TM.Time.endDay() call.
    //-------------------------------------------------------------------------
    const ZZZ_FRAMES = 100;
    const DARK_FRAMES = 60;
    const BED_FADE = 45;

    const isBed = event => (event.event().pages || []).some(page =>
        page.list.some(cmd => cmd.code === 357 &&
            /TM_Shift$/.test(cmd.parameters[0]) &&
            cmd.parameters[1] === "useBed"));

    // Your bed tile and hers: side by side if the bed is that wide
    const bedTiles = id => {
        const beds = $gameMap.events().filter(isBed);
        const mine = beds.find(b => b.eventId() === id) || beds[0];
        if (!mine) return null;
        const next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) =>
            beds.find(b => b.x === mine.x + dx && b.y === mine.y + dy))
            .find(Boolean);
        const hers = next ? { x: next.x, y: next.y }
            : freeBeside(mine.x, mine.y, [4, 6, 2, 8]);
        return { mine: { x: mine.x, y: mine.y }, hers };
    };

    const resting = () => !!$gameTemp._tmSleep &&
        $gameTemp._tmSleep.stage !== "beside";

    const updateSleep = () => {
        const sleep = $gameTemp._tmSleep;
        if (!sleep) return;
        sleep.t += 1;
        const next = stage => Object.assign(sleep, { stage, t: 0 });
        const balloons = id => {
            $gameTemp.requestBalloon($gamePlayer, id);
            if (crowd().lily) $gameTemp.requestBalloon(crowd().lily, id);
        };
        if (sleep.stage === "lie") {
            if ($gameMessage.isBusy() || $gameMap.isEventRunning()) return;
            const tiles = bedTiles(sleep.bed);
            if (tiles) {
                $gamePlayer.locate(tiles.mine.x, tiles.mine.y);
                $gamePlayer.setDirection(2);
                sleep.mine = tiles.mine;
                sleep.hers = tiles.hers;
            }
            $gameTemp.clearDestination();
            next("zzz");
        } else if (sleep.stage === "zzz") {
            if (sleep.t === 2) balloons(10); // she is on screen by now
            if (sleep.t >= ZZZ_FRAMES) {
                $gameScreen.startFadeOut(BED_FADE);
                next("dark");
            }
        } else if (sleep.stage === "dark") {
            if (sleep.t < DARK_FRAMES) return;
            if (TM.Time.endDay() && needsSwap()) {
                $gamePlayer.reserveTransfer($gameMap.mapId(),
                    $gamePlayer.x, $gamePlayer.y, 2, 2);
            }
            next("wake");
        } else if (sleep.stage === "wake") {
            if ($gamePlayer.isTransferring()) {
                sleep.t = 0;
            } else if (sleep.t === 20) {
                $gameScreen.startFadeIn(BED_FADE);
            } else if (sleep.t >= 20 + BED_FADE) {
                balloons(1);
                if (TM.Lily && TM.Lily.setRoom) {
                    TM.Lily.setRoom(TM.Shift.stationHere());
                }
                const owed = sleep.autosave;
                if (sleep.mine) next("beside");
                else $gameTemp._tmSleep = null;
                if (owed) SceneManager._scene.requestAutosave();
            }
        } else if (!sleep.mine || !playerOn(sleep.mine) || TM.Time.shift()) {
            $gameTemp._tmSleep = null; // you got up, so does she
        }
    };

    // MZ autosaves when a map opens. The save keeps the screen's brightness,
    // so while it is dark the autosave waits until the fade-in has finished.
    const _shouldAutosaveForSleep = Scene_Map.prototype.shouldAutosave;
    Scene_Map.prototype.shouldAutosave = function() {
        const should = _shouldAutosaveForSleep.call(this);
        if (!should || !resting()) return should;
        $gameTemp._tmSleep.autosave = true;
        return false;
    };

    const _canMoveForSleep = Game_Player.prototype.canMove;
    Game_Player.prototype.canMove = function() {
        return !resting() && _canMoveForSleep.call(this);
    };

    const _isMenuCalledForSleep = Scene_Map.prototype.isMenuCalled;
    Scene_Map.prototype.isMenuCalled = function() {
        return !resting() && _isMenuCalledForSleep.call(this);
    };

    //-------------------------------------------------------------------------
    // Walking for you (take orders). One step at a time, never through
    // anything you could not walk through yourself.
    //-------------------------------------------------------------------------
    // The shortest way to any goal tile: {first: direction of the first step,
    // 0 if already there, steps}, or null if none can be reached
    const wayTo = goals => {
        const wanted = new Set(goals.map(tileKey));
        const start = { x: $gamePlayer.x, y: $gamePlayer.y,
            first: 0, steps: 0 };
        const seen = new Set([tileKey(start)]);
        const open = [start];
        while (open.length > 0) {
            const here = open.shift();
            if (wanted.has(tileKey(here))) return here;
            for (const d of [2, 4, 6, 8]) {
                if (!$gamePlayer.canPass(here.x, here.y, d)) continue;
                const x = $gameMap.roundXWithDirection(here.x, d);
                const y = $gameMap.roundYWithDirection(here.y, d);
                if (seen.has(x + "," + y)) continue;
                seen.add(x + "," + y);
                open.push({ x, y, first: here.first || d,
                    steps: here.steps + 1 });
            }
        }
        return null;
    };

    // Tiles you can talk to x, y from: beside it, or across a table
    const reachTiles = (x, y) => {
        const tables = furniture();
        const tiles = [];
        for (const d of [2, 4, 6, 8]) {
            const near = stepFrom({ x, y }, d);
            const across = tables.has(tileKey(near)) ||
                $gameMap.isCounter && $gameMap.isCounter(near.x, near.y);
            tiles.push(across ? stepFrom({ x, y }, d, 2) : near);
        }
        return tiles.filter(t => $gameMap.isValid(t.x, t.y));
    };

    const directionTo = (x, y) => {
        const dx = x - $gamePlayer.x;
        const dy = y - $gamePlayer.y;
        return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 6 : 4)
            : (dy > 0 ? 2 : 8);
    };

    //-------------------------------------------------------------------------
    // Where you stand to serve: across the counter from the customer
    //-------------------------------------------------------------------------
    // Direction from the customer to the counter
    const counterToward = mark => {
        const tile = standTile(mark);
        return tile.face || [8, 2, 4, 6].find(d =>
            isSolid(stepFrom(tile, d).x, stepFrom(tile, d).y) &&
            openFloor(stepFrom(tile, d, 2))) || 8;
    };

    // Straight across the counter, or one tile to either side of that
    const behindCounter = (customer, toward) => {
        const spot = stepFrom(customer, toward, 2);
        const dx = $gamePlayer.x - spot.x;
        const dy = $gamePlayer.y - spot.y;
        return toward === 8 || toward === 2
            ? dy === 0 && Math.abs(dx) <= 1
            : dx === 0 && Math.abs(dy) <= 1;
    };

    // The customer who has reached the counter for you, or null
    const atYourCounter = () => {
        const mark = marker("counter");
        if (!mark) return null;
        const queue = TM.Shift.queue();
        if (!queue || !onThisMap(queue)) return null;
        const shop = queue.station === "shop";
        if (!shop && isJoined(queue)) return null; // she takes payments
        const c = shop ? myCustomer(queue) : payers(queue)[0];
        const actor = c && crowd().actors[c.id];
        const spot = shop ? standTile(mark) : lineSpot(0);
        const there = !!actor && !!spot && actor.hasArrived() &&
            actor.x === spot.x && actor.y === spot.y &&
            (shop || tileKey(actor) !== c.seat);
        return { customer: there ? c : null, shop,
            tile: spot, toward: shop ? counterToward(mark) : 8 };
    };

    //-------------------------------------------------------------------------
    // Staying at the shop counter. queue.post is "on" while you stay, "off"
    // after "Leave counter", and gone once you have walked away from it.
    //-------------------------------------------------------------------------
    const LEAVE_KEY = String(params.leaveKey || "pageup");
    const KEY_NAMES = { pageup: "Q", pagedown: "W", tab: "Tab",
        shift: "Shift" };
    const leaveKeyName = KEY_NAMES[LEAVE_KEY] || LEAVE_KEY;

    // The running shop shift, if you are at its counter
    const counterShift = () => {
        const queue = TM.Time.shift() && TM.Shift.queue();
        if (!queue || queue.station !== "shop" || !onThisMap(queue) ||
            TM.Queue.isDone(queue)) return null;
        const mark = marker("counter");
        if (!mark || !behindCounter(standTile(mark), counterToward(mark))) {
            return null;
        }
        // Lily's own place beside you: you have to be able to step aside
        const spots = sideBySide(queue) ? counterSpots() : null;
        return spots && playerOn(spots.lily) ? null : queue;
    };

    const staying = () => {
        const queue = TM.Shift.queue();
        return !!queue && queue.post === "on" && !!counterShift();
    };

    const updatePost = () => {
        const queue = TM.Shift.queue();
        if (!queue || queue.station !== "shop" || !onThisMap(queue)) return;
        if (!counterShift()) {
            delete queue.post;
        } else if (!queue.post && !$gamePlayer.isMoving() && !Input.dir4 &&
            !$gameTemp.isDestinationValid()) {
            queue.post = "on";
        }
    };

    TM.Shift.counterButton = () => {
        const queue = counterShift();
        if (!queue || !queue.post) return null;
        return { label: (queue.post === "on" ? "Leave counter ("
            : "Stay at counter (") + leaveKeyName + ")" };
    };

    TM.Shift.toggleCounter = () => {
        const queue = counterShift();
        if (!queue || !queue.post || $gameMessage.isBusy() ||
            $gameMap.isEventRunning() || $gameTemp._tmDialog) return;
        queue.post = queue.post === "on" ? "off" : "on";
        $gameTemp.clearDestination();
        notice("");
        SoundManager.playOk();
    };

    const stayNotice = () => notice("You are at the counter. Leave counter (" +
        leaveKeyName + ") lets you walk.");

    // Keys turn you on the spot
    const _moveByInputForPost = Game_Player.prototype.moveByInput;
    Game_Player.prototype.moveByInput = function() {
        if (!staying()) return _moveByInputForPost.call(this);
        if (this.isMoving() || !this.canMove()) return;
        const d = this.getInputDirection();
        if (d > 0) this.setDirection(d);
        if ([2, 4, 6, 8].some(k => Input.isTriggered(
            { 2: "down", 4: "left", 6: "right", 8: "up" }[k]))) stayNotice();
    };

    // A tap on the customer serves them, a tap right beside you still uses
    // what is there, and any other tap does nothing
    const _onMapTouchForPost = Scene_Map.prototype.onMapTouch;
    Scene_Map.prototype.onMapTouch = function() {
        if (!staying()) return _onMapTouchForPost.call(this);
        if (!$gamePlayer.canMove() || !TouchInput.isTriggered()) return;
        if (TM.SplitScreen && TM.SplitScreen.mapWidth &&
            TouchInput.x >= TM.SplitScreen.mapWidth()) return; // side panel
        const x = $gameMap.canvasToMapX(TouchInput.x);
        const y = $gameMap.canvasToMapY(TouchInput.y);
        const here = atYourCounter();
        const c = here && here.customer;
        // Sprites are taller than a tile, so their head counts too
        if (c && x === here.tile.x &&
            (y === here.tile.y || y === here.tile.y - 1)) {
            $gamePlayer.setDirection(10 - here.toward);
            if (!$gameTemp._tmDialog) $gameTemp._tmDialog = serveDialog();
            return;
        }
        const dx = x - $gamePlayer.x;
        const dy = y - $gamePlayer.y;
        if (Math.abs(dx) + Math.abs(dy) === 1) {
            $gamePlayer.setDirection(directionTo(x, y));
            _onMapTouchForPost.call(this);
        } else if (dx !== 0 || dy !== 0) {
            stayNotice();
        }
    };

    const STILL_FRAMES = 12;

    // Opens the conversation by itself. After "Not yet" it stays closed for
    // that customer until you step away.
    const watchCounter = () => {
        if ($gameTemp._tmRound || $gameTemp._tmSleep) return;
        const here = atYourCounter();
        if (!here || !here.tile ||
            !behindCounter(here.tile, here.toward)) {
            $gameTemp._tmAsked = null;
            $gameTemp._tmStill = 0;
            return;
        }
        if (!here.customer || $gameTemp._tmAsked === here.customer) return;
        const busy = $gameMessage.isBusy() || $gameMap.isEventRunning() ||
            $gameTemp._tmDialog || $gameTemp._tmLater ||
            $gameTemp._tmSwapView || $gamePlayer.isMoving() ||
            $gamePlayer.isTransferring() || Input.dir4 ||
            $gameTemp.isDestinationValid();
        $gameTemp._tmStill = busy ? 0 : ($gameTemp._tmStill || 0) + 1;
        if ($gameTemp._tmStill < STILL_FRAMES) return;
        $gameTemp._tmStill = 0;
        $gameTemp._tmAsked = here.customer;
        $gamePlayer.setDirection(10 - here.toward);
        if (here.shop) $gameTemp._tmDialog = serveDialog();
        else charge();
    };

    //-------------------------------------------------------------------------
    // Take orders (solo tavern): you walk to everyone seated, then back
    // behind the counter. Serving stays one table at a time.
    //-------------------------------------------------------------------------
    const ORDER_PAUSE = 24;

    const soloTavern = () => {
        const queue = tavernQueue();
        return queue && !isJoined(queue) && onThisMap(queue) ? queue : null;
    };
    const unordered = queue => TM.Queue.waiting(queue).filter(c => {
        const actor = crowd().actors[c.id];
        return c.stage === "seated" && !!actor && actor.hasArrived();
    });

    TM.Shift.canTakeOrders = () => {
        const queue = soloTavern();
        return !!queue && !$gameTemp._tmRound && unordered(queue).length > 0;
    };

    TM.Shift.takeOrders = () => {
        if (!TM.Shift.canTakeOrders() || $gameMessage.isBusy() ||
            $gameMap.isEventRunning()) return false;
        const mark = marker("counter");
        const line = lineSpot(0);
        const back = mark && line ? stepFrom(line, 8, 2)
            : { x: $gamePlayer.x, y: $gamePlayer.y };
        $gameTemp.clearDestination();
        $gameTemp._tmRound = { back, skip: [], wait: 0 };
        return true;
    };

    const endRound = () => { $gameTemp._tmRound = null; };

    const stopAsked = () => Input.dir4 > 0 || Input.isTriggered("cancel") ||
        TouchInput.isCancelled() || (TouchInput.isTriggered() &&
        TouchInput.x < (TM.SplitScreen && TM.SplitScreen.mapWidth
            ? TM.SplitScreen.mapWidth() : Graphics.width));

    // Their order, with no popup. Sold-out patrons leave with a notice.
    const noteOrder = (queue, c) => {
        chooseOrder(queue, c);
        const actor = crowd().actors[c.id];
        if (PARTS.some(k => c.order[k] && obtainable(queue, c, k))) {
            c.stage = "ordered";
            sfx("order");
            emote(actor, [3]);
            return;
        }
        leave(queue, c, "soldout");
        notice("Table " + c.table + " left: sold out.");
        release(queue);
        const done = closeIfDone();
        if (done) sayShiftOver(done);
    };

    const updateRound = () => {
        const round = $gameTemp._tmRound;
        if (!round) return;
        const queue = soloTavern();
        if (!queue || $gameTemp._tmSwapView || stopAsked()) return endRound();
        if ($gameMessage.isBusy() || $gameMap.isEventRunning() ||
            $gamePlayer.isMoving() || $gamePlayer.isTransferring()) return;
        $gameTemp.clearDestination();
        if (round.wait > 0) {
            round.wait -= 1;
            return;
        }
        // Walk to one patron at a time: the nearest when you set off
        const left = unordered(queue).filter(c => !round.skip.includes(c.id));
        const goalsOf = c => {
            const actor = crowd().actors[c.id];
            return reachTiles(actor.x, actor.y);
        };
        let target = left.find(c => c.id === round.target);
        if (!target) {
            let best = Infinity;
            for (const c of left) {
                const way = wayTo(goalsOf(c));
                if (way && way.steps < best) {
                    best = way.steps;
                    target = c;
                }
            }
            if (!target && left.length > 0) { // none can be reached
                round.skip.push(...left.map(c => c.id));
            }
            round.target = target ? target.id : null;
        }
        const way = wayTo(target ? goalsOf(target) : [round.back]);
        if (!way) { // cannot get there
            if (target) round.skip.push(target.id);
            else endRound();
        } else if (way.first > 0) {
            $gamePlayer.moveStraight(way.first);
        } else if (target) {
            const actor = crowd().actors[target.id];
            $gamePlayer.setDirection(directionTo(actor.x, actor.y));
            noteOrder(queue, target);
            round.wait = ORDER_PAUSE;
        } else {
            $gamePlayer.setDirection(2); // facing the counter
            endRound();
        }
    };

    const _updateForWalk = Game_Map.prototype.update;
    Game_Map.prototype.update = function(sceneActive) {
        _updateForWalk.call(this, sceneActive);
        if (!sceneActive) return;
        updateSleep();
        updateRound();
        updatePost();
        if (Input.isTriggered(LEAVE_KEY) && !$gameTemp._tmSwapView) {
            TM.Shift.toggleCounter();
        }
        watchCounter();
    };

    PluginManager.registerCommand(PLUGIN, "tavernBell", function() {
        const shift = TM.Time.shift();
        if (shift && shift.station === "tavern" && tavernQueue()) {
            if (!$gameMessage.isBusy()) charge();
        } else {
            openDialog(this, bellDialog("tavern"));
        }
    });

    PluginManager.registerCommand(PLUGIN, "useBed", function() {
        openDialog(this, bedDialog(this.eventId()));
    });

    PluginManager.registerCommand(PLUGIN, "startShopShift", function() {
        openDialog(this, bellDialog());
    });

    PluginManager.registerCommand(PLUGIN, "serveCustomer", function() {
        openDialog(this, serveDialog());
    });

    PluginManager.registerCommand(PLUGIN, "restock", function() {
        TM.Stock.openRestock(this, "shop");
    });
})();
