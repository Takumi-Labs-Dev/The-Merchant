//=============================================================================
// TM_CG.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.2 Layered character art: pose, outfit, expression.
 * @author Takumi Labs
 * @base TM_SplitScreen
 * @orderAfter TM_SplitScreen
 *
 * @help TM_CG.js
 *
 * Builds a character picture from layers and draws it on the side panel
 * card and in the swap view. Characters, poses, outfits, expressions, the
 * state mapping and animations are all in data/TM_CG.json.
 *
 * Load order: anywhere below TM_SplitScreen (v0.5 or later).
 *
 * FILES: img/tm_cg/<character>/, every file on the same 436x572 canvas.
 *   Body, underwear and outfit: one file per pose
 *       body_base_standing.png, outfit_work_seated.png
 *   Head layers: drawn once, over the STANDING head, then moved to each
 *   pose's head position ("head" in the data file)
 *       hair_default.png, hairback_default.png, acc_ribbon.png,
 *       face_smile.png, fx_blush.png
 *   A head layer with its own drawing for one pose: add the name to
 *   "overrides" (for example "hair_default_leaning") and supply that file.
 *   It is drawn where it is, without moving.
 *   Animation frames: face_smile.png is frame 1, then face_smile_f2.png.
 *   List the loop under "frames".
 *
 * Every name listed in the data file needs its file, or MZ stops with a
 * loading error.
 *
 * SCRIPT CALLS (saved with the game)
 *   TM.CG.setPose("lily", "leaning");       standing serving leaning seated
 *   TM.CG.setOutfit("lily", "showy");       work showy
 *   TM.CG.setExpression("lily", "wink");
 *   TM.CG.setOverlays("lily", ["blush"]);   added to the state's overlays
 *   TM.CG.clear("lily");                    pose, expression and overlays
 *                                           follow her state again
 * A forced pose or expression stays until you clear it. setOutfit is kept
 * by clear; pass null to any setter to reset just that one.
 *
 * FOR OTHER PLUGINS
 *   TM.CG.outfit(characterId)         the chosen outfit id
 *   TM.CG.draw(bitmap, x, y, width, height, characterId, state)
 *   TM.CG.stamp(characterId, state)   changes when the picture would change
 *   TM.CG.current(characterId, state) pose, expression, outfit, overlays
 *
 * Saved data: $gameSystem.tm.cg
 *
 * @param animate
 * @text Animation loops
 * @type boolean
 * @default true
 *
 * @command setPose
 * @text Set pose
 * @arg character
 * @default lily
 * @arg pose
 * @type select
 * @option (follow state)
 * @value
 * @option standing
 * @option serving
 * @option leaning
 * @option seated
 * @default standing
 *
 * @command setOutfit
 * @text Set outfit
 * @arg character
 * @default lily
 * @arg outfit
 * @desc An outfit id from data/TM_CG.json. Empty = the default.
 * @default work
 *
 * @command setExpression
 * @text Set expression
 * @arg character
 * @default lily
 * @arg expression
 * @desc An expression id from data/TM_CG.json. Empty = follow state.
 * @default smile
 *
 * @command clear
 * @text Follow state again
 * @arg character
 * @default lily
 */

var TM = TM || {};
TM.CG = TM.CG || {};

(() => {
    "use strict";

    const PLUGIN = "TM_CG";
    const params = PluginManager.parameters(PLUGIN);
    const ANIMATE = String(params.animate || "true") !== "false";

    //-------------------------------------------------------------------------
    // Data file
    //-------------------------------------------------------------------------
    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmCg", "TM_CG.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmCg;
    };

    const config = () => window.$dataTmCg;
    const character = id => config().characters[id] || null;

    //-------------------------------------------------------------------------
    // Saved choices (plain objects only)
    //-------------------------------------------------------------------------
    const saved = id => {
        const cg = $gameSystem && $gameSystem.tm && $gameSystem.tm.cg;
        return (cg && cg[id]) || {};
    };

    // Returns false, with a console warning, for a name that does not exist
    const save = (id, key, value, allowed) => {
        const data = character(id);
        const list = data && allowed(data);
        const values = Array.isArray(value) ? value : [value];
        const empty = value === null || value === undefined || value === "";
        if (!data || (!empty && !values.every(v => list.includes(v)))) {
            console.warn("TM_CG: unknown " + key + " for " + id + ": " +
                value);
            return false;
        }
        $gameSystem.tm = $gameSystem.tm || {};
        const cg = $gameSystem.tm.cg = $gameSystem.tm.cg || {};
        const mine = cg[id] = cg[id] || {};
        if (empty) delete mine[key];
        else mine[key] = Array.isArray(value) ? value.slice() : value;
        return true;
    };

    TM.CG.setPose = (id, pose) =>
        save(id, "pose", pose, () => config().poses);
    TM.CG.setOutfit = (id, outfit) =>
        save(id, "outfit", outfit, data => data.outfits);
    TM.CG.setExpression = (id, expression) =>
        save(id, "expression", expression, data => data.expressions);
    TM.CG.setOverlays = (id, overlays) =>
        save(id, "overlays", overlays, data => data.overlays);
    TM.CG.clear = id => {
        TM.CG.setPose(id, null);
        TM.CG.setExpression(id, null);
        TM.CG.setOverlays(id, null);
    };

    //-------------------------------------------------------------------------
    // What to show
    //-------------------------------------------------------------------------
    TM.CG.outfit = id => {
        const data = config() && character(id);
        return saved(id).outfit || (data ? data.outfit : null);
    };

    // TM_Lily saves the pose of her shift; other states use the data file
    const savedPose = (id, state) => id === "lily" && state !== "wander" &&
        state !== "joined" && TM.Lily && TM.Lily.pose && TM.Time &&
        TM.Time.day ? TM.Lily.pose() : null;

    // She is tired below TM_Lily's limit
    const isTired = id => {
        if (id !== "lily" || !(TM.Lily && TM.Lily.view && TM.Time &&
            TM.Time.day && TM.Shift)) return false;
        const limit = PluginManager.parameters("TM_Lily").tiredBelow;
        return TM.Lily.view().stamina < Number(limit || 20);
    };

    TM.CG.current = (id, state) => {
        const data = character(id);
        const base = data.states[state] || data.states.idle;
        const mine = saved(id);
        const overlays = [...(base.overlays || []), ...(mine.overlays || [])];
        if (data.tiredOverlay && isTired(id)) {
            overlays.push(data.tiredOverlay);
        }
        return {
            pose: mine.pose || savedPose(id, state) || base.pose,
            expression: mine.expression || base.expression,
            outfit: mine.outfit || data.outfit,
            overlays: [...new Set(overlays)],
            opacity: base.opacity === undefined ? 255 : base.opacity
        };
    };

    // One entry per picture to draw: its name, offset and animation loop
    const layers = (id, look) => {
        const data = character(id);
        const list = [];
        for (const layer of config().layerOrder) {
            const names = layer === "outfit" ? [look.outfit]
                : layer === "face" ? [look.expression]
                : layer === "fx" ? look.overlays
                : [data.parts[layer]];
            for (const name of names) {
                if (!name) continue;
                let file = layer + "_" + name;
                let offset = [0, 0];
                if (config().poseLayers.includes(layer) ||
                    (data.overrides || []).includes(file + "_" + look.pose)) {
                    file += "_" + look.pose;
                } else {
                    offset = data.head[look.pose] || offset;
                }
                list.push({ file, offset,
                    loop: (data.frames || {})[file] || null });
            }
        }
        return list;
    };

    const frameFile = (file, number) =>
        number > 1 ? file + "_f" + number : file;

    const fileNow = part => {
        const loop = part.loop;
        if (!loop || !ANIMATE) return part.file;
        const step = Math.floor(Graphics.frameCount * (loop.fps || 8) / 60);
        return frameFile(part.file,
            loop.sequence[step % loop.sequence.length]);
    };

    const load = (id, file) => ImageManager.loadBitmap(
        config().folder + character(id).folder + "/", file);

    // Asks for every frame at once, so a loop never shows a gap
    const isReady = (id, parts) => parts.map(part => {
        const numbers = part.loop && ANIMATE ? part.loop.sequence : [1];
        return [...new Set(numbers)]
            .map(n => load(id, frameFile(part.file, n)).isReady())
            .every(Boolean);
    }).every(Boolean);

    TM.CG.stamp = (id, state) => {
        if (!config() || !character(id)) return "";
        const look = TM.CG.current(id, state);
        const parts = layers(id, look);
        return [isReady(id, parts), look.pose, look.opacity,
            ...parts.map(fileNow)].join(",");
    };

    //-------------------------------------------------------------------------
    // Drawing
    //-------------------------------------------------------------------------
    let scratch = null; // one full canvas, reused for every composite

    const compose = (id, parts) => {
        const { width, height } = config().canvas;
        if (!scratch) scratch = new Bitmap(width, height);
        scratch.clear();
        for (const part of parts) {
            const source = load(id, fileNow(part));
            scratch.blt(source, 0, 0, source.width, source.height,
                part.offset[0], part.offset[1]);
        }
        return scratch;
    };

    // A wide box gets the card crop (head to hips), a tall one the whole
    // figure. Either is fitted inside the box, standing on its bottom edge.
    TM.CG.draw = (bitmap, x, y, w, h, id, state) => {
        if (TM.Theme) TM.Theme.frame(bitmap, x, y, w, h);
        else bitmap.fillRect(x, y, w, h, "#2c2620");
        if (!config() || !character(id)) return;
        const data = character(id);
        const look = TM.CG.current(id, state);
        const parts = layers(id, look);
        if (!isReady(id, parts)) return; // the stamp changes once loaded
        const whole = Object.assign({ x: 0, y: 0 }, config().canvas);
        const crop = w / h >= config().cardAspect ? data.card : whole;
        const scale = Math.min(w / crop.width, h / crop.height);
        const width = Math.round(crop.width * scale);
        const height = Math.round(crop.height * scale);
        const picture = compose(id, parts);
        bitmap.paintOpacity = look.opacity;
        bitmap.blt(picture, crop.x, crop.y, crop.width, crop.height,
            x + Math.floor((w - width) / 2), y + h - height, width, height);
        bitmap.paintOpacity = 255;
        if (data.placeholder) {
            bitmap.fontFace = $gameSystem.mainFontFace();
            bitmap.fontSize = 12;
            bitmap.textColor = TM.Theme
                ? TM.Theme.color("#a89c88") : "#a89c88";
            bitmap.drawText("PLACEHOLDER ART", x, y + h - 18, w - 6, 16,
                "right");
            bitmap.textColor = "#ffffff";
        }
    };

    // Replaces TM_SplitScreen's drawn placeholder; same arguments
    if (TM.SplitScreen) {
        TM.SplitScreen.drawLily = (bitmap, x, y, w, h, state) =>
            TM.CG.draw(bitmap, x, y, w, h, "lily", state);
    } else {
        console.warn("TM_CG: move it below TM_SplitScreen in the list.");
    }

    //-------------------------------------------------------------------------
    // Plugin commands
    //-------------------------------------------------------------------------
    const who = args => String(args.character || "lily");
    PluginManager.registerCommand(PLUGIN, "setPose",
        args => TM.CG.setPose(who(args), args.pose));
    PluginManager.registerCommand(PLUGIN, "setOutfit",
        args => TM.CG.setOutfit(who(args), args.outfit));
    PluginManager.registerCommand(PLUGIN, "setExpression",
        args => TM.CG.setExpression(who(args), args.expression));
    PluginManager.registerCommand(PLUGIN, "clear",
        args => TM.CG.clear(who(args)));
})();
