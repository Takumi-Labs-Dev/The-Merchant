//=============================================================================
// TM_UI.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.3.2 Theme, sounds, sparkle, main menu, ledger, first tips.
 * @author Takumi Labs
 * @orderAfter TM_Shift
 * @orderAfter TM_SplitScreen
 * @orderAfter TM_Craft
 * @orderAfter TM_Mercs
 * @orderAfter TM_Story
 * @orderAfter TM_Scenes
 *
 * @help TM_UI.js
 *
 * THEME: the side panel, clock, order list and buttons are drawn as wood and
 * parchment. The message and menu windows use img/system/TM_Window.png.
 *
 * SOUNDS: the files are audio/se/TM_*.ogg. Replace any of them with your own
 * file of the same name.
 *
 * IMPORTANT: copy the picture and all the sound files into your project
 * before you turn this on. MZ stops with a loading error on a missing file.
 *
 * An item in TM_Items.json can name its own sound with "sound": "Name"
 * (a file in audio/se, without .ogg).
 *
 * SPARKLE: put <tm:shine> in an event's Note box to make it sparkle.
 * To move the sparkle, add pixels right and down (negative goes left, up):
 *   <tm:shine:0,-24>
 * The sparkle hides while an event is running, and when the event has no
 * active page.
 *
 * MENU: Today, Stock, Earnings, Special orders and Mercenaries come first and
 * open one screen, the ledger. MZ's Item, Skill, Equip, Status and Formation
 * are left out, because you never fight. Skills, Journal and Lily come from
 * their own plugins. Save files show the day and your gold. The menu needs
 * TM_Craft v0.1.5 or later, else MZ's own menu stays.
 *
 * TIPS: a short tip the first time you use the bell, the workbench and so on.
 * They are in data/TM_Tips.json: "command" (plugin:command of an event) or
 * "scene" (the screen it comes before), "title" and "lines". Players turn
 * them off in Options or on any tip. A save remembers which ones it has seen
 * ($gameSystem.tm.tips).
 *
 * Script calls
 *   TM.Tips.reset()          show every tip again in this save
 *   TM.Tips.take(id)         {title, lines} the first time, then null. For
 *                            things without a command or screen (TM_Life)
 *   TM.Sound.play("coin")    click cursor cancel buzzer page coin pour stew
 *                            bread serve door bell order produce cloth
 *                            metal magic
 *   TM.Sound.item("ale")     the sound of handling that item
 *
 *
 * @param theme
 * @text Wood and parchment theme
 * @type boolean
 * @default true
 *
 * @param windowSkin
 * @text Window skin
 * @desc Picture in img/system. Leave empty to keep your own window skin.
 * @type string
 * @default TM_Window
 *
 * @param sounds
 * @text Sounds
 * @type boolean
 * @default true
 *
 * @param volume
 * @text Sound volume
 * @type number
 * @min 0
 * @max 100
 * @default 70
 *
 * @param replaceSystem
 * @text Replace cursor, OK, cancel and buzzer
 * @desc Use the soft TM sounds for menus too.
 * @type boolean
 * @default true
 *
 * @param menu
 * @text Merchant menu
 * @desc Off: MZ's own main menu.
 * @type boolean
 * @default true
 *
 * @param tips
 * @text First-use tips on by default
 * @type boolean
 * @default true
 *
 * @param color
 * @text Sparkle color
 * @type string
 * @default #ffd24a
 *
 * @param size
 * @text Sparkle size (pixels)
 * @type number
 * @min 6
 * @default 18
 *
 * @param spread
 * @text Spread around the event (pixels)
 * @type number
 * @default 18
 */

var TM = TM || {};

(() => {
    "use strict";

    const params = PluginManager.parameters("TM_UI");
    const flag = key => String(params[key] || "true") !== "false";
    const MENU = flag("menu");
    const TIPS_ON = flag("tips");
    const COLOR = String(params.color || "#ffd24a");
    const SIZE = Number(params.size || 18);
    const SPREAD = Number(params.spread || 18);
    const SKIN = params.windowSkin === undefined
        ? "TM_Window" : String(params.windowSkin).trim();
    const VOLUME = params.volume === undefined || params.volume === ""
        ? 70 : Number(params.volume);

    //=========================================================================
    // Theme. Textures are painted once from a fixed seed, then copied.
    //=========================================================================
    const seeded = seed => () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
    };
    const cache = {};

    const PLANK = 48;
    const woodTexture = () => {
        if (cache.wood) return cache.wood;
        const bitmap = cache.wood = new Bitmap(PLANK * 8, 360);
        const random = seeded(11);
        const shades = ["#5c3b22", "#66422a", "#583820", "#613e25"];
        for (let p = 0; p < 8; p++) {
            const x = p * PLANK;
            bitmap.fillRect(x, 0, PLANK, 360,
                shades[Math.floor(random() * shades.length)]);
            for (let i = 0; i < 34; i++) { // grain
                bitmap.fillRect(x + 3 + Math.floor(random() * (PLANK - 8)),
                    Math.floor(random() * 340), 1 + Math.floor(random() * 2),
                    12 + Math.floor(random() * 56),
                    random() < 0.5 ? "rgba(30,15,5,0.22)"
                        : "rgba(255,210,150,0.09)");
            }
            bitmap.fillRect(x, 0, 2, 360, "rgba(20,10,4,0.65)"); // seam
            bitmap.fillRect(x + 2, 0, 1, 360, "rgba(255,220,170,0.14)");
        }
        return bitmap;
    };

    const paperTexture = (name, base, seed) => {
        if (cache[name]) return cache[name];
        const bitmap = cache[name] = new Bitmap(320, 360);
        const random = seeded(seed);
        bitmap.fillRect(0, 0, 320, 360, base);
        for (let i = 0; i < 900; i++) { // fibres and flecks
            bitmap.fillRect(Math.floor(random() * 318),
                Math.floor(random() * 358), 1 + Math.floor(random() * 3), 1,
                random() < 0.6 ? "rgba(120,85,40,0.16)"
                    : "rgba(255,250,230,0.35)");
        }
        return bitmap;
    };

    const tile = (bitmap, source, x, y, w, h) => {
        for (let ty = 0; ty < h; ty += source.height) {
            for (let tx = 0; tx < w; tx += source.width) {
                const cw = Math.min(source.width, w - tx);
                const ch = Math.min(source.height, h - ty);
                bitmap.blt(source, 0, 0, cw, ch, x + tx, y + ty);
            }
        }
    };

    const edge = (bitmap, x, y, w, h, size, color) => {
        bitmap.fillRect(x, y, w, size, color);
        bitmap.fillRect(x, y + h - size, w, size, color);
        bitmap.fillRect(x, y + size, size, h - size * 2, color);
        bitmap.fillRect(x + w - size, y + size, size, h - size * 2, color);
    };

    // Dark-panel colors and their ink versions on parchment
    const INK = {
        "#ffffff": "#3b2a1a", "#ffd24a": "#96461a", "#cfc4ae": "#5c4a36",
        "#c9a86a": "#76511f", "#a89c88": "#7a6850", "#3a332b": "#bda275"
    };

    const theme = {
        color: color => INK[color] || color,

        // Call before drawing text on parchment
        ink(bitmap) {
            bitmap.textColor = INK["#ffffff"];
            bitmap.outlineWidth = 0;
        },

        wood(bitmap, x, y, w, h) {
            tile(bitmap, woodTexture(), x, y, w, h);
        },

        card(bitmap, x, y, w, h) {
            bitmap.fillRect(x + 3, y + 4, w, h - 2, "rgba(20,10,4,0.45)");
            tile(bitmap, paperTexture("paper", "#ead7ab", 7), x, y, w, h - 2);
            edge(bitmap, x, y, w, h - 2, 3, "#7a5530");
            edge(bitmap, x + 3, y + 3, w - 6, h - 8, 1,
                "rgba(255,247,220,0.7)");
            for (const [nx, ny] of [[4, 4], [w - 7, 4], [4, h - 9],
                [w - 7, h - 9]]) { // nails, clear of the text
                bitmap.fillRect(x + nx, y + ny, 3, 3, "#5a3d22");
                bitmap.fillRect(x + nx, y + ny, 2, 2, "#c79a5a");
            }
        },

        // Backdrop for a picture inside a card
        frame(bitmap, x, y, w, h) {
            tile(bitmap, paperTexture("frame", "#cfb583", 23), x, y, w, h);
            edge(bitmap, x, y, w, h, 3, "#6b4a2a");
        },

        button(bitmap, x, y, w, h, label, enabled, hover) {
            const face = !enabled ? "#a89270" : hover ? "#a8713d" : "#8a5a30";
            bitmap.fillRect(x + 1, y + 3, w, h - 1, "rgba(20,10,4,0.4)");
            bitmap.fillRect(x, y, w, h - 2, face);
            bitmap.fillRect(x + 2, y + 2, w - 4, 2,
                "rgba(255,225,170,0.45)");
            bitmap.fillRect(x + 2, y + h - 7, w - 4, 3, "rgba(40,20,8,0.3)");
            edge(bitmap, x, y, w, h - 2, 1, hover ? "#ffe2a0" : "#4a2e16");
            bitmap.fontFace = $gameSystem.mainFontFace();
            bitmap.fontSize = 17;
            bitmap.outlineWidth = enabled ? 3 : 0;
            bitmap.outlineColor = "rgba(45,22,8,0.85)";
            bitmap.textColor = enabled ? "#fff1d2" : "#5e4d38";
            bitmap.drawText(label, x + 2, y - 1, w - 4, h, "center");
            theme.ink(bitmap);
        }
    };

    if (flag("theme")) TM.Theme = theme;

    //-------------------------------------------------------------------------
    // Window skin for messages and menus
    //-------------------------------------------------------------------------
    if (flag("theme") && SKIN) {
        Window_Base.prototype.loadWindowskin = function() {
            this.windowskin = ImageManager.loadSystem(SKIN);
        };
    }

    //=========================================================================
    // Sounds
    //=========================================================================
    const FILES = {
        click: "TM_Click", cursor: "TM_Cursor", cancel: "TM_Cancel",
        buzzer: "TM_Buzzer", page: "TM_Page", order: "TM_Page",
        coin: "TM_Coin", pour: "TM_Pour", stew: "TM_Stew",
        bread: "TM_Bread", serve: "TM_Serve", door: "TM_Door",
        bell: "TM_Bell", produce: "TM_Produce", cloth: "TM_Cloth",
        metal: "TM_Metal", magic: "TM_Magic"
    };
    const BY_ITEM = { ale: "pour", wine: "pour", stew: "stew",
        bread: "bread" };
    const BY_CATEGORY = { food: "produce", dry: "cloth", arms: "metal",
        arcane: "magic", cellar: "pour", kitchen: "stew" };
    const last = {};

    const playFile = (name, volume, vary) => {
        if (!flag("sounds") || !name) return;
        const frame = Graphics.frameCount || 0;
        // The same sound twice at once is only loud
        if (last[name] !== undefined && frame >= last[name] &&
            frame - last[name] < 4) return;
        last[name] = frame;
        AudioManager.playSe({ name, pan: 0,
            volume: Math.round(VOLUME * (volume === undefined ? 1 : volume)),
            pitch: vary ? 95 + Math.floor(Math.random() * 11) : 100 });
    };

    TM.Sound = {
        play(key, volume) {
            const menu = key === "click" || key === "cursor" ||
                key === "cancel" || key === "buzzer";
            playFile(FILES[key], volume, !menu && key !== "bell");
        },
        item(id) {
            const item = TM.Stock && TM.Stock.item(id);
            if (item && item.sound) return playFile(item.sound);
            const key = BY_ITEM[id] || (item && BY_CATEGORY[item.category]);
            return this.play(key || "click");
        }
    };

    if (flag("sounds") && flag("replaceSystem")) {
        SoundManager.playCursor = () => TM.Sound.play("cursor");
        SoundManager.playOk = () => TM.Sound.play("click");
        SoundManager.playCancel = () => TM.Sound.play("cancel");
        SoundManager.playBuzzer = () => TM.Sound.play("buzzer");
        SoundManager.playShop = () => TM.Sound.play("coin");
    }

    // A soft tick when you tap the floor
    const _onMapTouchForSound = Scene_Map.prototype.onMapTouch;
    Scene_Map.prototype.onMapTouch = function() {
        const width = TM.SplitScreen ? TM.SplitScreen.mapWidth()
            : Graphics.width;
        if (TouchInput.x < width && !$gameTemp._tmSwapView) {
            TM.Sound.play("cursor", 0.5);
        }
        _onMapTouchForSound.call(this);
    };

    // Your own sales
    if (TM.Shift && TM.Shift.onTick) {
        TM.Shift.onTick(info => {
            if (info.by !== "player") return;
            if (info.sale) {
                if (info.item) TM.Sound.item(info.item);
                TM.Sound.play("coin");
            } else if (info.result !== "soldout") {
                TM.Sound.play("cancel");
            }
        });
    }

    //=========================================================================
    // Sparkle on interactable events
    //=========================================================================
    const CYCLE = 90; // frames for one twinkle
    // Position (x, y as a part of SPREAD) and delay (part of CYCLE)
    const POINTS = [[-0.9, -0.5, 0], [0.8, -0.9, 0.34], [0.5, 0.6, 0.67]];

    let starBitmap = null;

    // Four-pointed star with a white center
    const star = () => {
        if (starBitmap) return starBitmap;
        starBitmap = new Bitmap(SIZE, SIZE);
        const context = starBitmap.context;
        const c = SIZE / 2;
        const draw = (radius, color) => {
            context.fillStyle = color;
            context.beginPath();
            context.moveTo(c, c - radius);
            context.quadraticCurveTo(c, c, c + radius, c);
            context.quadraticCurveTo(c, c, c, c + radius);
            context.quadraticCurveTo(c, c, c - radius, c);
            context.quadraticCurveTo(c, c, c, c - radius);
            context.fill();
        };
        draw(c, COLOR);
        draw(c * 0.55, "#ffffff");
        starBitmap._baseTexture.update();
        return starBitmap;
    };

    function Sprite_TmShine() {
        this.initialize(...arguments);
    }

    Sprite_TmShine.prototype = Object.create(Sprite.prototype);
    Sprite_TmShine.prototype.constructor = Sprite_TmShine;

    Sprite_TmShine.prototype.initialize = function(event, offsetX, offsetY) {
        Sprite.prototype.initialize.call(this);
        this._event = event;
        this._offsetX = offsetX;
        this._offsetY = offsetY;
        this._frame = Math.floor(Math.random() * CYCLE);
        this.z = 7; // above characters, below balloons
        for (const [x, y] of POINTS) {
            const child = new Sprite(star());
            child.anchor.set(0.5);
            child.x = x * SPREAD;
            child.y = y * SPREAD;
            this.addChild(child);
        }
    };

    Sprite_TmShine.prototype.update = function() {
        Sprite.prototype.update.call(this);
        const event = this._event;
        this.visible = event._pageIndex >= 0 && !event._erased &&
            !$gameMap.isEventRunning();
        this.x = event.screenX() + this._offsetX;
        this.y = event.screenY() - $gameMap.tileHeight() / 2 + this._offsetY;
        this._frame += 1;
        this.children.forEach((child, i) => {
            const t = (this._frame / CYCLE + POINTS[i][2]) % 1;
            const glow = Math.max(0, Math.sin(t * Math.PI * 1.6));
            child.opacity = 255 * glow;
            child.scale.set(0.4 + 0.6 * glow);
            child.rotation = t * 0.8;
        });
    };

    // Other plugins can put the sparkle on anything with an event's
    // _pageIndex, screenX and screenY (TM_Story: Lily)
    TM.Shine = Sprite_TmShine;

    const _createCharacters = Spriteset_Map.prototype.createCharacters;
    Spriteset_Map.prototype.createCharacters = function() {
        _createCharacters.call(this);
        for (const event of $gameMap.events()) {
            const match = /<tm:shine(?::\s*(-?\d+)\s*,\s*(-?\d+))?>/i
                .exec(event.event().note);
            if (match) {
                this._tilemap.addChild(new Sprite_TmShine(event,
                    Number(match[1] || 0), Number(match[2] || 0)));
            }
        }
    };

    //=========================================================================
    // Options and tips: data file, setting
    //=========================================================================
    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmTips", "TM_Tips.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmTips;
    };

    ConfigManager.tmTips = TIPS_ON;

    const _makeData = ConfigManager.makeData;
    ConfigManager.makeData = function() {
        const config = _makeData.call(this);
        config.tmTips = this.tmTips;
        return config;
    };

    const _applyData = ConfigManager.applyData;
    ConfigManager.applyData = function(config) {
        _applyData.call(this, config);
        this.tmTips = this.readFlag(config, "tmTips", TIPS_ON);
    };

    const _addGeneralOptions = Window_Options.prototype.addGeneralOptions;
    Window_Options.prototype.addGeneralOptions = function() {
        _addGeneralOptions.call(this);
        this.addCommand("First-use tips", "tmTips");
    };

    const _maxCommands = Scene_Options.prototype.maxCommands;
    Scene_Options.prototype.maxCommands = function() {
        return _maxCommands.call(this) + 1;
    };

    //=========================================================================
    // First-use tips
    //=========================================================================
    const seenTips = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        return $gameSystem.tm.tips = $gameSystem.tm.tips || {};
    };

    // The tip for a plugin command or a screen, if you have not seen it
    const tipFor = (key, value) => {
        if (!ConfigManager.tmTips || !$gameSystem) return null;
        const tip = window.$dataTmTips.find(t => t[key] === value);
        return tip && !seenTips()[tip.id] ? tip : null;
    };
    const KEEP = "Got it";
    const STOP = "No more tips";

    const readTip = (tip, stop) => {
        seenTips()[tip.id] = true;
        if (!stop) return;
        ConfigManager.tmTips = false;
        ConfigManager.save();
    };

    TM.Tips = {
        reset() { $gameSystem.tm.tips = {}; },
        take(id) {
            const tip = tipFor("id", id);
            if (tip) seenTips()[id] = true;
            return tip;
        }
    };

    // Long lines wrap, four rows to a page
    const wrapText = (text, width) => {
        const rows = [""];
        for (const word of text.split(" ")) {
            const last = rows[rows.length - 1];
            if (last && last.length + 1 + word.length > width) rows.push(word);
            else rows[rows.length - 1] = last ? last + " " + word : word;
        }
        return rows;
    };

    // On the map (the bells): a message first, then the command itself
    const _callCommand = PluginManager.callCommand;
    PluginManager.callCommand = function(self, pluginName, commandName, args) {
        const tip = self instanceof Game_Interpreter &&
            TM.Time && !TM.Time.shift() && !$gameMessage.isBusy() &&
            tipFor("command", pluginName + ":" + commandName);
        if (!tip) {
            _callCommand.apply(this, arguments);
            return;
        }
        tip.lines.forEach((line, n) => {
            if (n > 0) $gameMessage.newPage();
            wrapText((n === 0 ? tip.title + ": " : "") + line, 66)
                .forEach(row => $gameMessage.add(row));
        });
        $gameMessage.setChoices([KEEP, STOP], 0, 0);
        $gameMessage.setChoiceCallback(n => readTip(tip, n === 1));
        self._tmTip = { plugin: pluginName, command: commandName, args };
        self.setWaitMode("tmTip");
    };

    const _updateWaitMode = Game_Interpreter.prototype.updateWaitMode;
    Game_Interpreter.prototype.updateWaitMode = function() {
        if (this._waitMode !== "tmTip") return _updateWaitMode.call(this);
        if ($gameMessage.isBusy()) return true;
        const next = this._tmTip;
        this._tmTip = null;
        this._waitMode = "";
        if (next) {
            _callCommand.call(PluginManager, this, next.plugin, next.command,
                next.args);
        }
        return this._waitMode !== ""; // the command may wait for something
    };

    // Before a screen: the tip is a page of its own
    class Scene_TmTip extends Scene_MenuBase {
        initialize() {
            super.initialize();
            this._next = $gameTemp._tmTipNext;
            this._args = null;
        }

        prepare(...args) {
            this._args = args; // meant for the screen that follows
        }

        needsCancelButton() {
            return false;
        }

        create() {
            super.create();
            const { Rows, Page } = TM.Craft.Parts;
            const { tip } = this._next;
            const width = Math.min(760, Graphics.boxWidth);
            const x = Math.floor((Graphics.boxWidth - width) / 2);
            const line = this.calcWindowHeight(1, false);
            const page = this.calcWindowHeight(9, false);
            const y = Math.floor((Graphics.boxHeight - line - page -
                this.calcWindowHeight(2, true)) / 2);
            const title = new Window_Help(new Rectangle(x, y, width, line));
            title.setText(tip.title);
            const text = new Page(new Rectangle(x, y + line, width, page));
            text.setLines(tip.lines.flatMap(
                (l, n) => n > 0 ? ["", l] : [l]));
            const rows = this._rows = new Rows(new Rectangle(
                x, y + line + page, width, this.calcWindowHeight(2, true)));
            rows.setRows([{ left: KEEP }, { left: STOP }]);
            rows.setHandler("ok", () => this.close(rows.index() === 1));
            rows.setHandler("cancel", () => this.close(false));
            for (const w of [title, text, rows]) this.addWindow(w);
            rows.select(0);
            rows.activate();
        }

        close(stop) {
            readTip(this._next.tip, stop);
            SceneManager.goto(this._next.scene);
            if (this._args) SceneManager.prepareNextScene(...this._args);
        }
    }

    const _push = SceneManager.push;
    SceneManager.push = function(sceneClass) {
        const tip = TM.Craft && TM.Craft.Parts && sceneClass &&
            tipFor("scene", sceneClass.name);
        if (tip) $gameTemp._tmTipNext = { tip, scene: sceneClass };
        _push.call(this, tip ? Scene_TmTip : sceneClass);
    };

    //=========================================================================
    // What the menu knows. Each tab: rows(), and lines(row) for the page.
    //=========================================================================
    const gold = n => n + TextManager.currencyUnit;
    const many = (n, word) => n + " " + word + (n === 1 ? "" : "s");
    const signed = n => (n > 0 ? "+" : "") + n;
    const heading = text => ({ left: text, enabled: false, heading: true });
    const SLOTS = [0, 1, 2, 3, 4, 5];

    const crewLine = () => {
        if (!TM.Mercs || !TM.Mercs.crewOut || !TM.Mercs.crewOut()) return "";
        const n = TM.Mercs.away();
        return n > 0 ? "A crew is on the way home: " + many(n, "slot") + "."
            : "A crew is at the door.";
    };

    const letters = () => TM.Craft && TM.Craft.orders &&
        TM.Craft.isOpen("orders") ? TM.Craft.orders() : [];

    const todayLines = () => {
        const shift = TM.Time.shift();
        const lines = ["Day " + TM.Time.day() + ", " + TM.Time.dayName() +
            ", " + TM.Time.slotName()];
        if (shift) {
            lines.push("Working in the " + shift.station + " until the end " +
                "of " + TM.Time.slotName(shift.start + shift.length - 1) + ".");
        } else if (TM.Time.isDayOver()) {
            lines.push("The day is over. Time to sleep.");
        } else if (TM.Time.canRestock()) {
            lines.push("The supplier is here now.");
        }
        if (TM.Skills) {
            lines.push("Your stamina: " + TM.Skills.stamina() +
                (TM.Skills.tired() ? " (tired)" : ""));
        }
        if (TM.Lily && TM.Lily.view) {
            const view = TM.Lily.view();
            lines.push("Lily: stamina " + Math.round(view.stamina) + " of " +
                Math.round(view.maxStamina) + ", mood " +
                Math.round(view.mood));
        }
        const quest = TM.Story && TM.Story.panelLine ? TM.Story.panelLine()
            : "";
        if (quest) lines.push("", "Now: " + quest);
        const list = letters();
        if (list.length > 0) {
            const ready = list.filter(o => o.ready).length;
            lines.push(many(list.length, "special order") + " open" +
                (ready ? ", " + ready + " ready to send" : "") + ".");
        }
        lines.push(crewLine());
        return lines.filter((l, i) => l || i < lines.length - 1);
    };

    const slotLines = slot => {
        const percent = x => Math.round(x * 100) + "%";
        const lines = [TM.Time.slotName(slot)];
        for (const station of ["shop", "tavern"]) {
            const name = TM.Time.stationName(station);
            lines.push(!TM.Time.isOpen(station, slot) ? name + ": closed."
                : name + ": customers spend " + percent(
                    TM.Time.budgetMultiplier(station, slot)) + ", tips " +
                    percent(TM.Time.tipMultiplier(station, slot)) + ".");
        }
        if (slot === 0) lines.push("Time to plan and restock.");
        return lines;
    };

    const stockRows = () => {
        const { Stock, Craft } = TM;
        const rows = [];
        for (const station of ["shop", "tavern"]) {
            rows.push(heading(TM.Time.stationName(station)));
            for (const item of Stock.shelf(station)) {
                const n = Stock.count(item.id);
                if (!Stock.unlocked(item.id) && n === 0) continue;
                if (!item.cost && n === 0) continue; // crafted, none left
                rows.push({ left: item.name, icon: item.icon, right: "x" + n,
                    enabled: n > 0, item });
            }
        }
        const list = (window.$dataTmCraft || { materials: [] }).materials
            .filter(m => Craft.count(m.id) > 0);
        if (list.length > 0) rows.push(heading("Materials"));
        return rows.concat(list.map(material => ({ left: material.name,
            icon: material.icon, right: "x" + Craft.count(material.id),
            material })));
    };

    const stockLines = row => {
        if (row && row.material) {
            const m = row.material;
            return [m.name, "You have " + TM.Craft.count(m.id) + " of " +
                window.$dataTmCraft.storageMax + ".",
                "Worth " + gold(m.value) + " on the goods display."];
        }
        if (row && row.item) {
            const item = row.item;
            const n = TM.Stock.count(item.id);
            return [item.name, "In stock: " + n + " of " +
                TM.Stock.maxStock() + ".", "Sells for " +
                gold(TM.Stock.price(item.id)) + "."].concat(item.cost
                ? ["The supplier asks " + gold(item.cost) + "."] : [],
            n > 0 ? [] : ["Sold out."]);
        }
        const out = ["shop", "tavern"].flatMap(s => TM.Stock.items(s))
            .filter(i => TM.Stock.unlocked(i.id) && !TM.Stock.has(i.id))
            .map(i => i.name);
        return ["Stock and materials", out.length > 0
            ? "Sold out: " + out.join(", ") + "."
            : "Everything is in stock."];
    };

    const net = e => e.sales + e.tips - e.spent;

    const book = () => {
        TM.Stock.earningsLines(); // brings the books up to today
        return $gameSystem.tm.stock.ledger;
    };

    const earningsRows = () => {
        const { today, yesterday } = book();
        const row = (left, e) => ({ left, right: gold(net(e)), e });
        const rows = [heading("Today"), row("Shop", today.shop),
            row("Tavern", today.tavern)];
        if (yesterday) {
            rows.push(heading("Yesterday"), row("Shop", yesterday.shop),
                row("Tavern", yesterday.tavern));
        }
        return rows;
    };

    const earningsLines = row => {
        const { today, yesterday } = book();
        if (row && row.e) {
            return [row.left, "Sales " + gold(row.e.sales),
                "Tips " + gold(row.e.tips), "Stock bought " +
                gold(-row.e.spent), "Left over " + gold(net(row.e))];
        }
        return ["Earnings", "Today " + gold(net(today.shop) +
            net(today.tavern)), yesterday ? "Yesterday " + gold(
            net(yesterday.shop) + net(yesterday.tavern)) : "",
            "Tavern reputation " + TM.Stock.reputation("tavern")]
            .filter(Boolean);
    };

    const orderLines = row => {
        if (!TM.Craft.isOpen("orders")) {
            return ["Special orders", "Nobody writes to you yet."];
        }
        if (row && row.order) {
            const o = row.order;
            return [o.name, o.quality + " quality or better.",
                "Pays " + gold(o.pay) + ".", o.daysLeft > 0
                    ? "Open for " + many(o.daysLeft, "more day") + "."
                    : "Closes at the end of today.",
                o.ready ? "You have one ready."
                    : "You have none ready.",
                "Send it at the open book in the shop."];
        }
        const n = letters().length;
        return ["Special orders", n > 0 ? many(n, "letter") + " open."
            : "No letters today."];
    };

    const crewLines = row => {
        if (!TM.Mercs.isOpen("board")) {
            return ["Mercenaries", "The notice board is still empty."];
        }
        if (row && row.dungeon) {
            const d = row.dungeon;
            return [d.name, d.about, "Deepest floor cleared: " +
                TM.Mercs.deepest(d.id) + " of " + d.floors.length + "."];
        }
        if (row && row.person) {
            const p = window.$dataTmMercs.mercenaries.find(
                m => m.id === row.person.id);
            return [p.name + ", " + p.role, p.about,
                row.person.away ? "On a trip."
                    : row.person.resting ? "Resting after a wound."
                        : "Ready to be hired at the notice board.",
                "Skills: " + TM.Mercs.skillsOf(p.id).map(s => s.name)
                    .join(", ") + "."];
        }
        return ["Mercenaries", crewLine() || "Nobody is on a trip.",
            many(TM.Mercs.list().length, "name") + " on the board."];
    };

    const rankName = id => (window.$dataTmMercs.ranks.find(
        r => r.id === id) || { name: "" }).name;

    const TABS = {
        today: { name: "Today", lines: row => row
            ? slotLines(row.slot) : todayLines(),
        rows: () => SLOTS.map(slot => ({ slot, left: TM.Time.slotName(slot),
            enabled: slot >= TM.Time.slot(),
            right: slot === TM.Time.slot() ? "Now" : "" })) },
        stock: { name: "Stock", lines: stockLines, rows: stockRows },
        earnings: { name: "Earnings", lines: earningsLines,
            rows: earningsRows },
        orders: { name: "Special orders", tab: "Orders", lines: orderLines,
            rows: () => letters().map(order => ({ left: order.name,
                icon: order.icon, right: order.ready ? "Ready" : "", order })) },
        crew: { name: "Mercenaries", tab: "Crew", lines: crewLines,
            rows: () => !TM.Mercs.isOpen("board") ? []
                : TM.Mercs.list().map(person => ({ left: person.name,
                    right: person.away ? "Away" : person.resting ? "Resting"
                        : rankName(person.rank), person })).concat(
                    window.$dataTmMercs.dungeons.filter(
                        d => TM.Mercs.dungeonOpen(d.id)).map(dungeon => ({
                        left: dungeon.name, dungeon, right: "Floor " +
                            TM.Mercs.deepest(dungeon.id) }))) }
    };
    // Tabs of plugins that are not there are left out
    const tabIds = () => Object.keys(TABS).filter(id =>
        id === "orders" ? TM.Craft && TM.Craft.orders
            : id === "crew" ? TM.Mercs && TM.Mercs.list && TM.Mercs.crewOut
                : TM.Time && TM.Stock);
    const menuReady = () => MENU && !!(TM.Craft && TM.Craft.Parts &&
        TM.Craft.isOpen);

    //=========================================================================
    // The ledger: Today, Stock, Earnings, Orders and Crew on one screen
    //=========================================================================
    class Window_TmLedgerTabs extends Window_HorzCommand {
        makeCommandList() {
            for (const id of tabIds()) {
                this.addCommand(TABS[id].tab || TABS[id].name, id);
            }
        }

        maxCols() {
            return Math.max(1, tabIds().length);
        }

        select(index) {
            super.select(index);
            if (this._onMove) this._onMove(this.currentSymbol());
        }
    }

    const scrollable = Rows => class extends Rows {
        // A key goes past the headings
        isHeading(index) {
            return !!(this._rows[index] || {}).heading;
        }

        cursorDown(wrap) {
            super.cursorDown(wrap);
            if (this.isHeading(this.index())) super.cursorDown(wrap);
        }

        cursorUp(wrap) {
            super.cursorUp(wrap);
            if (this.isHeading(this.index())) {
                if (this.index() === 0) this.select(this.maxItems() - 1);
                else super.cursorUp(wrap);
            }
        }

        playOkSound() {}
    };

    class Scene_TmLedger extends Scene_MenuBase {
        prepare(tab) {
            this._tab = tab;
        }

        create() {
            super.create();
            const { Rows, Page } = TM.Craft.Parts;
            const width = Math.min(940, Graphics.boxWidth);
            const x = Math.floor((Graphics.boxWidth - width) / 2);
            const y = this.mainAreaTop();
            const top = this.calcWindowHeight(1, true);
            const height = this.mainAreaHeight() - top;
            const left = 430;
            this._tab = tabIds().includes(this._tab) ? this._tab : "today";
            this._tabs = new Window_TmLedgerTabs(
                new Rectangle(x, y, width, top));
            this._list = new (scrollable(Rows))(
                new Rectangle(x, y + top, left, height));
            this._page = new Page(new Rectangle(
                x + left, y + top, width - left, height));
            for (const w of [this._tabs, this._list, this._page]) {
                this.addWindow(w);
            }
            this._tabs.selectSymbol(this._tab);
            this._tabs._onMove = tab => {
                if (!tab || tab === this._tab) return;
                this._tab = tab;
                this.showTab();
            };
            this._tabs.setHandler("ok", () => this.enterList());
            this._tabs.setHandler("cancel", () => this.popScene());
            this._list._onMove = () => this.showPage();
            this._list.setHandler("ok", () => this._list.activate());
            this._list.setHandler("cancel", () => this.leaveList());
            this.showTab();
            this._tabs.activate();
        }

        showTab() {
            this._list.deselect();
            this._list.setRows(TABS[this._tab].rows());
            this._list.deselect();
            this._list.scrollTo(0, 0);
            this.showPage();
        }

        showPage() {
            const row = this._list.index() >= 0 ? this._list.picked() : null;
            this._page.setLines(TABS[this._tab].lines(
                row && !row.heading ? row : null));
        }

        enterList(index) {
            const rows = this._list._rows;
            const first = rows.findIndex(r => !r.heading);
            if (first < 0) {
                this._tabs.activate();
                return;
            }
            this._tabs.deactivate();
            this._list.select(index >= 0 ? index : first);
            this._list.activate();
        }

        leaveList() {
            this._list.deselect();
            this._list.deactivate();
            this.showPage();
            this._tabs.activate();
        }

        // A click goes to the part you click on
        update() {
            if (TouchInput.isTriggered() && !SceneManager.isSceneChanging()) {
                if (this._tabs.active && this._list.isTouchedInsideFrame()) {
                    this.enterList(this._list.hitIndex());
                } else if (this._list.active &&
                    this._tabs.isTouchedInsideFrame()) {
                    this.leaveList();
                }
            }
            super.update();
        }
    }
    TM.Ledger = { Scene: Scene_TmLedger, lines: id => TABS[id].lines(null) };

    //=========================================================================
    // The main menu
    //=========================================================================
    const _addMain = Window_MenuCommand.prototype.addMainCommands;
    Window_MenuCommand.prototype.addMainCommands = function() {
        if (!menuReady()) {
            _addMain.call(this);
            return;
        }
        for (const id of tabIds()) this.addCommand(TABS[id].name, "tm:" + id);
    };

    // The merchant's party never fights, so there is nothing to arrange
    const _addFormation = Window_MenuCommand.prototype.addFormationCommand;
    Window_MenuCommand.prototype.addFormationCommand = function() {
        if (!menuReady()) _addFormation.call(this);
    };

    const _createCommand = Scene_Menu.prototype.createCommandWindow;
    Scene_Menu.prototype.createCommandWindow = function() {
        _createCommand.call(this);
        if (!menuReady()) return;
        for (const id of tabIds()) {
            this._commandWindow.setHandler("tm:" + id, () => {
                SceneManager.push(Scene_TmLedger);
                SceneManager.prepareNextScene(id);
            });
        }
    };

    // In place of the party: the page of the entry under the cursor
    const _createStatus = Scene_Menu.prototype.createStatusWindow;
    Scene_Menu.prototype.createStatusWindow = function() {
        if (!menuReady()) {
            _createStatus.call(this);
            return;
        }
        const commands = this._commandWindow;
        class Window_TmMenuPage extends TM.Craft.Parts.Page {
            refresh() {
                const symbol = String(commands.currentSymbol());
                const id = symbol.startsWith("tm:") ? symbol.slice(3)
                    : "today";
                this.setLines(TABS[id].lines(null));
            }

            update() {
                super.update();
                if (this._symbol === commands.currentSymbol()) return;
                this._symbol = commands.currentSymbol();
                this.refresh();
            }
        }
        this._statusWindow = new Window_TmMenuPage(this.statusWindowRect());
        this.addWindow(this._statusWindow);
    };

    // The strip where the side panel is on the map
    const _createMenuBase = Scene_MenuBase.prototype.create;
    Scene_MenuBase.prototype.create = function() {
        _createMenuBase.call(this);
        if (!TM.SplitScreen || !TM.Theme) return;
        const width = TM.SplitScreen.panelWidth();
        const sprite = new Sprite(new Bitmap(width, Graphics.height));
        TM.Theme.wood(sprite.bitmap, 0, 0, width, Graphics.height);
        sprite.x = TM.SplitScreen.mapWidth();
        this.addChild(sprite);
        // The day, as on the map
        if (!$gameSystem || !$gameSystem.tm || !$gameSystem.tm.time) return;
        const b = sprite.bitmap;
        TM.Theme.card(b, 8, 4, width - 16, 112);
        TM.Theme.ink(b);
        b.fontFace = $gameSystem.mainFontFace();
        b.fontSize = 24;
        b.drawText("Day " + TM.Time.day() + " - " + TM.Time.dayName(),
            16, 8, width - 32, 34);
        b.drawText(TM.Time.slotName(), 16, 42, width - 32, 34);
        b.fontSize = 18;
        if (TM.Skills) {
            b.drawText("Stamina " + TM.Skills.stamina(), 16, 42, width - 32,
                34, "right");
        }
    };

    //=========================================================================
    // Save files show the day instead of the party
    //=========================================================================
    const _makeInfo = DataManager.makeSavefileInfo;
    DataManager.makeSavefileInfo = function() {
        const info = _makeInfo.call(this);
        if (TM.Time) {
            info.tmDay = "Day " + TM.Time.day() + ", " + TM.Time.slotName();
            info.tmGold = gold($gameParty.gold());
        }
        return info;
    };

    const _drawParty = Window_SavefileList.prototype.drawPartyCharacters;
    Window_SavefileList.prototype.drawPartyCharacters = function(info, x, y) {
        if (!info.tmDay) {
            _drawParty.call(this, info, x, y);
            return;
        }
        const top = y - this.lineHeight() - 20;
        this.drawText(info.tmDay, x, top, 320);
        this.drawText(info.tmGold, x + 330, top, 150);
    };
})();
