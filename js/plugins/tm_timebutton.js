//=============================================================================
// TM_TimeButton.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v1.0 Side-panel buttons to adjust time (Dawn to Midnight).
 * @author Takumi Labs
 * @base TM_Time
 * @orderAfter TM_Time
 *
 * @help TM_TimeButton.js
 *
 * Adds clickable buttons inside the TM_SplitScreen side panel directly below
 * the TM_Time HUD box so you can cycle or jump between all six time slots:
 *   Dawn, Morning, Noon, Afternoon, Night, Midnight.
 *
 * Load order:
 *   TM_SplitScreen
 *   TM_Time
 *   TM_TimeButton
 *
 * Script calls
 *   TM.TimeButton.setSlot(indexOrKey)   // 0..5 or "dawn".."midnight"
 *   TM.TimeButton.step(delta)           // e.g. -1 or +1
 *
 * @param yOffset
 * @text Vertical offset (Y)
 * @desc Pixel Y position inside the side panel (below TM_Time's 120px box).
 * @type number
 * @min 0
 * @default 128
 *
 * @param showDirectSlots
 * @text Show direct slot buttons
 * @desc Displays 6 clickable buttons (Dawn -> Midnight) under Prev / Next.
 * @type boolean
 * @default true
 *
 * @param wrapAround
 * @text Wrap around at edges
 * @desc Clicking Next at Midnight jumps to Dawn (and Prev at Dawn -> Midnight).
 * @type boolean
 * @default true
 *
 * @param allowDuringShift
 * @text Allow changing during shift
 * @desc If false, buttons are disabled while a shift is active.
 * @type boolean
 * @default true
 *
 * @param accentColor
 * @text Active slot color
 * @desc Hex color highlighting the currently active time slot button.
 * @type string
 * @default #d9a05b
 */

var TM = TM || {};
TM.TimeButton = TM.TimeButton || {};

(() => {
    "use strict";

    const PLUGIN = "TM_TimeButton";
    const params = PluginManager.parameters(PLUGIN);

    const Y_OFFSET = Number(params.yOffset || 128);
    const SHOW_DIRECT = params.showDirectSlots !== "false";
    const WRAP_AROUND = params.wrapAround !== "false";
    const ALLOW_SHIFT = params.allowDuringShift !== "false";
    const ACCENT_COLOR = String(params.accentColor || "#d9a05b");

    const KEYS = ["dawn", "morning", "noon", "afternoon", "night", "midnight"];
    const SHORT_LABELS = ["Dawn", "Morn", "Noon", "Aft", "Night", "Mid"];
    const LAST = KEYS.length - 1;

    //-------------------------------------------------------------------------
    // Direct time state helper (keeps TM_Time save structure intact)
    //-------------------------------------------------------------------------
    const ensureState = () => {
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

    const toIndex = slot => {
        if (typeof slot === "string") return KEYS.indexOf(slot.toLowerCase());
        return Number.isInteger(slot) && slot >= 0 && slot <= LAST ? slot : -1;
    };

    const canChange = () => {
        const s = ensureState();
        if (!ALLOW_SHIFT && s.shift) return false;
        return true;
    };

    TM.TimeButton.setSlot = slot => {
        const idx = toIndex(slot);
        if (idx < 0 || !canChange()) return false;
        const s = ensureState();
        s.slot = idx;
        if (idx < LAST) s.dayOver = false;
        if ($gameMap) $gameMap.requestRefresh();
        SoundManager.playCursor();
        return true;
    };

    TM.TimeButton.step = delta => {
        if (!canChange()) return false;
        const s = ensureState();
        let next = s.slot + delta;
        if (WRAP_AROUND) {
            next = (next + KEYS.length) % KEYS.length;
        } else {
            next = Math.max(0, Math.min(LAST, next));
            if (next === s.slot) return false;
        }
        return TM.TimeButton.setSlot(next);
    };

    //-------------------------------------------------------------------------
    // Prevent map click-to-move when clicking a UI button
    //-------------------------------------------------------------------------
    const isPointInRect = (px, py, rect) =>
        px >= rect.x && px <= rect.x + rect.w &&
        py >= rect.y && py <= rect.y + rect.h;

    let _lastPanelClickFrame = -1;

    const _processMapTouch = Scene_Map.prototype.processMapTouch;
    Scene_Map.prototype.processMapTouch = function() {
        if (_lastPanelClickFrame === Graphics.frameCount) return;
        if (this._tmTimeButton && this._tmTimeButton.isPointerOver()) return;
        _processMapTouch.call(this);
    };

    //-------------------------------------------------------------------------
    // Button sprite drawn inside TM_SplitScreen's side panel
    //-------------------------------------------------------------------------
    function Sprite_TmTimeButtons() {
        this.initialize(...arguments);
    }

    Sprite_TmTimeButtons.prototype = Object.create(Sprite.prototype);
    Sprite_TmTimeButtons.prototype.constructor = Sprite_TmTimeButtons;

    Sprite_TmTimeButtons.prototype.initialize = function(width) {
        Sprite.prototype.initialize.call(this);
        this._panelWidth = Math.max(120, width);
        this._pad = 12;
        this._gap = 6;
        this._btnH = 30;
        this._slotH = 26;
        const totalH = SHOW_DIRECT
            ? this._btnH + this._gap + this._slotH * 3 + this._gap * 2 + 12
            : this._btnH + 12;
        this.bitmap = new Bitmap(this._panelWidth, totalH);
        this.y = Y_OFFSET;
        this._buttons = this.buildLayout();
        this._hoveredId = null;
        this._lastKey = "";
        this.refresh();
    };

    Sprite_TmTimeButtons.prototype.buildLayout = function() {
        const list = [];
        const innerW = this._panelWidth - this._pad * 2;
        const halfW = Math.floor((innerW - this._gap) / 2);

        // Top row: < Prev | Next >
        list.push({
            id: "prev", label: "< Prev",
            x: this._pad, y: 0, w: halfW, h: this._btnH,
            action: () => TM.TimeButton.step(-1)
        });
        list.push({
            id: "next", label: "Next >",
            x: this._pad + halfW + this._gap, y: 0, w: halfW, h: this._btnH,
            action: () => TM.TimeButton.step(1)
        });

        // Optional 2x3 grid of direct slot buttons (Dawn -> Midnight)
        if (SHOW_DIRECT) {
            const cols = 2;
            const cellW = Math.floor((innerW - this._gap) / cols);
            const startY = this._btnH + this._gap + 4;
            KEYS.forEach((key, i) => {
                const col = i % cols;
                const row = Math.floor(i / cols);
                list.push({
                    id: "slot_" + i,
                    slotIndex: i,
                    label: SHORT_LABELS[i],
                    x: this._pad + col * (cellW + this._gap),
                    y: startY + row * (this._slotH + this._gap),
                    w: cellW,
                    h: this._slotH,
                    action: () => TM.TimeButton.setSlot(i)
                });
            });
        }
        return list;
    };

    Sprite_TmTimeButtons.prototype.localPointer = function() {
        const pos = new Point(TouchInput.x, TouchInput.y);
        return this.worldTransform.applyInverse(pos);
    };

    Sprite_TmTimeButtons.prototype.isPointerOver = function() {
        if (!this.visible || !this.parent) return false;
        const p = this.localPointer();
        return this._buttons.some(btn => isPointInRect(p.x, p.y, btn));
    };

    Sprite_TmTimeButtons.prototype.update = function() {
        Sprite.prototype.update.call(this);
        const p = this.localPointer();
        let hovered = null;
        for (const btn of this._buttons) {
            if (isPointInRect(p.x, p.y, btn)) {
                hovered = btn;
                break;
            }
        }
        this._hoveredId = hovered ? hovered.id : null;

        if (hovered && TouchInput.isTriggered()) {
            _lastPanelClickFrame = Graphics.frameCount;
            if (!hovered.action()) {
                SoundManager.playBuzzer();
            }
        }
        this.refresh();
    };

    Sprite_TmTimeButtons.prototype.drawRoundedRect = function(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    };

    Sprite_TmTimeButtons.prototype.refresh = function() {
        const activeSlot = TM.Time ? TM.Time.slot() : 0;
        const enabled = canChange();
        const key = `${activeSlot}|${this._hoveredId}|${enabled}`;
        if (key === this._lastKey) return;
        this._lastKey = key;

        const bmp = this.bitmap;
        bmp.clear();
        const ctx = bmp.context;
        bmp.fontFace = $gameSystem.mainFontFace();

        for (const btn of this._buttons) {
            const isActive = btn.slotIndex === activeSlot;
            const isHover = btn.id === this._hoveredId && enabled;

            let bg = "rgba(38, 36, 48, 0.90)";
            let border = "rgba(255, 255, 255, 0.25)";
            let textColor = enabled ? "#f5f2eb" : "#777777";

            if (isActive) {
                bg = ACCENT_COLOR;
                border = "#fff3d6";
                textColor = "#1a1410";
            } else if (isHover) {
                bg = "rgba(74, 70, 92, 0.95)";
                border = ACCENT_COLOR;
            }

            ctx.save();
            this.drawRoundedRect(ctx, btn.x, btn.y, btn.w, btn.h, 5);
            ctx.fillStyle = bg;
            ctx.fill();
            ctx.lineWidth = isActive ? 1.5 : 1;
            ctx.strokeStyle = border;
            ctx.stroke();
            ctx.restore();

            bmp.fontSize = btn.slotIndex !== undefined ? 15 : 16;
            bmp.textColor = textColor;
            bmp.outlineWidth = isActive ? 0 : 2;
            bmp.drawText(btn.label, btn.x, btn.y, btn.w, btn.h, "center");
        }
        bmp.baseTexture.update();
    };

    //-------------------------------------------------------------------------
    // Attach directly inside TM_SplitScreen's side panel
    //-------------------------------------------------------------------------
    const _createTmSidePanel = Scene_Map.prototype.createTmSidePanel;
    if (_createTmSidePanel) {
        Scene_Map.prototype.createTmSidePanel = function() {
            _createTmSidePanel.call(this);
            const width = TM.SplitScreen.panelWidth();
            this._tmTimeButton = new Sprite_TmTimeButtons(width);
            this._tmSidePanel.addChild(this._tmTimeButton);
        };
    } else {
        console.warn("TM_TimeButton: load TM_SplitScreen and TM_Time above it.");
    }
})();