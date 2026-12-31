//=============================================================================
// TM_Outfit.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.1 Lily's outfits: stats, customers, mood and art.
 * @author Takumi Labs
 * @base TM_Traits
 * @orderAfter TM_Traits
 *
 * @help TM_Outfit.js
 *
 * Load order: below TM_Traits. Needs data/TM_Outfit.json, TM_CG, TM_Lily
 * v0.6 and TM_Shift v0.14.
 *
 * Two outfits, Work and Showy. She changes at Dawn only: in the menu under
 * Lily, by talking to her (with TM_Story), or with the plugin command.
 *
 * An outfit changes her stats (before the trait multiplier), how she sets
 * prices, her tips, the stamina a customer costs her, how much her customers
 * can spend, which type comes more often, her mood, and the picture.
 *
 * Her customers are rolled once per day and outfit, so changing back gives
 * the same ones again.
 *
 * Tips come from the outfit's own tip numbers. "pointsChangeTips": true in
 * the data file lets its Charm and Allure points change tips as well.
 *
 * Script calls
 *   TM.Outfit.id()             "work" or "showy"
 *   TM.Outfit.effect("mood")   one number of the outfit she wears
 *   TM.Outfit.flat("Charm")    OutfitFlat of a stat
 *   TM.Outfit.wear("showy")    false if it is not allowed now
 *   TM.Outfit.whyNot()         null, or why she cannot change now
 *
 * Saved data: $gameSystem.tm.cg (the outfit id), $gameSystem.tm.outfit
 *
 * @command chooseOutfit
 * @text Choose Lily's outfit
 */

var TM = TM || {};
TM.Outfit = TM.Outfit || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Outfit";

    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmOutfit", "TM_Outfit.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmOutfit;
    };

    const list = () => window.$dataTmOutfit.outfits;
    const outfit = id => list().find(o => o.id === id) || list()[0];

    // Without TM_CG the outfit is kept here
    const state = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        return $gameSystem.tm.outfit = $gameSystem.tm.outfit || {};
    };

    TM.Outfit.id = () =>
        outfit(TM.CG && TM.CG.outfit ? TM.CG.outfit("lily") : state().id).id;
    TM.Outfit.name = () => outfit(TM.Outfit.id()).name;
    TM.Outfit.flat = name => outfit(TM.Outfit.id()).stats[name] || 0;

    // Bold likes a showy dress, Shy does not
    const effectOf = (worn, key) => (worn.effects[key] || 0) +
        (key === "mood" ? (worn.traitMood || 0) *
            TM.Traits.effect("outfitMood") : 0);
    TM.Outfit.effect = key => effectOf(outfit(TM.Outfit.id()), key);

    // Used by TM_Shift for her forecasts: a customer type, or null
    TM.Outfit.leanType = () => {
        const { type, chance } = outfit(TM.Outfit.id()).lean || {};
        return type && Math.random() * 100 < chance ? type : null;
    };

    TM.Outfit.whyNot = () => TM.Time.slot() === 0 && !TM.Time.shift() &&
        !TM.Time.isDayOver() ? null : "She changes at Dawn only.";

    TM.Outfit.wear = id => {
        if (TM.Outfit.whyNot() || !list().some(o => o.id === id)) return false;
        const before = TM.Outfit.effect("mood");
        if (TM.CG && TM.CG.setOutfit) TM.CG.setOutfit("lily", id);
        state().id = id;
        TM.Lily.boost(0, TM.Outfit.effect("mood") - before);
        return true;
    };

    //-------------------------------------------------------------------------
    // Points on tips, off by default
    //-------------------------------------------------------------------------
    const _skillStat = TM.Skills.stat;
    TM.Skills.stat = function(who, name) {
        const value = _skillStat.call(this, who, name);
        return who === "lily" && window.$dataTmOutfit.pointsChangeTips
            ? Math.max(0, value + TM.Outfit.flat(name) * TM.Traits.mult(name))
            : value;
    };

    //-------------------------------------------------------------------------
    // Her page, talking to her, and the plugin command
    //-------------------------------------------------------------------------
    const NAMES = { haggle: "Haggles", overcharge: "Overcharges",
        tipChance: "Tip chance", tipSizePct: "Tip size",
        budgetPct: "Customers spend", staminaCost: "Stamina per customer",
        mood: "Mood", incident: "Incident chance", heatPct: "Patron warmth" };
    const signed = n => (n > 0 ? "+" : "") + n;

    const describe = worn => {
        const effects = Object.keys(NAMES)
            .map(key => [key, effectOf(worn, key)]).filter(([, n]) => n)
            .map(([key, n]) => NAMES[key] + " " + signed(n) +
                (key === "staminaCost" || key === "mood" ? "" : "%"));
        return [worn.name + ": " + worn.text,
            Object.entries(worn.stats).map(([name, n]) =>
                name + " " + signed(n)).join(",  "),
            effects.join(",  ") || "No other change."];
    };

    TM.Traits.addPage({
        id: "outfit", name: "Outfit",
        lines: () => ["She wears the " + TM.Outfit.name().toLowerCase() + ".",
            TM.Outfit.whyNot() || "You can change it now.", ""]
            .concat(list().flatMap(o => describe(o).concat(""))),
        actions: () => list().map(o => ({
            name: o.name, right: o.id === TM.Outfit.id() ? "Worn" : "",
            enabled: !TM.Outfit.whyNot() && o.id !== TM.Outfit.id(),
            run: () => {
                if (TM.Outfit.wear(o.id) && TM.Sound) TM.Sound.play("cloth");
            }
        }))
    });

    const choose = () => {
        const reason = TM.Outfit.whyNot();
        if (reason) {
            $gameMessage.add(reason);
            return;
        }
        $gameMessage.add("What should Lily wear today?");
        $gameMessage.setChoices(list().map(o => o.name), Math.max(0,
            list().findIndex(o => o.id === TM.Outfit.id())), -2);
        $gameMessage.setChoiceCallback(n => {
            if (list()[n]) TM.Outfit.wear(list()[n].id);
        });
    };

    PluginManager.registerCommand(PLUGIN, "chooseOutfit", function() {
        choose();
        this.setWaitMode("message");
    });

    const _bootStart = Scene_Boot.prototype.start;
    Scene_Boot.prototype.start = function() {
        if (TM.Story && TM.Story.addTalkOption) {
            TM.Story.addTalkOption(() => TM.Outfit.whyNot() ? []
                : [{ name: "Change your outfit?", run: choose }]);
        }
        _bootStart.call(this);
    };
})();
