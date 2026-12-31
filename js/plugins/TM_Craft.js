//=============================================================================
// TM_Craft.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.1.8 Workbench, materials, recipes and special orders.
 * @author Takumi Labs
 * @base TM_Stock
 * @base TM_Skills
 * @orderAfter TM_Skills
 *
 * @help TM_Craft.js
 *
 * Load order: ..., TM_Stock, TM_Shift, TM_Lily, TM_Skills, TM_Craft, TM_UI.
 * Needs data/TM_Craft.json (every number, material, recipe and letter), and
 * TM_Stock v0.5.1, TM_Shift v0.13 and TM_Skills v0.2 or later.
 *
 * EVENTS (on every shop map)
 *   Workbench: plugin command "Open workbench".
 *   Open book: plugin command "Open special orders".
 * Both work in any slot while no shift is running. Time does not move.
 *
 * CRAFTING: three steps, each Safe, Steady or Daring. A miss adds nothing and
 * leaves a flaw. Two flaws ruin the piece and half the materials come back.
 * The points decide the quality: Plain, Fine or Masterwork. Leaving the bench
 * in the middle keeps the piece there.
 * The luck of the next piece is already in the save, so loading a save does
 * not change it.
 *
 * SELLING: each quality has its own stock and price in TM_Stock, and sells
 * from the display of the item named by "joins" in the JSON.
 *
 * MATERIALS: up to 30 of each, apart from the shop shelves. The supplier's
 * materials are in the shop restock menu. At the workbench you can put
 * materials and finds on the goods display, and take them back.
 *
 * STAND-IN until TM_Story: the workbench and the orders are open from the
 * start ("openAtStart" in the JSON).
 *
 * Script calls (material and recipe ids are in the JSON)
 *   TM.Craft.count(material)       room(material)
 *   TM.Craft.give(material, n)     returns how many fitted
 *   TM.Craft.take(material, n)     false, and takes nothing, if too few
 *   TM.Craft.learn(recipe)         true if it is new
 *   TM.Craft.knows(recipe)
 *   TM.Craft.crafted(recipe, quality)   made so far, of this quality or
 *                                  better. Leave quality out for all.
 *   TM.Craft.sold(recipe)          sold so far, at both stations
 *   TM.Craft.ordered(recipe)       special orders filled so far. Leave recipe
 *                                  out of crafted, sold or ordered for all.
 *   TM.Craft.supply(material)      the supplier sells it from now on
 *   TM.Craft.setOpen("bench" or "orders", true or false)
 *   TM.Craft.isOpen("bench" or "orders")
 *   TM.Craft.orders()              the open letters, to show them:
 *                                  [{name, icon, quality, pay, daysLeft,
 *                                  ready}]
 *   TM.Craft.addOrder(recipe, quality)  a letter now, for story quests
 *   TM.Craft.helper                set by TM_Life: {ready(), use(), offer(),
 *                                  done(worked)}. While it is ready, one
 *                                  missed step can be tried again. offer and
 *                                  done return the line to show.
 *
 * Saved data: $gameSystem.tm.craft
 *
 * @command openBench
 * @text Open workbench
 *
 * @command openOrders
 * @text Open special orders
 *
 * @command testMaterials
 * @text TEST: give materials
 * @desc Testing only.
 *
 * @arg amount
 * @text Fill each material up to
 * @type number
 * @default 10
 *
 * @arg recipes
 * @text Also learn every recipe
 * @type boolean
 * @default true
 */

var TM = TM || {};
TM.Craft = TM.Craft || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Craft";

    //-------------------------------------------------------------------------
    // Data file
    //-------------------------------------------------------------------------
    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmCraft", "TM_Craft.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmCraft;
    };

    const config = () => window.$dataTmCraft;
    const bench = () => config().bench;
    const material = id => config().materials.find(m => m.id === id) || null;
    const recipe = id => config().recipes.find(r => r.id === id) || null;
    const quality = id => bench().qualities.find(q => q.id === id) || null;
    const rank = id => bench().qualities.findIndex(q => q.id === id);
    const mod = key => TM.Skills.mod("player", key); // your skills only

    const randomOf = list => list[Math.floor(Math.random() * list.length)];
    const sfx = key => { if (TM.Sound) TM.Sound.play(key); };
    const gold = amount => amount + TextManager.currencyUnit;

    //-------------------------------------------------------------------------
    // Saved data (plain objects only)
    //-------------------------------------------------------------------------
    // Three rolls for the steps, two for Careful Cuts
    const rollLuck = () => Array.from({ length: 5 }, () => Math.random());

    const state = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const d = $gameSystem.tm.craft = $gameSystem.tm.craft || {};
        const fill = (key, make) => {
            if (d[key] === undefined) d[key] = make();
        };
        fill("store", () => ({}));     // material id: amount
        fill("learned", () => ({}));   // recipe id: true
        fill("made", () => ({}));      // recipe id: {quality id: amount}
        fill("sold", () => ({}));      // recipe id: amount
        fill("ordered", () => ({}));   // recipe id: amount
        fill("supplies", () => ({}));  // material id: true
        fill("open", () => ({}));      // bench, orders: set by the story
        fill("piece", () => null);     // the unfinished piece on the bench
        fill("luck", rollLuck);
        fill("orders", () => []);
        fill("orderSerial", () => 0);
        fill("nextOrder", () => TM.Time.day() + 1);
        return d;
    };

    const isOpen = key => {
        const set = state().open[key];
        return set === undefined ? !!config().openAtStart[key] : set;
    };
    TM.Craft.setOpen = (key, open) => { state().open[key] = !!open; };
    TM.Craft.isOpen = isOpen;

    //-------------------------------------------------------------------------
    // Materials. Everything goes through these functions, so the storage can
    // later be split over chests without changing the rest.
    //-------------------------------------------------------------------------
    TM.Craft.count = id => state().store[id] || 0;
    TM.Craft.room = id => material(id)
        ? Math.max(0, config().storageMax - TM.Craft.count(id)) : 0;

    TM.Craft.give = (id, amount = 1) => {
        const added = Math.max(0, Math.min(TM.Craft.room(id), amount));
        if (added > 0) state().store[id] = TM.Craft.count(id) + added;
        return added;
    };

    TM.Craft.take = (id, amount = 1) => {
        if (amount < 0 || TM.Craft.count(id) < amount) return false;
        state().store[id] = TM.Craft.count(id) - amount;
        return true;
    };

    TM.Craft.supply = id => { if (material(id)) state().supplies[id] = true; };

    const supplierList = () => config().materials
        .filter(m => m.supplier || state().supplies[m.id])
        .map(m => ({
            id: "supply:" + m.id, name: m.name, station: "shop",
            category: "materials", icon: m.icon || 0,
            cost: Math.ceil(m.value * config().supplierMarkup),
            count: () => TM.Craft.count(m.id),
            room: () => TM.Craft.room(m.id),
            add: amount => TM.Craft.give(m.id, amount)
        }));
    TM.Stock.addSupplies(supplierList);

    //-------------------------------------------------------------------------
    // Recipes and the goods they make
    //-------------------------------------------------------------------------
    TM.Craft.knows = id => {
        const r = recipe(id);
        return !!r && (!!r.start || !!state().learned[id] ||
            (!!r.skill && mod(r.skill) > 0));
    };

    TM.Craft.learn = id => {
        if (!recipe(id) || TM.Craft.knows(id)) return false;
        state().learned[id] = true;
        return true;
    };

    const stockId = (recipeId, qualityId) =>
        "craft:" + recipeId + ":" + qualityId;
    const shelfId = materialId => "mat:" + materialId;
    // Recipes without steps make one kind only
    const qualitiesOf = r => r.simple
        ? bench().qualities.slice(0, 1) : bench().qualities;
    const goodsName = (r, q) =>
        (rank(q.id) > 0 ? q.name + " " : "") + r.name;

    // Built once. They copy the display, sound and category of "joins".
    let goodsCache = null;
    const goodsList = () => {
        if (goodsCache && goodsCache.from === config()) return goodsCache.list;
        const like = (joins, fields) => {
            const base = window.$dataTmItems.items.find(i => i.id === joins);
            if (!base) throw new Error("TM_Craft.json: no item " + joins);
            const item = Object.assign({}, base, { start: 0, joins }, fields);
            delete item.cost;
            delete item.skill;
            return item;
        };
        const list = [];
        for (const r of config().recipes.filter(x => !x.keepsake)) {
            for (const q of qualitiesOf(r)) {
                list.push(like(r.joins, {
                    id: stockId(r.id, q.id), name: goodsName(r, q),
                    icon: r.icon || 0,
                    price: Math.round(r.price * q.price),
                    recipe: r.id, quality: q.id }));
            }
        }
        for (const m of config().materials) {
            list.push(like("goods", { id: shelfId(m.id), name: m.name,
                icon: m.icon || 0, price: m.value, material: m.id }));
        }
        goodsCache = { from: config(), list };
        return list;
    };
    TM.Stock.addGoods(goodsList);

    // Sturdy Joints and Engraving
    const _price = TM.Stock.price;
    TM.Stock.price = id => {
        const item = String(id).startsWith("craft:") ? TM.Stock.item(id) : null;
        if (!item) return _price(id);
        const percent = mod("craftPrice") +
            (rank(item.quality) > 0 ? mod("craftFinePrice") : 0);
        return Math.round(item.price * (1 + percent / 100));
    };

    //-------------------------------------------------------------------------
    // What has been crafted, sold and ordered
    //-------------------------------------------------------------------------
    const total = (list, id) => id === undefined
        ? Object.values(list).reduce((sum, n) => sum + n, 0) : list[id] || 0;

    TM.Craft.crafted = (id, qualityId) => {
        const from = qualityId ? rank(qualityId) : 0;
        const made = state().made;
        let sum = 0;
        for (const key of id === undefined ? Object.keys(made) : [id]) {
            for (const [q, n] of Object.entries(made[key] || {})) {
                if (rank(q) >= from) sum += n;
            }
        }
        return sum;
    };
    TM.Craft.sold = id => total(state().sold, id);
    TM.Craft.ordered = id => total(state().ordered, id);

    // Every sold item passes through here, yours and Lily's
    const _recordItem = TM.Stock.recordItem;
    TM.Stock.recordItem = (station, id, amount) => {
        _recordItem(station, id, amount);
        const item = TM.Stock.item(id);
        if (item && item.recipe) {
            state().sold[item.recipe] = TM.Craft.sold(item.recipe) + 1;
        }
    };

    const finish = (r, q, amount) => {
        const d = state();
        if (TM.Craft.crafted(r.id) === 0) {
            TM.Skills.gainXp("player", config().orders.firstCraftXp);
        }
        const made = d.made[r.id] = d.made[r.id] || {};
        made[q.id] = (made[q.id] || 0) + amount;
        if (!r.keepsake) TM.Stock.put(stockId(r.id, q.id), amount);
    };

    //-------------------------------------------------------------------------
    // Crafting
    //-------------------------------------------------------------------------
    const needs = r => Object.entries(r.needs);
    const hasNeeds = (r, times = 1) =>
        needs(r).every(([id, n]) => TM.Craft.count(id) >= n * times);
    const useNeeds = (r, times = 1) =>
        needs(r).forEach(([id, n]) => TM.Craft.take(id, n * times));

    const fullCost = () => Math.max(1, bench().stamina - mod("craftStamina"));
    const quickCost = () => bench().quickStamina;
    const makes = r => r.makes || 1;

    // Practice and skills, up to maxBonus together
    const bonusFor = r => {
        const b = bench();
        return Math.min(b.maxBonus, mod("craftScore") +
            (r.price < b.smallPrice ? mod("craftSmallScore") : 0) +
            (TM.Craft.crafted(r.id) >= b.practiceAfter ? b.practiceBonus : 0));
    };

    const chanceOf = way => way.chance >= 100 ? 100
        : Math.min(100, way.chance +
            (way.id === "steady" ? mod("craftSteady") : 0));

    const shiftRuns = () => !!TM.Time.shift();

    // null when it can be made, else the reason
    const whyNot = (r, cost, times, quick) => {
        if (shiftRuns()) return "Finish the shift first.";
        if (!TM.Craft.knows(r.id)) return "You do not know this recipe.";
        if (r.keepsake && TM.Craft.crafted(r.id) > 0) return "Already made.";
        if (!hasNeeds(r, times)) return "Not enough materials.";
        if (TM.Skills.stamina() < cost) return "You are too tired.";
        if (quick && !r.keepsake && TM.Stock.count(stockId(r.id,
            bench().qualities[0].id)) + makes(r) * times >
            TM.Stock.maxStock()) return "The shelf is full.";
        return null;
    };

    // Careful Cuts. Returns the name of the material that was kept.
    const keepOne = (r, luck) => {
        if (luck[3] * 100 >= mod("craftKeep")) return null;
        const pile = needs(r).flatMap(([id, n]) => Array(n).fill(id));
        const id = pile[Math.floor(luck[4] * pile.length)];
        return TM.Craft.give(id) ? material(id).name : null;
    };

    const nextLuck = () => { state().luck = rollLuck(); };

    // Simple recipes, and recipes you already know how to finish
    const quickCraft = (r, times) => {
        if (whyNot(r, quickCost(), times, true) ||
            !TM.Skills.useStamina(quickCost())) return null;
        useNeeds(r, times);
        finish(r, bench().qualities[0], makes(r) * times);
        const kept = keepOne(r, state().luck);
        nextLuck();
        return { amount: makes(r) * times, kept };
    };

    const startPiece = r => {
        if (state().piece || whyNot(r, fullCost(), 1) ||
            !TM.Skills.useStamina(fullCost())) return false;
        useNeeds(r);
        // The bonus is fixed now, so the numbers shown stay true
        state().piece = { recipe: r.id, step: 0, score: 0, flaws: 0,
            bonus: bonusFor(r), log: [],
            second: Math.random() }; // for a step Lily tries again
        return true;
    };

    // What a ruined piece gives back, the cheapest materials first
    const salvage = r => {
        const pile = needs(r).flatMap(([id, n]) => Array(n).fill(id))
            .sort((a, b) => material(a).value - material(b).value);
        const amount = mod("craftSalvage") ? pile.length
            : Math.floor(pile.length * bench().ruinReturn);
        const back = {};
        for (const id of pile.slice(0, amount)) {
            if (TM.Craft.give(id)) back[id] = (back[id] || 0) + 1;
        }
        return Object.entries(back).map(
            ([id, n]) => n + " " + material(id).name).join(", ");
    };

    // One step. Returns null, or the result once the piece is done.
    const workPiece = way => {
        const d = state();
        const piece = d.piece;
        const r = recipe(piece.recipe);
        const again = piece.wait || null; // "yes" or "no" to a second try
        let hit = d.luck[piece.step] * 100 < chanceOf(way);
        const helper = TM.Craft.helper;
        if (!hit && !again && helper && helper.ready()) {
            piece.wait = { way: way.id };
            return null;
        }
        if (again) {
            delete piece.wait;
            if (again.answer === "yes" && helper && helper.ready()) {
                helper.use();
                hit = (piece.second === undefined ? Math.random()
                    : piece.second) * 100 < chanceOf(way);
                piece.log.push(helper.done(hit));
            }
        }
        piece.log.push(bench().steps[piece.step] + ": " + way.name +
            (hit ? ", +" + way.points : ", missed. A flaw."));
        if (hit) piece.score += way.points;
        else piece.flaws += 1;
        piece.step += 1;

        const ruined = piece.flaws >= bench().maxFlaws;
        if (!ruined && piece.step < bench().steps.length) return null;
        const luck = d.luck;
        d.piece = null;
        nextLuck();
        if (ruined) {
            return { recipe: r, ruined, log: piece.log, back: salvage(r) };
        }
        const score = piece.score + piece.bonus;
        const q = bench().qualities.filter(x => score >= x.from).pop();
        finish(r, q, makes(r));
        return { recipe: r, quality: q, score, log: piece.log,
            kept: keepOne(r, luck) };
    };

    //-------------------------------------------------------------------------
    // Special orders
    //-------------------------------------------------------------------------
    const rules = () => config().orders;
    const orderSlots = () => rules().maxOpen + mod("orderSlots");

    const rollQuality = () => {
        const odds = Object.entries(rules().qualityOdds);
        let at = Math.random() * odds.reduce((sum, [, n]) => sum + n, 0);
        return (odds.find(([, n]) => (at -= n) < 0) || odds[0])[0];
    };

    const writeOrder = (recipeId, qualityId, day) => {
        const d = state();
        const span = rules().daysMax - rules().daysMin + 1;
        d.orderSerial += 1;
        d.orders.push({
            id: d.orderSerial, recipe: recipeId, quality: qualityId,
            letter: Math.floor(Math.random() * rules().letters.length),
            until: day + rules().daysMin + Math.floor(Math.random() * span)
        });
    };

    TM.Craft.addOrder = (recipeId, qualityId = "plain") => {
        if (!recipe(recipeId) || !quality(qualityId)) return false;
        writeOrder(recipeId, qualityId, TM.Time.day());
        return true;
    };

    // Brings the letters up to today. Orders past their day just close.
    const updateOrders = () => {
        if (!isOpen("orders")) return;
        const d = state();
        const today = TM.Time.day();
        while (d.nextOrder <= today) {
            const day = d.nextOrder;
            d.nextOrder += rules().everyDays;
            d.orders = d.orders.filter(o => o.until >= day);
            const known = config().recipes.filter(
                r => !r.simple && TM.Craft.knows(r.id));
            // Something nobody is asking for yet, if there is any
            const fresh = known.filter(
                r => !d.orders.some(o => o.recipe === r.id));
            if (known.length === 0 || d.orders.length >= orderSlots()) continue;
            writeOrder(randomOf(fresh.length ? fresh : known).id,
                rollQuality(), day);
            if (day === today && TM.SplitScreen && TM.SplitScreen.notice) {
                TM.SplitScreen.notice("A new letter lies by the open book.");
            }
        }
        d.orders = d.orders.filter(o => o.until >= today);
    };

    const _endDay = TM.Time.endDay;
    TM.Time.endDay = function() {
        const ok = _endDay.call(this);
        if (ok) updateOrders();
        return ok;
    };

    const orderPay = order => Math.round(
        TM.Stock.price(stockId(order.recipe, order.quality)) * rules().pay *
        (1 + mod("orderPay") / 100));

    // The simplest piece that is good enough, or null
    const pieceFor = order => {
        const q = bench().qualities.slice(rank(order.quality))
            .find(x => TM.Stock.has(stockId(order.recipe, x.id)));
        return q ? stockId(order.recipe, q.id) : null;
    };

    TM.Craft.orders = () => state().orders.map(o => ({
        name: recipe(o.recipe).name, icon: recipe(o.recipe).icon,
        quality: quality(o.quality).name, pay: orderPay(o),
        daysLeft: o.until - TM.Time.day(), ready: !!pieceFor(o) }));

    const fillOrder = order => {
        const d = state();
        const id = pieceFor(order);
        if (!id || shiftRuns() || !d.orders.includes(order)) return null;
        const pay = orderPay(order);
        TM.Stock.take(id);
        d.orders = d.orders.filter(o => o !== order);
        d.ordered[order.recipe] = TM.Craft.ordered(order.recipe) + 1;
        $gameParty.gainGold(pay);
        TM.Stock.recordSale("shop", pay, 0);
        _recordItem("shop", id, pay); // in the books, but not a shop sale
        TM.Skills.gainXp("player", rules().xp);
        return { pay, name: TM.Stock.item(id).name };
    };

    //=========================================================================
    // Windows
    //=========================================================================
    // Rows of {left, right, enabled, value, icon}
    class Window_TmRows extends Window_Selectable {
        initialize(rect) {
            super.initialize(rect);
            this._rows = [];
        }

        setRows(rows) {
            this._rows = rows;
            this.refresh();
            if (this.index() >= rows.length) {
                this.select(Math.max(0, rows.length - 1));
            }
        }

        maxItems() {
            return this._rows ? this._rows.length : 0;
        }

        // Not row(): MZ uses that name for the cursor's line number
        picked() {
            return this._rows[this.index()] || null;
        }

        isCurrentItemEnabled() {
            return !!this.picked() && this.picked().enabled !== false;
        }

        drawItem(index) {
            const row = this._rows[index];
            const rect = this.itemLineRect(index);
            const right = row.right ? this.textWidth(row.right) : 0;
            this.changePaintOpacity(row.enabled !== false);
            const icon = TM.Stock.drawRowIcon(this, row.icon, rect);
            this.drawText(row.left, rect.x + icon, rect.y,
                rect.width - icon - (right ? right + 12 : 0));
            if (right) {
                this.drawText(row.right, rect.x, rect.y, rect.width, "right");
            }
            this.changePaintOpacity(true);
        }

        select(index) {
            super.select(index);
            if (this._onMove && this._rows) this._onMove(this.picked());
        }
    }

    // Plain lines of text. Long lines wrap, and a long page gets smaller
    // letters, so the end is never cut off.
    class Window_TmPage extends Window_Base {
        setLines(lines) {
            const text = lines.join("\n");
            if (text === this._text) return;
            this._text = text;
            this.contents.clear();
            this.resetFontSettings();
            let step = this.lineHeight();
            let rows = lines.flatMap(l => this.wrap(l));
            while (rows.length * step > this.innerHeight && step > 20) {
                step -= 2;
                this.contents.fontSize = Math.min(this.contents.fontSize,
                    step - 6);
                rows = lines.flatMap(l => this.wrap(l));
            }
            rows.forEach((row, i) => this.drawTmRow(row, i * step, step));
        }

        drawTmRow(row, y, height) {
            this.contents.drawText(row, 0, y, this.innerWidth, height);
        }

        wrap(line) {
            const rows = [""];
            for (const word of line.split(" ")) {
                const longer = rows[rows.length - 1] +
                    (rows[rows.length - 1] ? " " : "") + word;
                if (rows[rows.length - 1] &&
                    this.textWidth(longer) > this.innerWidth) rows.push(word);
                else rows[rows.length - 1] = longer;
            }
            return rows;
        }
    }

    // Title on top, a list on the left, a page and its actions on the right
    class Scene_TmTwoPane extends Scene_MenuBase {
        createPanes(tabs) {
            const width = Math.min(940, Graphics.boxWidth);
            const x = Math.floor((Graphics.boxWidth - width) / 2);
            const line = this.calcWindowHeight(1, false);
            const tabLine = this.calcWindowHeight(1, true);
            const left = 370;
            let y = this.mainAreaTop();
            this._title = new Window_Help(new Rectangle(x, y, width, line));
            this.addWindow(this._title);
            y += line;
            if (tabs) {
                this._tabs = new Window_TmTabs(
                    new Rectangle(x, y, width, tabLine));
                this.addWindow(this._tabs);
                y += tabLine;
            }
            const height = this.mainAreaTop() + this.mainAreaHeight() - y;
            const actions = this.calcWindowHeight(4, true);
            this._list = new Window_TmRows(new Rectangle(x, y, left, height));
            this._page = new Window_TmPage(new Rectangle(
                x + left, y, width - left, height - actions));
            this._actions = new Window_TmRows(new Rectangle(
                x + left, y + height - actions, width - left, actions));
            this._list.setHandler("ok", () => this.onList());
            this._actions.setHandler("ok", () => this.onAction());
            this._actions.setHandler("cancel", () => this.closeActions());
            for (const w of [this._list, this._page, this._actions]) {
                this.addWindow(w);
            }
            this._actions.deselect();
        }

        openActions() {
            this._list.deactivate();
            this._actions.select(0);
            this._actions.activate();
        }

        closeActions() {
            this._actions.deactivate();
            this._actions.deselect();
            this.refresh();
            this._list.activate();
        }
    }

    class Window_TmTabs extends Window_HorzCommand {
        makeCommandList() {
            this.addCommand("Recipes", "recipes");
            this.addCommand("Materials", "materials");
        }

        maxCols() {
            return 2;
        }

        select(index) {
            super.select(index);
            if (this._onMove) this._onMove(this.currentSymbol());
        }
    }

    //-------------------------------------------------------------------------
    // Workbench
    //-------------------------------------------------------------------------
    class Scene_TmBench extends Scene_TmTwoPane {
        create() {
            super.create();
            this._tab = "recipes";
            this._result = null;
            this.createPanes(true);
            this._tabs.setHandler("ok", () => this.enterList());
            this._tabs.setHandler("cancel", () => this.popScene());
            this._tabs._onMove = tab => {
                if (tab && tab !== this._tab) {
                    this._tab = tab;
                    this.refresh(); // first the rows of this tab
                    this._list.scrollTo(0, 0);
                }
            };
            this._list.setHandler("cancel", () => this.leaveList());
            this._list._onMove = () => this.refreshPage();
            this.refresh();
            if (state().piece) { // left on the bench earlier
                this._tabs.deactivate();
                this.openActions();
            }
            this.refresh();
        }

        enterList() {
            if (this._list.maxItems() === 0) {
                this._tabs.activate();
                return;
            }
            this._list.select(0);
            this._list.activate();
            this.refresh();
        }

        leaveList() {
            this._list.deselect();
            this._tabs.activate();
            this.refresh();
        }

        refresh() {
            this._title.setText("Workbench      Stamina: " +
                TM.Skills.stamina() + "      Gold: " +
                gold($gameParty.gold()));
            this._list.setRows(this._tab === "recipes"
                ? config().recipes.filter(r => TM.Craft.knows(r.id)).map(r => ({
                    left: r.name, icon: r.icon, value: r, right: r.keepsake ? ""
                        : "x" + qualitiesOf(r).reduce((sum, q) => sum +
                            TM.Stock.count(stockId(r.id, q.id)), 0) }))
                : config().materials.map(m => ({
                    left: m.name, icon: m.icon, value: m,
                    right: TM.Craft.count(m.id) + "/" +
                        config().storageMax })));
            this.refreshPage();
        }

        refreshPage() {
            if (!this._page || !this._list._rows) return;
            const piece = state().piece;
            const row = this._list.picked() || this._list._rows[0];
            if (piece) this.showPiece(piece);
            else if (this._result) this.showResult(this._result);
            else if (!row) this.show([], []);
            else if (row.value.needs) this.showRecipe(row.value);
            else this.showMaterial(row.value);
        }

        show(lines, actions) {
            this._page.setLines(lines);
            this._actions.setRows(actions);
        }

        //------------------------------------------------------- recipes
        showRecipe(r) {
            const lines = [r.name + (r.keepsake ? "" : ", sells for " +
                gold(r.simple ? TM.Stock.price(stockId(r.id, "plain"))
                    : TM.Stock.price(stockId(r.id, "plain")) + " to " +
                        TM.Stock.price(stockId(r.id, "master"))))];
            lines.push("Needs " + needs(r).map(([id, n]) => n + " " +
                material(id).name + " (have " + TM.Craft.count(id) + ")")
                .join(", ") + ".");
            if (r.makes) lines.push("Makes " + r.makes + ".");
            if (r.simple) {
                lines.push("No quality to choose.");
            } else {
                lines.push("On the shelf: " + qualitiesOf(r).map(q =>
                    q.name + " " + TM.Stock.count(stockId(r.id, q.id)))
                    .join(", ") + ".");
                if (bonusFor(r)) {
                    lines.push("Score bonus: +" + bonusFor(r) + ".");
                }
            }
            const row = (left, run, cost, times, quick) => {
                const why = whyNot(r, cost, times, quick);
                return { left, run, enabled: !why,
                    right: why || cost + " stamina" };
            };
            const quick = times => () => this.quick(r, times);
            const actions = r.simple
                ? [row("Make", quick(1), quickCost(), 1, true)]
                : [row("Craft by hand", () => this.begin(r), fullCost(), 1)];
            if (!r.simple && TM.Craft.crafted(r.id) > 0) {
                actions.push(row("Quick craft, Plain", quick(1),
                    quickCost(), 1, true));
                if (mod("craftBatch")) {
                    const n = bench().quickBatch;
                    actions.push(row("Quick craft x" + n, quick(n),
                        quickCost(), n, true));
                }
            }
            this.show(lines, actions);
        }

        quick(r, times) {
            const done = quickCraft(r, times);
            if (!done) return;
            sfx("metal");
            this._result = { quick: true, recipe: r, amount: done.amount,
                kept: done.kept, times };
        }

        begin(r) {
            if (startPiece(r)) sfx("cloth");
        }

        //------------------------------------------------- the three steps
        showPiece(piece) {
            const r = recipe(piece.recipe);
            const better = bench().qualities.slice(1)
                .map(q => q.name + " at " + q.from).join(", ");
            const lines = [r.name + ", step " + (piece.step + 1) + " of " +
                bench().steps.length + ": " + bench().steps[piece.step],
                "Score: " + (piece.score + piece.bonus) + (piece.bonus
                    ? " (with +" + piece.bonus + " bonus)" : "") +
                    "   Flaws: " + piece.flaws + " of " + bench().maxFlaws,
                better + "."].concat(piece.log);
            if (piece.wait) { // a miss, and Lily is here to help
                const way = bench().ways.find(w => w.id === piece.wait.way);
                const helper = TM.Craft.helper;
                const answer = yes => () => {
                    piece.wait.answer = yes;
                    this.work(way);
                };
                this.show(lines.concat(way.name + ": missed.",
                    helper ? helper.offer() : ""), [
                    { left: "Let her try", run: answer("yes"),
                        enabled: !!helper && helper.ready(),
                        right: chanceOf(way) + "%, +" + way.points },
                    { left: "Leave the flaw", run: answer("no") }]);
                return;
            }
            this.show(lines, bench().ways.map(way => ({
                left: way.name, run: () => this.work(way),
                right: chanceOf(way) + "%, +" + way.points })));
        }

        work(way) {
            const flaws = state().piece.flaws;
            const result = workPiece(way);
            const missed = result ? result.ruined
                : state().piece.flaws > flaws || !!state().piece.wait;
            sfx(missed ? "buzzer" : result ? "coin" : "metal");
            this._result = result;
        }

        showResult(result) {
            const r = result.recipe;
            const lines = (result.log || []).slice();
            if (result.ruined) {
                lines.push("The piece is ruined.", result.back
                    ? "You keep " + result.back + "." : "Nothing can be saved.");
            } else if (result.quick) {
                lines.push("Made " + result.amount + " " + r.name + ".");
            } else {
                lines.push("Score " + result.score + ": " +
                    result.quality.name + "!", goodsName(r, result.quality) +
                    " sells for " + gold(TM.Stock.price(
                    stockId(r.id, result.quality.id))) + ".");
            }
            if (result.kept) lines.push("You saved 1 " + result.kept + ".");
            const again = () => {
                this._result = null;
                if (result.quick) this.quick(r, result.times);
                else this.begin(r);
            };
            const why = whyNot(r, result.quick ? quickCost() : fullCost(),
                result.quick ? result.times : 1, !!result.quick);
            this.show(lines, [
                { left: "Done", run: "close" },
                { left: "Make another", run: again, enabled: !why,
                    right: why || "" }]);
        }

        //------------------------------------------------- materials
        showMaterial(m) {
            const id = shelfId(m.id);
            const shelf = TM.Stock.count(id);
            const have = TM.Craft.count(m.id);
            const room = Math.max(0, TM.Stock.maxStock() - shelf);
            const move = (label, amount, back) => ({
                left: label, enabled: amount > 0, right: "" + amount,
                run: () => {
                    if (back) {
                        for (let i = 0; i < amount; i++) TM.Stock.take(id);
                        TM.Craft.give(m.id, amount);
                    } else if (TM.Craft.take(m.id, amount)) {
                        TM.Stock.put(id, amount);
                    }
                    sfx("cloth");
                }
            });
            const used = config().recipes.filter(r =>
                r.needs[m.id] && TM.Craft.knows(r.id)).map(r => r.name);
            this.show([m.name + ", worth " + gold(m.value),
                "In storage: " + have + " of " + config().storageMax +
                    ".   On the goods display: " + shelf + ".",
                m.find ? "A find. You can only sell it."
                    : used.length ? "Used for " + used.join(", ") + "."
                        : "You know no recipe that uses it yet."], [
                move("Put 1 on display", Math.min(1, have, room)),
                move("Put all that fit", Math.min(have, room)),
                move("Take 1 back", Math.min(1, shelf,
                    TM.Craft.room(m.id)), true),
                move("Take all back", Math.min(shelf,
                    TM.Craft.room(m.id)), true)]);
        }

        //------------------------------------------------- input
        onList() {
            this.openActions();
        }

        onAction() {
            const run = this._actions.picked().run;
            if (run === "close") {
                this.closeActions();
                return;
            }
            const phase = () => state().piece ? 1 : this._result ? 2 : 0;
            const before = phase();
            run();
            this.refresh();
            if (before !== phase()) { // so "Done" is picked, not the last way
                this._actions.select(0);
            }
            this._actions.activate();
        }

        closeActions() {
            if (state().piece) { // it waits on the bench
                this.popScene();
                return;
            }
            const resumed = this._list.index() < 0;
            this._result = null;
            super.closeActions();
            if (resumed) { // the piece was already here when you came
                this._list.deactivate();
                this.leaveList();
            }
        }
    }

    //-------------------------------------------------------------------------
    // Special orders at the open book
    //-------------------------------------------------------------------------
    class Scene_TmOrders extends Scene_TmTwoPane {
        create() {
            super.create();
            this._done = null;
            this.createPanes(false);
            this._list.setHandler("cancel", () => this.popScene());
            this._list._onMove = () => this.refreshPage();
            this.refresh();
            this._list.select(0);
            this._list.activate();
        }

        refresh() {
            this._title.setText("Special orders      " + state().orders.length +
                " of " + orderSlots() + " open      Gold: " +
                gold($gameParty.gold()));
            this._list.setRows(state().orders.map(o => ({
                left: recipe(o.recipe).name, icon: recipe(o.recipe).icon,
                right: gold(orderPay(o)),
                value: o })));
            this.refreshPage();
        }

        refreshPage() {
            if (!this._page) return;
            const row = this._list.picked();
            const order = row && row.value;
            if (this._done) {
                this._page.setLines(["You send off the " + this._done.name +
                    ".", "Payment: " + gold(this._done.pay) + "."]);
                this._actions.setRows([{ left: "Done", run: "close" }]);
            } else if (!order) {
                this._page.setLines(["No letters today.",
                    "A new order comes every " + rules().everyDays +
                    " days. People only ask for things you can make."]);
                this._actions.setRows([]);
            } else {
                this.showOrder(order);
            }
        }

        showOrder(order) {
            const letter = rules().letters[order.letter] || rules().letters[0];
            const q = quality(order.quality);
            const top = rank(q.id) === bench().qualities.length - 1;
            const left = order.until - TM.Time.day();
            const id = pieceFor(order);
            this._page.setLines([letter.from + " writes:",
                "\"" + letter.text + "\"",
                "Wants: " + recipe(order.recipe).name + ", " + q.name +
                    (top ? "." : " or better."),
                "Pays " + gold(orderPay(order)) + ".",
                left > 0 ? "Open for " + left + (left === 1 ? " more day."
                    : " more days.") : "Closes at the end of today."]);
            this._actions.setRows([
                { left: "Send " + (id ? TM.Stock.item(id).name
                    : recipe(order.recipe).name),
                run: () => { this._done = fillOrder(order); },
                enabled: !!id, right: id ? "" : "None ready" },
                { left: "Back", run: "close" }]);
        }

        onList() {
            if (state().orders.length === 0) {
                this._list.activate();
                return;
            }
            this.openActions();
        }

        onAction() {
            const run = this._actions.picked().run;
            if (run === "close") {
                this.closeActions();
                return;
            }
            run();
            if (this._done) sfx("coin");
            this.refresh();
            this._actions.select(0);
            this._actions.activate();
        }

        closeActions() {
            this._done = null;
            super.closeActions();
        }
    }

    TM.Craft.Scenes = { bench: Scene_TmBench, orders: Scene_TmOrders };
    // The list, page and two-pane screen, for other TM_ plugins (TM_Mercs)
    TM.Craft.Parts = { Rows: Window_TmRows, Page: Window_TmPage,
        TwoPane: Scene_TmTwoPane };

    //-------------------------------------------------------------------------
    // Event commands
    //-------------------------------------------------------------------------
    const say = (interpreter, text) => {
        $gameMessage.add(text);
        interpreter.setWaitMode("message");
    };

    PluginManager.registerCommand(PLUGIN, "openBench", function() {
        if (!isOpen("bench")) say(this, "The workbench is covered.");
        else if (shiftRuns()) say(this, "Finish the shift first.");
        else SceneManager.push(Scene_TmBench);
    });

    PluginManager.registerCommand(PLUGIN, "openOrders", function() {
        updateOrders();
        if (!isOpen("orders")) say(this, "There are no letters.");
        else if (shiftRuns()) say(this, "Finish the shift first.");
        else SceneManager.push(Scene_TmOrders);
    });

    PluginManager.registerCommand(PLUGIN, "testMaterials", args => {
        const amount = Number(args.amount || 10);
        for (const m of config().materials) {
            TM.Craft.give(m.id, amount - TM.Craft.count(m.id));
        }
        const all = String(args.recipes) !== "false";
        if (all) config().recipes.forEach(r => TM.Craft.learn(r.id));
        $gameMessage.add("TEST: materials filled up to " + amount +
            (all ? ", and every recipe learned." : "."));
    });
})();
