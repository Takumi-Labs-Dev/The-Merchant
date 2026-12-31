//=============================================================================
// TM_Life.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.1 Between shifts: tidying, window, dice, time with Lily.
 * @author Takumi Labs
 * @base TM_Story
 * @orderAfter TM_Story
 * @orderAfter TM_Scenes
 *
 * @help TM_Life.js
 *
 * Load order: below TM_Scenes, above TM_UI. Needs data/TM_Life.json,
 * TM_Shift v0.14.3, TM_Story v0.1.4, TM_Craft v0.1.7 and TM_UI v0.3.1.
 *
 * Things to do while no shift is running. All of them are optional and none
 * has a timer. Every number, spot, line and favorite is in data/TM_Life.json.
 *
 * ON YOUR OWN
 *   Tidy up: a few dusty spots a day, in the shop and the tavern. Face one,
 *   or stand on it, and press OK. Coins, a material or a note from Edmund.
 *   The notes are kept in the journal.
 *   Window: the front crates in the shop. Feature one item for the next shop
 *   shift, yours or Lily's.
 *   Dice: the small stand by the tavern door. Three rounds, once a day.
 *   Playing takes one time slot.
 *
 * WITH LILY (rows in her talk menu)
 *   A gift, once a day. What she likes depends on her traits.
 *   Come and join me: share a meal, tidy, dice, or help at the workbench.
 *   Close up together, at Night.
 *   A meal and closing time take one time slot, and wait while she has a
 *   quest talk ready.
 *
 * The spots are drawn by this plugin, so no map needs an event for them. To
 * move one, change its x and y in the JSON. A spot must be a tile you can
 * stand on, or have one beside it. Do not put one on an event.
 *
 * Results are rolled when a day begins and saved, so loading a save does not
 * change them.
 *
 * Script calls
 *   TM.Life.spots()          today's dusty spots
 *   TM.Life.window()         the featured item's id, or null
 *   TM.Life.likes()          the gifts and dish she likes, for her traits
 *   TM.Life.advice(total, stop)   true if one more roll is the better play
 *
 * Saved data: $gameSystem.tm.life
 *
 * @command dressWindow
 * @text Dress the window
 * @desc For your own event. The front crates work without it.
 *
 * @command playDice
 * @text Play dice
 * @desc For your own event. The stand in the tavern works without it.
 *
 * @command testDay
 * @text TEST: new activities today
 * @desc Testing only. New dusty spots, and everything can be done again.
 */

var TM = TM || {};
TM.Life = TM.Life || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Life";

    //-------------------------------------------------------------------------
    // Data file
    //-------------------------------------------------------------------------
    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmLife", "TM_Life.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmLife;
    };

    const config = () => window.$dataTmLife;
    const between = ([low, high]) =>
        low + Math.floor(Math.random() * (high - low + 1));
    const randomOf = list => list[Math.floor(Math.random() * list.length)];
    const sfx = key => { if (TM.Sound) TM.Sound.play(key); };
    const gold = n => n + TextManager.currencyUnit;
    const today = () => TM.Time.day();

    //-------------------------------------------------------------------------
    // Saved data (plain objects only)
    //-------------------------------------------------------------------------
    const state = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const d = $gameSystem.tm.life = $gameSystem.tm.life || {};
        const fill = (key, make) => {
            if (d[key] === undefined) d[key] = make();
        };
        fill("day", () => 0);          // the day the lists below belong to
        fill("spots", () => []);
        fill("rolls", () => []);       // today's dice
        fill("rolled", () => 0);       // how many of them are used
        fill("done", () => ({}));      // activity: true, today
        fill("care", () => ({ affection: 0, trust: 0 })); // given today
        fill("window", () => null);    // the featured item, until a shift
        fill("notes", () => ({}));     // note id: day
        fill("gifts", () => ({}));     // gift key: times
        fill("lastGift", () => null);
        fill("known", () => ({}));     // gifts and dishes you know she likes
        fill("said", () => ({}));      // line list: how often it was used
        if (d.day !== today()) newDay(d);
        return d;
    };

    const rollSpot = spot => {
        const rule = config().tidy;
        const at = Math.random() * 100;
        const kind = at < rule.coinPct ? "coins"
            : at < rule.coinPct + rule.materialPct ? "material" : "note";
        return { station: spot.station, x: spot.x, y: spot.y, kind,
            gold: between(rule.gold), material: randomOf(rule.materials) };
    };

    const newDay = d => {
        const rule = config().tidy;
        const pool = rule.spots.slice();
        const pick = station => {
            const list = pool.filter(s => !station || s.station === station);
            const spot = randomOf(list.length ? list : pool);
            pool.splice(pool.indexOf(spot), 1);
            return rollSpot(spot);
        };
        d.day = today();
        // One in each room, the rest anywhere. The last one waits until you
        // tidy together.
        d.spots = Array.from({ length: rule.perDay + rule.withLily },
            (_, i) => pick(["shop", "tavern"][i]));
        d.spots.slice(rule.perDay).forEach(s => { s.extra = true; });
        d.rolls = Array.from({ length: 100 }, () => between([1, 6]));
        d.rolled = 0;
        d.done = {};
        d.care = { affection: 0, trust: 0 };
    };

    const did = key => !!state().done[key];

    //-------------------------------------------------------------------------
    // Lines: the least used of a list, with {words} filled in
    //-------------------------------------------------------------------------
    const lines = (key, words = {}, face) => {
        const list = key.split(".").reduce((o, k) => o && o[k],
            config().lines) || [];
        if (list.length === 0) return [];
        const d = state();
        const n = d.said[key] || 0;
        d.said[key] = n + 1;
        const put = text => String(text).replace(/\{(\w+)\}/g,
            (all, w) => words[w] === undefined ? all : words[w]);
        return [].concat(list[n % list.length]).map(line => {
            const copy = {};
            for (const [k, v] of Object.entries(line)) {
                copy[k] = typeof v === "string" && k !== "who" && k !== "face"
                    ? put(v) : v;
            }
            if (face && !copy.face && copy.who) copy.face = face;
            return copy;
        });
    };
    const plain = text => text ? [{ text }] : [];
    const choose = (beats, choices) => {
        const last = beats.length ? beats[beats.length - 1] : null;
        if (last) last.choices = choices;
        return beats;
    };
    const play = (beats, onEnd) => TM.Story.play(beats, onEnd);

    const tip = id => {
        const t = TM.Tips && TM.Tips.take ? TM.Tips.take(id) : null;
        return t ? t.lines.map((text, i) => ({
            text: (i === 0 ? t.title + ": " : "") + text })) : [];
    };

    //-------------------------------------------------------------------------
    // What an activity gives
    //-------------------------------------------------------------------------
    // Limited per day. Her Stamina trait changes affection from care.
    const care = (affection, trust) => {
        const used = state().care;
        const cap = config().perDay;
        const said = [];
        const a = Math.min(affection || 0,
            Math.max(0, cap.affection - used.affection));
        const t = Math.min(trust || 0, Math.max(0, cap.trust - used.trust));
        used.affection += a;
        used.trust += t;
        if (a > 0) {
            const whole = TM.Skills.carry("care",
                a * (1 + TM.Traits.effect("carePct") / 100));
            const n = whole ? TM.Story.addAffection(whole, "care") : 0;
            if (n) said.push("Affection +" + n);
        }
        if (t > 0) {
            const n = TM.Story.addTrust(t, "care");
            if (n) said.push("Trust +" + n);
        }
        return said;
    };

    const boost = (stamina, mood) => {
        const before = TM.Lily.view();
        TM.Lily.boost(stamina, mood);
        const after = TM.Lily.view();
        const said = [];
        const change = (name, key) => {
            const n = Math.round(after[key] - before[key]);
            if (n > 0) said.push(name + " +" + n);
        };
        change("Her stamina", "stamina");
        change("Her mood", "mood");
        return said;
    };

    const restYou = () => { // like a rest in bed (TM_Skills)
        const before = TM.Skills.stamina();
        TM.Skills.rest();
        const n = TM.Skills.stamina() - before;
        return n > 0 ? ["Your stamina +" + n] : [];
    };

    const calm = n => {
        if (!TM.Scenes || !TM.Scenes.addStrain) return [];
        const before = TM.Scenes.strain();
        TM.Scenes.addStrain(-n);
        const less = before - TM.Scenes.strain();
        return less > 0 ? ["Strain -" + less] : [];
    };

    const sum = said => plain(said.length ? said.join(".  ") + "." : "");

    // Activities that take a slot: never at Midnight, as the day cannot end
    const hasSlot = () => !TM.Time.shift() && !TM.Time.isDayOver() &&
        TM.Time.slot() < 5;
    const passTime = () => TM.Time.advance();
    const nextSlot = () => TM.Time.slotName(TM.Time.slot() + 1);
    const storyFirst = () => TM.Story.talkWaits && TM.Story.talkWaits();

    //=========================================================================
    // Tidy up
    //=========================================================================
    const spotsHere = () => {
        if (TM.Time.shift()) return [];
        const here = TM.Shift.stationHere();
        return state().spots.filter(s =>
            s.station === here && !s.done && !s.extra);
    };
    TM.Life.spots = () => state().spots.map(s => Object.assign({}, s));

    const tidy = spot => {
        const d = state();
        if (spot.done) return;
        spot.done = true;
        const beats = tip("tidy");
        const last = d.spots.every(s => s.done || s.extra)
            ? lines("tidy.done") : [];
        const notes = config().notes;
        const note = spot.kind === "note"
            ? notes.find(n => !d.notes[n.id]) : null;
        const material = spot.kind === "material" &&
            TM.Craft.give(spot.material, 1) > 0
            ? window.$dataTmCraft.materials.find(m => m.id === spot.material)
            : null;
        if (note) {
            d.notes[note.id] = today();
            sfx("page");
            play(beats.concat(lines("tidy.note"), { text: "\"" + note.text +
                "\"", do: { keep: { id: "note:" + note.id, name: note.name,
                text: note.text } } }, plain("The note is in your journal. " +
                Object.keys(d.notes).length + " of " + notes.length + "."),
            last));
        } else if (material) {
            sfx("cloth");
            play(beats.concat(lines("tidy.material",
                { thing: material.name }), sum(["1 " + material.name]), last));
        } else {
            $gameParty.gainGold(spot.gold);
            sfx("coin");
            play(beats.concat(lines("tidy.coins"),
                sum(["+" + gold(spot.gold)]), last));
        }
    };

    //=========================================================================
    // Dress the window
    //=========================================================================
    const featured = () => {
        const id = state().window;
        return id && TM.Stock.item(id) && TM.Stock.has(id) ? id : null;
    };
    TM.Life.window = featured;

    const goods = () => TM.Stock.shelf("shop").filter(
        i => TM.Stock.has(i.id) && !i.material);

    const windowOpen = () => !TM.Time.shift() && !did("window");

    const setWindow = id => {
        const changed = state().window !== id;
        state().window = id;
        if (!changed) return;
        sfx("cloth");
        play(lines("window.set", { item: TM.Stock.item(id).name }));
    };

    const dressWindow = () => {
        if (TM.Time.shift()) return;
        if (did("window")) {
            play(lines("window.done"));
            return;
        }
        const list = goods();
        if (list.length === 0) {
            play(plain("There is nothing on the shelves to show."));
            return;
        }
        const now = featured();
        play([{ text: now ? "In the window: " + TM.Stock.item(now).name +
            ". Show something else?" : "What should the window show for the " +
            "next shop shift?", choices: list.map(i => ({
            text: i.name + " (" + TM.Stock.count(i.id) + ")",
            run: () => setWindow(i.id) }))
            .concat({ text: "Leave it", leave: true }) }]);
    };

    // The next shop shift, whoever runs it. Its display is twice as likely
    // for people who browse it, and they pick the featured item first.
    const drawToWindow = customers => {
        const id = featured();
        const item = TM.Stock.item(id);
        const display = item.joins || id;
        for (const c of customers) {
            if (c.result || c.display) continue;
            const seen = [...new Set(TM.Shift.browses(c.type))];
            if (!seen.includes(display)) continue;
            // From 1 in n to 2 in n + 1
            if (c.request !== display &&
                Math.random() >= 1 / (seen.length + 1)) continue;
            const price = TM.Stock.price;
            const budget = Math.round(
                c.budget * price(display) / price(c.request));
            c.display = { id: display, budget };
            c.budget = Math.round(budget * price(id) / price(display));
            c.request = id;
        }
    };

    const _create = TM.Queue.create;
    TM.Queue.create = function(station, customers) {
        if (station === "shop" && state().window) {
            if (featured()) drawToWindow(customers);
            state().window = null;
            state().done.window = true;
        }
        return _create.apply(this, arguments);
    };

    TM.Shift.forecastNote = station => station === "shop" && featured()
        ? "In the window: " + TM.Stock.item(featured()).name + "." : "";

    //=========================================================================
    // Tavern dice
    //=========================================================================
    const rule = () => config().dice;

    // Win minus lose when you stop at this total against that opponent
    const standing = (total, stop, seen = {}) => {
        const chances = {};
        const roll = (t, p) => {
            if (t >= stop) {
                const key = t > rule().target ? 0 : t;
                chances[key] = (chances[key] || 0) + p;
                return;
            }
            for (let n = 1; n <= 6; n++) roll(t + n, p / 6);
        };
        const list = seen[stop] = seen[stop] || (roll(0, 1), chances);
        return Object.entries(list).reduce((value, [t, p]) =>
            value + p * Math.sign(total - Number(t)), 0);
    };
    const oddsSeen = {};
    const best = (total, stop) => {
        if (total > rule().target) return -1;
        let next = 0;
        for (let n = 1; n <= 6; n++) next += best(total + n, stop) / 6;
        return Math.max(standing(total, stop, oddsSeen), next);
    };
    TM.Life.advice = (total, stop) => {
        let next = 0;
        for (let n = 1; n <= 6; n++) next += best(total + n, stop) / 6;
        return next > standing(total, stop, oddsSeen);
    };

    const rollDie = () => {
        const d = state();
        const n = d.rolls[d.rolled % d.rolls.length];
        d.rolled += 1;
        return n;
    };

    // Everyone at home who plays: Lily, and the crew on the board
    const players = withLily => {
        const list = withLily ? [] : [{ id: "lily", name: "Lily" }];
        const crew = TM.Mercs && TM.Mercs.list && TM.Mercs.isOpen("board")
            ? TM.Mercs.list().filter(m => !m.away && !m.resting) : [];
        return list.concat(crew.map(m => ({ id: m.id,
            name: TM.Mercs.find("mercenaries", m.id).short })))
            .filter(p => rule().stops[p.id]);
    };

    const openDice = (withLily = false) => {
        if (TM.Time.shift()) return;
        if (did("dice")) {
            play(plain("The dice are put away. Tomorrow, then."));
            return;
        }
        if (!hasSlot()) {
            play(plain("It is too late to start a game."));
            return;
        }
        const list = players(withLily);
        if (list.length === 0) {
            play(lines("dice.nobody"));
            return;
        }
        play([{ text: "Three rounds of dice. Closest to " + rule().target +
            " wins, and over " + rule().target + " loses. It takes until " +
            nextSlot() + ". Who do you play?",
            choices: list.map(p => ({ text: p.name,
                run: () => sitDown(p, withLily) }))
                .concat({ text: "Not now", leave: true }) }]);
    };

    const sitDown = (person, withLily) => {
        const game = { person, stop: rule().stops[person.id], round: 1,
            net: 0, friend: withLily };
        play(lines("dice." + person.id + ".hello")
            .concat(withLily ? lines("dice.friend") : []),
            () => askBet(game));
    };

    const askBet = game => {
        const bets = rule().bets.filter(b => b <= $gameParty.gold())
            .sort((a, b) => b - a);
        const go = bet => () => {
            state().done.dice = true;
            game.bet = bet;
            game.you = 0;
            yourRoll(game);
        };
        play([{ text: "Round " + game.round + " of " + rule().rounds +
            ". You have " + gold($gameParty.gold()) + ". What do you bet?",
            choices: bets.map(b => ({ text: gold(b), run: go(b) })).concat(
                { text: "Just for fun", run: go(0) },
                { text: "Stop playing", leave: true,
                    run: () => leaveDice(game) }) }]);
    };

    // Below this total one more roll can never lose
    const safeTotal = () => rule().target - 6;

    const yourRoll = game => {
        const rolled = [];
        do {
            const n = rollDie();
            rolled.push(n);
            game.you += n;
        } while (game.you <= safeTotal());
        sfx("click");
        const text = "You roll " + rolled.join(", ") + ". Total: " +
            game.you + ".";
        if (game.you > rule().target) {
            play(plain(text + " That is too much."),
                () => endRound(game, -1));
            return;
        }
        askRoll(game, text);
    };

    const askRoll = (game, text) => {
        const choices = [{ text: "Roll again", run: () => yourRoll(game) },
            { text: "Stop at " + game.you, run: () => theirRoll(game) }];
        if (game.friend && !game.asked) {
            choices.push({ text: "Look at Lily",
                run: () => askLily(game, text) });
        }
        play([{ text, choices }]);
    };

    // Sure of their number, less sure about yours
    const askLily = (game, text) => {
        game.asked = true;
        const right = TM.Life.advice(game.you, game.stop);
        const unsure = rollDie() === 6; // one time in six
        play(lines(right !== unsure ? "dice.more" : "dice.enough",
            { name: game.person.name, stop: game.stop }),
            () => askRoll(game, text));
    };

    const theirRoll = game => {
        const rolled = [];
        let total = 0;
        while (total < game.stop) {
            const n = rollDie();
            rolled.push(n);
            total += n;
        }
        sfx("click");
        const over = total > rule().target;
        play(plain(game.person.name + " rolls " + rolled.join(", ") +
            ". Total: " + total + (over ? ". That is too much."
                : ", against your " + game.you + ".")),
            () => endRound(game, over ? 1 : Math.sign(game.you - total)));
    };

    const endRound = (game, result) => {
        const id = game.person.id;
        const change = game.bet * result;
        if (change) $gameParty.gainGold(change);
        game.net += change;
        if (result > 0 && change) sfx("coin");
        const text = result > 0 ? "You win" + (change ? " " + gold(change)
            : "") + "." : result < 0 ? "You lose" + (change
            ? " " + gold(-change) : "") + "." : "A tie. Nobody pays.";
        play(plain(text).concat(result === 0 ? []
            : lines("dice." + id + (result > 0 ? ".lose" : ".win"))),
            () => {
                game.round += 1;
                if (game.round > rule().rounds) leaveDice(game);
                else askBet(game);
            });
    };

    const leaveDice = game => {
        if (!did("dice")) return; // nothing was played
        const n = game.net;
        play(plain((n > 0 ? "You leave the table " + gold(n) + " richer."
            : n < 0 ? "You leave the table " + gold(-n) + " poorer."
                : "You leave the table even.") + " It is " + nextSlot() +
            " already."), passTime);
    };

    //=========================================================================
    // Gifts
    //=========================================================================
    const likedBy = table => Object.keys(table)
        .filter(id => TM.Traits.is(id)).flatMap(id => table[id]);
    TM.Life.likes = () => ({ gifts: likedBy(config().likes.gifts),
        dishes: likedBy(config().likes.dishes) });

    // Every quality of a crafted thing is the same gift
    const giftKey = item => item.recipe ? "craft:" + item.recipe : item.id;
    const isFine = item => !!item.quality && item.quality !== "plain";

    const askGift = () => {
        const known = state().known;
        play(choose(lines("gift.ask"), goods().map(i => ({
            text: i.name + (known[giftKey(i)] ? "  (she likes these)" : ""),
            run: () => giveGift(i) }))
            .concat({ text: "Never mind", leave: true })));
    };

    const giveGift = item => {
        const d = state();
        if (did("gift") || !TM.Stock.take(item.id)) return;
        const key = giftKey(item);
        const favorite = TM.Life.likes().gifts.includes(key);
        const again = d.lastGift === key;
        const words = { item: item.name.toLowerCase() };
        d.done.gift = true;
        d.gifts[key] = (d.gifts[key] || 0) + 1;
        d.lastGift = key;
        if (favorite) d.known[key] = true;
        sfx("cloth");
        const own = "gift.favorite." + key.replace("craft:", "");
        const beats = again ? lines("gift.again", words)
            : favorite ? lines(own, words)
                : isFine(item) ? lines("gift.fine", words)
                    : lines("gift.plain", words);
        const points = again ? 0 : favorite || isFine(item)
            ? config().gift.liked : config().gift.any;
        play(beats.concat(sum(care(points, 0))));
    };

    //=========================================================================
    // Come and join me: a meal, tidying, dice, the workbench
    //=========================================================================
    const dishes = () => TM.Stock.shelf("tavern").filter(
        i => i.category === "kitchen" && TM.Stock.has(i.id));

    const askMeal = () => {
        const known = state().known;
        play(choose(lines("meal.ask"), dishes().map(i => ({
            text: i.name + (known[i.id] ? "  (her favorite)" : ""),
            run: () => eat(i) }))
            .concat({ text: "Never mind", leave: true })));
    };

    const eat = item => {
        const d = state();
        const give = config().meal;
        if (did("meal") || !hasSlot() || !TM.Stock.take(item.id)) return;
        const favorite = TM.Life.likes().dishes.includes(item.id);
        d.done.meal = true;
        if (favorite) d.known[item.id] = true;
        sfx("serve");
        const beats = lines(favorite ? "meal.favorite" : "meal.any",
            { dish: item.name.toLowerCase() });
        const said = care(give.affection, 0).concat(
            boost(give.stamina, favorite ? give.favoriteMood : give.mood),
            restYou());
        play(beats.concat(sum(said)), passTime);
    };

    const tidyTogether = () => {
        const d = state();
        if (did("tidyLily")) return;
        d.done.tidyLily = true;
        d.spots.forEach(s => { delete s.extra; });
        const left = d.spots.filter(s => !s.done);
        const rooms = [...new Set(left.map(s => s.station))];
        play(lines("join.tidy").concat(plain(left.length + (left.length === 1
            ? " dusty spot" : " dusty spots") + " left today, in the " +
            rooms.join(" and the ") + ".")));
    };

    const helpAtBench = () => {
        state().done.helper = true;
        play(lines("join.bench").concat(plain("While she is in the shop " +
            "today, you can try one missed step again.")));
    };

    const joinRows = () => {
        const rows = [];
        const add = (text, run) => rows.push({ text, run });
        const free = hasSlot() && !storyFirst();
        if (free && !did("meal") && dishes().length > 0) {
            add("Share a meal (until " + nextSlot() + ")", askMeal);
        }
        if (free && !did("dice") && players(true).length > 0) {
            add("Dice, on my side (until " + nextSlot() + ")",
                () => openDice(true));
        }
        if (!did("tidyLily")) add("Help me tidy up", tidyTogether);
        if (!did("helper") && TM.Craft.isOpen("bench") &&
            TM.Lily.room() === "shop") {
            add("Help me at the workbench", helpAtBench);
        }
        return rows;
    };

    const askJoin = () => play(choose(lines("join.ask"), joinRows()
        .concat({ text: "Never mind", leave: true })));

    // One missed step at the workbench (TM_Craft)
    TM.Craft.helper = {
        ready: () => did("helper") && !did("helped") && !TM.Time.shift() &&
            TM.Lily.room() === "shop" &&
            TM.Lily.view().stamina >= config().bench.stamina,
        use: () => {
            state().done.helped = true;
            TM.Lily.boost(-config().bench.stamina, 0);
        },
        offer: () => "Lily: " + TM.Story.text(config().lines.bench.offer),
        done: hit => "Lily: " + TM.Story.text(
            config().lines.bench[hit ? "hit" : "miss"])
    };

    //=========================================================================
    // Closing time
    //=========================================================================
    const closeUp = () => {
        if (did("closing") || !hasSlot()) return;
        const pick = (text, run) => ({ text, run });
        play(choose(lines("closing.ask"), [
            pick("\"You were good today.\"", () => endEvening("praise")),
            pick("\"What about tomorrow?\"", () => endEvening("plan")),
            pick("Say nothing, and put your feet up",
                () => endEvening("rest")),
            { text: "Not yet", leave: true }]));
    };

    const forecastText = () => [2, 3].map(n => {
        const list = TM.Shift.forecastNext(1, n, "shop");
        const count = {};
        for (const c of list) count[c.type] = (count[c.type] || 0) + 1;
        return n + " slots from " + TM.Time.slotName(1) + ": " +
            Object.entries(count).map(([type, k]) =>
                k + " " + config().typeNames[type][k === 1 ? 0 : 1])
                .join(", ") + ".";
    });

    const endEvening = kind => {
        const give = config().closing;
        if (did("closing") || !hasSlot()) return;
        state().done.closing = true;
        const said = kind === "praise" ? care(give.affection, 0)
            .concat(boost(0, give.mood))
            : kind === "plan" ? care(0, give.trust) : [];
        said.push(...calm(give.strain +
            (kind === "rest" ? give.restStrain : 0)));
        if (kind === "rest") said.push(...restYou());
        const beats = lines("closing." + kind);
        if (kind === "plan") {
            beats.push(...forecastText().map(text => ({
                text: "Tomorrow, " + text })));
        }
        play(beats.concat(sum(said)), passTime);
    };

    //-------------------------------------------------------------------------
    // Lily's talk menu
    //-------------------------------------------------------------------------
    const talkRows = () => {
        const rows = [];
        const add = (name, run) => rows.push({ name, run: () => {
            const first = tip("lilyTime");
            if (first.length) play(first, run);
            else run();
        } });
        if (!did("gift") && goods().length > 0) {
            add("I brought you something", askGift);
        }
        if (joinRows().length > 0) add("Come and join me", askJoin);
        if (TM.Time.slot() === 4 && hasSlot() && !did("closing") &&
            !storyFirst()) add("Close up together", closeUp);
        return rows;
    };

    const _bootStart = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        TM.Story.addTalkOption(talkRows);
        _bootStart.call(this);
    };

    //-------------------------------------------------------------------------
    // Her page: what she likes, as far as you know
    //-------------------------------------------------------------------------
    const nameOf = key => {
        const item = TM.Stock.item(key.startsWith("craft:")
            ? key + ":plain" : key);
        return item ? item.name : key;
    };

    TM.Traits.addPage({
        id: "likes", name: "What she likes",
        lines: () => {
            const d = state();
            const likes = TM.Life.likes();
            const list = (title, keys) => {
                const found = keys.filter(k => d.known[k]);
                return [title + ": " + (found.map(nameOf).join(", ") ||
                    "nothing you know of yet") + (found.length &&
                    found.length < keys.length ? ", and something else"
                    : "") + "."];
            };
            const given = Object.entries(d.gifts).map(([k, n]) =>
                nameOf(k) + (n > 1 ? " x" + n : ""));
            return list("Gifts she likes", likes.gifts).concat(
                list("Her favorite dish", likes.dishes),
                "Anything you made yourself at Fine or better is welcome.",
                "", given.length ? "You gave her: " + given.join(", ") + "."
                    : "You have not given her anything yet.",
                did("gift") ? "She already had a gift today." : "");
        }
    });

    //=========================================================================
    // On the map: OK, tap, dust and sparkles
    //=========================================================================
    // The same rules as for a talk: nothing else is going on
    const quiet = () => {
        const scene = SceneManager._scene;
        const t = $gameTemp;
        return scene instanceof Scene_Map && scene.isActive() &&
            !scene._tmFade && !TM.Time.shift() && !$gameMessage.isBusy() &&
            !$gameMap.isEventRunning() && !$gamePlayer.isTransferring() &&
            !SceneManager.isSceneChanging() && !t._tmSwapView && !t._tmSwap &&
            !t._tmSleep && !t._tmScene && !t._tmDecide && !t._tmDialog &&
            !t._tmLater && !t._tmAfter && !playerLooksAway() &&
            TM.Shift.variantMap($gameMap.mapId()) === $gameMap.mapId();
    };
    const playerLooksAway = () => !!TM.SplitScreen &&
        !!TM.SplitScreen.isPeeking && TM.SplitScreen.isPeeking();

    const at = (place, x, y) => place.station === TM.Shift.stationHere() &&
        place.x === x && place.y === y;
    const lilyAt = (x, y) => {
        const lily = TM.Shift.lilyActor && TM.Shift.lilyActor();
        return !!lily && lily.x === x && lily.y === y;
    };

    const useTile = (x, y) => {
        if (!quiet() || lilyAt(x, y)) return false;
        const spot = spotsHere().find(s => at(s, x, y));
        const run = spot ? () => tidy(spot)
            : at(config().window, x, y) ? dressWindow
                : at(rule(), x, y) ? () => openDice() : null;
        if (!run) return false;
        $gameTemp.clearDestination();
        run();
        return true;
    };

    const _triggerButtonAction = Game_Player.prototype.triggerButtonAction;
    Game_Player.prototype.triggerButtonAction = function() {
        if (!Input.isTriggered("ok")) return _triggerButtonAction.call(this);
        const d = this.direction();
        return useTile($gameMap.roundXWithDirection(this.x, d),
            $gameMap.roundYWithDirection(this.y, d)) ||
            _triggerButtonAction.call(this) || useTile(this.x, this.y);
    };

    for (const name of ["triggerTouchActionD1", "triggerTouchActionD2"]) {
        const original = Game_Player.prototype[name];
        Game_Player.prototype[name] = function(x, y) {
            return useTile(x, y) || original.call(this, x, y);
        };
    }

    // PLACEHOLDER ART: dust, dice, and the featured item's icon
    const TILE = 48;
    const drawDust = bitmap => {
        const c = bitmap.context;
        c.fillStyle = "rgba(214,205,186,0.72)";
        for (const [x, y, r] of [[18, 30, 9], [29, 31, 8], [24, 25, 7],
            [36, 34, 4], [11, 34, 4]]) {
            c.beginPath();
            c.arc(x, y, r, 0, Math.PI * 2);
            c.fill();
        }
        bitmap._baseTexture.update();
    };
    const drawDice = bitmap => {
        for (const [x, y, pips] of [[8, 18, [[4, 4], [11, 11]]],
            [25, 22, [[4, 4], [7, 7], [11, 11]]]]) {
            bitmap.fillRect(x, y, 17, 17, "#5a3d22");
            bitmap.fillRect(x + 1, y + 1, 15, 15, "#f6ecd2");
            for (const [px, py] of pips) {
                bitmap.fillRect(x + px, y + py, 3, 3, "#3b2a1a");
            }
        }
    };
    const ICON_BASE = 10000; // the same numbers as TM_Stock

    class Sprite_TmLife extends Sprite {
        // where(): {x, y} on this map, or null
        initialize(where, draw) {
            super.initialize();
            this._where = where;
            this.z = 6;
            if (draw) {
                this.bitmap = new Bitmap(TILE, TILE);
                draw(this.bitmap);
            }
        }

        update() {
            super.update();
            const place = this._where();
            this.visible = !!place;
            if (!place) return;
            this.x = Math.round($gameMap.adjustX(place.x) * TILE);
            this.y = Math.round($gameMap.adjustY(place.y) * TILE);
        }
    }

    class Sprite_TmWindowItem extends Sprite_TmLife {
        update() {
            const id = featured();
            const icon = id ? TM.Stock.item(id).icon || 0 : 0;
            if (icon !== this._icon) {
                this._icon = icon;
                const own = icon >= ICON_BASE;
                const cell = own ? icon - ICON_BASE : icon;
                this.bitmap = !icon ? null : own
                    ? Bitmap.load("img/tm_icons/TM_Icons.png")
                    : ImageManager.loadSystem("IconSet");
                this.setFrame(cell % 16 * 32, Math.floor(cell / 16) * 32,
                    32, 32);
            }
            super.update();
            this.x += 8;
            this.y += 4;
        }
    }

    // Looks like an event to TM_UI's sparkle
    const shineAt = where => ({
        get _pageIndex() { return where() ? 0 : -1; },
        _erased: false,
        screenX: () => {
            const p = where();
            return p ? $gameMap.adjustX(p.x) * TILE + TILE / 2 : 0;
        },
        screenY: () => {
            const p = where();
            return p ? $gameMap.adjustY(p.y) * TILE + TILE : 0;
        }
    });

    const here = place => place.station === TM.Shift.stationHere()
        ? place : null;

    const _createCharacters = Spriteset_Map.prototype.createCharacters;
    Spriteset_Map.prototype.createCharacters = function() {
        _createCharacters.call(this);
        const add = (where, draw) => {
            if (draw) this._tilemap.addChild(new Sprite_TmLife(where, draw));
        };
        const shine = where => {
            if (TM.Shine) {
                this._tilemap.addChild(new TM.Shine(shineAt(where), 0, 0));
            }
        };
        const count = config().tidy.perDay + config().tidy.withLily;
        for (let i = 0; i < count; i++) {
            const where = () => spotsHere()[i] || null;
            add(where, drawDust);
            shine(where);
        }
        add(() => here(rule()), drawDice);
        shine(() => !did("dice") && hasSlot() ? here(rule()) : null);
        this._tilemap.addChild(new Sprite_TmWindowItem(
            () => featured() ? here(config().window) : null));
        shine(() => windowOpen() ? here(config().window) : null);
    };

    //-------------------------------------------------------------------------
    // Plugin commands
    //-------------------------------------------------------------------------
    PluginManager.registerCommand(PLUGIN, "dressWindow", dressWindow);
    PluginManager.registerCommand(PLUGIN, "playDice", () => openDice());
    PluginManager.registerCommand(PLUGIN, "testDay", () => {
        newDay(state());
        $gameMessage.add("TEST: new spots, and every activity is open again.");
    });

    // For tests outside the game
    TM.Life.test = { state, tidy, giveGift, eat, endEvening, setWindow,
        openDice, talkRows, joinRows, useTile };
})();
