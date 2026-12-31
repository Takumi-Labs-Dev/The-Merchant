//=============================================================================
// TM_Battle.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.3.1 Turn-based battles for hired crews (front view).
 * @author Takumi Labs
 * @base TM_Mercs
 * @orderAfter TM_Mercs
 *
 * @help TM_Battle.js
 *
 * Load order: ..., TM_Craft, TM_Mercs, TM_Battle, ..., TM_UI.
 * Needs data/TM_Mercs.json. There is nothing to set up in the database.
 *
 * The battles are MZ's own turn-based battles. Only the hired crew takes
 * part: your real party, gold and items are put aside while it lasts and come
 * back untouched. Losing is never a game over. TM_Mercs starts every battle
 * from the notice board.
 *
 * DATABASE IDS
 * Mercenaries, classes, skills, states, monsters, supplies and one troop are
 * made from data/TM_Mercs.json each time the game starts. Nothing is written
 * to your project. They use ids 901 and up in Actors, Classes, Skills,
 * States, Enemies, Items and Troops. If you ever fill one of those lists past
 * 900, they start after your last entry instead.
 *
 * STILL USED FROM YOUR DATABASE: state 1 (fallen), the animations, the system
 * sounds, the victory and defeat music and the battle messages.
 *
 * RULES
 *   Damage is Attack x power - Defense, give or take 20%, at least 1. There
 *   are no critical hits.
 *   A family skill does double damage to its family (star mark). Part of it
 *   comes from the family's weak element, see below.
 *   Stone and Undead take 60% from everything not made for them.
 *   A mercenary takes 25% less from the family they are strong against.
 *   "Go home" always works. The crew keeps what it has.
 *   Elements are MZ's own, from Database > Types. Every skill, move and
 *   monster in data/TM_Mercs.json names them ("element", "weak", "resist").
 *   A weak monster takes 125%, a resisting one 75% ("weakTo", "resists").
 *   An element name that is not in your list counts as no element.
 *   Auto-battle shows up on floors a crew has cleared before. Press cancel
 *   (Esc, X or right click) to take over again.
 *
 * BATTLE BACKGROUNDS (data/TM_Mercs.json)
 * Each floor of a dungeon can have its own:
 *   "picture": "TM_Cave1"   a 960x720 PNG in img/battlebacks1. It fills the
 *                           map side of the screen exactly.
 *   "air": {"count": 16, "color": "#e6f0dc", "rise": -0.12}
 *                           dust in front of the monsters. rise is how far a
 *                           speck climbs per frame; below 0 it falls.
 *   "lights": [[x, y, size, "#ffb050"]]
 *                           lamps and embers that flicker, by their place on
 *                           the picture.
 * All three can be left out. Without a picture the floor's or the dungeon's
 * "back" is used, a pair of MZ's own backgrounds. Only name a picture that is
 * there, because MZ stops on a missing one.
 *
 * Normal MZ battles, started by an event, are not changed.
 */

var TM = TM || {};
TM.Battle = TM.Battle || {};

(() => {
    "use strict";

    const STAR = "\u2605";
    const PANEL_X = () => TM.SplitScreen ? TM.SplitScreen.mapWidth()
        : Graphics.width - 320;

    const config = () => window.$dataTmMercs;
    const find = (list, id) => TM.Mercs.find(list, id);
    const pick = list => list[Math.floor(Math.random() * list.length)];

    // The battle that is running, or null. All changes below check it.
    let fight = null;

    //=========================================================================
    // Database entries, made at the start of the game
    //=========================================================================
    const TRAIT = { element: 11, rate: 13, param: 21, xparam: 22, sparam: 23,
        attack: 35, skillType: 41, flag: 62 };
    const SCOPE = { enemy: 1, enemies: 2, ally: 7, crew: 8, fallen: 9,
        self: 11 };
    const PARAM = { health: 0, focus: 1, attack: 2, defense: 3, speed: 6 };
    const trait = (code, dataId, value) => ({ code, dataId, value });

    let base = 900;       // every entry has id base + its place in the list
    let skillType = 0;
    const idIn = (list, id) =>
        base + 1 + config()[list].findIndex(x => x.id === id);
    const stateId = id => idIn("states", id);
    const skillId = id => idIn("skills", id);
    const moveId = id => base + 1 + config().skills.length + 1 +
        config().moves.findIndex(m => m.id === id);
    const GUARD = () => base + 1 + config().skills.length;
    const GUARD_STATE = () => base + 1 + config().states.length;

    // An element of Database > Types by its name, 0 when it is not there
    const elementId = name => Math.max(0,
        $dataSystem.elements.indexOf(name || "-"));
    const elementTraits = m => [["weak", "weakTo"], ["resist", "resists"]]
        .flatMap(([list, rate]) => (m[list] || []).filter(elementId).map(
            name => trait(TRAIT.element, elementId(name),
                config()[rate] / 100)));

    const put = (table, id, entry) => {
        while (table.length <= id) table.push(null);
        table[id] = Object.assign({ id, note: "", meta: {} }, entry);
    };

    const makeAction = (s, extra) => {
        const hits = !!s.power;
        const effects = (s.states || []).map(([id, chance]) => ({ code: 21,
            dataId: stateId(id), value1: chance / 100, value2: 0 }));
        for (const id of s.cure || []) {
            effects.push({ code: 22, dataId: stateId(id), value1: 1,
                value2: 0 });
        }
        if (s.revive) {
            effects.push({ code: 22, dataId: 1, value1: 1, value2: 0 },
                { code: 11, dataId: 0, value1: s.revive / 100, value2: 0 });
        }
        return Object.assign({ name: s.name, iconIndex: s.icon || 0,
            description: (elementId(s.element) ? s.element + ". " : "") +
                (s.text || ""), animationId: s.animation || 0,
            damage: { critical: false, elementId: elementId(s.element),
                formula: hits ? "TM.Battle.damage(this, a, b)"
                    : String(s.heal || 0),
                type: hits ? 1 : s.heal ? 3 : 0, variance: hits ? 20 : 0 },
            effects, hitType: hits ? 1 : 0, message1: "%1 uses %2!",
            message2: "", messageType: 1, mpCost: s.cost || 0, occasion: 1,
            repeats: 1, requiredWtypeId1: 0, requiredWtypeId2: 0,
            scope: SCOPE[s.target], speed: s.speed || 0,
            stypeId: s.id === "attack" ? 0 : skillType, successRate: 100,
            tpCost: 0, tpGain: 0, _tm: s }, extra);
    };

    const makeState = s => {
        const traits = [];
        for (const [key, rate] of Object.entries(s.rates || {})) {
            traits.push(trait(TRAIT.param, PARAM[key], rate));
        }
        if (s.damageTaken) traits.push(trait(TRAIT.sparam, 6, s.damageTaken));
        if (s.hit) traits.push(trait(TRAIT.xparam, 0, s.hit / 100));
        if (s.draws) traits.push(trait(TRAIT.sparam, 0, 1000));
        if (s.guard) traits.push(trait(TRAIT.flag, 1, 1));
        return { name: s.name, iconIndex: s.icon, traits,
            autoRemovalTiming: s.stun ? 1 : s.rounds ? 2 : 0,
            minTurns: s.rounds || 1, maxTurns: s.rounds || 1,
            restriction: s.stun ? 4 : 0, chanceByDamage: 0,
            message1: s.start || "", message2: s.start || "", message3: "",
            message4: s.end || "", messageType: 1, motion: 0, overlay: 0,
            priority: 60, releaseByDamage: false, removeAtBattleEnd: true,
            removeByDamage: false, removeByRestriction: false,
            removeByWalking: false, stepsToRemove: 0, _tm: s };
    };

    const buildDatabase = () => {
        const c = config();
        const tables = [$dataActors, $dataClasses, $dataSkills, $dataStates,
            $dataEnemies, $dataItems, $dataTroops];
        const longest = Math.max(...tables.map(t => t.length - 1));
        base = longest <= 900 ? 900 : Math.ceil(longest / 100) * 100;
        skillType = $dataSystem.skillTypes.length;
        $dataSystem.skillTypes.push("Skill");

        c.states.forEach((s, i) => put($dataStates, base + 1 + i,
            makeState(s)));
        put($dataStates, GUARD_STATE(), makeState({ name: "Guard", icon: 81,
            rounds: 1, guard: true }));
        c.skills.forEach((s, i) => put($dataSkills, base + 1 + i,
            makeAction(s, s.id === "attack"
                ? { message1: "%1 attacks!" } : {})));
        put($dataSkills, GUARD(), makeAction({ id: "guard", name: "Guard",
            icon: 81, target: "self", speed: 2000 }, { stypeId: 0,
            message1: "%1 guards.", effects: [{ code: 21,
                dataId: GUARD_STATE(), value1: 1, value2: 0 }] }));
        c.moves.forEach(m => put($dataSkills, moveId(m.id),
            makeAction(m, { message1: m.line, stypeId: 0 })));

        c.mercenaries.forEach((p, i) => {
            put($dataActors, base + 1 + i, { name: p.short, nickname: "",
                profile: "", classId: base + 1 + i, initialLevel: 1,
                maxLevel: 1, characterName: "", characterIndex: 0,
                faceName: p.face[0], faceIndex: p.face[1], battlerName: "",
                equips: [], traits: [], _tm: p });
            // Stats and skills are filled in before each battle
            put($dataClasses, base + 1 + i, { name: p.role,
                expParams: [30, 20, 30, 30], learnings: [],
                params: Array.from({ length: 8 }, () => [1, 1]),
                traits: [trait(TRAIT.xparam, 0, c.accuracy.crew / 100),
                    trait(TRAIT.attack, skillId("attack"), 0),
                    trait(TRAIT.skillType, skillType, 1)] });
        });
        c.monsters.forEach((m, i) => put($dataEnemies, base + 1 + i, {
            name: m.name, battlerName: m.image, battlerHue: m.hue || 0,
            exp: 0, gold: 0, dropItems: [],
            params: [m.stats.health, 0, m.stats.attack, m.stats.defense, 1, 1,
                m.stats.speed, 1],
            actions: m.moves.map(([id, rating]) => ({ skillId: moveId(id),
                rating, conditionType: 0, conditionParam1: 0,
                conditionParam2: 0 })),
            traits: [trait(TRAIT.xparam, 0, c.accuracy.monsters / 100)]
                .concat(m.guardian ? c.states.filter(s => s.stun).map(s =>
                    trait(TRAIT.rate, stateId(s.id),
                        1 - c.guardianShakesOff / 100)) : [])
                .concat(elementTraits(m)),
            _tm: m }));
        for (let i = 0; i < c.suppliesMax; i++) {
            put($dataItems, base + 1 + i, { name: "", iconIndex: 0 });
        }
        put($dataTroops, base + 1, { name: "Dungeon", members: [],
            pages: [] });
    };

    const _Scene_Boot_start = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        buildDatabase();
        _Scene_Boot_start.call(this);
    };

    //=========================================================================
    // Before and after a battle
    //=========================================================================
    const mercOf = actor => actor.actor()._tm;
    const familyOf = enemy => find("families", enemy.enemy()._tm.family);

    const makeSupply = (supply, i) => {
        const goods = TM.Stock.item(supply.id);
        const remedy = TM.Mercs.isRemedy(supply.id);
        const heal = config().supplyHeal;
        put($dataItems, base + 1 + i, { name: goods.name,
            iconIndex: goods.icon || (remedy ? 176 : 266),
            description: "Heals " + heal + " Health." + (remedy
                ? " Also gets a fallen friend up." : ""),
            animationId: 41, consumable: true, itypeId: 1, price: 0,
            damage: { critical: false, elementId: 0, formula: "0", type: 0,
                variance: 0 },
            effects: (remedy ? [{ code: 22, dataId: 1, value1: 1,
                value2: 0 }] : []).concat({ code: 11, dataId: 0, value1: 0,
                value2: heal }),
            hitType: 0, occasion: 1, repeats: 1, scope: remedy ? 12 : 7,
            speed: 0, successRate: 100, tpGain: 0 });
    };

    // Two monsters stand further apart than three
    const PLACES = { 1: [480], 2: [310, 650], 3: [190, 480, 770],
        4: [150, 370, 590, 810] };

    const wordsForCrew = terms => {
        const commands = terms.commands.slice();
        commands[0] = "Fight";
        commands[1] = "Go home";
        commands[2] = "Attack";
        commands[3] = "Guard";
        commands[4] = "Supply";
        const basic = terms.basic.slice();
        basic[2] = "Health";
        basic[3] = "HP";
        basic[4] = "Focus";
        basic[5] = "FP";
        return Object.assign({}, terms, { commands, basic });
    };

    // Puts the real party aside and builds the crew and the monsters
    const setUp = info => {
        const c = config();
        fight = { info, auto: false, dealt: {}, last: null, hits: 0, dull: 0,
            stolen: 0, spent: [], result: null,
            party: $gameParty, terms: $dataSystem.terms,
            options: [$dataSystem.optDisplayTp, $dataSystem.optSideView,
                $dataSystem.battleSystem] };
        $dataSystem.terms = wordsForCrew($dataSystem.terms);
        $dataSystem.optDisplayTp = false;
        $dataSystem.optSideView = false;
        $dataSystem.battleSystem = 0;

        for (const m of info.crew) {
            const id = idIn("mercenaries", m.id);
            const s = TM.Mercs.stats(m.id, info.dungeon, m.gear, m.rank);
            $dataClasses[id].params = [s.health, c.focus.max, s.attack,
                s.defense, 1, 1, s.speed, 1].map(n => [n, n]);
            $dataClasses[id].learnings = TM.Mercs.skillsOf(m.id, m.rank)
                .map(k => ({ level: 1, skillId: skillId(k.id), note: "" }));
            $gameActors._data[id] = null; // made new from the entry above
        }
        info.supplies.forEach(makeSupply);
        $gameParty = new Game_Party();
        $gameParty._actors = info.crew.map(m => idIn("mercenaries", m.id));
        info.supplies.forEach((s, i) => {
            if (!s.used) $gameParty.gainItem($dataItems[base + 1 + i], 1);
        });
        info.crew.forEach((m, i) => {
            const actor = $gameParty.members()[i];
            actor._hp = Math.max(0, Math.min(actor.mhp, m.down ? 0 : m.hp));
            actor._mp = Math.min(actor.mmp, m.fp);
            actor.refresh();
        });

        info.monsters.forEach(id => {
            const entry = $dataEnemies[idIn("monsters", id)];
            const m = entry._tm;
            entry.params[0] = m.guardian ? Math.max(1, Math.round(
                m.stats.health * (1 - (info.weaken || 0)))) : m.stats.health;
        });
        const places = PLACES[info.monsters.length] || PLACES[4];
        $dataTroops[base + 1].members = info.monsters.map((id, i) => ({
            enemyId: idIn("monsters", id), x: places[i % places.length],
            y: 470 + (i % 2) * 14, hidden: false }));
        BattleManager.setup(base + 1, true, true);
        BattleManager._escapeRatio = 2; // calling them home always works
        BattleManager.saveBgmAndBgs();
    };

    // How it ended, before MZ gets fallen people up again
    const writeResult = code => {
        const best = fight.last;
        const used = fight.info.supplies.map((s, i) => i).filter(i =>
            !fight.info.supplies[i].used &&
            $gameParty.numItems($dataItems[base + 1 + i]) === 0);
        fight.result = { result: ["win", "flee", "lose"][code],
            crew: $gameParty.members().map(a => ({ id: mercOf(a).id, hp: a.hp,
                fp: a.mp, dealt: fight.dealt[mercOf(a).id] || 0 })),
            used, stolen: code === 0 ? fight.stolen : 0,
            dull: fight.hits > 0 && fight.dull * 2 > fight.hits, best };
    };

    // Everything is as it was
    const putBack = () => {
        const done = fight;
        fight = null;
        $gameParty = done.party;
        $dataSystem.terms = done.terms;
        [$dataSystem.optDisplayTp, $dataSystem.optSideView,
            $dataSystem.battleSystem] = done.options;
        for (const m of done.info.crew) {
            delete $gameActors._data[idIn("mercenaries", m.id)];
        }
        // Nothing of the crew goes into the save file
        const data = $gameActors._data;
        while (data.length > 0 && !data[data.length - 1]) data.pop();
        return done.result;
    };

    // Called by TM_Mercs. The result waits in $gameTemp._tmBattleResult.
    TM.Battle.begin = info => {
        $gameTemp._tmBattleInfo = info;
        SceneManager.push(Scene_TmBattle);
    };

    //=========================================================================
    // Rules
    //=========================================================================
    // "strong", "dull" or "" for a hit by a crew member
    const feel = (skill, enemy) => {
        const f = familyOf(enemy);
        if (skill.family === f.id) return "strong";
        return f.others < 100 ? "dull" : "";
    };

    // 1.25 against a weak element, 0.75 against a resisted one, 1 otherwise
    const elementFeel = (skill, enemy) => {
        const id = elementId(skill.element);
        return id ? enemy.elementRate(id) : 1;
    };

    // The damage formula of every skill and move
    TM.Battle.damage = (action, a, b) => {
        const s = action.item()._tm;
        const power = s.power + (s.hurtPower || 0) * (1 - a.hp / a.mhp);
        let value = Math.max(1, a.atk * power / 100 - b.def);
        if (a.isActor() && b.isEnemy()) {
            const how = feel(s, b);
            if (how === "strong") value *= config().familyDamage / 100;
            if (how === "dull") value *= familyOf(b).others / 100;
        } else if (a.isEnemy() && b.isActor() &&
            mercOf(b).strong === familyOf(a).id) {
            value *= 1 - config().familyGuard / 100;
        }
        return Math.max(1, value);
    };

    const has = (battler, key) => battler.states().some(
        s => s._tm && s._tm[key]);

    const _apply = Game_Action.prototype.apply;
    Game_Action.prototype.apply = function(target) {
        _apply.call(this, target);
        if (!fight) return;
        const s = this.item()._tm;
        const subject = this.subject();
        const result = target.result();
        result._tmFeel = "";
        result._tmElement = 1;
        if (!s || !result.used) return;
        if (s.cover) subject.addState(stateId(s.cover));
        if (!subject.isActor() || !result.isHit()) return;
        for (const [id] of s.states || []) {
            if (find("states", id).survives) fight.spent.push(s.id);
        }
        if (!s.power || !target.isEnemy()) return;
        result._tmFeel = feel(s, target);
        result._tmElement = elementFeel(s, target);
        result._tmElementName = s.element;
        fight.hits += 1;
        if (result._tmFeel === "dull") fight.dull += 1;
        if (s.steal && !target._tmRobbed) {
            target._tmRobbed = true;
            fight.stolen += 1;
            result._tmStolen = mercOf(subject).short;
        }
    };

    const _executeHpDamage = Game_Action.prototype.executeHpDamage;
    Game_Action.prototype.executeHpDamage = function(target, value) {
        if (fight && value > 0) {
            if (value >= target.hp && has(target, "survives")) {
                value = target.hp - 1;
                target.states().filter(s => s._tm && s._tm.survives)
                    .forEach(s => target.removeState(s.id));
            }
            if (this.subject().isActor() && target.isEnemy()) {
                const id = mercOf(this.subject()).id;
                fight.dealt[id] = (fight.dealt[id] || 0) +
                    Math.min(value, target.hp);
                fight.last = id;
            }
        }
        _executeHpDamage.call(this, target, value);
    };

    // Keen Ear: the crew goes first in the first round
    const _speed = Game_Action.prototype.speed;
    Game_Action.prototype.speed = function() {
        const first = fight && fight.info.first && this.subject().isActor() &&
            $gameTroop.turnCount() <= 1;
        return _speed.call(this) + (first ? 5000 : 0);
    };

    // Poison: a fixed amount each round. It never takes the last Health.
    const _regenerateHp = Game_Battler.prototype.regenerateHp;
    Game_Battler.prototype.regenerateHp = function() {
        _regenerateHp.call(this);
        if (!fight) return;
        const change = this.states().reduce(
            (sum, s) => sum + (s._tm && s._tm.perRound || 0), 0);
        if (change !== 0) this.gainHp(Math.max(change, 1 - this.hp));
    };

    const _meetsSkillConditions =
        Game_BattlerBase.prototype.meetsSkillConditions;
    Game_BattlerBase.prototype.meetsSkillConditions = function(skill) {
        return _meetsSkillConditions.call(this, skill) &&
            !(fight && skill._tm && fight.spent.includes(skill._tm.id));
    };

    const _guardSkillId = Game_BattlerBase.prototype.guardSkillId;
    Game_BattlerBase.prototype.guardSkillId = function() {
        return fight ? GUARD() : _guardSkillId.call(this);
    };

    const _isAutoBattle = Game_BattlerBase.prototype.isAutoBattle;
    Game_BattlerBase.prototype.isAutoBattle = function() {
        return fight && this.isActor() ? fight.auto
            : _isAutoBattle.call(this);
    };

    // Brace: someone else takes a single attack
    const _applySubstitute = BattleManager.applySubstitute;
    BattleManager.applySubstitute = function(target) {
        if (fight && target.isActor() && this._action.isForOpponent() &&
            this._action.isForOne() &&
            target.isStateAffected(stateId("covered"))) {
            const friend = $gameParty.aliveMembers().find(a => a !== target &&
                a.canMove() && config().skills.some(s => s.cover &&
                a.isStateAffected(stateId(s.cover))));
            if (friend) {
                this._logWindow.displaySubstitute(friend, target);
                return friend;
            }
        }
        return _applySubstitute.call(this, target);
    };

    //-------------------------------------------------------------------------
    // Words, music and the end
    //-------------------------------------------------------------------------
    const lantern = key => {
        const line = config().lantern[key];
        $gameMessage.add(Array.isArray(line) ? pick(line) : line);
    };
    const replace = (name, change) => {
        const original = BattleManager[name];
        BattleManager[name] = function(...args) {
            return fight ? change.apply(this, args)
                : original.apply(this, args);
        };
    };
    replace("displayStartMessages", () => {
        lantern("light");
        const names = $gameTroop.members().map(e => e.enemy()._tm);
        const guardian = names.find(m => m.guardian);
        if (guardian) {
            $gameMessage.add(guardian.name + " stands in the way.");
        }
    });
    replace("displayVictoryMessage", () => {
        lantern("dim");
        if (fight.stolen > 0) {
            $gameMessage.add("Taken in the fight: " + fight.stolen +
                (fight.stolen === 1 ? " material." : " materials."));
        }
    });
    replace("displayDefeatMessage", () => lantern("lost"));
    replace("displayEscapeSuccessMessage", () => lantern("flee"));
    replace("playBattleBgm", () => {
        const d = find("dungeons", fight.info.dungeon);
        const guardian = fight.info.monsters.some(
            id => find("monsters", id).guardian);
        AudioManager.playBgm({ name: guardian ? d.guardianMusic : d.music,
            volume: 80, pitch: 100, pan: 0 });
        AudioManager.stopBgs();
    });

    const _endBattle = BattleManager.endBattle;
    BattleManager.endBattle = function(result) {
        if (fight) writeResult(result);
        _endBattle.call(this, result);
    };

    //=========================================================================
    // Windows
    //=========================================================================
    class Window_TmPartyCommand extends Window_PartyCommand {
        makeCommandList() {
            this.addCommand(TextManager.fight, "fight");
            if (fight && fight.info.easy) {
                this.addCommand("Auto-battle", "auto");
            }
            this.addCommand(TextManager.escape, "escape");
        }
    }

    class Window_TmBattleSkill extends Window_BattleSkill {
        drawSkillCost(skill, x, y, width) {
            super.drawSkillCost(skill, x, y, width);
            if ($gameTroop.aliveMembers().some(
                e => feel(skill._tm, e) === "strong")) {
                this.changeTextColor(ColorManager.crisisColor());
                this.drawText(STAR, x, y, width - this.costWidth(), "right");
            }
        }
    }

    class Window_TmBattleEnemy extends Window_BattleEnemy {
        drawItem(index) {
            const enemy = this._enemies[index];
            const rect = this.itemLineRect(index);
            const f = familyOf(enemy);
            const action = BattleManager.inputtingAction();
            const skill = action && action.item() && action.item()._tm;
            const how = skill && skill.power ? feel(skill, enemy) : "";
            const rate = !skill || !skill.power ? 100 : Math.round(
                (how === "dull" ? f.others : 100) * elementFeel(skill, enemy));
            const mark = how === "strong" ? " " + STAR
                : rate === 100 ? ""
                : (rate > 100 ? " +" : " -") + Math.abs(rate - 100) + "%";
            const right = 150;
            this.resetTextColor();
            this.drawText(enemy.name(), rect.x, rect.y, rect.width - right);
            this.contents.fontSize = 20;
            if (mark) {
                this.changeTextColor(how === "strong" || rate > 100
                    ? ColorManager.crisisColor()
                    : ColorManager.deathColor());
            }
            this.drawText(f.name + mark, rect.x + rect.width - right + 4,
                rect.y, right - 4, "right");
            this.resetFontSettings();
        }
    }

    // A strong or a weak hit is said out loud
    const _makeHpDamageText = Window_BattleLog.prototype.makeHpDamageText;
    Window_BattleLog.prototype.makeHpDamageText = function(target) {
        const text = _makeHpDamageText.call(this, target);
        const how = fight ? target.result()._tmFeel : "";
        const element = fight ? target.result()._tmElement : 1;
        return text + (how === "strong" ? " Made for it!"
            : element > 1 ? " Weak to " + target.result()._tmElementName + "!"
            : how === "dull" ? " It hardly feels it."
            : element < 1 ? " It shrugs off " +
                target.result()._tmElementName + "." : "");
    };

    const _displayDamage = Window_BattleLog.prototype.displayDamage;
    Window_BattleLog.prototype.displayDamage = function(target) {
        _displayDamage.call(this, target);
        const thief = fight && target.result()._tmStolen;
        if (thief) {
            target.result()._tmStolen = null;
            this.push("addText", thief + " takes something from " +
                target.name() + ".");
        }
    };

    //=========================================================================
    // The picture: the map side only, and the lantern beside it
    //=========================================================================
    // A soft round spot of light, for lamps, embers and dust
    const makeGlow = (size, color) => {
        const bitmap = new Bitmap(size * 2, size * 2);
        const context = bitmap.context;
        const light = context.createRadialGradient(size, size, 0,
            size, size, size);
        light.addColorStop(0, color);
        light.addColorStop(1, color + "00");
        context.fillStyle = light;
        context.fillRect(0, 0, size * 2, size * 2);
        bitmap.baseTexture.update();
        return bitmap;
    };

    class Spriteset_TmBattle extends Spriteset_Battle {
        createBattleback() {
            super.createBattleback();
            this._tmLights = [];
            this._tmDust = [];
            const d = find("dungeons", fight.info.dungeon);
            const floor = d.floors[fight.info.floor - 1];
            this._tmFloor = floor;
            if (floor.picture) {
                this._back1Sprite.visible = false;
                this._back2Sprite.visible = false;
                this._tmPicture = new Sprite(
                    ImageManager.loadBattleback1(floor.picture));
                this._baseSprite.addChild(this._tmPicture);
                this.createTmLights(floor.lights || []);
                return;
            }
            const [ground, wall] = floor.back || d.back;
            this._back1Sprite.bitmap = ImageManager.loadBattleback1(ground);
            this._back2Sprite.bitmap = ImageManager.loadBattleback2(wall);
        }

        createBattleField() {
            super.createBattleField();
            this._battleField.x = 0;
        }

        createLowerLayer() {
            super.createLowerLayer();
            if (this._tmFloor.air) this.createTmDust(this._tmFloor.air);
        }

        createTmLights(lights) {
            lights.forEach(([x, y, size, color], i) => {
                const sprite = new Sprite(makeGlow(size, color));
                sprite.anchor.set(0.5, 0.5);
                sprite.move(x, y);
                sprite.blendMode = 1;
                sprite._tmBeat = i * 40;
                this._baseSprite.addChild(sprite);
                this._tmLights.push(sprite);
            });
        }

        // Dust hangs in front of the monsters, near specks larger and fainter
        createTmDust(air) {
            const bitmap = makeGlow(8, air.color);
            for (let i = 0; i < air.count; i++) {
                const sprite = new Sprite(bitmap);
                const near = Math.random();
                sprite.anchor.set(0.5, 0.5);
                sprite.move(Math.random() * PANEL_X(),
                    Math.random() * Graphics.height);
                sprite.scale.set(0.25 + near * 0.6, 0.25 + near * 0.6);
                sprite._tmBeat = Math.random() * 600;
                sprite._tmBright = 150 - near * 70;
                sprite._tmRise = air.rise * (0.5 + near);
                this._baseSprite.addChild(sprite);
                this._tmDust.push(sprite);
            }
        }

        update() {
            super.update();
            for (const light of this._tmLights) {
                const t = ++light._tmBeat;
                light.opacity = 95 + 22 * Math.sin(t / 19) +
                    14 * Math.sin(t / 7.3);
            }
            for (const speck of this._tmDust) {
                const t = ++speck._tmBeat;
                const height = Graphics.height;
                speck.x += Math.sin(t / 90) * 0.18;
                speck.y = (speck.y - speck._tmRise + height) % height;
                speck.x = Math.max(0, Math.min(PANEL_X(), speck.x));
                speck.opacity = speck._tmBright *
                    (0.55 + 0.45 * Math.sin(t / 45));
            }
        }

        updateBattleback() {
            const placed = this._battlebackLocated;
            super.updateBattleback();
            if (placed) return;
            const shift = (Graphics.width - PANEL_X()) / 2;
            this._back1Sprite.x -= shift;
            this._back2Sprite.x -= shift;
        }
    }

    // What the lantern shows: where they are and who is in front of them
    class Sprite_TmLantern extends Sprite {
        constructor() {
            super(new Bitmap(Graphics.width - PANEL_X(), Graphics.height));
            this.x = PANEL_X();
            this._seen = "";
            this._glow = new Sprite(new Bitmap(120, 120));
            this._glow.anchor.set(0.5, 0.5);
            this._glow.x = this.bitmap.width / 2;
            this._glow.y = 74;
            this._glow.blendMode = 1;
            const context = this._glow.bitmap.context;
            const light = context.createRadialGradient(60, 60, 4, 60, 60, 58);
            light.addColorStop(0, "rgba(255, 190, 90, 0.8)");
            light.addColorStop(1, "rgba(255, 150, 40, 0)");
            context.fillStyle = light;
            context.fillRect(0, 0, 120, 120);
            this._glow.bitmap.baseTexture.update();
            this._icons = ImageManager.loadSystem("IconSet");
            this._icons.addLoadListener(() => { this._seen = ""; });
            this.addChild(this._glow);
            this.update();
        }

        update() {
            super.update();
            if (!fight) return;
            const out = !!fight.result;
            const flicker = 0.85 + 0.15 * Math.sin(Graphics.frameCount / 9);
            this._glow.opacity = out ? Math.max(0, this._glow.opacity - 4)
                : 255 * flicker;
            if (Graphics.frameCount % 6 !== 0 && this._seen) return;
            const seen = JSON.stringify([fight.auto, out,
                $gameTroop.members().map(e => [e.hp, e.isAlive()]),
                $gameParty.items().map(i => i.id),
                $gameParty.members().map(a => a.hp)]);
            if (seen !== this._seen) {
                this._seen = seen;
                this.draw();
            }
        }

        // One line of text
        line(text, y, size, color, align) {
            const b = this.bitmap;
            b.fontSize = size;
            const plain = b.textColor;
            if (color) {
                b.textColor = TM.Theme ? TM.Theme.color(color) : color;
            }
            b.drawText(text, 28, y, b.width - 56, size + 8, align || "left");
            b.textColor = plain;
        }

        draw() {
            const b = this.bitmap;
            const info = fight.info;
            const d = find("dungeons", info.dungeon);
            b.clear();
            b.fontFace = $gameSystem.mainFontFace();
            if (TM.Theme) {
                TM.Theme.wood(b, 0, 0, b.width, b.height);
                TM.Theme.card(b, 8, 8, b.width - 16, b.height - 16);
                TM.Theme.ink(b);
            } else {
                b.fillRect(0, 0, b.width, b.height, "#1e1a17");
                b.textColor = "#ffffff";
            }
            if (TM.Theme && TM.Theme.thing) {
                TM.Theme.thing(b, "lantern", b.width / 2 - 48, 24, 96);
            } else {
                b.blt(this._icons, 4 * 32, 13 * 32, 32, 32,
                    b.width / 2 - 32, 42, 64, 64);
            }
            this.line(d.name, 122, 24, null, "center");
            this.line("Floor " + info.floor + " of " + d.floors.length +
                ", battle " + (info.battle + 1) + " of 2", 154, 18, "#cfc4ae",
            "center");

            this.line("In front of them", 200, 20, "#ffd24a");
            let y = 228;
            for (const e of $gameTroop.members()) {
                b.paintOpacity = e.isAlive() ? 255 : 110;
                this.line(e.name(), y, 18);
                this.line(familyOf(e).name, y, 18, "#c9a86a", "right");
                b.fillRect(28, y + 27, b.width - 56, 7,
                    "rgba(40, 20, 8, 0.4)");
                b.fillRect(28, y + 27, Math.round(
                    (b.width - 56) * e.hp / e.mhp), 7, "#a83a2a");
                b.paintOpacity = 255;
                y += 42;
            }
            y += 12;
            this.line("The crew", y, 20, "#ffd24a");
            y += 28;
            for (const a of $gameParty.members()) {
                b.paintOpacity = a.isAlive() ? 255 : 110;
                this.line(a.name(), y, 18);
                this.line(a.isAlive() ? "vs " + find("families",
                    mercOf(a).strong).name : "Fallen", y, 18, "#c9a86a",
                "right");
                b.paintOpacity = 255;
                y += 26;
            }
            y += 14;
            this.line("Supplies", y, 20, "#ffd24a");
            y += 28;
            const kit = $gameParty.items();
            if (kit.length === 0) this.line("None left", y, 18, "#a89c88");
            for (const item of kit) {
                this.line(item.name, y, 18);
                y += 26;
            }
            if (fight.auto) {
                this.line("Auto-battle", 640, 20, "#ffd24a", "center");
                this.line("Cancel key: take over", 666, 17, null, "center");
            }
        }
    }

    //=========================================================================
    // The scene: MZ's battle, on the map side of the screen
    //=========================================================================
    class Scene_TmBattle extends Scene_Battle {
        create() {
            setUp($gameTemp._tmBattleInfo);
            $gameTemp._tmBattleInfo = null;
            super.create();
        }

        createWindowLayer() {
            super.createWindowLayer();
            this._windowLayer.x = (PANEL_X() - Graphics.boxWidth) / 2;
        }

        createSpriteset() {
            this._spriteset = new Spriteset_TmBattle();
            this.addChild(this._spriteset);
            this.addChild(new Sprite_TmLantern());
        }

        createPartyCommandWindow() {
            const commands = new Window_TmPartyCommand(
                this.partyCommandWindowRect());
            commands.setHandler("fight", () => this.commandFight());
            commands.setHandler("auto", () => this.startAuto());
            commands.setHandler("escape", () => this.commandEscape());
            commands.deselect();
            this.addWindow(commands);
            this._partyCommandWindow = commands;
        }

        createSkillWindow() {
            this._skillWindow = new Window_TmBattleSkill(
                this.skillWindowRect());
            this._skillWindow.setHelpWindow(this._helpWindow);
            this._skillWindow.setHandler("ok", () => this.onSkillOk());
            this._skillWindow.setHandler("cancel",
                () => this.onSkillCancel());
            this.addWindow(this._skillWindow);
        }

        createEnemyWindow() {
            this._enemyWindow = new Window_TmBattleEnemy(
                this.enemyWindowRect());
            this._enemyWindow.setHandler("ok", () => this.onEnemyOk());
            this._enemyWindow.setHandler("cancel",
                () => this.onEnemyCancel());
            this.addWindow(this._enemyWindow);
        }

        // The list behind the target window would show at its side
        startEnemySelection() {
            super.startEnemySelection();
            this.clearLists();
        }

        startActorSelection() {
            super.startActorSelection();
            this.clearLists();
        }

        clearLists() {
            this._skillWindow.hide();
            this._itemWindow.hide();
            this._actorCommandWindow.show();
        }

        startAuto() {
            fight.auto = true;
            $gameParty.makeActions();
            BattleManager.startTurn();
            BattleManager._inputting = false;
            this.changeInputWindow();
        }

        update() {
            if (fight && fight.auto && (Input.isTriggered("cancel") ||
                TouchInput.isCancelled())) {
                fight.auto = false;
                SoundManager.playCancel();
            }
            super.update();
        }

        shouldAutosave() {
            return false; // the trip is still going on
        }

        terminate() {
            super.terminate();
            $gameTemp._tmBattleResult = putBack();
        }
    }

    TM.Battle.Scene = Scene_TmBattle;
    // Used by the balance test only
    TM.Battle.test = { setUp, putBack, fight: () => fight, feel, skillId,
        stateId };
})();
