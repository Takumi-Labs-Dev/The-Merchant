//=============================================================================
// TM_SplitScreen.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.5.2 Map on the left, side panel, swap, peek and join.
 * @author Takumi Labs
 *
 * @help TM_SplitScreen.js
 *
 * Draws and centers the map in the area left of the side panel.
 * Maps smaller than that area are centered with black borders.
 * Menus and messages are kept inside the left area.
 * Title, Game Over and Battle keep the default MZ layout.
 *
 * Required: Database > System 2 > Advanced
 *   Screen Width 1280, Screen Height 720
 *   UI Area Width 960, UI Area Height 720
 *
 * Load order: TM_SplitScreen, TM_Time, TM_Stock, TM_Shift, TM_Lily, TM_UI.
 *
 * SIDE PANEL: the station you are not at. During a shift it has buttons.
 *   Swap (Tab)  her station fills the main panel, yours moves to the side.
 *               Your character does not move. Tab or Esc goes back.
 *   Peek        look at her map. You are not there: nobody sees or bumps into
 *               you, and you cannot walk. Go back, Esc or right click returns
 *               you to where you stood. Both stations stay assigned.
 *   Join        work her station. Yours closes until the shift ends.
 *
 * CONNECTING DOOR: put the plugin command "Go to the other room" on the door
 * event of both maps. During a shift it only lets you leave between
 * customers (in the tavern: empty tray and no order waiting).
 *
 * ARRIVAL POINT: <tm:peek> in an event's Note box. Without it you arrive on
 * the <tm:door> tile. Going back puts you where you left from.
 *
 * ART: TM_CG (below this plugin) draws Lily. Without it, a drawn
 * placeholder is shown.
 *
 * Saved data: $gameSystem.tm.split
 *
 * @command otherRoom
 * @text Go to the other room (door)
 *
 * @command swapView
 * @text Swap view
 *
 * @command callLily
 * @text Call Lily to you
 * @desc Lily closes her station and works yours with you.
 *
 * @command joinLily
 * @text Join Lily
 *
 * @param panelWidth
 * @text Side panel width
 * @type number
 * @min 0
 * @default 320
 *
 * @param panelColor
 * @text Side panel color
 * @desc CSS color, for example #1e1a17
 * @type string
 * @default #1e1a17
 *
 * @param swapKey
 * @text Swap key
 * @desc An MZ input name: tab, shift, pageup, pagedown
 * @type string
 * @default tab
 */

var TM = TM || {};
TM.SplitScreen = TM.SplitScreen || {};

(() => {
    "use strict";

    const PLUGIN = "TM_SplitScreen";
    const params = PluginManager.parameters(PLUGIN);
    const panelWidth = Number(params.panelWidth || 320);
    const panelColor = String(params.panelColor || "#1e1a17");
    const SWAP_KEY = String(params.swapKey || "tab");

    // Width of the left (map) area. Other TM_ plugins can call this.
    TM.SplitScreen.mapWidth = () => Graphics.width - panelWidth;
    TM.SplitScreen.panelWidth = () => panelWidth;

    const isOverPanel = x => x >= TM.SplitScreen.mapWidth();

    // The stations need the later plugins. Without them the panel is empty.
    const ready = () => !!(TM.Time && TM.Time.shift && TM.Shift &&
        TM.Shift.join && TM.Lily && TM.Lily.view);

    //-------------------------------------------------------------------------
    // Camera: use the map area, not the full screen width
    //-------------------------------------------------------------------------
    Game_Map.prototype.screenTileX = function() {
        const tiles = TM.SplitScreen.mapWidth() / this.tileWidth();
        return Math.round(tiles * 16) / 16;
    };

    Game_Player.prototype.centerX = function() {
        return ($gameMap.screenTileX() - 1) / 2;
    };

    //-------------------------------------------------------------------------
    // Windows and buttons: keep the UI inside the map area
    //-------------------------------------------------------------------------
    const _createWindowLayer = Scene_Base.prototype.createWindowLayer;
    Scene_Base.prototype.createWindowLayer = function() {
        _createWindowLayer.call(this);
        const keepDefault =
            this instanceof Scene_Title ||
            this instanceof Scene_Gameover ||
            this instanceof Scene_Battle;
        if (!keepDefault) {
            this._windowLayer.x =
                (TM.SplitScreen.mapWidth() - Graphics.boxWidth) / 2;
        }
    };

    //=========================================================================
    // Stations: who is where, and what is allowed
    //=========================================================================
    const NAMES = { shop: "shop", tavern: "tavern" };
    const other = station => station === "shop" ? "tavern" : "shop";

    // "shop", "tavern" or null for the map you are on
    const stationHere = () => ["shop", "tavern"].find(station => {
        const mapId = TM.Shift.stationMap(station);
        return mapId > 0 && TM.Shift.samePlace(mapId, $gameMap.mapId());
    }) || null;

    const workingShift = () => {
        const shift = TM.Time.shift();
        return shift && TM.Shift.queue() ? shift : null;
    };

    const isPeeking = () => {
        const shift = workingShift();
        return !!shift && !shift.joined &&
            stationHere() === other(shift.station);
    };

    TM.SplitScreen.isPeeking = () => ready() && isPeeking();

    // A short line on the side panel. Never blocks anything.
    TM.SplitScreen.notice = text => {
        $gameTemp._tmNotice = text;
        $gameTemp._tmNoticeAt = null;
    };

    // Each returns null when allowed, else the reason
    const whyNotAct = fromEvent => {
        if ($gameMessage.isBusy()) return "Finish the conversation first.";
        if (!fromEvent && $gameMap.isEventRunning()) {
            return "Something else is happening.";
        }
        if ($gamePlayer.isTransferring() || $gameTemp._tmSwap ||
            $gameTemp._tmJoin || $gameTemp._tmCall) return "Wait a moment.";
        return null;
    };

    const whyNotSwap = () => {
        const shift = workingShift();
        if (!shift) return "Lily works only during a shift.";
        if (shift.joined) return "Lily is working with you.";
        return whyNotAct(false);
    };

    const whyNotPeek = () => {
        const shift = workingShift();
        if (!shift) return "Lily works only during a shift.";
        if (shift.joined) return "Lily is working with you.";
        const busy = whyNotAct(false);
        if (busy) return busy;
        if (isPeeking()) return null; // going back is always fine
        if (TM.Shift.stationMap(other(shift.station)) <= 0) {
            return "The " + NAMES[other(shift.station)] + " map is missing.";
        }
        return TM.Shift.whyStay();
    };

    const whyNotJoin = fromEvent => {
        const shift = workingShift();
        if (!shift) return "You can join her only during a shift.";
        if (shift.joined) return "You are already working together.";
        const busy = whyNotAct(fromEvent);
        if (busy) return busy;
        const hers = TM.Lily.queue();
        if (!hers || !hers.customers.some(c => !c.result)) {
            return "Lily has no customers left to help with.";
        }
        if (TM.Shift.stationMap(hers.station) <= 0) {
            return "The " + NAMES[hers.station] + " map is missing.";
        }
        return isPeeking() ? null : TM.Shift.whyStay();
    };

    const whyNotCall = fromEvent => {
        const shift = workingShift();
        if (!shift) return "Lily can come only during a shift.";
        if (shift.joined) return "You are already working together.";
        return whyNotAct(fromEvent);
    };

    //-------------------------------------------------------------------------
    // Walking between the rooms
    //-------------------------------------------------------------------------
    const homes = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const data = $gameSystem.tm.split = $gameSystem.tm.split || {};
        data.home = data.home || {};
        return data.home;
    };

    // Returns to where you last left that room, else to its arrival marker
    const travel = station => {
        const mapId = TM.Shift.stationMap(station);
        const here = stationHere();
        if (mapId <= 0) return false;
        if (here) {
            homes()[here] = { mapId: $gameMap.mapId(), x: $gamePlayer.x,
                y: $gamePlayer.y, d: $gamePlayer.direction() };
        }
        const last = homes()[station];
        const back = last && TM.Shift.samePlace(last.mapId, mapId)
            ? last : null;
        $gameTemp._tmArrive = { marker: !back };
        $gameTemp.clearDestination();
        $gamePlayer.reserveTransfer(mapId, back ? back.x : 0,
            back ? back.y : 0, back ? back.d : 0, 0);
        return true;
    };

    const _performTransfer = Game_Player.prototype.performTransfer;
    Game_Player.prototype.performTransfer = function() {
        const arrive = this.isTransferring() && $gameTemp._tmArrive;
        _performTransfer.call(this);
        if (!arrive) return;
        $gameTemp._tmArrive = null;
        if (!arrive.marker) return;
        const find = tag => $gameMap.events().find(
            event => event.event().note.includes("<tm:" + tag + ">"));
        const mark = find("peek") || find("door");
        if (mark) {
            this.locate(mark.x, mark.y);
        } else {
            this.locate(Math.floor($gameMap.width() / 2),
                Math.floor($gameMap.height() / 2));
        }
    };

    // A refusal is cleared as soon as you take a step
    const playerTile = () => $gamePlayer.x + "," + $gamePlayer.y;
    const refuse = reason => {
        SoundManager.playBuzzer();
        TM.SplitScreen.notice(reason);
        $gameTemp._tmNoticeAt = playerTile();
    };

    const peek = () => {
        const reason = whyNotPeek();
        if (reason) return refuse(reason);
        const shift = workingShift();
        const target = isPeeking() ? shift.station : other(shift.station);
        closeSwap();
        TM.SplitScreen.notice("");
        if (target !== shift.station) TM.Lily.markSeen();
        travel(target);
    };

    //-------------------------------------------------------------------------
    // Join
    //-------------------------------------------------------------------------
    const askJoin = fromEvent => {
        const reason = whyNotJoin(fromEvent);
        if (reason) {
            if (fromEvent) $gameMessage.add(reason);
            else refuse(reason);
            return;
        }
        const mine = workingShift().station;
        closeSwap();
        $gameTemp.clearDestination();
        $gameMessage.add("Close the " + NAMES[mine] + " and work the " +
            NAMES[other(mine)] + " with Lily?\nIt lasts until the shift " +
            "ends.");
        $gameMessage.setChoices(["Join Lily", "Not yet"], 0, 1);
        $gameMessage.setChoiceCallback(n => {
            if (n === 0) $gameTemp._tmJoin = true; // done once it closes
        });
    };

    const doJoin = () => {
        TM.Lily.sync();
        const hers = TM.Lily.queue();
        if (!hers) return;
        const station = hers.station;
        const closed = TM.Shift.join(hers);
        if (!closed) return;
        TM.Lily.sync();
        if (stationHere() !== station) travel(station);
        TM.SplitScreen.notice("");
        $gameTemp._tmAfter = [
            "The " + NAMES[closed.station] + " closes. Sales " +
                closed.sales + ", " + closed.gold + "G.",
            station === "tavern"
                ? "Lily takes the orders and serves."
                : "Lily takes every second customer.",
            station === "tavern"
                ? "You cook and pour at the stove and barrel."
                : "Serve at the counter as usual."
        ];
    };

    //-------------------------------------------------------------------------
    // Call Lily: she closes her station and comes to yours
    //-------------------------------------------------------------------------
    const askCall = fromEvent => {
        const reason = whyNotCall(fromEvent);
        if (reason) {
            if (fromEvent) $gameMessage.add(reason);
            else refuse(reason);
            return;
        }
        const mine = workingShift().station;
        closeSwap();
        $gameTemp.clearDestination();
        $gameMessage.add("Call Lily to work the " + NAMES[mine] + " with " +
            "you?\nThe " + NAMES[other(mine)] + " closes until the shift " +
            "ends.");
        $gameMessage.setChoices(["Call Lily", "Not yet"], 0, 1);
        $gameMessage.setChoiceCallback(n => {
            if (n === 0) $gameTemp._tmCall = true;
        });
    };

    const doCall = () => {
        const shift = workingShift();
        if (!shift) return;
        const station = shift.station;
        const wasPeeking = isPeeking();
        TM.Lily.sync();
        if (!TM.Shift.callLily()) return;
        TM.Lily.sync();
        if (wasPeeking) travel(station);
        TM.SplitScreen.notice("");
        $gameTemp._tmAfter = [
            "Lily comes to the " + NAMES[station] + ".",
            station === "tavern"
                ? "She takes the orders and serves."
                : "She serves her own customers beside you.",
            station === "tavern"
                ? "Pick each dish and drink at the stove and barrel."
                : "Serve yours at the counter as usual."
        ];
    };

    //=========================================================================
    // Placeholder art (TM_CG replaces this)
    //=========================================================================
    const tone = color => TM.Theme ? TM.Theme.color(color) : color;

    // Her balloon icon (img/system/Balloon), or nothing
    const balloonReady = () => {
        const sheet = ImageManager.loadSystem("Balloon");
        return sheet.isReady();
    };
    const drawBalloon = (bitmap, id, x, y, size) => {
        if (!id || !balloonReady()) return;
        bitmap.blt(ImageManager.loadSystem("Balloon"), 5 * 48, (id - 1) * 48,
            48, 48, x, y, size, size);
    };

    // Changes when TM_CG's picture would, so a sprite knows to redraw
    const artStamp = state => TM.CG ? TM.CG.stamp("lily", state) : "";

    // State name with her balloon after it
    const writeState = (bitmap, text, emote, x, y, width, size) => {
        write(bitmap, text, x, y, width - 34, size, "#ffd24a");
        bitmap.fontSize = size;
        const after = Math.min(width - 32,
            bitmap.measureTextWidth(text) + 8);
        drawBalloon(bitmap, emote, x + after, y - 4, 32);
    };

    TM.SplitScreen.drawLily = (bitmap, x, y, w, h, state) => {
        const scale = Math.min(w / 200, h / 300);
        const context = bitmap.context;
        if (TM.Theme) TM.Theme.frame(bitmap, x, y, w, h);
        else bitmap.fillRect(x, y, w, h, "#2c2620");
        context.save();
        context.translate(x + w / 2, y + h / 2);
        context.scale(scale, scale);
        const circle = (cx, cy, r, color) => {
            context.fillStyle = color;
            context.beginPath();
            context.arc(cx, cy, r, 0, Math.PI * 2);
            context.fill();
        };
        const shape = (color, points) => {
            context.fillStyle = color;
            context.beginPath();
            points.forEach(([px, py], i) =>
                i ? context.lineTo(px, py) : context.moveTo(px, py));
            context.closePath();
            context.fill();
        };
        const off = state === "idle" || state === "closed" ||
            state === "joined-away";
        context.globalAlpha = off ? 0.45 : 1;
        circle(0, -82, 40, "#8a5a3c"); // hair
        circle(0, -74, 30, "#e8c3a0"); // face
        shape("#6b7f5e", [[-34, -40], [34, -40], [62, 118], [-62, 118]]);
        shape("#e9e2d0", [[-20, 4], [20, 4], [34, 100], [-34, 100]]);
        if (state === "serving" || state === "joined") {
            shape("#b9965a", [[26, -6], [92, -6], [86, 4], [32, 4]]);
            circle(58, -18, 12, "#c9b08a");
        } else if (state === "upselling") {
            circle(62, -30, 18, "#ffd24a");
            circle(62, -30, 10, "#e0ac2a");
        } else if (state === "interaction") {
            circle(66, -96, 26, "#f4f0e6");
            shape("#f4f0e6", [[48, -80], [40, -58], [68, -72]]);
            [-10, 0, 10].forEach(d => circle(66 + d, -96, 3, "#4a4036"));
        }
        context.restore();
        bitmap._baseTexture.update();
        bitmap.fontSize = 14;
        bitmap.textColor = tone("#a89c88");
        bitmap.drawText("PLACEHOLDER ART", x, y + h - 20, w, 18, "center");
        bitmap.textColor = "#ffffff";
    };

    //-------------------------------------------------------------------------
    // Text helpers. Colors are written for a dark panel; with TM_UI's theme
    // they are swapped for ink on parchment.
    //-------------------------------------------------------------------------
    const write = (bitmap, text, x, y, width, size, color) => {
        if (TM.Theme) TM.Theme.ink(bitmap);
        bitmap.fontFace = $gameSystem.mainFontFace();
        bitmap.fontSize = size;
        bitmap.textColor = tone(color || "#ffffff");
        bitmap.drawText(text, x, y, width, size + 8);
        bitmap.textColor = "#ffffff";
    };

    // Word wrap, at most maxLines. Returns the y below the last line.
    const wrap = (bitmap, text, x, y, width, size, maxLines, color) => {
        bitmap.fontFace = $gameSystem.mainFontFace();
        bitmap.fontSize = size;
        const lines = [];
        let line = "";
        for (const word of String(text).split(" ")) {
            const longer = line ? line + " " + word : word;
            if (line && bitmap.measureTextWidth(longer) > width) {
                lines.push(line);
                line = word;
            } else {
                line = longer;
            }
        }
        if (line) lines.push(line);
        lines.slice(0, maxLines).forEach((t, i) =>
            write(bitmap, t, x, y + i * (size + 6), width, size, color));
        return y + Math.min(lines.length, maxLines) * (size + 6);
    };

    const meter = (bitmap, label, value, max, x, y, width, color) => {
        write(bitmap, label + " " + value, x, y, width, 16);
        if (TM.Theme && TM.Theme.meter) {
            TM.Theme.meter(bitmap, x, y + 25, width, 11, value / max, color);
            return;
        }
        bitmap.fillRect(x, y + 26, width, 8, tone("#3a332b"));
        bitmap.fillRect(x, y + 26,
            Math.round(width * Math.max(0, Math.min(1, value / max))), 8,
            color);
    };

    //=========================================================================
    // Side panel card: the station you are not at
    //=========================================================================
    const cardMode = () => {
        const shift = workingShift();
        if (shift && shift.joined) return "joined";
        if ($gameTemp._tmSwapView) return "swapped";
        return isPeeking() ? "peeking" : "lily";
    };

    const cardButtons = mode => {
        const button = (label, action, reason) =>
            ({ label, action, enabled: !reason });
        // TM_Shift: you stay at the shop counter until you leave it
        const post = mode !== "swapped" && TM.Shift.counterButton
            ? TM.Shift.counterButton() : null;
        const stay = post ? [[button(post.label, "counter",
            $gameMessage.isBusy())]] : [];
        if (!workingShift() || mode === "joined") return stay;
        const together = [button("Join her", "join", whyNotJoin(false)),
            button("Call Lily", "call", whyNotCall(false))];
        const look = mode === "swapped"
            ? [button("Back (Tab)", "swap", null),
                button("Peek", "peek", whyNotPeek())]
            : mode === "peeking"
                ? [button("Go back (Esc)", "peek", whyNotPeek())]
                : [button("Swap (Tab)", "swap", whyNotSwap()),
                    button("Peek", "peek", whyNotPeek())];
        return stay.concat([look, together]);
    };

    // What the player's own station is doing
    const mineLines = () => {
        const queue = TM.Shift.queue();
        if (!queue) return [];
        const waiting = TM.Queue.waiting(queue);
        const lines = ["Waiting " + waiting.length + "   Sales " +
            queue.sales + "   " + (queue.gold + queue.tips) + "G"];
        const first = waiting[0];
        if (queue.station === "shop" && first) {
            lines.push("At the counter: " +
                TM.Lily.wantsText("shop", first));
        }
        return lines;
    };

    const otherName = () => {
        const shift = workingShift();
        if (shift) return other(shift.station);
        return other(stationHere() || "shop");
    };

    function Sprite_TmCard() {
        this.initialize(...arguments);
    }

    Sprite_TmCard.prototype = Object.create(Sprite.prototype);
    Sprite_TmCard.prototype.constructor = Sprite_TmCard;

    Sprite_TmCard.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.bitmap = new Bitmap(panelWidth, Graphics.height);
        this.y = 118;
        this._key = "";
        this._buttons = [];
    };

    Sprite_TmCard.prototype.update = function() {
        Sprite.prototype.update.call(this);
        this.visible = ready();
        if (!this.visible) return;
        const top = Math.max(118, TM.Shift.ordersBottom() + 8);
        const mode = cardMode();
        const view = TM.Lily.view();
        const state = {
            top, mode, view, name: otherName(),
            buttons: cardButtons(mode),
            mine: mode === "peeking" || mode === "swapped" ? mineLines() : [],
            notice: $gameTemp._tmNotice || "",
            thumb: !!$gameTemp._tmThumb,
            art: balloonReady(),
            cg: mode === "joined" ? artStamp("joined")
                : mode === "lily"
                    ? artStamp(view.roaming ? "wander" : view.state) : "",
            counter: mode === "joined" && TM.Shift.counterInfo
                ? TM.Shift.counterInfo() : null,
            hover: this.buttonAt(TouchInput.x, TouchInput.y)
        };
        const key = JSON.stringify(state);
        if (key === this._key) return;
        if (state.hover && state.hover !== this._hover) {
            SoundManager.playCursor();
        }
        this._hover = state.hover;
        this._key = key;
        this.y = top;
        this.redraw(state);
    };

    Sprite_TmCard.prototype.redraw = function(state) {
        const bitmap = this.bitmap;
        const width = panelWidth - 24;
        const height = Graphics.height - state.top;
        const rows = state.buttons.length;
        const buttonY = height - 12 - rows * 42;
        bitmap.clear();
        sheetTop = 0;
        const counter = !!TM.Theme && !!TM.Theme.counter; // TM_UI
        if (counter && (state.mode === "lily" || state.mode === "joined")) {
            this.drawAtCounter(state, height, rows);
            this.drawButtons(state.buttons, buttonY, state.hover);
            return;
        }
        if (TM.Theme) {
            TM.Theme.card(bitmap, 4, 0, panelWidth - 8, height - 6);
        } else {
            bitmap.fillRect(8, 0, panelWidth - 16, 2, "#4a4036");
        }
        if (state.mode === "joined") {
            this.drawTogether(state, width, rows ? buttonY : height - 12);
        } else if (state.mode === "lily") {
            this.drawHer(state, width, rows ? buttonY : height - 12);
        } else {
            this.drawMine(state, width, buttonY);
        }
        this.drawButtons(state.buttons, buttonY, state.hover);
    };

    // Where a badge can hang over: the screen y of the paper on the counter,
    // or of her headband when there is little room. 0 without a counter.
    let sheetTop = 0;
    TM.SplitScreen.sheetTop = () => sheetTop;

    // With TM_UI: Lily stands in the room behind the counter. Her news and
    // numbers are a sheet of paper on it, the buttons lie below.
    Sprite_TmCard.prototype.drawAtCounter = function(state, height, rows) {
        const bitmap = this.bitmap;
        const view = state.view;
        const joined = state.mode === "joined";
        const roaming = view.roaming;
        const x = 18;
        const width = panelWidth - 36;
        const lines = joined && state.counter ? 2 : 0;
        const news = joined ? state.notice
            : state.notice || view.beat || view.last;
        const now = !joined && view.now;
        const sheet = 116 + lines * 23 + (news ? 44 : 0) + (now ? 23 : 0);
        const top = height - 10 - rows * 42 - sheet;
        TM.Theme.standing(bitmap, 0, panelWidth, joined ? "joined"
            : roaming ? "wander" : view.state);
        TM.Theme.counter(bitmap, top - 14, panelWidth);
        TM.Theme.card(bitmap, 6, top, panelWidth - 12, sheet);
        sheetTop = top < 190 ? state.top + 48 : state.top + top;
        const name = joined ? "Lily, with you" : roaming ? "Lily"
            : "Lily, " + TM.Time.stationName(view.station || state.name);
        TM.Theme.heading(bitmap, name, x, top + 2, width, 23,
            TM.Theme.colors.green);
        drawBalloon(bitmap, view.emote, panelWidth - 50, top + 2, 32);
        let y = top + 32;
        if (joined) {
            write(bitmap, "Takings today", x, y, width, 17, "#cfc4ae");
            write(bitmap, view.money + "G", x + 118, y, 90, 17);
        } else {
            write(bitmap, roaming ? "Wandering the " + NAMES[roaming]
                : view.stateName, x, y, width, 18, "#ffd24a");
        }
        y += 25;
        if (lines) { // who is at the counter
            write(bitmap, "Your customer: " + (state.counter.mine || "-"),
                x, y, width, 17);
            write(bitmap, "Her customer: " + (state.counter.hers || "-"),
                x, y + 23, width, 17);
            y += 46;
        }
        if (now) {
            wrap(bitmap, now, x, y, width, 17, 1);
            y += 23;
        }
        if (news) {
            wrap(bitmap, news, x, y, width, 16, 2,
                state.notice ? "#ffd24a" : "#cfc4ae");
        }
        y = top + sheet - 58;
        const half = Math.floor(width / 2) - 8;
        const right = x + half + 16;
        if (!joined) {
            write(bitmap, "Money +" + view.money + "G", x, y - 1, half, 16);
            write(bitmap, "Missed " + view.missed.length, right, y - 1,
                half, 16);
        }
        const bar = (label, value, max, bx, color) => {
            write(bitmap, label + " " + value, bx, y + 21, 78, 15);
            TM.Theme.meter(bitmap, bx + 82, y + 28, half - 82, 11,
                value / max, color);
        };
        bar("Stamina", view.stamina, view.maxStamina, x, "#7fa65a");
        bar("Mood", view.mood, 100, right, "#5b93c9");
    };

    Sprite_TmCard.prototype.drawTogether = function(state, width, bottom) {
        const bitmap = this.bitmap;
        const view = state.view;
        write(bitmap, "Lily is with you", 12, 8, width, 22);
        drawBalloon(bitmap, view.emote, width - 22, 6, 32);
        write(bitmap, "Her takings today: " + view.money + "G",
            12, 42, width, 17);
        write(bitmap, "Stamina " + view.stamina + "   Mood " + view.mood,
            12, 68, width, 17);
        let top = 98;
        if (state.counter) { // who is at the counter
            write(bitmap, "Your customer: " + (state.counter.mine || "-"),
                12, 100, width, 17);
            write(bitmap, "Her customer: " + (state.counter.hers || "-"),
                12, 126, width, 17);
            top = 158;
        }
        const y = wrap(bitmap, state.notice, 12, top, width, 17, 3,
            "#ffd24a");
        const art = Math.min(200, bottom - y - 12);
        if (art >= 80) {
            TM.SplitScreen.drawLily(bitmap, 12, bottom - art, width, art,
                "joined");
        }
    };

    Sprite_TmCard.prototype.drawHer = function(state, width, bottom) {
        const bitmap = this.bitmap;
        const view = state.view;
        const name = TM.Time.stationName(view.station || state.name);
        const roaming = view.roaming;
        write(bitmap, roaming ? "Lily" : "Lily - " + name, 12, 8, width, 22);
        if (roaming) {
            write(bitmap, "Wandering the " + NAMES[roaming], 12, 36, width,
                18, "#ffd24a");
        } else {
            writeState(bitmap, view.stateName, view.emote, 12, 36, width, 18);
        }
        const ticker = bottom - 84; // two rows of numbers
        const info = ticker - 78; // current customer and news
        const art = Math.min(240, info - 68);
        let y = 64;
        if (art >= 60) {
            TM.SplitScreen.drawLily(bitmap, 12, y, width, art,
                roaming ? "wander" : view.state);
            y += art + 6;
        }
        if (view.now) y = wrap(bitmap, view.now, 12, y, width, 16, 1);
        wrap(bitmap, state.notice || view.beat || view.last, 12, y + 2,
            width, 16, 2, state.notice ? "#ffd24a" : "#cfc4ae");
        const half = Math.floor(width / 2) - 6;
        write(bitmap, "Money +" + view.money + "G", 12, ticker, half, 16);
        write(bitmap, "Missed events " + view.missed.length,
            24 + half, ticker, half, 16);
        meter(bitmap, "Stamina", view.stamina, view.maxStamina,
            12, ticker + 34, half, "#7ac96f");
        meter(bitmap, "Mood", view.mood, 100,
            24 + half, ticker + 34, half, "#6fb3c9");
    };

    Sprite_TmCard.prototype.drawMine = function(state, width, bottom) {
        const bitmap = this.bitmap;
        const shift = TM.Time.shift();
        write(bitmap, "Your " + NAMES[shift.station], 12, 8, width, 22);
        let y = 42;
        const thumb = $gameTemp._tmThumb;
        if (state.mode === "swapped" && thumb) {
            const h = Math.round(width * thumb.height /
                TM.SplitScreen.mapWidth());
            if (y + h + 90 < bottom) {
                bitmap.blt(thumb, 0, 0, TM.SplitScreen.mapWidth(),
                    thumb.height, 12, y, width, h);
                y += h + 6;
            }
        }
        for (const line of state.mine) {
            y = wrap(bitmap, line, 12, y, width, 17, 2);
        }
        wrap(bitmap, state.notice, 12, y + 4, width, 17, 2, "#ffd24a");
    };

    Sprite_TmCard.prototype.drawButtons = function(rows, top, hover) {
        const bitmap = this.bitmap;
        const gap = 6;
        this._buttons = [];
        rows.forEach((buttons, row) => {
            const y = top + row * 42;
            const width = Math.floor((panelWidth - 24 -
                gap * (buttons.length - 1)) / Math.max(1, buttons.length));
            buttons.forEach((button, i) => {
                const x = 12 + i * (width + gap);
                const lit = button.enabled && hover === button.action;
                if (TM.Theme) {
                    TM.Theme.button(bitmap, x, y, width, 36, button.label,
                        button.enabled, lit);
                } else {
                    bitmap.fillRect(x, y, width, 36, lit ? "#77654c"
                        : button.enabled ? "#5a4c3a" : "#332d26");
                    bitmap.strokeRect(x, y, width, 36,
                        button.enabled ? "#c9a86a" : "#544a3e");
                    bitmap.fontFace = $gameSystem.mainFontFace();
                    bitmap.fontSize = 17;
                    bitmap.textColor = button.enabled ? "#ffffff" : "#8d8373";
                    bitmap.drawText(button.label, x + 2, y, width - 4, 36,
                        "center");
                    bitmap.textColor = "#ffffff";
                }
                this._buttons.push(
                    { x, y, width, height: 36, action: button.action });
            });
        });
    };

    // The button under screen point x, y, or null
    Sprite_TmCard.prototype.buttonAt = function(x, y) {
        const lx = x - TM.SplitScreen.mapWidth();
        const ly = y - this.y;
        const hit = this._buttons.find(b => lx >= b.x && lx < b.x + b.width &&
            ly >= b.y && ly < b.y + b.height);
        return hit ? hit.action : null;
    };

    //=========================================================================
    // Swap view: her station, large, over the map area
    //=========================================================================
    function Sprite_TmHerView() {
        this.initialize(...arguments);
    }

    Sprite_TmHerView.prototype = Object.create(Sprite.prototype);
    Sprite_TmHerView.prototype.constructor = Sprite_TmHerView;

    Sprite_TmHerView.prototype.initialize = function() {
        Sprite.prototype.initialize.call(this);
        this.bitmap = new Bitmap(TM.SplitScreen.mapWidth(), Graphics.height);
        this.visible = false;
        this._key = "";
    };

    Sprite_TmHerView.prototype.update = function() {
        Sprite.prototype.update.call(this);
        this.visible = !!$gameTemp._tmSwapView;
        if (!this.visible) return;
        const view = TM.Lily.view();
        const missed = $gameTemp._tmMissed || [];
        const key = JSON.stringify([view, missed, balloonReady(),
            artStamp(view.state)]);
        if (key !== this._key) {
            this._key = key;
            this.redraw(view, missed);
        }
    };

    Sprite_TmHerView.prototype.redraw = function(view, missed) {
        const bitmap = this.bitmap;
        const x = 500;
        const width = bitmap.width - x - 32;
        bitmap.clear();
        if (TM.Theme) {
            TM.Theme.wood(bitmap, 0, 0, bitmap.width, bitmap.height);
            TM.Theme.card(bitmap, 14, 12, bitmap.width - 28,
                bitmap.height - 24);
        } else {
            bitmap.fillAll("#241f1a");
        }
        const title = "Lily - " + TM.Time.stationName(view.station);
        if (TM.Theme && TM.Theme.heading) {
            TM.Theme.heading(bitmap, title, 32, 24, 440, 34,
                TM.Theme.colors.green);
        } else {
            write(bitmap, title, 32, 24, 440, 34);
        }
        writeState(bitmap, view.stateName, view.emote, 32, 72, 440, 24);
        TM.SplitScreen.drawLily(bitmap, 32, 116, 436, 572, view.state);
        let y = 116;
        write(bitmap, "Now", x, y, width, 22, "#c9a86a");
        y = wrap(bitmap, view.now || "No one is waiting.", x, y + 32,
            width, 22, 2);
        y += 14;
        write(bitmap, "Next", x, y, width, 22, "#c9a86a");
        y += 32;
        for (const line of view.next) {
            y = wrap(bitmap, line, x, y, width, 20, 1);
        }
        if (view.next.length === 0) {
            y = wrap(bitmap, "-", x, y, width, 20, 1);
        }
        y += 14;
        y = wrap(bitmap, view.beat || view.last, x, y, width, 20, 3,
            "#cfc4ae");
        y += 20;
        write(bitmap, "Money +" + view.money + "G", x, y, width, 22);
        y += 36;
        const half = Math.floor(width / 2) - 8;
        meter(bitmap, "Stamina", view.stamina, view.maxStamina, x, y, half,
            "#7ac96f");
        meter(bitmap, "Mood", view.mood, 100, x + half + 16, y, half,
            "#6fb3c9");
        y += 56;
        write(bitmap, "Missed events " + missed.length, x, y, width, 22,
            "#c9a86a");
        y += 32;
        for (const line of missed.slice(-3)) {
            y = wrap(bitmap, line, x, y, width, 18, 2, "#cfc4ae");
        }
        write(bitmap, "Tab or Esc: back to your station", x,
            bitmap.height - 52, width, 18, "#a89c88");
    };

    //-------------------------------------------------------------------------
    // Opening and closing the swap view
    //-------------------------------------------------------------------------
    const openSwap = () => {
        const reason = whyNotSwap();
        if (reason) return refuse(reason);
        const scene = SceneManager._scene;
        dropThumb();
        $gameTemp._tmThumb = Bitmap.snap(scene._spriteset);
        $gameTemp._tmMissed = TM.Lily.view().missed; // shown, then seen
        TM.Lily.markSeen();
        $gameTemp._tmSwapView = true;
        $gameTemp.clearDestination();
        TM.SplitScreen.notice("");
        SoundManager.playOk();
    };

    const dropThumb = () => {
        const thumb = $gameTemp._tmThumb;
        if (thumb && thumb.destroy) thumb.destroy();
        $gameTemp._tmThumb = null;
    };

    const closeSwap = () => {
        if (!$gameTemp._tmSwapView) return;
        $gameTemp._tmSwapView = false;
        dropThumb();
    };

    const toggleSwap = () => {
        if ($gameTemp._tmSwapView) {
            closeSwap();
            SoundManager.playCancel();
        } else {
            openSwap();
        }
    };

    TM.SplitScreen.isSwapped = () => !!$gameTemp._tmSwapView;

    //-------------------------------------------------------------------------
    // Side panel
    //-------------------------------------------------------------------------
    const _createSpriteset = Scene_Map.prototype.createSpriteset;
    Scene_Map.prototype.createSpriteset = function() {
        _createSpriteset.call(this);
        this.createTmSidePanel();
        closeSwap();
        this._tmHerView = new Sprite_TmHerView();
        this.addChild(this._tmHerView);
    };

    Scene_Map.prototype.createTmSidePanel = function() {
        const bitmap = new Bitmap(panelWidth, Graphics.height);
        if (TM.Theme) {
            TM.Theme.wood(bitmap, 0, 0, panelWidth, Graphics.height);
        } else {
            bitmap.fillAll(panelColor);
        }
        this._tmSidePanel = new Sprite(bitmap);
        this._tmSidePanel.x = TM.SplitScreen.mapWidth();
        this.addChild(this._tmSidePanel);
        this._tmCard = new Sprite_TmCard();
        this._tmSidePanel.addChild(this._tmCard);
    };

    const _update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _update.call(this);
        if (ready()) this.updateTmSplit();
    };

    Scene_Map.prototype.updateTmSplit = function() {
        if ($gameTemp._tmSwapView && (!workingShift() ||
            $gameMessage.isBusy() || $gameMap.isEventRunning() ||
            $gamePlayer.isTransferring())) {
            closeSwap();
        }
        if ($gameTemp._tmNoticeAt &&
            $gameTemp._tmNoticeAt !== playerTile()) {
            TM.SplitScreen.notice("");
        }
        if ($gameMessage.isBusy() || $gamePlayer.isTransferring()) return;
        if ($gameTemp._tmJoin) {
            $gameTemp._tmJoin = false;
            doJoin();
            return;
        }
        if ($gameTemp._tmCall) {
            $gameTemp._tmCall = false;
            doCall();
            return;
        }
        if ($gameTemp._tmAfter) {
            $gameMessage.add($gameTemp._tmAfter.join("\n"));
            $gameTemp._tmAfter = null;
            return;
        }
        if ($gameTemp._tmSwapAsked && !$gameMap.isEventRunning()) {
            $gameTemp._tmSwapAsked = false;
            openSwap();
            return;
        }
        this.updateTmSplitInput();
    };

    Scene_Map.prototype.updateTmSplitInput = function() {
        let action = null;
        if (TouchInput.isTriggered() && isOverPanel(TouchInput.x) &&
            this._tmCard) {
            action = this._tmCard.buttonAt(TouchInput.x, TouchInput.y);
        }
        if (Input.isTriggered(SWAP_KEY)) {
            action = "swap";
        } else if ($gameTemp._tmSwapView && (Input.isTriggered("cancel") ||
            TouchInput.isCancelled())) {
            action = "swap";
        } else if (isPeeking() && !$gameMap.isEventRunning() &&
            !$gameTemp._tmScene && !$gameTemp._tmDecide &&
            (Input.isTriggered("cancel") || TouchInput.isCancelled())) {
            action = "peek";
        }
        if (action === "swap") toggleSwap();
        else if (action === "counter") TM.Shift.toggleCounter();
        else if (action === "peek") {
            if (!whyNotPeek()) SoundManager.playOk();
            peek();
        } else if (action === "join") {
            if (!whyNotJoin(false)) SoundManager.playOk();
            askJoin(false);
        } else if (action === "call") {
            if (!whyNotCall(false)) SoundManager.playOk();
            askCall(false);
        }
    };

    //-------------------------------------------------------------------------
    // Input: the panel never moves the player or opens the menu, and nothing
    // moves while her station fills the screen
    //-------------------------------------------------------------------------
    const _canMove = Game_Player.prototype.canMove;
    Game_Player.prototype.canMove = function() {
        if ($gameTemp._tmSwapView || TM.SplitScreen.isPeeking()) return false;
        return _canMove.call(this);
    };

    // While you peek you are not in her room: not drawn (followers copy
    // this) and in nobody's way. Nothing is stored, so it ends by itself.
    const _isTransparent = Game_Player.prototype.isTransparent;
    Game_Player.prototype.isTransparent = function() {
        return TM.SplitScreen.isPeeking() || _isTransparent.call(this);
    };

    const _isThrough = Game_Player.prototype.isThrough;
    Game_Player.prototype.isThrough = function() {
        return TM.SplitScreen.isPeeking() || _isThrough.call(this);
    };

    const _onMapTouch = Scene_Map.prototype.onMapTouch;
    Scene_Map.prototype.onMapTouch = function() {
        if (!isOverPanel(TouchInput.x) && !$gameTemp._tmSwapView &&
            !TM.SplitScreen.isPeeking()) {
            _onMapTouch.call(this);
        }
    };

    const _isMenuCalled = Scene_Map.prototype.isMenuCalled;
    Scene_Map.prototype.isMenuCalled = function() {
        if ($gameTemp._tmSwapView) return false;
        // Esc goes back from a peek. The menu button still opens the menu.
        if (TM.SplitScreen.isPeeking() && (Input.isTriggered("cancel") ||
            TouchInput.isCancelled())) return false;
        if (TouchInput.isCancelled() && isOverPanel(TouchInput.x)) {
            return Input.isTriggered("menu");
        }
        return _isMenuCalled.call(this);
    };

    //-------------------------------------------------------------------------
    // Plugin commands
    //-------------------------------------------------------------------------
    PluginManager.registerCommand(PLUGIN, "otherRoom", function() {
        if (!ready()) return;
        const here = stationHere();
        if (!here) {
            $gameMessage.add("This door needs maps named Shop and Tavern.");
            this.setWaitMode("message");
            return;
        }
        const shift = workingShift();
        if (shift && !shift.joined && here === shift.station) {
            const reason = TM.Shift.whyStay();
            if (reason) {
                $gameMessage.add(reason);
                this.setWaitMode("message");
                return;
            }
            TM.Lily.markSeen();
        }
        TM.SplitScreen.notice("");
        if (travel(other(here))) {
            this.setWaitMode("transfer");
        } else {
            $gameMessage.add("The " + NAMES[other(here)] +
                " map is missing.");
            this.setWaitMode("message");
        }
    });

    PluginManager.registerCommand(PLUGIN, "swapView", () => {
        // Waits for the event to finish, then opens
        if (ready()) $gameTemp._tmSwapAsked = true;
    });

    PluginManager.registerCommand(PLUGIN, "callLily", function() {
        if (!ready()) return;
        askCall(true);
        this.setWaitMode("message");
    });

    PluginManager.registerCommand(PLUGIN, "joinLily", function() {
        if (!ready()) return;
        askJoin(true);
        this.setWaitMode("message");
    });
})();
