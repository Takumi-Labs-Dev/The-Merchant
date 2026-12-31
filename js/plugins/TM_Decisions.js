//=============================================================================
// TM_Decisions.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.1.1 Decision cards at Lily's station.
 * @author Takumi Labs
 * @base TM_Traits
 * @orderAfter TM_Traits
 * @orderAfter TM_Outfit
 *
 * @help TM_Decisions.js
 *
 * Load order: below TM_Outfit, above TM_Scenes.
 * Needs data/TM_Decisions.json and TM_Lily v0.6.
 *
 * Now and then something at Lily's station needs a choice. A badge appears on
 * the side panel and she stops serving until it is answered. There is no
 * timer, and your own customers are never interrupted: the card opens only
 * when you click the badge or press its key (C). A customer you are talking
 * to waits meanwhile, and speaks again after the card.
 *
 * ANSWERS
 *   One of the 2 or 3 choices. A Submissive Lily follows it. A Dominant Lily
 *   may do it her own way (part of the income is lost) or refuse (all of it),
 *   and patron respect drops. Affection and trust make that rarer.
 *   Watch her handle it: her station opens large and she decides.
 *   Let her decide: she decides, and you read about it in her events.
 * A card still open when her shift ends, or when you join her, is hers.
 *
 * HOW SHE DECIDES: each choice has a "lean" in the data file, points for her
 * traits, outfit (work, showy), mood (goodMood, badMood), being tired,
 * affection, strain and heat. She takes the highest after a small roll.
 *
 * EFFECTS of a choice: gold, tip, mood, stamina, reputation, respect,
 * affection, trust, strain, heat, stock {item: amount}, sellPct (sells the
 * crafted item for this percent of its price). gold and tip may be [min, max].
 * "push": true builds more Strain in a Submissive Lily.
 * All luck is rolled when the card appears and saved with it.
 *
 * Script calls
 *   TM.Decisions.pending()         the open card, or null
 *   TM.Decisions.respect()         addRespect(n)      0 to 100
 *   TM.Decisions.raise(cardId)     puts a card up now, for testing
 *   TM.Decisions.addBadge(fn)      fn() returns null or {text, run}
 *
 * Saved data: $gameSystem.tm.decisions
 *
 * @command testCard
 * @text TEST: show a card
 * @desc Testing only. Needs a running shift that Lily works.
 * @arg card
 * @text Card id (empty: any)
 * @type string
 *
 * @param keyCode
 * @text Badge key code
 * @desc 67 is C. 0 turns the key off.
 * @type number
 * @default 67
 */

var TM = TM || {};
TM.Decisions = TM.Decisions || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Decisions";
    const params = PluginManager.parameters(PLUGIN);
    const KEY = params.keyCode === undefined || params.keyCode === ""
        ? 67 : Number(params.keyCode);
    if (KEY && !Input.keyMapper[KEY]) Input.keyMapper[KEY] = "tmBadge";
    const KEY_NAME = KEY >= 65 && KEY <= 90 ? String.fromCharCode(KEY) : "";

    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmDecisions", "TM_Decisions.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmDecisions;
    };

    const config = () => window.$dataTmDecisions;
    const cardOf = id => config().cards.find(c => c.id === id) || null;
    const randomOf = list => list[Math.floor(Math.random() * list.length)];
    const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

    //-------------------------------------------------------------------------
    // Saved data (plain objects only)
    //-------------------------------------------------------------------------
    const state = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const d = $gameSystem.tm.decisions = $gameSystem.tm.decisions || {};
        if (d.respect === undefined) d.respect = config().respectStart;
        if (d.pending === undefined) d.pending = null;
        d.recent = d.recent || [];
        d.log = d.log || [];
        d.shift = d.shift || { id: "", count: 0 };
        if (d.pending && !cardOf(d.pending.id)) d.pending = null;
        return d;
    };

    TM.Decisions.pending = () => state().pending;
    TM.Decisions.respect = () => state().respect;
    TM.Decisions.addRespect = n => {
        const d = state();
        d.respect = clamp(d.respect + n, 0, 100);
    };

    // The systems below may be missing
    const affection = () => TM.Story && TM.Story.affection
        ? TM.Story.affection() : 10;
    const trust = () => TM.Story && TM.Story.trust ? TM.Story.trust() : 10;
    const strain = () => TM.Scenes && TM.Scenes.strain
        ? TM.Scenes.strain() : 0;
    const heat = () => TM.Scenes && TM.Scenes.roomHeat
        ? TM.Scenes.roomHeat() : 0;

    //-------------------------------------------------------------------------
    // Raising a card, during her tick
    //-------------------------------------------------------------------------
    // What a card needs, filled into its text. null: not possible now.
    const craftedItem = () => randomOf(TM.Stock.shelf("shop").filter(
        i => i.recipe && TM.Stock.has(i.id)));
    const openOrder = () => {
        const orders = ($gameSystem.tm.craft || {}).orders || [];
        const known = window.$dataTmCraft ? window.$dataTmCraft.recipes : [];
        const order = randomOf(orders);
        return order ? known.find(r => r.id === order.recipe) : null;
    };
    const mercenary = () => TM.Mercs && TM.Mercs.list
        ? randomOf(TM.Mercs.list().filter(m => !m.away && !m.resting)) : null;

    const NEEDS = {
        crafted: () => {
            const item = craftedItem();
            return item ? { item: item.name, itemId: item.id } : null;
        },
        order: () => {
            const recipe = openOrder();
            return recipe ? { recipe: recipe.name } : null;
        },
        merc: () => {
            const merc = mercenary();
            return merc ? { merc: merc.name } : null;
        }
    };

    const fits = (card, station) =>
        (card.station === "any" || card.station === station) &&
        (!card.needs || !!NEEDS[card.needs]());

    const raise = card => {
        const d = state();
        d.pending = { id: card.id, station: TM.Lily.queue().station,
            vars: card.needs ? NEEDS[card.needs]() : {},
            rolls: Array.from({ length: 8 }, () => Math.random()) };
        d.shift.count += 1;
        d.recent = [card.id].concat(d.recent).slice(0, 6);
        TM.Lily.setState("waiting", "standing");
        if (TM.Sound) TM.Sound.play("order");
    };

    const hasWork = queue => !!queue && queue.customers.some(c => !c.result);

    const maybeRaise = () => {
        const queue = TM.Lily.queue();
        if (!hasWork(queue) || !TM.Queue.current(queue)) return;
        if (TM.Scenes && TM.Scenes.busy && TM.Scenes.busy()) return;
        const d = state();
        const id = queue.customers[0].id;
        if (d.shift.id !== id) d.shift = { id, count: 0 };
        if (d.shift.count >= config().maxPerShift ||
            Math.random() * 100 >= config().cardChance) return;
        const list = config().cards.filter(c => fits(c, queue.station) &&
            !d.recent.includes(c.id));
        if (list.length > 0) raise(randomOf(list));
    };

    TM.Decisions.raise = id => {
        const queue = TM.Lily.queue();
        if (!hasWork(queue) || state().pending) return false;
        const list = config().cards.filter(c => (!id || c.id === id) &&
            fits(c, queue.station));
        if (list.length === 0) return false;
        raise(randomOf(list));
        return true;
    };

    // She waits while a card is open. Anyone she misses is served later.
    const _tick = TM.Lily.tick;
    TM.Lily.tick = function() {
        if (state().pending) return;
        _tick.apply(this, arguments);
        maybeRaise();
    };

    //-------------------------------------------------------------------------
    // What she would do herself
    //-------------------------------------------------------------------------
    const leanScore = (choice, roll) => {
        const rule = config().lean;
        const view = TM.Lily.view();
        const has = {
            goodMood: view.mood >= rule.goodMoodFrom ? 1 : 0,
            badMood: view.mood < rule.badMoodBelow ? 1 : 0,
            tired: view.stamina < rule.tiredBelow ? 1 : 0,
            affection: affection() / rule.affectionFull,
            strain: strain() / 100,
            heat: heat() / 100
        };
        for (const id of TM.Traits.tags()) has[id] = 1;
        if (TM.Outfit && TM.Outfit.id) has[TM.Outfit.id()] = 1;
        let points = 0;
        for (const [key, n] of Object.entries(choice.lean || {})) {
            points += n * (has[key] || 0);
        }
        return points * rule.perPoint + roll * rule.random;
    };

    const herChoice = (card, rolls) => {
        const scores = card.choices.map((c, i) => leanScore(c, rolls[2 + i]));
        return scores.indexOf(Math.max(...scores));
    };

    //-------------------------------------------------------------------------
    // Effects
    //-------------------------------------------------------------------------
    const between = (value, roll) => Array.isArray(value)
        ? Math.round(value[0] + roll * (value[1] - value[0])) : value || 0;
    const signed = n => (n > 0 ? "+" : "") + n;

    // Returns a short list of what changed, for the message
    const apply = (choice, pending, incomePct) => {
        const e = choice.effects || {};
        const said = [];
        const share = n => n > 0 ? Math.round(n * incomePct / 100) : n;
        let gold = share(between(e.gold, pending.rolls[5]));
        const tip = share(between(e.tip, pending.rolls[6]));
        const item = pending.vars.itemId;
        if (e.sellPct && item && TM.Stock.take(item)) {
            gold += share(Math.round(TM.Stock.price(item) * e.sellPct / 100));
        }
        gold = Math.max(-$gameParty.gold(), gold); // never below zero
        if (gold || tip) {
            TM.Lily.earn(gold, tip);
            said.push(signed(gold + tip) + TextManager.currencyUnit);
        }
        for (const [id, amount] of Object.entries(e.stock || {})) {
            for (let i = 0; i < -amount; i++) TM.Stock.take(id);
        }
        if (e.mood || e.stamina) {
            TM.Lily.boost(e.stamina || 0, e.mood || 0);
            if (e.mood) said.push("Mood " + signed(e.mood));
        }
        if (e.reputation) {
            TM.Stock.addReputation("tavern", e.reputation);
            said.push("Reputation " + signed(e.reputation));
        }
        if (e.respect) {
            TM.Decisions.addRespect(e.respect);
            said.push("Respect " + signed(e.respect));
        }
        if (TM.Story && TM.Story.addAffection) {
            if (e.affection) TM.Story.addAffection(e.affection, "choice");
            if (e.trust) TM.Story.addTrust(e.trust, "choice");
        }
        if (TM.Scenes && TM.Scenes.addHeat && e.heat) {
            TM.Scenes.addHeat(e.heat);
        }
        return said;
    };

    // Strain only builds when the order was yours
    const addStrain = (choice, ordered) => {
        const e = choice.effects || {};
        if (!e.strain || !(TM.Scenes && TM.Scenes.addStrain)) return;
        TM.Scenes.addStrain(e.strain, ordered && e.push);
    };

    const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g,
        (all, key) => vars[key] === undefined ? all : vars[key]);

    // choice: a number, or null when she decides. Returns what to show.
    // seen: you answered or watched, so it is no "missed event"
    const settle = (choice, seen = choice !== null) => {
        const d = state();
        const pending = d.pending;
        if (!pending) return [];
        const card = cardOf(pending.id);
        const hers = herChoice(card, pending.rolls);
        const rule = config().override;
        const lines = [];
        let done = card.choices[choice === null ? hers : choice];
        let said = [];
        d.pending = null;
        const chance = TM.Traits.effect("override") -
            affection() * rule.easedByAffection - trust() * rule.easedByTrust;
        const overrides = choice !== null && choice !== hers &&
            pending.rolls[0] * 100 < chance;
        if (overrides) {
            TM.Decisions.addRespect(rule.respect);
            const refuses = pending.rolls[1] * 100 < rule.refuseShare;
            lines.push(refuses ? "Lily: No. Not that, and not like that."
                : "Lily: I heard you. I'm doing it my way.");
            if (refuses) {
                done = null;
                lines.push("The moment passes, and so does the coin.");
            } else {
                done = card.choices[hers];
                said = apply(done, pending, rule.incomePct);
            }
            said.push("Respect " + rule.respect);
        } else {
            said = apply(done, pending, 100);
        }
        if (done) {
            addStrain(done, choice !== null && !overrides);
            lines.push(fill(done.result, pending.vars));
        }
        d.log = [{ day: TM.Time.day(), text: lines[lines.length - 1] }]
            .concat(d.log).slice(0, 5);
        if (TM.Lily.queue()) {
            TM.Lily.play([lines[lines.length - 1]], null, seen);
            TM.Lily.setState("interaction");
        }
        if (said.length > 0) lines.push(said.join(",  "));
        return lines;
    };

    //-------------------------------------------------------------------------
    // Nobody left to answer it: her shift is over, closed, or you joined her
    //-------------------------------------------------------------------------
    const _finishShift = TM.Time.finishShift;
    TM.Time.finishShift = function() {
        if (TM.Time.shift() && state().pending) settle(null);
        return _finishShift.apply(this, arguments);
    };

    const _updateMap = Game_Map.prototype.update;
    Game_Map.prototype.update = function(sceneActive) {
        _updateMap.call(this, sceneActive);
        if (state().pending && !hasWork(TM.Lily.queue())) settle(null);
    };

    //-------------------------------------------------------------------------
    // The card in the message window
    //-------------------------------------------------------------------------
    const WIDTH = 62; // letters on one line of the message window

    const wrapText = text => {
        const lines = [""];
        for (const word of String(text).split(" ")) {
            const longer = lines[lines.length - 1]
                ? lines[lines.length - 1] + " " + word : word;
            if (longer.length > WIDTH) lines.push(word);
            else lines[lines.length - 1] = longer;
        }
        return lines;
    };

    // Whole paragraphs, four lines to a page
    TM.Decisions.say = paragraphs => {
        const lines = paragraphs.filter(Boolean).flatMap(wrapText);
        for (let i = 0; i < lines.length; i += 4) {
            if (i > 0 || $gameMessage.hasText()) $gameMessage.newPage();
            $gameMessage.add(lines.slice(i, i + 4).join("\n"));
        }
    };

    // A choice clears the message window, so its result has to wait for it
    TM.Decisions.later = fn => { $gameTemp._tmDecide = fn; };

    const isFree = () => !$gameMessage.isBusy() &&
        !$gameMap.isEventRunning() && !$gamePlayer.isTransferring() &&
        !$gameTemp._tmDialog && !$gameTemp._tmLater && !$gameTemp._tmDecide &&
        !$gameTemp._tmSleep && !SceneManager.isSceneChanging();
    TM.Decisions.isFree = isFree;

    const open = () => {
        const pending = state().pending;
        const card = cardOf(pending.id);
        const vars = pending.vars;
        TM.Decisions.say([fill(card.text, vars),
            "Lily: " + fill(TM.Traits.pick(card.lines), vars)]);
        const labels = card.choices.map(c => fill(c.label, vars));
        const count = labels.length;
        labels.push("Watch her handle it", "Let her decide", "Not yet");
        $gameMessage.setChoices(labels, 0, count + 2);
        $gameMessage.setChoiceCallback(n => {
            if (n === count + 2 || !state().pending) return;
            TM.Decisions.later(() => {
                if (!state().pending) return;
                if (n < count) {
                    TM.Decisions.say(settle(n));
                } else {
                    if (n === count) {
                        TM.Lily.boost(0, config().watch.mood);
                        $gameTemp._tmSwapAsked = true; // TM_SplitScreen
                    }
                    const lines = settle(null, n === count);
                    if (n > count && TM.SplitScreen) {
                        TM.SplitScreen.notice(lines[0]);
                    }
                }
            });
        });
    };

    //-------------------------------------------------------------------------
    // The badge on the side panel. Other plugins can add their own.
    //-------------------------------------------------------------------------
    const badges = [];
    TM.Decisions.addBadge = fn => badges.push(fn);
    TM.Decisions.addBadge(() => state().pending
        ? { text: "Lily needs you", run: open } : null);

    const currentBadge = () => {
        for (const fn of badges) {
            const badge = fn();
            if (badge) return badge;
        }
        return null;
    };

    const HEIGHT = 44;

    // Answers the customer's open question with "Not yet". Nothing is lost.
    const askToWait = list => {
        const labels = $gameMessage.choices();
        if (TM.Time.shift() && list && list.isOpen() && list.active &&
            labels[labels.length - 1] === "Not yet" &&
            !labels.includes("Let her decide")) {
            list.deactivate(); // or the message window waits for it forever
            list.callCancelHandler();
        }
    };

    class Sprite_TmBadge extends Sprite {
        constructor() {
            super(new Bitmap(TM.SplitScreen.panelWidth(), HEIGHT));
            this._stamp = "";
            this._count = 0;
        }

        update() {
            super.update();
            const badge = currentBadge();
            this.visible = !!badge;
            if (!badge) return;
            // On her picture, or above the buttons when the card shows yours
            const top = Math.max(118, TM.Shift.ordersBottom() + 8);
            const shift = TM.Time.shift();
            const mine = shift && !shift.joined && (TM.SplitScreen.isSwapped()
                || TM.Shift.stationHere() !== shift.station);
            const sheet = !mine && TM.SplitScreen.sheetTop
                ? TM.SplitScreen.sheetTop() : 0; // above the paper of TM_UI
            this.y = mine ? Graphics.height - 150 : sheet ? sheet - 46
                : top + 70;
            this._count += 1;
            const lit = Math.floor(this._count / 30) % 2 === 0;
            const text = "! " + badge.text +
                (KEY_NAME ? " (" + KEY_NAME + ")" : "");
            const stamp = text + lit;
            if (stamp === this._stamp) return;
            this._stamp = stamp;
            this.draw(text, lit);
        }

        draw(text, lit) {
            const width = this.bitmap.width - 32;
            this.bitmap.clear();
            if (TM.Theme) {
                TM.Theme.button(this.bitmap, 16, 0, width, 40, text, true, lit,
                    "wax");
                return;
            }
            this.bitmap.fillRect(16, 0, width, 40, lit ? "#a8713d" : "#8a5a30");
            this.bitmap.fontSize = 18;
            this.bitmap.drawText(text, 18, 0, width - 4, 40, "center");
        }

        isTouched() {
            const x = TouchInput.x - TM.SplitScreen.mapWidth();
            return this.visible && x >= 16 && x < this.bitmap.width - 16 &&
                TouchInput.y >= this.y && TouchInput.y < this.y + 40;
        }
    }

    const _createPanel = Scene_Map.prototype.createTmSidePanel;
    if (_createPanel) {
        Scene_Map.prototype.createTmSidePanel = function() {
            _createPanel.call(this);
            this._tmBadge = new Sprite_TmBadge();
            this._tmSidePanel.addChild(this._tmBadge);
        };
    }

    const _update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _update.call(this);
        const next = $gameTemp._tmDecide;
        if (next) {
            if ($gameMessage.isBusy()) return;
            $gameTemp._tmDecide = null;
            next();
            return;
        }
        const badge = this._tmBadge && currentBadge();
        if (!badge) {
            this._tmBadgeAsked = false;
            return;
        }
        const pressed = Input.isTriggered("tmBadge") ||
            (TouchInput.isTriggered() && this._tmBadge.isTouched());
        if (!pressed && !this._tmBadgeAsked) return;
        if (isFree() && this.isActive()) {
            this._tmBadgeAsked = false;
            $gameTemp._tmAsked = null; // the customer speaks again afterwards
            SoundManager.playOk();
            badge.run();
        } else if (pressed) {
            // A customer is talking to you: "Not yet" for them, then the card
            this._tmBadgeAsked = true;
            SoundManager.playCursor();
            askToWait(this._choiceListWindow);
        }
    };

    //-------------------------------------------------------------------------
    // Her page, and the test command
    //-------------------------------------------------------------------------
    TM.Traits.addPage({
        id: "decisions", name: "Decisions",
        lines: () => ["Patron respect " + state().respect + " of 100", "",
            state().log.length > 0 ? "Lately at her station:"
                : "Nothing has needed a decision yet."]
            .concat(state().log.map(l => "Day " + l.day + ": " + l.text))
    });

    PluginManager.registerCommand(PLUGIN, "testCard", args => {
        if (!TM.Decisions.raise(String(args.card || "").trim())) {
            $gameMessage.add("TEST: no card fits. Start a shift first.");
        }
    });
})();
