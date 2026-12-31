//=============================================================================
// TM_Traits.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc [TM] v0.1.2 Lily's traits, the stat formula and her menu page.
 * @author Takumi Labs
 * @base TM_Lily
 * @base TM_Skills
 * @orderAfter TM_Lily
 * @orderAfter TM_Skills
 *
 * @help TM_Traits.js
 *
 * Load order: ..., TM_Skills, TM_Craft, TM_Mercs, TM_Battle, TM_Story,
 * TM_Traits, TM_Outfit, TM_Decisions, TM_Scenes, TM_UI.
 * Needs data/TM_Traits.json (the trait table), TM_Lily v0.6, TM_Skills v0.3.
 *
 * A new game asks for one of each pair before the first map: Shy or Bold,
 * Submissive or Dominant, Teasing or Reserved, Easily tired or Tireless. The
 * choice never changes. A save without traits asks once when it loads.
 *
 * FORMULA
 *   clamp((Base + OutfitFlat + SkillFlat) x TraitMult - StrainPenalty,
 *         Min, Max)
 *
 * MENU: adds "Lily" to the main menu. Other TM_ plugins add pages to it.
 *
 * Script calls
 *   TM.Traits.stat(base, outfitFlat, traitMult, strain, min, max)
 *   TM.Traits.lily("Charm")      one of her stats, everything included
 *   TM.Traits.mult("Charm")      TraitMult of her traits, 1 if none
 *   TM.Traits.effect("haggle")   an added effect of her traits, 0 if none
 *   TM.Traits.chosen()           true once her traits are picked
 *   TM.Traits.is("shy")          shy bold submissive dominant teasing
 *                                reserved easilyTired tireless
 *   TM.Traits.tags()             her four trait ids
 *   TM.Traits.pick(versions)     the best match from {neutral, shy, bold,
 *                                "shy+submissive", ...}
 *   TM.Traits.addPage({id, name, lines(), actions()})
 *       a page in Lily's menu. actions: [{name, right, enabled, run}]. rows:
 *       how many actions to show at once, 4 if left out
 *
 * Saved data: $gameSystem.tm.traits
 *
 * @param menuLabel
 * @text Main menu name
 * @desc Leave empty to keep Lily's page out of the main menu.
 * @type string
 * @default Lily
 *
 * @command openLily
 * @text Open Lily's page
 *
 * @command testTraits
 * @text TEST: pick traits again
 * @desc Testing only. Traits never change in the real game.
 */

var TM = TM || {};
TM.Traits = TM.Traits || {};

(() => {
    "use strict";

    const PLUGIN = "TM_Traits";
    const params = PluginManager.parameters(PLUGIN);
    const MENU_LABEL = params.menuLabel === undefined
        ? "Lily" : String(params.menuLabel);

    //-------------------------------------------------------------------------
    // Data file
    //-------------------------------------------------------------------------
    const _loadDatabase = DataManager.loadDatabase;
    DataManager.loadDatabase = function() {
        _loadDatabase.call(this);
        this.loadDataFile("$dataTmTraits", "TM_Traits.json");
    };

    const _isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        return _isDatabaseLoaded.call(this) && !!window.$dataTmTraits;
    };

    const config = () => window.$dataTmTraits;

    //-------------------------------------------------------------------------
    // Saved data: {axis id: option id}
    //-------------------------------------------------------------------------
    const state = () => {
        $gameSystem.tm = $gameSystem.tm || {};
        const d = $gameSystem.tm.traits = $gameSystem.tm.traits || {};
        d.picked = d.picked || {};
        return d;
    };

    const optionOf = (axis, id) => axis.options.find(o => o.id === id) || null;
    const optionsIn = picked => config().axes
        .map(axis => optionOf(axis, picked[axis.id])).filter(Boolean);

    TM.Traits.chosen = () =>
        optionsIn(state().picked).length === config().axes.length;
    TM.Traits.tags = () => optionsIn(state().picked).map(o => o.id);
    TM.Traits.is = id =>
        TM.Traits.tags().includes(id === "tired" ? "easilyTired" : id);

    // The version that names the most of her traits, else the neutral one
    TM.Traits.pick = versions => {
        let best = null;
        let size = 0;
        for (const key of Object.keys(versions || {})) {
            const ids = key.split("+");
            if (ids.length > size && ids.every(TM.Traits.is)) {
                best = versions[key];
                size = ids.length;
            }
        }
        return best || (versions && versions.neutral) || "";
    };

    //-------------------------------------------------------------------------
    // The one stat formula
    //-------------------------------------------------------------------------
    TM.Traits.stat = (base, outfitFlat = 0, traitMult = 1, strain = 0,
        min = 0, max = 100) => Math.max(min, Math.min(max,
        (base + outfitFlat) * traitMult - strain));

    const multIn = (picked, name) => optionsIn(picked).reduce(
        (total, o) => total * ((o.mult || {})[name] || 1), 1);
    const effectIn = (picked, key) => optionsIn(picked).reduce(
        (total, o) => total + ((o.effects || {})[key] || 0), 0);

    TM.Traits.mult = name => multIn(state().picked, name);
    TM.Traits.effect = key => effectIn(state().picked, key);

    // StrainPenalty of a stat. 0 without TM_Scenes.
    TM.Traits.penalty = name => TM.Scenes && TM.Scenes.penalty
        ? TM.Scenes.penalty(name) : 0;

    const flatOf = name => TM.Skills.flat("lily", name) +
        (TM.Outfit && TM.Outfit.flat ? TM.Outfit.flat(name) : 0);
    const lilyIn = (picked, name) => Math.round(TM.Traits.stat(
        config().base[name] || 0, flatOf(name), multIn(picked, name),
        TM.Traits.penalty(name)));

    TM.Traits.lily = name => lilyIn(state().picked, name);

    //-------------------------------------------------------------------------
    // Texts
    //-------------------------------------------------------------------------
    const archetypeIn = picked =>
        config().archetypes[picked.temperament + "+" + picked.disposition] ||
        null;

    const signed = n => (n > 0 ? "+" : "") + n;

    // The plain numbers a set of traits gives
    const previewLines = picked => {
        const stats = config().preview.map(name =>
            name + " " + lilyIn(picked, name));
        const stamina = Math.round(100 * multIn(picked, "Stamina"));
        const effects = Object.keys(config().effectNames)
            .map(key => [key, effectIn(picked, key)]).filter(([, n]) => n)
            .map(([key, n]) => config().effectNames[key] + " " + signed(n) +
                (key === "staminaCost" ? "" : "%"));
        return ["Stamina " + stamina + "%,  " + stats.join(",  "),
            effects.join(",  ")];
    };

    //=========================================================================
    // Windows shared by the TM_ pages about Lily
    //=========================================================================
    const small = Base => class extends Base {
        lineHeight() {
            return 32;
        }

        resetFontSettings() {
            super.resetFontSettings();
            this.contents.fontSize = 22;
        }
    };

    // Rows of {name, right, enabled}
    class Window_TmList extends small(Window_Selectable) {
        initialize(rect) {
            super.initialize(rect);
            this._entries = [];
        }

        setEntries(entries) {
            this._entries = entries;
            this.refresh();
            if (this.index() >= entries.length) {
                this.select(entries.length - 1);
            }
        }

        maxItems() {
            return this._entries ? this._entries.length : 0;
        }

        picked() {
            return this._entries[this.index()] || null;
        }

        isCurrentItemEnabled() {
            return !!this.picked() && this.picked().enabled !== false;
        }

        drawItem(index) {
            const entry = this._entries[index];
            const rect = this.itemLineRect(index);
            this.resetFontSettings();
            const right = entry.right ? this.textWidth(entry.right) : 0;
            this.changePaintOpacity(entry.enabled !== false);
            this.drawText(entry.name, rect.x, rect.y,
                rect.width - (right ? right + 12 : 0));
            if (right) {
                this.drawText(entry.right, rect.x, rect.y, rect.width,
                    "right");
            }
            this.changePaintOpacity(true);
        }

        select(index) {
            super.select(index);
            if (this._onMove && this._entries) this._onMove(this.picked());
        }

        cursorRight(wrap) {
            if (this._onTurn) this._onTurn(1);
            else super.cursorRight(wrap);
        }

        cursorLeft(wrap) {
            if (this._onTurn) this._onTurn(-1);
            else super.cursorLeft(wrap);
        }
    }

    // Lines of text. Long lines wrap.
    class Window_TmText extends small(Window_Base) {
        setLines(lines) {
            const key = lines.join("\n");
            if (key === this._key) return;
            this._key = key;
            this.contents.clear();
            this.resetFontSettings();
            let y = 0;
            for (const line of lines) {
                let text = "";
                for (const word of String(line).split(" ")) {
                    const longer = text ? text + " " + word : word;
                    if (text && this.textWidth(longer) > this.innerWidth) {
                        this.drawText(text, 0, y, this.innerWidth);
                        y += this.lineHeight();
                        text = word;
                    } else {
                        text = longer;
                    }
                }
                this.drawText(text, 0, y, this.innerWidth);
                y += line ? this.lineHeight() : 14;
            }
        }
    }

    TM.Traits.Windows = { List: Window_TmList, Text: Window_TmText };

    // The side of the screen the map scene's panel normally covers
    const addSide = scene => {
        if (!TM.SplitScreen || !TM.Theme || scene._tmSide) return;
        const width = TM.SplitScreen.panelWidth();
        const sprite = new Sprite(new Bitmap(width, Graphics.height));
        TM.Theme.wood(sprite.bitmap, 0, 0, width, Graphics.height);
        sprite.x = TM.SplitScreen.mapWidth();
        scene.addChild(sprite);
    };

    //=========================================================================
    // Picking her traits
    //=========================================================================
    class Scene_TmTraits extends Scene_MenuBase {
        prepare(fresh) {
            this._fresh = fresh;
        }

        needsCancelButton() {
            return false;
        }

        create() {
            super.create();
            addSide(this);
            const width = Math.min(940, Graphics.boxWidth);
            const x = Math.floor((Graphics.boxWidth - width) / 2);
            const top = this.calcWindowHeight(1, false);
            const listHeight = this.calcWindowHeight(5, true);
            const list = top + 8;
            this._title = new Window_Help(new Rectangle(x, 8, width, top));
            this._title.setText("Who is Lily? This stays for the whole game.");
            this._list = new Window_TmList(
                new Rectangle(x, list, width, listHeight));
            this._text = new Window_TmText(new Rectangle(x, list + listHeight,
                width, Graphics.boxHeight - list - listHeight - 8));
            for (const w of [this._title, this._text, this._list]) {
                this.addWindow(w);
            }
            this._picked = {};
            for (const axis of config().axes) {
                this._picked[axis.id] = axis.options[0].id;
            }
            this._sure = false;
            this._at = 0;
            this._list._onMove = () => {
                // MZ selects the same row again after every OK
                if (this._list.index() === this._at) return;
                this._at = this._list.index();
                this._sure = false;
                this.refresh();
            };
            this._list._onTurn = () => {
                if (this._list.index() < config().axes.length) this.turn();
            };
            this._list.setHandler("ok", () => this.onOk());
            this.refresh();
            this._list.select(0);
            this._list.activate();
        }

        start() {
            super.start();
            if (this._fresh) this.startFadeIn(this.fadeSpeed(), false);
        }

        turn() {
            const axis = config().axes[this._list.index()];
            const at = axis.options.findIndex(
                o => o.id === this._picked[axis.id]);
            this._picked[axis.id] =
                axis.options[(at + 1) % axis.options.length].id;
            SoundManager.playCursor();
            this.refresh();
        }

        onOk() {
            if (this._list.index() < config().axes.length) {
                this.turn();
            } else if (!this._sure) {
                this._sure = true;
                this.refresh();
            } else {
                this.finish();
                return;
            }
            this._list.activate();
        }

        refresh() {
            if (this._busy) return; // setEntries may move the cursor
            this._busy = true;
            const axes = config().axes;
            this._list.setEntries(axes.map(axis => ({ name: axis.name,
                right: axis.options.map(o => o.id === this._picked[axis.id]
                    ? "[ " + o.name + " ]" : "  " + o.name + "  ")
                    .join("     ")
            })).concat({ name: this._sure
                ? "Press again to begin. You cannot change this later."
                : "This is Lily" }));
            this._busy = false;
            const axis = axes[this._list.index()];
            const type = archetypeIn(this._picked);
            const about = axis ? optionOf(axis, this._picked[axis.id]) : null;
            this._text.setLines([type ? "\"" + type.tag + "\"" : "",
                type ? type.work : ""]
                .concat(about ? "" : [], about ? [about.name + ": " + about.up,
                    "But: " + about.down] : axes.map(a => {
                    const o = optionOf(a, this._picked[a.id]);
                    return o.name + ": " + o.up;
                }))
                .concat("", previewLines(this._picked)));
        }

        finish() {
            state().picked = Object.assign({}, this._picked);
            // Rested if the day has just begun, else only inside the new limit
            const early = TM.Time.slot() === 0 && !TM.Time.shift();
            TM.Lily.boost(early ? 9999 : 0, 0);
            if (this._fresh) SceneManager.goto(Scene_Map);
            else this.popScene();
        }
    }

    TM.Traits.Scene = Scene_TmTraits;

    // New game: before the first map
    const _commandNewGame = Scene_Title.prototype.commandNewGame;
    Scene_Title.prototype.commandNewGame = function() {
        _commandNewGame.call(this);
        if (TM.Traits.chosen()) return;
        SceneManager.goto(Scene_TmTraits);
        SceneManager.prepareNextScene(true);
    };

    // A save without traits, or a playtest that skips the title
    const mustAsk = () => !TM.Traits.chosen() && !$gameMessage.isBusy() &&
        !$gameMap.isEventRunning() && !$gamePlayer.isTransferring() &&
        !SceneManager.isSceneChanging();

    const _update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _update.call(this);
        if (this.isActive() && !this.isBusy() && mustAsk()) {
            SceneManager.push(Scene_TmTraits);
            SceneManager.prepareNextScene(false);
        }
    };

    //=========================================================================
    // Lily's pages in the menu
    //=========================================================================
    const pages = [];
    TM.Traits.addPage = page => pages.push(page);

    TM.Traits.addPage({
        id: "her", name: "About her",
        lines: () => {
            const names = optionsIn(state().picked).map(o => o.name);
            const type = archetypeIn(state().picked);
            const view = TM.Lily.view();
            const story = TM.Story && TM.Story.affection
                ? ["Affection " + TM.Story.affection() + ",  Trust " +
                    TM.Story.trust()] : [];
            return [names.join(", "), type ? "\"" + type.tag + "\"" : "",
                "", "Stamina " + view.stamina + " of " +
                Math.round(view.maxStamina) + ",  Mood " + view.mood]
                .concat(story, "", previewLines(state().picked));
        }
    });

    class Scene_TmLily extends Scene_MenuBase {
        create() {
            super.create();
            addSide(this);
            const width = Math.min(940, Graphics.boxWidth);
            const x = Math.floor((Graphics.boxWidth - width) / 2);
            const y = this.mainAreaTop();
            const height = this.mainAreaHeight();
            const left = 230;
            const bottom = this.calcWindowHeight(6, true);
            this._list = new Window_TmList(new Rectangle(x, y, left, height));
            this._text = new Window_TmText(new Rectangle(x + left, y,
                width - left, height - bottom));
            this._actions = new Window_TmList(new Rectangle(x + left,
                y + height - bottom, width - left, bottom));
            for (const w of [this._list, this._text, this._actions]) {
                this.addWindow(w);
            }
            this._list.setEntries(pages.map(p => ({ name: p.name })));
            this._list._onMove = () => this.refresh();
            this._list.setHandler("ok", () => this.onList());
            this._list.setHandler("cancel", () => this.popScene());
            this._actions.setHandler("ok", () => this.onAction());
            this._actions.setHandler("cancel", () => this.closeActions());
            this._list.select(0);
            this._list.activate();
        }

        page() {
            return pages[this._list.index()] || pages[0];
        }

        refresh() {
            const page = this.page();
            const actions = page.actions ? page.actions() : [];
            this.fitWindows(Math.min(page.rows || 4, actions.length));
            this._text.setLines(page.lines());
            this._actions.setEntries(actions);
        }

        // The text gets the room that the actions do not need
        fitWindows(rows) {
            if (rows === this._shownRows) return;
            this._shownRows = rows;
            const { y, height } = this._list;
            const bottom = rows ? this.calcWindowHeight(rows, true) : 0;
            const { x, width } = this._text;
            this._text.move(x, y, width, height - bottom);
            this._text.createContents();
            this._text._key = null;
            this._actions.visible = rows > 0;
            if (!rows) return;
            this._actions.move(x, y + height - bottom, width, bottom);
            this._actions.createContents();
        }

        onList() {
            if (this._actions.maxItems() === 0) {
                this._list.activate();
                return;
            }
            this._actions.select(0);
            this._actions.activate();
        }

        onAction() {
            this._actions.picked().run();
            this.refresh();
            this._actions.activate();
        }

        closeActions() {
            this._actions.deselect();
            this._list.activate();
        }
    }

    TM.Traits.LilyScene = Scene_TmLily;

    if (MENU_LABEL) {
        const _addOriginal = Window_MenuCommand.prototype.addOriginalCommands;
        Window_MenuCommand.prototype.addOriginalCommands = function() {
            _addOriginal.call(this);
            this.addCommand(MENU_LABEL, "tmLily", true);
        };

        const _createCommand = Scene_Menu.prototype.createCommandWindow;
        Scene_Menu.prototype.createCommandWindow = function() {
            _createCommand.call(this);
            this._commandWindow.setHandler("tmLily",
                () => SceneManager.push(Scene_TmLily));
        };
    }

    //-------------------------------------------------------------------------
    // Plugin commands
    //-------------------------------------------------------------------------
    PluginManager.registerCommand(PLUGIN, "openLily", () => {
        SceneManager.push(Scene_TmLily);
    });

    PluginManager.registerCommand(PLUGIN, "testTraits", () => {
        state().picked = {}; // the map asks again
    });
})();
