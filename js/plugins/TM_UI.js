//=============================================================================
// TM_UI.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.4 The look of the shop, sounds, main menu, ledger, tips.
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
 * THEME: the side panel is the shop wall with Lily behind the counter and a
 * wall calendar. Talk is written on the black cloth of her dress. The menus
 * are books, letters, notices and pattern paper on the work table.
 * It needs img/tm_ui/ (Wall, Counter, Table, Things) and fonts/TM_Book.woff2
 * and fonts/TM_Heading.woff2. If one is missing the game still runs, with
 * MZ's letters or plain colors. The letters are Alegreya, free to use and to
 * share (fonts/TM_Fonts_License.txt).
 *
 * Each screen's paper, cover color, title and things on the table are in the
 * list LOOKS in this file, by scene name. A new screen without an entry gets
 * a plain sheet. Other plugins draw with TM.Theme: card, note, label, button,
 * meter, heading, thing (a picture of Things.png by name), frame, wood.
 *
 * SOUNDS: the files are audio/se/TM_*.ogg. Replace any of them with your own
 * file of the same name.
 *
 * IMPORTANT: copy all the sound files into your project before you turn this
 * on. MZ stops with a loading error on a missing sound.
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
 * @text Look of the shop
 * @type boolean
 * @default true
 *
 * @param currency
 * @text Currency sign
 * @desc Shown after amounts of gold. Leave empty for the one in the Database.
 * @type string
 * @default G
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
    const CURRENCY = String(params.currency === undefined ? "G"
        : params.currency).trim();
    const VOLUME = params.volume === undefined || params.volume === ""
        ? 70 : Number(params.volume);

    const seeded = seed => () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
    };

    //=========================================================================
    // Theme: the shop itself. The side panel is the shop wall with Lily behind
    // the counter, talk is written on the black cloth of her dress with its
    // white ruffle and brass buttons, and the menus are books, letters and
    // notices on the work table. Painted parts come from img/tm_ui, the rest
    // is drawn here with the same dark line and flat shadow as the pictures.
    //=========================================================================
    const PICTURES = {};
    const picture = name => PICTURES[name] = PICTURES[name] ||
        Bitmap.load("img/tm_ui/" + name + ".png");
    const loaded = name => picture(name).isReady() &&
        !picture(name).isError();

    const BOOK = "tm-book";
    const HEADING = "tm-heading";
    const C = {
        line: "#2b2024", paper: "#f1e6cb", shade: "#dfcfa9", deep: "#c9b488",
        ink: "#35262a", soft: "#66534c", wax: "#96303a", green: "#355a49",
        moss: "#5f7f6c", cloth: "#29252e", fold: "#1f1b24", lit: "#3a3542",
        white: "#f7f3f2", lilac: "#cfc7db", brass: "#c4974a",
        gold: "#ecca7e", wood: "#5d4335", cream: "#f8eed8"
    };
    // Covers of the books on the table
    const COVERS = { green: ["#3f6150", "#2e483c"], wine: ["#7c2f3a", "#5b2029"],
        blue: ["#41597a", "#2f425c"], brown: ["#7a573c", "#593d29"] };

    // Things.png: 7 pictures in a row, 128 pixels each
    const THINGS = ["quill", "coins", "keys", "tools", "scissors", "thread",
        "letter", "candle", "rope", "tea", "flowers", "crates", "calendar",
        "scales", "swords", "book", "diary", "mirror", "toolbox",
        "hourglass", "door", "bell", "bag", "tag", "lantern", "watch",
        "parcel", "trophy"];
    const thing = (context, name, x, y, size) => {
        const n = THINGS.indexOf(name);
        if (n < 0 || !loaded("Things")) return;
        context.imageSmoothingQuality = "high";
        context.drawImage(picture("Things").canvas, n % 7 * 128,
            Math.floor(n / 7) * 128, 128, 128, x, y, size, size);
    };

    //-------------------------------------------------------------------------
    // Drawing by hand: lines that are never quite straight
    //-------------------------------------------------------------------------
    // A closed outline around x, y, w, h. The same place gives the same line.
    const outline = (c, x, y, w, h, round = 3, loose = 1.1) => {
        const random = seeded(Math.floor(x * 7 + y * 13 + w * 3 + h) % 9973 + 1);
        const off = () => (random() - 0.5) * 2 * loose;
        const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
        const cut = Math.min(round, w / 2, h / 2);
        c.beginPath();
        corners.forEach(([ax, ay], i) => {
            const [bx, by] = corners[(i + 1) % 4];
            const long = Math.hypot(bx - ax, by - ay) || 1;
            const ux = (bx - ax) / long;
            const uy = (by - ay) / long;
            const start = [ax + ux * cut, ay + uy * cut];
            if (i === 0) c.moveTo(...start);
            else c.quadraticCurveTo(ax, ay, ...start);
            const steps = Math.max(1, Math.round(long / 90));
            for (let s = 1; s <= steps; s++) {
                const at = cut + (long - cut * 2) * s / steps;
                const mid = at - (long - cut * 2) / steps / 2;
                const wave = off();
                c.quadraticCurveTo(ax + ux * mid - uy * wave,
                    ay + uy * mid + ux * wave, ax + ux * at, ay + uy * at);
            }
        });
        c.quadraticCurveTo(x, y, x + cut, y);
        c.closePath();
    };

    const ink = (c, width = 2, color = C.line) => {
        c.lineWidth = width;
        c.strokeStyle = color;
        c.lineJoin = "round";
        c.stroke();
    };

    const inside = (c, draw) => {
        c.save();
        c.clip();
        draw();
        c.restore();
    };

    // One pen stroke, thin at both ends
    const stroke = (c, x, y, w, color, thick = 1.6) => {
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + w * 0.4, y - thick, x + w, y);
        c.quadraticCurveTo(x + w * 0.5, y + thick, x, y);
        c.fillStyle = color;
        c.fill();
    };

    // Fibres and a few spots, so that paper is not a flat color
    const fibres = (c, x, y, w, h, seed = 7) => {
        const random = seeded(seed + Math.round(w));
        const count = Math.min(420, w * h / 420);
        for (let i = 0; i < count; i++) {
            c.fillStyle = random() < 0.55 ? "rgba(128, 92, 52, 0.10)"
                : "rgba(255, 252, 240, 0.28)";
            c.fillRect(x + random() * w, y + random() * h,
                2 + random() * 7, 1);
        }
    };

    const paper = (c, x, y, w, h, o = {}) => {
        if (!o.flat) {
            c.save();
            c.translate(3, 5);
            outline(c, x, y, w, h, o.round);
            c.fillStyle = "rgba(24, 14, 14, 0.38)";
            c.fill();
            c.restore();
        }
        outline(c, x, y, w, h, o.round);
        c.fillStyle = o.color || C.paper;
        c.fill();
        inside(c, () => {
            fibres(c, x, y, w, h, o.seed);
            c.fillStyle = "rgba(150, 112, 62, 0.20)"; // flat shadow
            c.beginPath();
            c.moveTo(x + w, y);
            c.quadraticCurveTo(x + w - 9, y + h * 0.5, x + w - 5, y + h - 7);
            c.quadraticCurveTo(x + w * 0.5, y + h - 9, x, y + h - 4);
            c.lineTo(x, y + h + 2);
            c.lineTo(x + w + 2, y + h + 2);
            c.lineTo(x + w + 2, y);
            c.fill();
            if (o.paint) o.paint();
        });
        outline(c, x, y, w, h, o.round);
        ink(c, o.line || 2);
    };

    const pin = (c, x, y, color = C.wax) => {
        c.beginPath();
        c.ellipse(x + 3, y + 5, 7, 4, 0.5, 0, 7);
        c.fillStyle = "rgba(24, 14, 14, 0.4)";
        c.fill();
        c.beginPath();
        c.arc(x, y, 6.5, 0, 7);
        c.fillStyle = color;
        c.fill();
        ink(c, 1.8);
        c.beginPath();
        c.arc(x - 2, y - 2, 2, 0, 7);
        c.fillStyle = "rgba(255, 255, 255, 0.65)";
        c.fill();
    };

    const brass = (c, x, y, r = 7) => {
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.fillStyle = C.brass;
        c.fill();
        ink(c, 1.8);
        c.beginPath();
        c.arc(x, y, r * 0.55, 0, 7);
        ink(c, 1.1, "#7d5a28");
        c.beginPath();
        c.arc(x - r * 0.3, y - r * 0.35, r * 0.24, 0, 7);
        c.fillStyle = "#fbe9b8";
        c.fill();
    };

    // The white ruffle of her headband and cuffs, along the top of a cloth
    const ruffle = (c, x, y, w) => {
        const random = seeded(Math.round(w) + 5);
        const count = Math.round(w / 25);
        const step = w / count;
        for (let i = 0; i < count; i++) {
            const a = x + i * step;
            const top = y - 11 - random() * 4;
            const lean = (random() - 0.5) * 6;
            c.beginPath();
            c.moveTo(a - 1, y + 7);
            c.bezierCurveTo(a - 6, y - 2, a + 1 + lean, top, a + step / 2, top);
            c.bezierCurveTo(a + step - 1 + lean, top, a + step + 6, y - 2,
                a + step + 1, y + 7);
            c.closePath();
            c.fillStyle = C.white;
            c.fill();
            c.save();
            c.clip();
            c.beginPath(); // the fold
            c.moveTo(a + step * 0.62, y + 8);
            c.quadraticCurveTo(a + step * 0.55, y - 4, a + step * 0.86, top);
            c.lineTo(a + step + 6, y + 8);
            c.fillStyle = C.lilac;
            c.fill();
            c.restore();
            c.beginPath();
            c.moveTo(a - 1, y + 7);
            c.bezierCurveTo(a - 6, y - 2, a + 1 + lean, top, a + step / 2, top);
            c.bezierCurveTo(a + step - 1 + lean, top, a + step + 6, y - 2,
                a + step + 1, y + 7);
            ink(c, 1.7);
        }
        c.beginPath();
        c.rect(x, y + 4, w, 5);
        c.fillStyle = C.white;
        c.fill();
        ink(c, 1.4);
    };

    const cloth = (c, x, y, w, h, o = {}) => {
        outline(c, x, y, w, h, 5);
        c.fillStyle = C.cloth;
        c.fill();
        inside(c, () => { // folds, as on the sleeves
            const fold = (from, width, lean, color) => {
                c.beginPath();
                c.moveTo(x + from, y);
                c.quadraticCurveTo(x + from + lean, y + h * 0.6,
                    x + from + lean * 0.4, y + h);
                c.lineTo(x + from + width + lean * 1.5, y + h);
                c.quadraticCurveTo(x + from + width * 0.7 + lean, y + h * 0.5,
                    x + from + 3, y);
                c.fillStyle = color;
                c.fill();
            };
            for (let at = 30, i = 0; at < w; at += 150 + i % 3 * 45, i++) {
                fold(at, 20 + i % 2 * 12, i % 2 ? -9 : 9,
                    i % 2 ? C.fold : "#2f2a35");
            }
        });
        outline(c, x, y, w, h, 5);
        ink(c, 2.4, "#120e14");
        c.save(); // the seam
        c.setLineDash([7, 5]);
        outline(c, x + 7, y + 7, w - 14, h - 14, 4, 0.5);
        ink(c, 1.2, "rgba(214, 200, 190, 0.38)");
        c.restore();
        if (o.ruffle) ruffle(c, x + 2, y, w - 4);
        if (o.buttons) {
            for (let i = 0; i < 3; i++) {
                brass(c, x + w - 24, y + 36 + i * (h - 64) / 2);
            }
        }
    };

    const plank = (c, x, y, w, h) => {
        c.save();
        c.translate(2, 4);
        outline(c, x, y, w, h, 4);
        c.fillStyle = "rgba(24, 14, 14, 0.4)";
        c.fill();
        c.restore();
        outline(c, x, y, w, h, 4);
        c.fillStyle = C.wood;
        c.fill();
        inside(c, () => {
            if (loaded("Table")) {
                const source = picture("Table").canvas;
                c.drawImage(source, 20, 262, Math.min(w, 900),
                    Math.min(h, 200), x, y, w, h);
            }
            c.fillStyle = "rgba(255, 226, 186, 0.22)";
            c.fillRect(x, y, w, 4);
            c.fillStyle = "rgba(24, 12, 12, 0.32)";
            c.fillRect(x, y + h - 5, w, 5);
        });
        outline(c, x, y, w, h, 4);
        ink(c, 2.2);
    };

    //-------------------------------------------------------------------------
    // What the other plugins draw with
    //-------------------------------------------------------------------------
    const done = bitmap => bitmap._baseTexture.update();

    // Dark-panel colors and their ink versions on parchment
    const INK = {
        "#ffffff": C.ink, "#ffd24a": C.wax, "#cfc4ae": C.soft,
        "#c9a86a": C.green, "#a89c88": "#7c6a5c", "#3a332b": "#cdb98f"
    };

    // Light through the shop window, by time of day
    const LIGHT = ["#f1e4e0", "#ffffff", "#fffdf2", "#ffecd2", "#a9acc9",
        "#8488ad"];
    const tint = (c, x, y, w, h) => {
        const slot = TM.Time && $gameSystem && $gameSystem.tm &&
            $gameSystem.tm.time ? TM.Time.slot() : 1;
        c.save();
        c.globalCompositeOperation = "multiply";
        c.fillStyle = LIGHT[slot] || "#ffffff";
        c.fillRect(x, y, w, h);
        c.restore();
    };

    let bare = false;
    const theme = {
        colors: C,
        headingFace: HEADING,
        color: color => INK[color] || color,

        // Call before drawing text on parchment
        ink(bitmap) {
            bitmap.textColor = C.ink;
            bitmap.outlineWidth = 0;
        },

        // The back of a screen: the shop wall for the side panel, else the
        // table
        wood(bitmap, x, y, w, h) {
            const c = bitmap.context;
            const wall = w <= 330 && h > 400;
            const name = wall ? "Wall" : "Table";
            c.fillStyle = wall ? "#87968c" : C.wood;
            c.fillRect(x, y, w, h);
            if (h < 60) plank(c, x + 2, y + 1, w - 6, h - 5);
            else if (loaded(name)) {
                c.drawImage(picture(name).canvas, x, y, w, h);
                if (wall) tint(c, x, y, w, h);
            }
            if (wall) { // the beam between the room and the panel
                c.fillStyle = "#3a2a27";
                c.fillRect(x, y, 5, h);
                c.fillStyle = "#6d5143";
                c.fillRect(x + 1, y, 2, h);
            }
            done(bitmap);
        },

        card(bitmap, x, y, w, h) {
            paper(bitmap.context, x + 2, y + 2, w - 5, h - 8);
            done(bitmap);
        },

        // A small note, held by a pin
        note(bitmap, x, y, w, h) {
            paper(bitmap.context, x + 2, y + 3, w - 5, h - 8,
                { color: "#f8f1df", seed: 31 });
            pin(bitmap.context, x + 14, y + 11);
            done(bitmap);
        },

        // The wall behind a picture inside a page
        frame(bitmap, x, y, w, h) {
            if (bare) return;
            const c = bitmap.context;
            outline(c, x + 1, y + 1, w - 2, h - 2, 3);
            c.fillStyle = "#87968c";
            c.fill();
            inside(c, () => {
                if (!loaded("Wall")) return;
                const wall = picture("Wall");
                const high = Math.min(660, 320 * h / w);
                c.drawImage(wall.canvas, 0, 660 - high, 320,
                    high, x, y, w, h);
                tint(c, x, y, w, h);
            });
            outline(c, x + 1, y + 1, w - 2, h - 2, 3);
            ink(c, 2.4);
            done(bitmap);
        },

        // Lily, from the head down, in front of the wall. top is the y of
        // the space above her.
        standing(bitmap, top, width, state) {
            if (!TM.SplitScreen) return;
            bare = true; // no frame around her here
            TM.SplitScreen.drawLily(bitmap, Math.round(width / 2) - 206, top,
                412, 541, state);
            bare = false;
        },

        // The counter, from y down
        counter(bitmap, y, width) {
            const c = bitmap.context;
            const h = bitmap.height - y;
            c.fillStyle = "#8a6a54";
            c.fillRect(0, y, width, h);
            if (loaded("Counter")) {
                c.drawImage(picture("Counter").canvas, 0, y, width,
                    Math.max(210, h));
            }
            tint(c, 0, y, width, h);
            done(bitmap);
        },

        button(bitmap, x, y, w, h, label, enabled, hover, tone) {
            const c = bitmap.context;
            const face = !enabled ? "#a79a86"
                : tone === "wax" ? hover ? "#b4434a" : C.wax : hover ? "#4c7a64" : C.green;
            c.save();
            c.translate(1, 3);
            outline(c, x + 1, y + 1, w - 2, h - 4, 7);
            c.fillStyle = "rgba(24, 14, 14, 0.45)";
            c.fill();
            c.restore();
            outline(c, x + 1, y + 1, w - 2, h - 4, 7);
            c.fillStyle = face;
            c.fill();
            inside(c, () => {
                c.fillStyle = "rgba(16, 24, 20, 0.24)";
                c.fillRect(x, y + h - 10, w, 10);
                c.fillStyle = "rgba(240, 250, 235, 0.22)";
                c.fillRect(x + 7, y + 4, w - 20, 2);
            });
            outline(c, x + 1, y + 1, w - 2, h - 4, 7);
            ink(c, 2, enabled ? C.line : "#75685a");
            done(bitmap);
            bitmap.fontFace = $gameSystem.mainFontFace();
            bitmap.fontSize = 18;
            bitmap.outlineWidth = 0;
            bitmap.textColor = enabled ? C.cream : "#5c5044";
            bitmap.drawText(label, x + 4, y - 2, w - 8, h, "center");
            theme.ink(bitmap);
        },

        meter(bitmap, x, y, w, h, rate, color) {
            const c = bitmap.context;
            outline(c, x, y, w, h, h / 2, 0.4);
            c.fillStyle = C.deep;
            c.fill();
            inside(c, () => {
                const full = w * Math.max(0, Math.min(1, rate));
                c.fillStyle = color;
                c.fillRect(x, y, full, h);
                c.fillStyle = "rgba(255, 255, 255, 0.35)";
                c.fillRect(x, y + 1, full, h * 0.35);
            });
            outline(c, x, y, w, h, h / 2, 0.4);
            ink(c, 1.7);
            done(bitmap);
        },

        label(bitmap, x, y, w, h, color) {
            paper(bitmap.context, x, y, w, h,
                { color: color || "#f8f1df", line: 1.8 });
            done(bitmap);
        },

        // Text in the heading letters
        heading(bitmap, text, x, y, w, size, color, align) {
            bitmap.fontFace = HEADING + ", " + $gameSystem.mainFontFace();
            bitmap.fontSize = size;
            bitmap.outlineWidth = 0;
            bitmap.textColor = color || C.ink;
            bitmap.drawText(text, x, y, w, size + 10, align);
            theme.ink(bitmap);
        },

        thing(bitmap, name, x, y, size) {
            thing(bitmap.context, name, x, y, size);
            done(bitmap);
        },

        // The calendar at the top of the panel: day, weekday, time of day,
        // stamina. status is the line at the bottom.
        calendar(bitmap, width, status) {
            const c = bitmap.context;
            paper(c, 82, 9, width - 92, 104, { seed: 12 });
            // The page with the day
            paper(c, 10, 7, 80, 104, { color: "#fbf6e9", seed: 3 });
            outline(c, 10, 7, 80, 27, 3);
            c.fillStyle = C.wax;
            c.fill();
            ink(c, 2);
            for (const x of [28, 72]) { // rings
                c.beginPath();
                c.ellipse(x, 7, 3.5, 7, 0, 0, 7);
                ink(c, 2.6, "#4d4a50");
            }
            // Where the day stands
            const slot = TM.Time.slot();
            const x0 = 106;
            const gap = (width - 40 - x0) / 5;
            const at = i => [x0 + i * gap, 62 - Math.sin(i / 5 * Math.PI) * 9];
            c.beginPath();
            c.moveTo(...at(0));
            for (let i = 1; i < 6; i++) c.lineTo(...at(i));
            ink(c, 1.6, C.deep);
            for (let i = 0; i < 6; i++) {
                const [x, y] = at(i);
                c.beginPath();
                c.arc(x, y, i === slot ? 9 : 4, 0, 7);
                c.fillStyle = i > slot ? C.paper : i < slot ? C.soft
                    : i > 3 ? "#6f7fb0" : "#f0b545";
                c.fill();
                ink(c, 1.6);
                if (i !== slot) continue;
                if (i > 3) { // the moon
                    c.beginPath();
                    c.arc(x + 3.5, y - 2, 6, 0, 7);
                    c.fillStyle = "#f3ecd0";
                    c.fill();
                } else {
                    c.beginPath();
                    c.arc(x - 2.5, y - 2.5, 2.6, 0, 7);
                    c.fillStyle = "#fff2c4";
                    c.fill();
                }
            }
            done(bitmap);
            theme.heading(bitmap, "Day", 10, 2, 80, 19, C.cream, "center");
            theme.heading(bitmap, String(TM.Time.day()), 10, 43, 80, 50,
                C.ink, "center");
            theme.heading(bitmap, TM.Time.dayName(), 100, 10, 130, 23);
            theme.ink(bitmap);
            bitmap.fontFace = $gameSystem.mainFontFace();
            bitmap.fontSize = 19;
            bitmap.textColor = C.wax;
            bitmap.drawText(TM.Time.slotName(), 200, 12, width - 220, 28,
                "right");
            theme.ink(bitmap);
            bitmap.fontSize = 17;
            const text = status || "";
            if (text) {
                bitmap.drawText(text, 100, 82, width - 120, 26);
            } else if (TM.Skills) {
                bitmap.drawText("Stamina", 100, 82, 60, 26);
            }
        },

        // Your stamina, beside the weekday's line on the calendar
        stamina(bitmap, width, hasStatus) {
            if (!TM.Skills) return;
            const now = TM.Skills.stamina();
            const max = TM.Skills.maxStamina("player") || 100;
            const x = hasStatus ? 100 : 164;
            theme.meter(bitmap, x, hasStatus ? 76 : 89,
                width - 58 - x, hasStatus ? 8 : 12, now / max,
                TM.Skills.tired() ? C.wax : "#7fa65a");
            bitmap.fontFace = $gameSystem.mainFontFace();
            bitmap.fontSize = 17;
            theme.ink(bitmap);
            bitmap.drawText(String(now), width - 54, hasStatus ? 66 : 82,
                34, 26, "right");
        }
    };

    if (flag("theme")) TM.Theme = theme;

    //-------------------------------------------------------------------------
    // Pictures and letters, loaded before the title screen. A missing file
    // never stops the game: MZ's own letters or a plain color are used.
    //-------------------------------------------------------------------------
    const THEME = flag("theme");
    let fontsLeft = 0;

    if (THEME) {
        const _createBoot = Scene_Boot.prototype.create;
        Scene_Boot.prototype.create = function() {
            _createBoot.call(this);
            ["Wall", "Counter", "Table", "Things"].forEach(picture);
            for (const [family, file] of [[BOOK, "TM_Book"],
                [HEADING, "TM_Heading"]]) {
                fontsLeft += 1;
                const font = new FontFace(family,
                    "url(fonts/" + file + ".woff2)");
                document.fonts.add(font);
                const end = () => { fontsLeft -= 1; };
                font.load().then(end, end);
            }
        };

        const _isBootReady = Scene_Boot.prototype.isReady;
        Scene_Boot.prototype.isReady = function() {
            return _isBootReady.call(this) && fontsLeft === 0 &&
                Object.values(PICTURES).every(
                    b => b.isReady() || b.isError());
        };

        const _mainFontFace = Game_System.prototype.mainFontFace;
        Game_System.prototype.mainFontFace = function() {
            return BOOK + ", " + _mainFontFace.call(this);
        };

        // These letters are smaller than MZ's at the same size
        const _fontText = Bitmap.prototype._makeFontNameText;
        Bitmap.prototype._makeFontNameText = function() {
            if (!String(this.fontFace).startsWith(BOOK)) {
                return _fontText.call(this);
            }
            const size = this.fontSize;
            this.fontSize = Math.round(size * 1.12);
            const text = _fontText.call(this);
            this.fontSize = size;
            return text;
        };

        // A canvas ignores the width 0 and would draw a line of 1 instead
        const _textOutline = Bitmap.prototype._drawTextOutline;
        Bitmap.prototype._drawTextOutline = function() {
            if (this.outlineWidth > 0) _textOutline.apply(this, arguments);
        };

        if (CURRENCY) {
            Object.defineProperty(TextManager, "currencyUnit",
                { get: () => CURRENCY, configurable: true });
        }
    }

    //-------------------------------------------------------------------------
    // Which look a window gets
    //-------------------------------------------------------------------------
    // Screens: the kind of page, the cover, the name at the top (screens
    // without a title window), and the things that lie on the table
    const LOOKS = {
        Scene_Menu: { kind: "book", cover: "green", name: "The shop book",
            things: [["quill", 726, 628, 96], ["keys", 840, 640, 80]] },
        Scene_TmLedger: { kind: "book", cover: "green", name: "Ledger",
            things: [["coins", 36, 630, 88], ["scales", 440, 622, 96],
                ["bag", 836, 628, 94]] },
        Scene_TmBench: { kind: "kraft", things: [["tools", 40, 626, 92],
            ["thread", 446, 630, 84], ["scissors", 826, 626, 92]] },
        Scene_TmOrders: { kind: "letter", things: [["letter", 50, 630, 88],
            ["quill", 830, 624, 96]] },
        Scene_TmBoard: { kind: "notice", things: [["rope", 48, 624, 94],
            ["lantern", 452, 622, 96], ["swords", 828, 626, 90]] },
        Scene_TmTrip: { kind: "notice", sketch: "lantern", things: [["lantern", 52, 622, 96],
            ["rope", 830, 624, 94]] },
        Scene_TmJournal: { kind: "book", cover: "wine", name: "Journal",
            sketch: "letter",
            things: [["diary", 48, 630, 86], ["candle", 822, 616, 104]] },
        Scene_TmLily: { kind: "book", cover: "blue", name: "Lily",
            sketch: "flowers",
            things: [["tea", 46, 624, 96], ["flowers", 826, 618, 102]] },
        Scene_TmTraits: { kind: "letter", things: [] },
        Scene_TmRestock: { kind: "slip", things: [["crates", 40, 616, 104],
            ["parcel", 818, 620, 98]] },
        Scene_Save: { kind: "letter", things: [] },
        Scene_Load: { kind: "letter", things: [] },
        Scene_Options: { kind: "slip", name: "Options",
            things: [["hourglass", 60, 600, 100], ["bell", 800, 606, 100]] },
        Scene_GameEnd: { kind: "slip", name: "Game End",
            things: [["door", 424, 130, 112], ["candle", 60, 596, 104]] }
    };
    const PLAIN = { kind: "slip", things: [] };
    const lookOf = scene => LOOKS[scene.constructor.name] || PLAIN;

    // "cloth" for talk, "name", "sign" for titles, "tabs", or a page
    const roleOf = w => {
        const scene = SceneManager._scene;
        if (w instanceof Window_NameBox) return "name";
        if (!(scene instanceof Scene_MenuBase)) return "cloth";
        if (w instanceof Window_Help) return "sign";
        if (w instanceof Window_HorzCommand) return "tabs";
        if (w instanceof Window_Gold) return "tag";
        return "page";
    };
    const isPaper = w => ["name", "tabs", "tag", "page"]
        .includes(w._tmRole);

    // Sides on which another page lies against this one
    const neighbors = w => {
        const side = { left: false, right: false, top: false, bottom: false };
        if (!w.parent) return side;
        for (const o of w.parent.children) {
            if (o === w || o._tmRole !== "page" || !o.visible) continue;
            const over = (a, al, b, bl) => a < b + bl - 4 && b < a + al - 4;
            if (over(w.y, w.height, o.y, o.height)) {
                if (Math.abs(o.x + o.width - w.x) < 3) side.left = true;
                if (Math.abs(w.x + w.width - o.x) < 3) side.right = true;
            }
            if (over(w.x, w.width, o.x, o.width)) {
                if (Math.abs(o.y + o.height - w.y) < 3) side.top = true;
                if (Math.abs(w.y + w.height - o.y) < 3) side.bottom = true;
            }
        }
        return side;
    };

    const PAD = 18; // room around a window for covers, pins and ruffles

    const drawBook = (c, w, h, side, cover) => {
        const [face, dark] = COVERS[cover] || COVERS.green;
        const l = side.left ? 0 : 9;
        const r = side.right ? 0 : 9;
        const t = side.top ? 0 : 9;
        const b = side.bottom ? 0 : 10;
        // The cover, then the edges of the pages under this one
        const box = (dx, dy, more) => outline(c, -l - (side.left ? 30 : 0) + dx,
            -t - (side.top ? 30 : 0) + dy,
            w + l + r + (side.left ? 30 : 0) + (side.right ? 30 : 0) + more,
            h + t + b + (side.top ? 30 : 0) + (side.bottom ? 30 : 0), 8);
        c.save();
        c.beginPath(); // stay on this side of the fold
        c.rect(side.left ? 0 : -PAD, side.top ? 0 : -PAD,
            w + (side.left ? 0 : PAD) + (side.right ? 0 : PAD),
            h + (side.top ? 0 : PAD) + (side.bottom ? 0 : PAD));
        c.clip();
        box(3, 6, 0);
        c.fillStyle = "rgba(20, 12, 12, 0.42)";
        c.fill();
        box(0, 0, 0);
        c.fillStyle = face;
        c.fill();
        ink(c, 2.4);
        c.fillStyle = dark;
        if (!side.bottom) c.fillRect(-l + 3, h + 5, w + l + r - 6, 3);
        const edges = side.bottom ? 0 : 5;
        const out = side.left ? 5 : side.right ? -5 : 0;
        for (let i = 2; i > 0; i--) {
            c.beginPath();
            c.rect(Math.min(0, out * i / 2), 0, w + Math.abs(out * i / 2),
                h + edges * i / 2 + (side.bottom ? 30 : 0));
            c.fillStyle = i === 2 ? C.deep : C.shade;
            c.fill();
            ink(c, 1.1);
        }
        c.fillStyle = C.paper;
        c.fillRect(0, 0, w, h);
        fibres(c, 0, 0, w, h);
        c.beginPath();
        if (!side.top) { c.moveTo(0, 0); c.lineTo(w, 0); }
        if (!side.left) { c.moveTo(0, 0); c.lineTo(0, h); }
        if (!side.right) { c.moveTo(w, 0); c.lineTo(w, h); }
        if (!side.bottom) { c.moveTo(0, h); c.lineTo(w, h); }
        ink(c, 1.7);
        // The page bends into the fold
        const bend = (from, to) => {
            for (let i = 0; i < 34; i++) {
                c.fillStyle = "rgba(112, 78, 44, " +
                    (0.42 * Math.pow(1 - i / 34, 2)).toFixed(3) + ")";
                c.fillRect(to > 0 ? from + i : from - i - 1, 0, 1, h);
            }
        };
        if (side.left) bend(0, 1);
        if (side.right) bend(w, -1);
        if (side.top) stroke(c, 24, 1, w - 48, "rgba(90, 62, 44, 0.75)", 1.4);
        c.restore();
        if (!side.left && !side.bottom && side.right) { // the ribbon
            c.beginPath();
            c.moveTo(w - 58, h - 6);
            c.lineTo(w - 42, h - 6);
            c.lineTo(w - 40, h + 17);
            c.lineTo(w - 49, h + 11);
            c.lineTo(w - 58, h + 17);
            c.closePath();
            c.fillStyle = cover === "wine" ? "#c79a4c" : C.wax;
            c.fill();
            ink(c, 1.8);
        }
    };

    const drawPage = (c, w, h, side, look) => {
        if (look.kind === "book") {
            drawBook(c, w, h, side, look.cover);
            return;
        }
        // Loose sheets: a little apart where they meet
        const l = side.left ? 5 : 2;
        const t = side.top ? 5 : 2;
        const x = l;
        const y = t;
        const ww = w - l - (side.right ? 5 : 2);
        const hh = h - t - (side.bottom ? 5 : 4);
        if (look.kind === "kraft") {
            paper(c, x, y, ww, hh, { color: "#dcbf8f", seed: 41, paint() {
                c.save(); // chalk lines of a pattern
                c.setLineDash([9, 7]);
                c.strokeStyle = "rgba(255, 250, 235, 0.55)";
                c.lineWidth = 1.4;
                c.strokeRect(x + 7, y + 7, ww - 14, hh - 14);
                c.restore();
            } });
        } else if (look.kind === "notice") {
            paper(c, x, y, ww, hh, { color: side.top ? "#ead9b4"
                : side.right ? "#f3e8cc" : "#f6eedb", round: 2, seed: w });
            pin(c, x + ww / 2, y + 5, side.top ? C.brass
                : side.right ? C.wax : "#3f6f8f");
        } else if (look.kind === "letter") {
            paper(c, x, y, ww, hh, { color: "#f8f1df", seed: 19 });
        } else {
            paper(c, x, y, ww, hh, { color: "#f4ead0", seed: 23, paint() {
                c.fillStyle = "rgba(150, 48, 58, 0.30)"; // a bill's margin
                c.fillRect(x + 9, y, 1.5, hh);
            } });
        }
    };

    const drawSkin = w => {
        const role = w._tmRole = roleOf(w);
        const width = Math.round(w.width);
        const height = Math.round(w.height);
        let sprite = w._tmSkin;
        if (!sprite) {
            sprite = w._tmSkin = new Sprite();
            w._container.addChildAt(sprite, 0);
        }
        w._backSprite.visible = false;
        sprite.visible = width > 0 && height > 0 && w.frameVisible;
        if (!sprite.visible) return;
        const side = role === "page" ? neighbors(w) : {};
        const look = lookOf(SceneManager._scene);
        const key = [role, width, height, look.kind, look.cover,
            JSON.stringify(side)].join();
        if (key === w._tmSkinKey) return;
        w._tmSkinKey = key;
        if (sprite.bitmap) sprite.bitmap.destroy();
        const b = sprite.bitmap = new Bitmap(width + PAD * 2,
            height + PAD * 2);
        sprite.move(-PAD, -PAD);
        const c = b.context;
        c.save();
        c.translate(PAD, PAD);
        if (role === "page") {
            drawPage(c, width, height, side, look);
        } else if (role === "sign") {
            plank(c, 3, 4, width - 6, height - 12);
            brass(c, width - 16, height / 2 - 2, 4);
        } else if (role === "name") {
            paper(c, 2, 8, width - 4, height - 12,
                { color: C.white, round: 6 });
        } else if (role === "tag") {
            paper(c, 2, 4, width - 6, height - 12, { color: "#f8f1df" });
        } else if (role === "cloth") {
            const talk = w instanceof Window_Message;
            cloth(c, 2, 2, width - 4, height - 4,
                { ruffle: talk, buttons: talk });
        }
        c.restore();
        b._baseTexture.update();
    };

    if (THEME) {
        const _refreshAll = Window.prototype._refreshAllParts;
        Window.prototype._refreshAllParts = function() {
            _refreshAll.call(this);
            if (this._container) drawSkin(this);
        };

        const _updateFrame = Window.prototype._updateFrame;
        Window.prototype._updateFrame = function() {
            _updateFrame.call(this);
            this._frameSprite.visible = false;
            if (this._tmSkin) this._tmSkin.visible = this.frameVisible;
        };

        const _destroy = Window.prototype.destroy;
        Window.prototype.destroy = function(options) {
            if (this._tmSkin && this._tmSkin.bitmap) {
                this._tmSkin.bitmap.destroy();
            }
            _destroy.call(this, options);
        };

        // The picked row: a pen stroke on paper, a light patch on cloth
        Window.prototype._refreshCursor = function() {
            const { width, height } = this._cursorRect;
            const sprite = this._cursorSprite;
            for (const child of sprite.children) {
                if (child !== this._tmCursor) child.visible = false;
            }
            if (!this._tmCursor) {
                sprite.addChild(this._tmCursor = new Sprite());
            }
            const w = Math.round(width);
            const h = Math.round(height);
            const role = this._tmRole || roleOf(this);
            const key = [w, h, role].join();
            if (key === this._tmCursorKey) return;
            this._tmCursorKey = key;
            if (this._tmCursor.bitmap) this._tmCursor.bitmap.destroy();
            this._tmCursor.bitmap = null;
            if (w <= 0 || h <= 0) return;
            const b = this._tmCursor.bitmap = new Bitmap(w, h);
            const c = b.context;
            if (role === "tabs") {
                stroke(c, w * 0.2, h - 8, w * 0.6, C.wax, 2.6);
            } else {
                outline(c, 2, 3, w - 4, h - 6, 6, 2);
                c.fillStyle = role === "cloth" ? "rgba(236, 202, 126, 0.20)"
                    : "rgba(233, 178, 74, 0.42)";
                c.fill();
                if (h > 60) ink(c, 1.8, C.wax);
                else stroke(c, 8, h - 5, w - 16, role === "cloth" ? C.gold
                    : C.wax, 1.8);
            }
            b._baseTexture.update();
        };

        // Small arrows when a list goes on
        const _refreshArrows = Window.prototype._refreshArrows;
        const arrows = {};
        const arrow = down => {
            if (arrows[down]) return arrows[down];
            const b = arrows[down] = new Bitmap(28, 16);
            const c = b.context;
            c.beginPath();
            c.moveTo(3, down ? 3 : 13);
            c.lineTo(25, down ? 3 : 13);
            c.lineTo(14, down ? 14 : 2);
            c.closePath();
            c.fillStyle = C.wax;
            c.fill();
            ink(c, 1.8);
            b._baseTexture.update();
            return b;
        };
        Window.prototype._refreshArrows = function() {
            _refreshArrows.call(this);
            for (const [sprite, down] of [[this._downArrowSprite, true],
                [this._upArrowSprite, false]]) {
                sprite.bitmap = arrow(down);
                sprite.setFrame(0, 0, 28, 16);
            }
        };

        Window.prototype._makeCursorAlpha = function() {
            const base = this.contentsOpacity / 255;
            return this.active ? base * (0.86 + 0.14 *
                Math.cos(this._animationCount / 14)) : base * 0.6;
        };

        //---------------------------------------------------- letters
        const light = color => {
            const n = parseInt(String(color).slice(1, 7), 16);
            return ((n >> 16 & 255) * 3 + (n >> 8 & 255) * 6 + (n & 255)) /
                2550;
        };
        // Colors from the window skin are made for a dark back
        const onPaper = color => {
            if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
            if (color === ColorManager.normalColor()) return C.ink;
            if (color === ColorManager.systemColor()) return C.green;
            const bright = light(color);
            if (bright < 0.42) return color;
            const n = parseInt(color.slice(1), 16);
            const k = 0.38 / bright;
            return "rgb(" + [16, 8, 0].map(
                s => Math.round((n >> s & 255) * k)).join() + ")";
        };

        const _changeTextColor = Window_Base.prototype.changeTextColor;
        Window_Base.prototype.changeTextColor = function(color) {
            const cream = color === ColorManager.normalColor();
            _changeTextColor.call(this, isPaper(this) ? onPaper(color)
                : cream ? C.cream : color);
        };

        const _resetFont = Window_Base.prototype.resetFontSettings;
        Window_Base.prototype.resetFontSettings = function() {
            this._tmRole = this._tmRole || roleOf(this);
            _resetFont.call(this);
            this.contents.outlineWidth =
                this instanceof Window_BattleStatus ? 3 : 0;
        };

        // Rows: a thin ruled line, tabs: a tab of paper
        const _backRect = Window_Selectable.prototype.drawBackgroundRect;
        Window_Selectable.prototype.drawBackgroundRect = function(rect) {
            const c = this.contentsBack.context;
            const { x, y, width: w, height: h } = rect;
            if (this._tmRole === "tabs") {
                outline(c, x + 2, y + 3, w - 4, h + 30, 9);
                c.fillStyle = "#e6d5ac";
                c.fill();
                ink(c, 2);
            } else if (this instanceof Window_BattleStatus) {
                outline(c, x + 1, y + 1, w - 2, h - 2, 6);
                c.fillStyle = "rgba(33, 28, 38, 0.82)";
                c.fill();
                ink(c, 2.2, "#120e14");
            } else if (this._tmRole !== "page") {
                return;
            } else if (h > 60) {
                outline(c, x + 2, y + 2, w - 4, h - 4, 5);
                c.fillStyle = "rgba(255, 253, 244, 0.5)";
                c.fill();
                ink(c, 1.4, "rgba(90, 62, 44, 0.55)");
            } else {
                stroke(c, x + 6, y + h, w - 12, "rgba(120, 88, 56, 0.45)",
                    0.8);
            }
            this.contentsBack._baseTexture.update();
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
            this._page._tmSketch = CHAPTERS["tm:" + this._tab];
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
                this._tmSketch = CHAPTERS["tm:" + id];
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

    //=========================================================================
    // Menu screens: the table with its things, the title, and beside it the
    // wall with the calendar and Lily behind the counter
    //=========================================================================
    if (THEME) {
        const _createBackground = Scene_MenuBase.prototype.createBackground;
        Scene_MenuBase.prototype.createBackground = function() {
            _createBackground.call(this);
            const look = lookOf(this);
            const width = TM.SplitScreen ? TM.SplitScreen.mapWidth()
                : Graphics.width;
            const sprite = new Sprite(new Bitmap(width, Graphics.height));
            const b = sprite.bitmap;
            TM.Theme.wood(b, 0, 0, width, Graphics.height);
            tint(b.context, 0, 0, width, Graphics.height);
            for (const [name, x, y, size] of look.things) {
                const c = b.context;
                c.save();
                c.filter = "brightness(0) opacity(0.32)"; // flat shadow
                thing(c, name, x + 5, y + 7, size);
                c.restore();
                thing(c, name, x, y, size);
            }
            if (look.name) {
                plank(b.context, 14, 5, 236, 40);
                brass(b.context, 27, 24, 4);
                brass(b.context, 237, 24, 4);
                TM.Theme.heading(b, look.name, 34, 4, 196, 28, C.cream,
                    "center");
            }
            b._baseTexture.update();
            this.addChild(sprite);
        };

        // Pages know their neighbors once all windows are there
        const _updateMenu = Scene_MenuBase.prototype.update;
        Scene_MenuBase.prototype.update = function() {
            _updateMenu.call(this);
            if (!this._windowLayer) return;
            const list = this._windowLayer.children.filter(w => w._tmRole);
            const stamp = list.map(w => [w.x, w.y, w.width, w.height,
                w.visible].join()).join(";");
            if (stamp === this._tmStamp) return;
            this._tmStamp = stamp;
            list.forEach(drawSkin);
        };
    }

    // A pale pen drawing in the corner of a page, if the text leaves room
    // under it. bottom: where the text ends.
    const sketch = (window, bottom) => {
        const name = window._tmSketch || lookOf(SceneManager._scene).sketch;
        const size = Math.min(190, window.innerHeight - bottom - 16);
        const c = window.contentsBack.context;
        window.contentsBack.clear();
        if (!name || size < 110) return;
        c.save();
        c.globalAlpha = 0.24;
        c.filter = "grayscale(1) sepia(0.6) contrast(1.15)";
        c.globalCompositeOperation = "multiply";
        thing(c, name, window.innerWidth - size - 14,
            window.innerHeight - size - 8, size);
        c.restore();
        window.contentsBack._baseTexture.update();
    };

    // The first line of a page is its heading
    const drawHeading = (window, text, y, height, bigger) => {
        const b = window.contents;
        const face = b.fontFace;
        const size = b.fontSize;
        b.fontFace = HEADING + ", " + face;
        b.fontSize = size + bigger;
        b.textColor = C.green;
        b.drawText(text, 0, y - 2, window.innerWidth, height);
        const long = Math.min(window.innerWidth, b.measureTextWidth(text));
        stroke(b.context, 0, y + height - 3, long + 14, C.wax, 1.3);
        b.fontFace = face;
        b.fontSize = size;
        window.resetTextColor();
    };

    if (THEME && TM.Craft && TM.Craft.Parts) {
        const { Page, Rows } = TM.Craft.Parts;
        const _drawRow = Page.prototype.drawTmRow;
        Page.prototype.drawTmRow = function(row, y, height) {
            this._tmBottom = y + height;
            // A first line that wraps is a sentence, not a heading
            if (y > 0 || this._tmRole !== "page" ||
                row !== this._text.split("\n")[0]) {
                _drawRow.call(this, row, y, height);
            } else {
                drawHeading(this, row, 0, height, 1);
            }
        };

        const _setLines = Page.prototype.setLines;
        Page.prototype.setLines = function(lines) {
            _setLines.call(this, lines);
            if (this._tmRole === "page") sketch(this, this._tmBottom || 0);
        };

        // Headings inside a list
        const _drawListRow = Rows.prototype.drawItem;
        Rows.prototype.drawItem = function(index) {
            const row = this._rows[index];
            if (!row.heading) {
                _drawListRow.call(this, index);
                return;
            }
            const rect = this.itemLineRect(index);
            const b = this.contents;
            const face = b.fontFace;
            b.fontFace = HEADING + ", " + face;
            b.textColor = C.green;
            this.drawText(row.left, rect.x, rect.y, rect.width);
            b.fontFace = face;
            this.resetTextColor();
        };
    }

    // Pages that draw line by line with drawText (journal, Lily's page)
    if (THEME) {
        const headed = (Base, name, firstOf) => {
            if (!Base) return;
            const _set = Base.prototype[name];
            Base.prototype[name] = function(...args) {
                const drawn = this._tmDrawn = { head: firstOf(args[0]), y: -1 };
                _set.apply(this, args);
                this._tmDrawn = null;
                if (drawn.y >= 0) sketch(this, drawn.y + this.lineHeight());
            };
            const _text = Base.prototype.drawText;
            Base.prototype.drawText = function(text, x, y, ...rest) {
                const drawn = this._tmDrawn;
                if (drawn && text) drawn.y = Math.max(drawn.y, y);
                if (!drawn || y > 0 || !text || text !== drawn.head) {
                    _text.call(this, text, x, y, ...rest);
                } else {
                    drawHeading(this, text, y, this.lineHeight(), 2);
                }
            };
        };
        headed(TM.Story && TM.Story.Parts && TM.Story.Parts.Page, "showPage",
            page => page && page.lines[0]);
        headed(TM.Traits && TM.Traits.Windows && TM.Traits.Windows.Text,
            "setLines", lines => lines[0]);
    }

    // Lily behind the counter, beside the menus
    class Sprite_TmSide extends Sprite {
        constructor() {
            super(new Bitmap(TM.SplitScreen.panelWidth(), Graphics.height));
            this.x = TM.SplitScreen.mapWidth();
            this._stamp = null;
            this.update();
        }

        update() {
            super.update();
            const shown = !!TM.CG && !!TM.Lily && !!TM.Time;
            const state = "idle";
            const stamp = shown ? TM.CG.stamp("lily", state) + TM.Time.slot() +
                "," + (TM.Skills ? TM.Skills.stamina() : "") : "-";
            if (stamp === this._stamp) return;
            this._stamp = stamp;
            const b = this.bitmap;
            const width = b.width;
            b.clear();
            TM.Theme.wood(b, 0, 0, width, b.height);
            if (shown) {
                theme.standing(b, 104, width, state);
                theme.counter(b, b.height - 112, width);
                TM.Theme.calendar(b, width, "");
                TM.Theme.stamina(b, width, false);
            }
        }
    }

    const _createMenuBase = Scene_MenuBase.prototype.create;
    Scene_MenuBase.prototype.create = function() {
        _createMenuBase.call(this);
        if (!TM.SplitScreen || !TM.Theme || !$gameSystem ||
            !$gameSystem.tm || !$gameSystem.tm.time) return;
        this._tmSide = new Sprite_TmSide();
        this.addChild(this._tmSide);
    };

    //=========================================================================
    // Buttons on the screen: back, arrows, menu
    //=========================================================================
    if (THEME) {
        // Kind, first cell, cells, and the sign on it (points of a line)
        const SIGNS = [
            [0, 2, [[62, 28, 36, 28], [36, 28, 45, 19], [36, 28, 45, 37],
                [62, 28, 62, 15]]],
            [2, 1, [[28, 14, 18, 24], [18, 24, 28, 34]]],
            [3, 1, [[20, 14, 30, 24], [30, 24, 20, 34]]],
            [4, 1, [[14, 20, 24, 30], [24, 30, 34, 20]]],
            [5, 1, [[14, 28, 24, 18], [24, 18, 34, 28]]],
            [6, 1, [[14, 14, 24, 24], [24, 24, 34, 14], [14, 24, 24, 34],
                [24, 34, 34, 24]]],
            [7, 1, [[14, 24, 24, 14], [24, 14, 34, 24], [14, 34, 24, 24],
                [24, 24, 34, 34]]],
            [8, 2, [[34, 24, 44, 34], [44, 34, 62, 14]]],
            [10, 1, [[14, 16, 34, 16], [14, 24, 34, 24], [14, 32, 34, 32]]]
        ];
        let sheet = null;
        const buttonSheet = () => {
            if (sheet) return sheet;
            sheet = new Bitmap(48 * 11, 96);
            const c = sheet.context;
            for (const row of [0, 1]) {
                for (const [cell, wide, lines] of SIGNS) {
                    const x = cell * 48;
                    const y = row * 48;
                    outline(c, x + 3, y + 5, wide * 48 - 7, 39, 8);
                    c.fillStyle = row ? "#4c7a64" : C.green;
                    c.fill();
                    inside(c, () => {
                        c.fillStyle = "rgba(16, 24, 20, 0.26)";
                        c.fillRect(x, y + 37, wide * 48, 10);
                    });
                    outline(c, x + 3, y + 5, wide * 48 - 7, 39, 8);
                    ink(c, 2.2);
                    c.lineCap = "round";
                    c.beginPath();
                    for (const [ax, ay, bx, by] of lines) {
                        c.moveTo(x + ax, y + ay);
                        c.lineTo(x + bx, y + by);
                    }
                    ink(c, 3.6, C.cream);
                }
            }
            sheet._baseTexture.update();
            return sheet;
        };
        Sprite_Button.prototype.loadButtonImage = function() {
            this.bitmap = buttonSheet();
        };
        Sprite_Button.prototype.updateOpacity = function() {
            this.opacity = 255;
        };
    }

    //=========================================================================
    // The main menu as a spread of the shop book: the day on the left page,
    // the chapters on the right one
    //=========================================================================
    const CHAPTERS = { "tm:today": "calendar", "tm:stock": "crates",
        "tm:earnings": "coins", "tm:orders": "letter", "tm:crew": "swords",
        tmSkills: "trophy", tmJournal: "diary", tmLily: "mirror",
        options: "hourglass", save: "quill", gameEnd: "door" };

    if (THEME) {
        const _status = Scene_Menu.prototype.statusWindowRect;
        Scene_Menu.prototype.statusWindowRect = function() {
            return menuReady() ? new Rectangle(22, 62, 498, 546)
                : _status.call(this);
        };
        const _command = Scene_Menu.prototype.commandWindowRect;
        Scene_Menu.prototype.commandWindowRect = function() {
            return menuReady() ? new Rectangle(520, 62, 418, 546)
                : _command.call(this);
        };
        const _goldRect = Scene_Menu.prototype.goldWindowRect;
        Scene_Menu.prototype.goldWindowRect = function() {
            return menuReady() ? new Rectangle(128, 638, 210, 68)
                : _goldRect.call(this);
        };

        const _drawCommand = Window_MenuCommand.prototype.drawItem;
        Window_MenuCommand.prototype.drawItem = function(index) {
            const name = CHAPTERS[this.commandSymbol(index)];
            if (!menuReady() || !name) {
                _drawCommand.call(this, index);
                return;
            }
            const rect = this.itemRect(index);
            this.resetTextColor();
            this.changePaintOpacity(this.isCommandEnabled(index));
            thing(this.contents.context, name, rect.x + 16,
                rect.y + (rect.height - 38) / 2, 38);
            this.drawText(this.commandName(index), rect.x + 72,
                rect.y + (rect.height - this.lineHeight()) / 2,
                rect.width - 84);
            this.changePaintOpacity(true);
        };
    }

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
