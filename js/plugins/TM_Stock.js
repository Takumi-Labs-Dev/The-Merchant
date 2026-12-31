//=============================================================================
// TM_Stock.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.5.1 Shop and tavern stock, restocking, prices, cash box.
 * @author Takumi Labs
 * @orderAfter TM_Time
 *
 * @help TM_Stock.js
 *
 * Load order: TM_SplitScreen, TM_Time, TM_Stock, TM_Shift.
 * Needs data/TM_Items.json (items, prices, chances, starting gold).
 *
 * EVENTS
 *   Sacks and crates: plugin command "Open restock menu".
 *   Cash box: plugin command "Show earnings".
 *
 * Restocking works at Dawn and Night (TM_Time). Shop and tavern stock are
 * counted separately.
 *
 * SAFETY NET: if a station has nothing to sell and you cannot afford its
 * cheapest item, its crates give you some of that item free. Once a day.
 *
 * SKILLS (TM_Skills, optional): stock cap, restock discount, safety net,
 * profit by item and bonuses to price and tip rolls. An item with "skill" in
 * TM_Items.json appears once a skill with that effect value is learned.
 *
 * CRAFTING (TM_Craft, optional): crafted goods share the displays, and the
 * supplier sells materials in the shop restock menu.
 *
 * ICONS: "icon" in TM_Items.json and TM_Craft.json. Numbers below 10000 are
 * icons in MZ's own IconSet. 10000 and up are icons in
 * img/tm_icons/TM_Icons.png, 32x32 each and 16 to a row: 10000 is the first,
 * 10016 starts the second row. Both kinds work wherever MZ draws an icon,
 * also as \I[10000] in messages. 0 is no icon.
 *
 * Script calls
 *   TM.Stock.items(station)  item(id)  count(id)  has(id)  price(id)
 *   TM.Stock.unlocked(id)    maxStock()   recordItem(station, id, gold)
 *   TM.Stock.take(id)        buy(id, amount)
 *   TM.Stock.put(id, amount) adds finished work, even above the cap
 *   TM.Stock.shelf(station)  items() plus goods added by other plugins
 *   TM.Stock.addGoods(fn)    fn() lists extra goods, same fields as in
 *                            TM_Items.json. "joins" is the id of the item
 *                            whose display they share. They have no cost.
 *   TM.Stock.addSupplies(fn) fn() lists extra rows for the restock menu:
 *                            {id, name, cost, station, category, count(),
 *                            room(), add(n)}. They are not shelf stock.
 *   TM.Stock.quote(budget, choice, price, tipMultiplier, mods)
 *   TM.Stock.recordSale(station, gold, tip)
 *   TM.Stock.reputation(station)   addReputation(station, amount)
 *
 * Saved data: $gameSystem.tm.stock (stock, earnings, reputation)
 *
 * @command openRestock
 * @text Open restock menu
 *
 * @arg station
 * @type select
 * @option shop
 * @option tavern
 * @default shop
 *
 * @arg category
 * @desc Blank sells everything. Shop: food, dry, arms, arcane. Tavern: cellar, kitchen.
 * @type string
 *
 * @command showEarnings
 * @text Show earnings (cash box)
 */

var TM = TM || {};
TM.Stock = TM.Stock || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Stock";
    const STATIONS = { shop: "Shop", tavern: "Tavern" };

    //-------------------------------------------------------------------------
    // Data file
    //-------------------------------------------------------------------------
    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmItems", "TM_Items.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmItems;
    };

    const config = () => window.$dataTmItems;

    //-------------------------------------------------------------------------
    // Icons from our own sheet, so MZ's IconSet stays as it is
    //-------------------------------------------------------------------------
    const ICON_BASE = 10000;
    const ICON_SIZE = 32;
    const ICON_COLUMNS = 16;
    let iconSheet = null;
    // Kept here because MZ empties its own image cache between scenes
    const icons = () => iconSheet = iconSheet ||
        Bitmap.load("img/tm_icons/TM_Icons.png");

    const _Scene_Boot_start = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        icons(); // ready long before the first menu opens
        _Scene_Boot_start.call(this);
    };

    const _drawIcon = Window_Base.prototype.drawIcon;
    Window_Base.prototype.drawIcon = function(iconIndex, x, y) {
        if (!(iconIndex >= ICON_BASE)) {
            _drawIcon.call(this, iconIndex, x, y);
            return;
        }
        if (!icons().isReady()) return; // missing file: no icon, no crash
        const cell = iconIndex - ICON_BASE;
        this.contents.blt(icons(), (cell % ICON_COLUMNS) * ICON_SIZE,
            Math.floor(cell / ICON_COLUMNS) * ICON_SIZE,
            ICON_SIZE, ICON_SIZE, x, y);
    };

    // Draws an item's icon in a list row and returns the width it takes
    TM.Stock.drawRowIcon = (window, icon, rect) => {
        if (!icon) return 0;
        window.drawIcon(icon, rect.x,
            rect.y + Math.floor((rect.height - ICON_SIZE) / 2));
        return ICON_SIZE + 6;
    };
    // Skill values from both trees. 0 without TM_Skills.
    const skill = key => TM.Skills && TM.Skills.both ? TM.Skills.both(key) : 0;

    const _setupNewGame = DataManager.setupNewGame;
    DataManager.setupNewGame = function() {
        _setupNewGame.call(this);
        const missing = config().startGold - $gameParty.gold();
        if (missing > 0) $gameParty.gainGold(missing);
    };

    //-------------------------------------------------------------------------
    // Saved data
    //-------------------------------------------------------------------------
    const saved = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const data = $gameSystem.tm.stock = $gameSystem.tm.stock || {};
        data.shop = data.shop || data.qty || {}; // qty: old stand-in
        delete data.qty;
        data.tavern = data.tavern || {};
        data.credit = data.credit || {};
        data.reputation = data.reputation || {};
        return data;
    };

    //-------------------------------------------------------------------------
    // Stock
    //-------------------------------------------------------------------------
    TM.Stock.items = station => config().items.filter(
        i => !station || i.station === station);
    const goods = [];
    const supplies = [];
    TM.Stock.addGoods = fn => goods.push(fn);
    TM.Stock.addSupplies = fn => supplies.push(fn);
    const listed = (sources, station) => sources.flatMap(fn => fn())
        .filter(i => !station || i.station === station);

    TM.Stock.shelf = station =>
        TM.Stock.items(station).concat(listed(goods, station));
    TM.Stock.item = id => config().items.find(i => i.id === id) ||
        listed(goods).find(i => i.id === id) || null;
    const supply = id => listed(supplies).find(i => i.id === id) || null;

    TM.Stock.count = id => {
        const item = TM.Stock.item(id);
        if (!item) return 0;
        const shelf = saved()[item.station];
        if (shelf[id] === undefined) shelf[id] = item.start || 0;
        return shelf[id];
    };

    // Stock saved above the cap is never thrown away
    const setCount = (item, value) => {
        const cap = Math.max(TM.Stock.maxStock(), TM.Stock.count(item.id));
        saved()[item.station][item.id] = Math.max(0, Math.min(cap, value));
    };

    TM.Stock.maxStock = () => config().maxStock + skill("maxStock");
    TM.Stock.unlocked = id => {
        const item = TM.Stock.item(id);
        return !!item && (!item.skill || skill(item.skill) > 0);
    };

    TM.Stock.has = id => TM.Stock.count(id) > 0;
    TM.Stock.price = id => (TM.Stock.item(id) || { price: 0 }).price;

    TM.Stock.take = id => {
        if (!TM.Stock.has(id)) return false;
        setCount(TM.Stock.item(id), TM.Stock.count(id) - 1);
        return true;
    };

    // Puts one back (unused tray items). No cost.
    TM.Stock.give = id => {
        const item = TM.Stock.item(id);
        if (item) setCount(item, TM.Stock.count(id) + 1);
    };

    // Adds finished work, even above the cap: it is never thrown away
    TM.Stock.put = (id, amount) => {
        const item = TM.Stock.item(id);
        if (item) {
            const count = TM.Stock.count(id);
            saved()[item.station][id] = count + amount;
        }
    };

    TM.Stock.maxBuy = id => {
        const extra = supply(id);
        const item = extra || TM.Stock.item(id);
        if (!item || !item.cost) return 0; // crafted goods are not for sale
        const room = extra ? extra.room()
            : TM.Stock.maxStock() - TM.Stock.count(id);
        return Math.max(0, Math.min(room,
            Math.floor($gameParty.gold() / item.cost)));
    };

    TM.Stock.buy = (id, amount = 1) => {
        if (amount < 1 || amount > TM.Stock.maxBuy(id)) return false;
        const extra = supply(id);
        const item = extra || TM.Stock.item(id);
        const paid = item.cost * amount - discountOn(item.cost, amount);
        $gameParty.loseGold(paid);
        if (extra) extra.add(amount);
        else setCount(item, TM.Stock.count(id) + amount);
        ledger().today[item.station].spent += paid;
        itemEntry(item.station, id).spent += paid;
        return true;
    };

    // Restock discount in percent for this many of one item
    TM.Stock.discount = amount => skill("restockDiscount") +
        (amount >= 10 ? skill("bulkDiscount") : 0);

    // Small discounts are saved up until they make a whole coin
    const discountOn = (cost, amount) => {
        const percent = TM.Stock.discount(amount);
        return percent > 0
            ? TM.Skills.carry("rebate", cost * amount * percent / 100) : 0;
    };

    // Returns the free item and amount, or null if not needed
    TM.Stock.safetyNet = station => {
        const items = TM.Stock.items(station).filter(
            i => TM.Stock.unlocked(i.id));
        if (items.length === 0 ||
            TM.Stock.shelf(station).some(i => TM.Stock.has(i.id))) {
            return null;
        }
        const item = items.reduce((a, b) => (b.cost < a.cost ? b : a));
        const credit = saved().credit;
        if ($gameParty.gold() >= item.cost ||
            credit[station] === TM.Time.day()) {
            return null;
        }
        credit[station] = TM.Time.day();
        const amount = config().safetyNetAmount + skill("safetyBonus");
        setCount(item, amount);
        return { item, amount };
    };

    //-------------------------------------------------------------------------
    // Prices
    //-------------------------------------------------------------------------
    TM.Stock.pricing = () => config().pricing;

    TM.Stock.rollBudget = (price, strength) => {
        const p = config().pricing;
        const spread = p.budgetMin + Math.random() * (p.budgetMax - p.budgetMin);
        return Math.round(price * spread * strength);
    };

    // What a price choice would do. Rolls the dice, changes nothing.
    // mods: skill bonuses from TM.Skills.quoteMods, may be left out
    TM.Stock.quote = (budget, choice, price, tipMultiplier, mods = {}) => {
        const p = config().pricing;
        const chance = percent => Math.random() * 100 < percent;
        const sale = (gold, tip = 0) => ({ result: "sale", gold, tip });
        const refused = { result: "refused", gold: 0, tip: 0 };

        if (choice === "fair") { // always accepted
            const roll = () => chance(p.tipChance + (mods.tipChance || 0))
                ? Math.round(price * p.tipRate * tipMultiplier) : 0;
            return sale(price, roll() + (mods.doubleTip ? roll() : 0));
        }
        if (choice === "haggle") {
            const high = Math.round(price * p.haggleWin);
            if (chance(p.haggleChance + (mods.haggleChance || 0)) &&
                high <= budget) return sale(high);
            const low = Math.round(price * p.haggleLose);
            if (low <= budget) return sale(low);
            return mods.haggleSafety ? sale(price) : refused;
        }
        if (choice === "overcharge") {
            const amount = Math.round(price * p.overcharge);
            return amount <= budget &&
                chance(p.overchargeChance + (mods.overchargeChance || 0))
                ? sale(amount) : refused;
        }
        return { result: "turnaway", gold: 0, tip: 0 };
    };

    //-------------------------------------------------------------------------
    // Earnings
    //-------------------------------------------------------------------------
    const emptyDay = () => ({
        shop: { sales: 0, tips: 0, spent: 0, items: {} },
        tavern: { sales: 0, tips: 0, spent: 0, items: {} }
    });

    const ledger = () => {
        const data = saved();
        const day = TM.Time.day();
        if (!data.ledger || data.ledger.day !== day) {
            const last = data.ledger && data.ledger.day === day - 1
                ? data.ledger.today : null;
            data.ledger = { day, today: emptyDay(), yesterday: last };
        }
        return data.ledger;
    };

    const itemEntry = (station, id) => {
        const entry = ledger().today[station];
        entry.items = entry.items || {}; // saves made before v0.4
        return entry.items[id] = entry.items[id] || { sales: 0, spent: 0 };
    };

    TM.Stock.recordItem = (station, id, gold) => {
        itemEntry(station, id).sales += gold;
    };

    TM.Stock.recordSale = (station, gold, tip) => {
        const entry = ledger().today[station];
        entry.sales += gold;
        entry.tips += tip;
    };

    //-------------------------------------------------------------------------
    // Reputation (only the tavern uses it in the beta). Never below 0.
    //-------------------------------------------------------------------------
    TM.Stock.reputation = station => saved().reputation[station] || 0;

    TM.Stock.addReputation = (station, amount) => {
        const value = Math.max(0, TM.Stock.reputation(station) + amount);
        saved().reputation[station] = value;
        return value;
    };

    const net = e => e.sales + e.tips - e.spent;

    const earningsLines = () => {
        const book = ledger();
        const lines = Object.keys(STATIONS).map(key => {
            const e = book.today[key];
            return STATIONS[key] + ": sales " + e.sales + ", tips " + e.tips +
                ", stock -" + e.spent + " = " + net(e) + "G";
        });
        if (book.yesterday) {
            lines.push("Yesterday: " +
                (net(book.yesterday.shop) + net(book.yesterday.tavern)) + "G");
        }
        // One title line keeps the message inside the four-line window
        return ["Today's earnings     Tavern reputation: " +
            TM.Stock.reputation("tavern")].concat(lines);
    };

    TM.Stock.earningsLines = earningsLines;

    // Today's profit by item, three to a line (Neat Books)
    const itemPages = () => {
        const parts = [];
        for (const key of Object.keys(STATIONS)) {
            const items = ledger().today[key].items || {};
            for (const [id, e] of Object.entries(items)) {
                const name = (supply(id) || TM.Stock.item(id) ||
                    { name: id }).name;
                const profit = e.sales - e.spent;
                parts.push(name + " " + (profit > 0 ? "+" : "") + profit);
            }
        }
        const lines = [];
        for (let i = 0; i < parts.length; i += 3) {
            lines.push(parts.slice(i, i + 3).join("   "));
        }
        const pages = [];
        for (let i = 0; i < lines.length; i += 3) {
            pages.push(["Profit by item today (G)"]
                .concat(lines.slice(i, i + 3)));
        }
        return pages;
    };

    TM.Stock.sayEarnings = () => {
        $gameMessage.add(earningsLines().join("\n"));
        if (!skill("itemBooks")) return;
        for (const page of itemPages()) {
            $gameMessage.newPage();
            $gameMessage.add(page.join("\n"));
        }
    };

    //-------------------------------------------------------------------------
    // Restock menu
    //-------------------------------------------------------------------------
    class Window_TmStockList extends Window_Selectable {
        initialize(rect) {
            super.initialize(rect);
            this._items = [];
        }

        setItems(items) {
            this._items = items;
            this.refresh();
        }

        maxItems() {
            return this._items ? this._items.length : 0;
        }

        item() {
            return this._items[this.index()];
        }

        isEnabled(item) {
            return !!item && TM.Stock.maxBuy(item.id) > 0;
        }

        isCurrentItemEnabled() {
            return this.isEnabled(this.item());
        }

        drawItem(index) {
            const item = this._items[index];
            const rect = this.itemLineRect(index);
            const half = Math.floor(rect.width / 2);
            this.changePaintOpacity(this.isEnabled(item));
            const icon = TM.Stock.drawRowIcon(this, item.icon, rect);
            this.drawText(item.name, rect.x + icon, rect.y, half - icon - 6);
            this.drawText("Have " + (item.count ? item.count()
                : TM.Stock.count(item.id)),
                rect.x + half, rect.y, half / 2);
            this.drawText(item.cost + TextManager.currencyUnit,
                rect.x + half, rect.y, rect.width - half, "right");
            this.changePaintOpacity(true);
        }
    }

    class Scene_TmRestock extends Scene_MenuBase {
        prepare(station, category) {
            this._station = station;
            this._category = category;
        }

        create() {
            super.create();
            const width = Math.min(720, Graphics.boxWidth);
            const x = (Graphics.boxWidth - width) / 2;
            const top = this.mainAreaTop();
            const titleHeight = this.calcWindowHeight(1, false);
            this._titleWindow = new Window_Help(
                new Rectangle(x, top, width, titleHeight));
            this.addWindow(this._titleWindow);

            const rect = new Rectangle(x, top + titleHeight, width,
                Math.min(this.calcWindowHeight(8, true),
                    this.mainAreaHeight() - titleHeight));
            const list = this._listWindow = new Window_TmStockList(rect);
            list.setHandler("ok", this.onPick.bind(this));
            list.setHandler("cancel", this.popScene.bind(this));
            this.addWindow(list);

            const number = this._numberWindow = new Window_ShopNumber(rect);
            number.setHandler("ok", this.onBuy.bind(this));
            number.setHandler("cancel", this.backToList.bind(this));
            number.hide();
            this.addWindow(number);

            list.setItems(TM.Stock.items(this._station).filter(
                i => TM.Stock.unlocked(i.id))
                .concat(listed(supplies, this._station)).filter(
                    i => !this._category || i.category === this._category));
            list.select(0);
            list.activate();
            this.refreshTitle();
        }

        refreshTitle() {
            this._titleWindow.setText(STATIONS[this._station] +
                " restock      Gold: " + $gameParty.gold() +
                TextManager.currencyUnit + (TM.Stock.discount(1)
                    ? "      Discount " + TM.Stock.discount(1) + "%" : ""));
        }

        onPick() {
            const item = this._listWindow.item();
            const number = this._numberWindow;
            number.setup({ name: item.name, iconIndex: item.icon || 0 },
                TM.Stock.maxBuy(item.id), item.cost);
            number.setCurrencyUnit(TextManager.currencyUnit);
            this._listWindow.hide();
            number.show();
            number.activate();
        }

        onBuy() {
            if (TM.Stock.buy(this._listWindow.item().id,
                this._numberWindow.number())) {
                SoundManager.playShop();
            }
            this.backToList();
        }

        backToList() {
            this._numberWindow.hide();
            this._numberWindow.deactivate();
            this._listWindow.show();
            this._listWindow.refresh();
            this._listWindow.activate();
            this.refreshTitle();
        }
    }

    //-------------------------------------------------------------------------
    // Event commands
    //-------------------------------------------------------------------------
    const say = (interpreter, lines) => {
        $gameMessage.add(lines.join("\n"));
        interpreter.setWaitMode("message");
    };

    TM.Stock.openRestock = (interpreter, station = "shop", category = "") => {
        const gift = TM.Stock.safetyNet(station);
        if (gift) {
            say(interpreter, ["Your shelves and purse are empty.",
                "A neighbor leaves you " + gift.amount + " " +
                gift.item.name + "."]);
        } else if (!TM.Time.canRestock()) {
            say(interpreter, ["You can restock only at Dawn or Night."]);
        } else {
            SceneManager.push(Scene_TmRestock);
            SceneManager.prepareNextScene(station, category);
        }
    };

    PluginManager.registerCommand(PLUGIN, "openRestock", function(args) {
        TM.Stock.openRestock(this, args.station || "shop",
            String(args.category || "").trim());
    });

    PluginManager.registerCommand(PLUGIN, "showEarnings", function() {
        TM.Stock.sayEarnings();
        this.setWaitMode("message");
    });
})();
