//=============================================================================
// TM_UI.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.2.1 Wood and parchment theme, sounds, event sparkle.
 * @author Takumi Labs
 * @orderAfter TM_Shift
 * @orderAfter TM_SplitScreen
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
 * Script calls
 *   TM.Sound.play("coin")    click cursor cancel buzzer page coin pour stew
 *                            bread serve door bell order produce cloth
 *                            metal magic
 *   TM.Sound.item("ale")     the sound of handling that item
 *
 * No saved data.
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
            for (const [nx, ny] of [[7, 7], [w - 11, 7], [7, h - 13],
                [w - 11, h - 13]]) { // nails
                bitmap.fillRect(x + nx, y + ny, 4, 4, "#5a3d22");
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
})();
