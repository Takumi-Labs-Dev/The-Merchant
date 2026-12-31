//=============================================================================
// TM_Time.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.4.1 Day slots, calendar, shift rules and fatigue.
 * @author Takumi Labs
 * @base TM_SplitScreen
 * @orderAfter TM_SplitScreen
 *
 * @help TM_Time.js
 *
 * Six slots a day: Dawn, Morning, Noon, Afternoon, Night, Midnight.
 * Day 1 is Monday. Nothing runs on a timer: time moves only when a plugin
 * command or script call moves it.
 *
 * Rules
 *   - Dawn is planning. No shift can start in it.
 *   - A shift lasts 1, 2 or 3 slots, and every slot must be open.
 *   - A shift cannot cross into the next day.
 *   - You can skip ahead to a later slot, but never go back.
 *   - The day ends only through End Day (sleep).
 *   - Lily takes the station you did not pick.
 *
 * Saved data: $gameSystem.tm.time
 *
 * Script calls
 *   TM.Time.day()                 day counter, starts at 1
 *   TM.Time.dayName()             "Monday" ... "Sunday"
 *   TM.Time.slot()                0 Dawn ... 5 Midnight
 *   TM.Time.slotKey()             "dawn" ... "midnight"
 *   TM.Time.slotName()            display name
 *   TM.Time.isDayOver()           true after a shift that used Midnight
 *   TM.Time.advance()             next slot, false if it cannot
 *   TM.Time.endDay()              next day at Dawn, false during a shift
 *   TM.Time.canRestock()
 *   TM.Time.isOpen("shop", "night")
 *   TM.Time.canStartShift("shop", "morning", 2)
 *   TM.Time.startShift("shop", "morning", 2)
 *   TM.Time.finishShift()
 *   TM.Time.nextShiftSlot()       next slot inside the active shift
 *   TM.Time.shift()               {station, start, length} or null
 *   TM.Time.shiftSlots()          slot numbers in the active shift
 *   TM.Time.lilyStation()         "shop", "tavern" or null (null after Join)
 *   TM.Time.moveShift("tavern")   Join: the running shift moves to the other
 *                                 station, and Lily works there with you
 *   TM.Time.joinShift()           Call: Lily joins you where you are
 *   TM.Time.fatigue("player")     or "lily"
 *   TM.Time.budgetMultiplier("tavern", "night")
 *   TM.Time.tipMultiplier("tavern", "night")
 *
 * @command openShiftMenu
 * @text Open shift menu (stand-in)
 * @desc Pick station, start slot and length. TM_Shift replaces this.
 *
 * @command finishShift
 * @text Finish shift (stand-in)
 * @desc Ends the active shift and moves time past it.
 *
 * @command advanceSlot
 * @text Advance one slot
 *
 * @command endDay
 * @text End day (sleep)
 *
 * @param slotNames
 * @text Slot names
 * @desc Exactly six, in order from Dawn to Midnight.
 * @type string[]
 * @default ["Dawn","Morning","Noon","Afternoon","Night","Midnight"]
 *
 * @param dayNames
 * @text Day names
 * @desc Exactly seven, starting with Day 1.
 * @type string[]
 * @default ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]
 *
 * @param restockSlots
 * @text Restock slots
 * @type select[]
 * @option Dawn
 * @value dawn
 * @option Morning
 * @value morning
 * @option Noon
 * @value noon
 * @option Afternoon
 * @value afternoon
 * @option Night
 * @value night
 * @option Midnight
 * @value midnight
 * @default ["dawn","night"]
 *
 * @param shopGroup
 * @text Shop slots
 *
 * @param shopMorning
 * @parent shopGroup
 * @text Morning
 * @type struct<Slot>
 * @default {"open":"true","budget":"1.30","tip":"1.30"}
 *
 * @param shopNoon
 * @parent shopGroup
 * @text Noon
 * @type struct<Slot>
 * @default {"open":"true","budget":"1.30","tip":"1.30"}
 *
 * @param shopAfternoon
 * @parent shopGroup
 * @text Afternoon
 * @type struct<Slot>
 * @default {"open":"true","budget":"1.00","tip":"1.00"}
 *
 * @param shopNight
 * @parent shopGroup
 * @text Night
 * @type struct<Slot>
 * @default {"open":"true","budget":"0.70","tip":"0.70"}
 *
 * @param shopMidnight
 * @parent shopGroup
 * @text Midnight
 * @type struct<Slot>
 * @default {"open":"false","budget":"0.00","tip":"0.00"}
 *
 * @param tavernGroup
 * @text Tavern slots
 *
 * @param tavernMorning
 * @parent tavernGroup
 * @text Morning
 * @type struct<Slot>
 * @default {"open":"true","budget":"0.70","tip":"0.70"}
 *
 * @param tavernNoon
 * @parent tavernGroup
 * @text Noon
 * @type struct<Slot>
 * @default {"open":"true","budget":"0.70","tip":"0.70"}
 *
 * @param tavernAfternoon
 * @parent tavernGroup
 * @text Afternoon
 * @type struct<Slot>
 * @default {"open":"true","budget":"1.00","tip":"1.00"}
 *
 * @param tavernNight
 * @parent tavernGroup
 * @text Night
 * @type struct<Slot>
 * @default {"open":"true","budget":"1.30","tip":"1.30"}
 *
 * @param tavernMidnight
 * @parent tavernGroup
 * @text Midnight
 * @type struct<Slot>
 * @default {"open":"true","budget":"0.90","tip":"0.90"}
 *
 * @param fatigueGroup
 * @text Fatigue
 *
 * @param fatigue1
 * @parent fatigueGroup
 * @text 1-slot shift
 * @type number
 * @min 0
 * @default 0
 *
 * @param fatigue2
 * @parent fatigueGroup
 * @text 2-slot shift
 * @type number
 * @min 0
 * @default 1
 *
 * @param fatigue3
 * @parent fatigueGroup
 * @text 3-slot shift
 * @type number
 * @min 0
 * @default 2
 */
/*~struct~Slot:
 * @param open
 * @text Open
 * @type boolean
 * @default true
 *
 * @param budget
 * @text Budget multiplier
 * @type number
 * @decimals 2
 * @min 0
 * @default 1.00
 *
 * @param tip
 * @text Tip multiplier
 * @type number
 * @decimals 2
 * @min 0
 * @default 1.00
 */

var TM = TM || {};
TM.Time = TM.Time || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Time";
    const params = PluginManager.parameters(PLUGIN);

    //-------------------------------------------------------------------------
    // Settings
    //-------------------------------------------------------------------------
    const KEYS = ["dawn", "morning", "noon", "afternoon", "night", "midnight"];
    const LAST = KEYS.length - 1;
    const STATIONS = ["shop", "tavern"];
    const STATION_NAMES = { shop: "Shop", tavern: "Tavern" };
    const LENGTHS = [1, 2, 3];

    const parseList = (text, fallback) => {
        const list = text ? JSON.parse(text) : [];
        return list.length === fallback.length ? list : fallback;
    };

    const SLOT_NAMES = parseList(params.slotNames,
        ["Dawn", "Morning", "Noon", "Afternoon", "Night", "Midnight"]);
    const DAY_NAMES = parseList(params.dayNames,
        ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday",
         "Saturday", "Sunday"]);
    const RESTOCK = JSON.parse(params.restockSlots || '["dawn","night"]');

    // [open, budget, tip] used if a parameter is missing
    const DEFAULTS = {
        shop: {
            morning: [true, 1.3, 1.3], noon: [true, 1.3, 1.3],
            afternoon: [true, 1.0, 1.0], night: [true, 0.7, 0.7],
            midnight: [false, 0, 0]
        },
        tavern: {
            morning: [true, 0.7, 0.7], noon: [true, 0.7, 0.7],
            afternoon: [true, 1.0, 1.0], night: [true, 1.3, 1.3],
            midnight: [true, 0.9, 0.9]
        }
    };

    const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);

    const readSlot = (station, key) => {
        const raw = params[station + capitalize(key)];
        if (raw) {
            const data = JSON.parse(raw);
            return {
                open: data.open === "true",
                budget: Number(data.budget),
                tip: Number(data.tip)
            };
        }
        const [open, budget, tip] = DEFAULTS[station][key];
        return { open, budget, tip };
    };

    const TABLE = {};
    for (const station of STATIONS) {
        TABLE[station] = {};
        for (const key of KEYS.slice(1)) {
            TABLE[station][key] = readSlot(station, key);
        }
    }

    const readNumber = (value, fallback) =>
        value === undefined || value === "" ? fallback : Number(value);

    const FATIGUE = {
        1: readNumber(params.fatigue1, 0),
        2: readNumber(params.fatigue2, 1),
        3: readNumber(params.fatigue3, 2)
    };

    //-------------------------------------------------------------------------
    // Saved state (plain data, so it goes into the save file as it is)
    //-------------------------------------------------------------------------
    const state = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        $gameSystem.tm.time = $gameSystem.tm.time || {
            day: 1,
            slot: 0,
            dayOver: false,
            shift: null,
            fatigue: { player: 0, lily: 0 }
        };
        return $gameSystem.tm.time;
    };

    // Accepts a slot number or a key such as "noon". Returns -1 if unknown.
    const toIndex = slot => {
        if (typeof slot === "string") return KEYS.indexOf(slot);
        return Number.isInteger(slot) && slot >= 0 && slot <= LAST ? slot : -1;
    };

    const slotData = (station, slot) => {
        const index = slot === undefined ? state().slot : toIndex(slot);
        const table = TABLE[station];
        return (table && table[KEYS[index]]) || null;
    };

    const changed = () => {
        if ($gameMap) $gameMap.requestRefresh();
    };

    //-------------------------------------------------------------------------
    // Reading
    //-------------------------------------------------------------------------
    TM.Time.day = () => state().day;
    TM.Time.dayName = () => DAY_NAMES[(state().day - 1) % DAY_NAMES.length];
    TM.Time.slot = () => state().slot;
    TM.Time.slotKey = () => KEYS[state().slot];
    TM.Time.slotName = slot =>
        SLOT_NAMES[slot === undefined ? state().slot : toIndex(slot)];
    TM.Time.stationName = station => STATION_NAMES[station] || "";
    TM.Time.isDayOver = () => state().dayOver;
    TM.Time.fatigue = who => state().fatigue[who] || 0;

    TM.Time.canRestock = () => {
        const s = state();
        return !s.dayOver && !s.shift && RESTOCK.includes(KEYS[s.slot]);
    };

    TM.Time.isOpen = (station, slot) => {
        const data = slotData(station, slot);
        return !!data && data.open;
    };

    // Slot strength for budgets and tips. A closed slot gives 0.
    TM.Time.budgetMultiplier = (station, slot) => {
        const data = slotData(station, slot);
        return data && data.open ? data.budget : 0;
    };

    TM.Time.tipMultiplier = (station, slot) => {
        const data = slotData(station, slot);
        return data && data.open ? data.tip : 0;
    };

    //-------------------------------------------------------------------------
    // Shifts
    //-------------------------------------------------------------------------
    TM.Time.canStartShift = (station, start, length) => {
        const s = state();
        const first = toIndex(start);
        if (s.shift || s.dayOver) return false;
        if (!STATIONS.includes(station) || !LENGTHS.includes(length)) {
            return false;
        }
        if (first < 1 || first < s.slot || first + length - 1 > LAST) {
            return false;
        }
        for (let i = first; i < first + length; i++) {
            if (!TM.Time.isOpen(station, i)) return false;
        }
        return true;
    };

    TM.Time.startShift = (station, start, length) => {
        if (!TM.Time.canStartShift(station, start, length)) return false;
        const s = state();
        s.slot = toIndex(start);
        s.shift = { station: station, start: s.slot, length: length };
        changed();
        return true;
    };

    TM.Time.finishShift = () => {
        const s = state();
        if (!s.shift) return false;
        const end = s.shift.start + s.shift.length; // first free slot
        const tired = FATIGUE[s.shift.length];
        s.fatigue.player += tired;
        s.fatigue.lily += tired;
        s.dayOver = end > LAST;
        s.slot = Math.min(end, LAST);
        s.shift = null;
        changed();
        return true;
    };

    // Moves the clock to the next slot of the running shift
    TM.Time.nextShiftSlot = () => {
        const s = state();
        const shift = s.shift;
        if (!shift || s.slot >= shift.start + shift.length - 1) return false;
        s.slot += 1;
        changed();
        return true;
    };

    TM.Time.shift = () => {
        const shift = state().shift;
        return shift ? Object.assign({}, shift) : null;
    };

    // Join: the player takes the other station. The shift keeps its slots.
    TM.Time.moveShift = station => {
        const s = state();
        if (!s.shift || !STATIONS.includes(station) ||
            s.shift.station === station) return false;
        s.shift.station = station;
        s.shift.joined = true;
        changed();
        return true;
    };

    // Lily comes to the player's station. Hers closes.
    TM.Time.joinShift = () => {
        const s = state();
        if (!s.shift || s.shift.joined) return false;
        s.shift.joined = true;
        changed();
        return true;
    };

    TM.Time.shiftSlots = () => {
        const shift = state().shift;
        if (!shift) return [];
        return Array.from({ length: shift.length }, (_, i) => shift.start + i);
    };

    TM.Time.lilyStation = () => {
        const shift = state().shift;
        if (!shift || shift.joined) return null;
        return shift.station === "shop" ? "tavern" : "shop";
    };

    //-------------------------------------------------------------------------
    // Moving time
    //-------------------------------------------------------------------------
    TM.Time.advance = () => {
        const s = state();
        if (s.shift || s.dayOver || s.slot >= LAST) return false;
        s.slot += 1;
        changed();
        return true;
    };

    TM.Time.endDay = () => {
        const s = state();
        if (s.shift) return false;
        s.day += 1;
        s.slot = 0;
        s.dayOver = false;
        s.fatigue = { player: 0, lily: 0 };
        changed();
        return true;
    };

    //-------------------------------------------------------------------------
    // STAND-IN: shift menu using the message window. TM_Shift replaces it.
    //-------------------------------------------------------------------------
    const validStarts = station =>
        KEYS.map((_, i) => i).filter(i =>
            TM.Time.canStartShift(station, i, 1));

    const ask = (title, labels, values, onPick) => {
        const choices = labels.concat("Cancel");
        $gameMessage.add(title);
        $gameMessage.setChoices(choices, 0, choices.length - 1);
        $gameMessage.setChoiceCallback(n => onPick(values[n]));
    };

    // Shows the next question. Returns false when the menu is finished.
    const updateShiftMenu = menu => {
        if (menu.cancelled) return false;
        if (menu.length) {
            TM.Time.startShift(menu.station, menu.start, menu.length);
            return false;
        }
        const pick = key => value => {
            if (value === undefined) menu.cancelled = true;
            else menu[key] = value;
        };
        if (!menu.station) {
            const list = STATIONS.filter(s => validStarts(s).length > 0);
            if (list.length === 0) {
                $gameMessage.add("No shift can start now.");
                menu.cancelled = true;
            } else {
                ask("Where will you work?",
                    list.map(TM.Time.stationName), list, pick("station"));
            }
        } else if (menu.start === undefined) {
            const list = validStarts(menu.station);
            ask("Start when?",
                list.map(i => TM.Time.slotName(i)), list, pick("start"));
        } else {
            const list = LENGTHS.filter(n =>
                TM.Time.canStartShift(menu.station, menu.start, n));
            ask("How long?",
                list.map(n => n === 1 ? "1 slot" : n + " slots"),
                list, pick("length"));
        }
        return true;
    };

    const _updateWaitMode = Game_Interpreter.prototype.updateWaitMode;
    Game_Interpreter.prototype.updateWaitMode = function() {
        if (this._waitMode === "tmShiftMenu") {
            if ($gameMessage.isBusy()) return true;
            if (this._tmShiftMenu && updateShiftMenu(this._tmShiftMenu)) {
                return true;
            }
            this._tmShiftMenu = null;
            this._waitMode = "";
            return $gameMessage.isBusy();
        }
        return _updateWaitMode.call(this);
    };

    //-------------------------------------------------------------------------
    // Plugin commands
    //-------------------------------------------------------------------------
    PluginManager.registerCommand(PLUGIN, "openShiftMenu", function() {
        if ($gameMessage.isBusy()) return;
        this._tmShiftMenu = {};
        this.setWaitMode("tmShiftMenu");
    });

    PluginManager.registerCommand(PLUGIN, "finishShift", () => {
        TM.Time.finishShift();
    });

    PluginManager.registerCommand(PLUGIN, "advanceSlot", () => {
        TM.Time.advance();
    });

    PluginManager.registerCommand(PLUGIN, "endDay", () => {
        TM.Time.endDay();
    });

    //-------------------------------------------------------------------------
    // STAND-IN: day and slot box at the top of the side panel (TM_UI later)
    //-------------------------------------------------------------------------
    function Sprite_TmTime() {
        this.initialize(...arguments);
    }

    Sprite_TmTime.prototype = Object.create(Sprite.prototype);
    Sprite_TmTime.prototype.constructor = Sprite_TmTime;

    Sprite_TmTime.prototype.initialize = function(width) {
        Sprite.prototype.initialize.call(this);
        this.bitmap = new Bitmap(width, 120);
        this._lines = "";
        this.refresh();
    };

    Sprite_TmTime.prototype.update = function() {
        Sprite.prototype.update.call(this);
        this.refresh();
    };

    Sprite_TmTime.prototype.lines = function() {
        const shift = TM.Time.shift();
        let status = "";
        if (shift) {
            const first = TM.Time.slotName(shift.start);
            const last = TM.Time.slotName(shift.start + shift.length - 1);
            const range = shift.length > 1 ? first + " to " + last : first;
            status = TM.Time.stationName(shift.station) + ": " + range +
                (shift.joined ? " (with Lily)" : "");
        } else if (TM.Time.isDayOver()) {
            status = "Day over. Time to sleep.";
        }
        return [
            "Day " + TM.Time.day() + " - " + TM.Time.dayName(),
            TM.Time.slotName(),
            status
        ];
    };

    // Redraws only when the text changes
    Sprite_TmTime.prototype.refresh = function() {
        const lines = this.lines();
        const joined = lines.join("\n");
        if (joined === this._lines) return;
        this._lines = joined;
        const bitmap = this.bitmap;
        bitmap.clear();
        if (TM.Theme && TM.Theme.calendar) { // TM_UI: a wall calendar
            TM.Theme.calendar(bitmap, bitmap.width, lines[2]);
            return;
        }
        if (TM.Theme) {
            TM.Theme.card(bitmap, 8, 4, bitmap.width - 16, 112);
            TM.Theme.ink(bitmap);
        }
        bitmap.fontFace = $gameSystem.mainFontFace();
        lines.forEach((line, i) => {
            bitmap.fontSize = i === 2 ? 18 : 24;
            bitmap.drawText(line, 16, 8 + i * 34, bitmap.width - 32, 34);
        });
    };

    const _createTmSidePanel = Scene_Map.prototype.createTmSidePanel;
    if (_createTmSidePanel) {
        Scene_Map.prototype.createTmSidePanel = function() {
            _createTmSidePanel.call(this);
            const width = TM.SplitScreen.panelWidth();
            this._tmSidePanel.addChild(new Sprite_TmTime(width));
        };
    } else {
        console.warn("TM_Time: load TM_SplitScreen above it to see the HUD.");
    }
})();
