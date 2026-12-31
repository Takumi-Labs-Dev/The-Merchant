# The Merchant (RPG Maker MZ, by Takumi Labs)

The design reference is docs/The_Merchant_Game_Plan.docx. Task prompts are in docs/The_Merchant_Beta_Prompts.docx and docs/The_Merchant_Alpha_Prompts.docx. Discord embeds are in docs/embeds/. Where a task message conflicts with the plan, the message wins.

## Beta scope
- Beta release date: January 10, 2027. All 14 beta steps ship then, plus step 11b (between shifts, game plan section 11b) and step 12b (UI, panel and battle redesign, section 12b, planned). Game plan section 18 has the test rounds.
- The beta covers the shop, the tavern, Lily, crafting with special orders, hired mercenaries with turn-based battles, Lily's four-chapter story with quests, things to do between shifts (tidying, window, dice, gifts, meals, Join me, closing time), my 84 open skills, all 120 of Lily's, and a first version of heat, regulars, affection, trust, Strain and private scenes.
- I am a merchant. I never enter a dungeon and I am never in a battle. I hire mercenaries and command them in turn-based battles (MZ's own system, front view) from the shop. Their ranks and skills suit certain dungeons and monsters. No dungeon maps to walk.
- Later alphas: town square, loan, brewing, clothworking, smelting, the Potions, Clothworking and Smelting branches, named NPCs and their scenes, dialogue picker, rotation, Advertise, replay log, instruction gates, supplier unlocks, foraging, rumors, room rental, tabs, and more to do between shifts.
- The shop and tavern are separate MZ maps, with a version per time of day. Both are playable.
- Station state is stored as data. Maps and side panel only display it, because unloaded maps do not run.
- Scenes on Lily's side are data beats that advance one per tick, not common events, so they never block my message window.
- No countdowns or shift timers. Walking and short visual pauses are fine.

## Current plugins (load order)
- TM_SplitScreen v0.5.2: side panel, swap, peek, join, call Lily
- TM_CG v0.2: layered character art (data/TM_CG.json, img/tm_cg/)
- TM_Time v0.4.1: slots, calendar, shift rules, fatigue
- TM_TimeButton v1.0: testing tool, off for release
- TM_Stock v0.5.1: stock, prices, restock, cash box, item icons (data/TM_Items.json, img/tm_icons/)
- TM_Shift v0.14.5: shop and tavern shifts, queue, orders, bed, time-of-day maps
- TM_Lily v0.6: her station, choices and pose (data/TM_Lily.json)
- TM_Skills v0.4.1: skill trees, XP, your stamina (data/TM_Skills.json, icons in img/tm_icons/TM_SkillIcons.png, one row per branch by "iconRow")
- TM_Craft v0.1.8: workbench, materials, recipes, special orders (data/TM_Craft.json)
- TM_Mercs v0.2.2: notice board, hiring, ranks, trips, loot, reports (data/TM_Mercs.json)
- TM_Battle v0.3.1: turn-based battles for the hired crew, made from data/TM_Mercs.json at the start of the game (database ids 901 and up)
- TM_Story v0.1.7: quests, talks with Lily, story pictures, journal, affection and trust, shop sign (data/TM_Story.json)
- TM_Traits v0.1.2: her traits, the stat formula, the Lily menu page (data/TM_Traits.json, table in docs/Lily_Trait_Tables.xlsx)
- TM_Outfit v0.1: Work and Showy, changed at Dawn (data/TM_Outfit.json)
- TM_Decisions v0.1.2: decision cards and the side panel badge (data/TM_Decisions.json)
- TM_Scenes v0.1: heat, regulars, Strain, private scenes and their setting (data/TM_Scenes.json)
- TM_Life v0.1: between shifts: tidying, window, dice, gifts, meals, Join me, closing time (data/TM_Life.json)
- TM_UI v0.4: the look of the shop (img/tm_ui, fonts/TM_*), sounds, sparkle, main menu, ledger, first-use tips (data/TM_Tips.json)

## Shared rules
- Screen 1280x720: map/main panel 960x720, side panel 320 px on the right.
- All saved data lives under $gameSystem.tm. When a save from an older version loads, fill in what is missing.
- Plugins are prefixed TM_. All planned beta plugins are built.
- Tunable numbers and lists go in plugin parameters or JSON data files.
- Mechanics come first in every release. Final art and CGs come last, just before packaging. Until then use placeholder images, and do not wait for art or ask me for it.
- Every stat goes through one function, TM.Traits.stat(base, outfitFlat, traitMult, strain, min, max). Lily's own stats, with traits, outfit, skills and Strain, come from TM.Traits.lily(name).
- Skill effects come from TM.Skills (mod, flat and its hooks). New code keeps calling them.
- Shop customers come for a display and pick any item on it (chosen by me). Goods added by plugins go through TM.Stock.addGoods, and materials through TM.Craft.give and take.
- Mercenary matters go through TM.Mercs (deepest, reported, addStory, weaken, crewOut, onEvent; the plugin help has the list). A battle never touches the real party, gold or items.
- Affection and trust change only through TM.Story.addAffection and addTrust. Choices are TM.Story.flag values. New quests, talks and favors go in data/TM_Story.json (format in the TM_Story help). Names there are filled in from its "names" list.
- New rows in Lily's talk menu go through TM.Story.addTalkOption.
- Story pictures: "image" on a line in data/TM_Story.json or in TM.Story.play lines, a 960x720 PNG in img/tm_cg/story/. Private scenes: "image" in data/TM_Scenes.json, in img/tm_scenes/. Only name files that exist, because MZ stops on a missing picture.
- Skill icons: img/tm_icons/TM_SkillIcons.png, one 96x96 cell per skill, one row per branch ("iconRow" in data/TM_Skills.json). The title picture is img/titles1/TM_Title.png, chosen in the Database under Title Screen.
- CG style: Lily as in img/tm_cg/lily, one close fixed angle, two or three things placed as on the shop or tavern map, painted like Lily, a light blur, no full rooms.
- Pages about Lily go through TM.Traits.addPage, and side panel badges through TM.Decisions.addBadge.
- Things to do between shifts live in TM_Life. Its spots (dust, window, dice) are drawn from tiles in data/TM_Life.json, so they need no events. Keep other events off those tiles. Anything that uses a time slot goes through TM.Time.advance() and waits while TM.Story.talkWaits(). TM.Shift.forecastNext promises tomorrow's customers, and TM.Tips.take(id) shows a tip once.
- The main menu, the ledger (Today, Stock, Earnings, Special orders, Mercenaries) and first-use tips belong to TM_UI. Tips are data in data/TM_Tips.json, each tied to a plugin command or a scene.
- The look: the side panel is the shop wall with Lily behind the counter, talk is written on her dress cloth, menus are books, letters and notices on a table. Everything is drawn through TM.Theme (help of TM_UI), with ink lines and flat shadows as in Lily's art. A new screen gets its paper and things in LOOKS in TM_UI.js. No gradients, glows or gold frames.
- .gitignore only lets listed folders in. Add new asset folders there.
- Saving is allowed everywhere except while a crew is inside a dungeon. Anything new under $gameSystem.tm must survive a save in the middle of a shift.
- Whatever starts by itself on the map (talks, reports, scenes, cards) first checks $gameTemp._tmScene and _tmDecide, so two never overlap.
- Lily on the map is drawn by TM_Shift, not by her event. The "Lily" event only marks where she starts and which sprite she uses. She is solid when no shift runs, steps aside when you push, and TM.Shift.lilyWaits keeps her still while she has something to say.
- The maps are parallax maps: the player sees img/layers, not the editor tiles. Place events on what the layer images show (bench 13,6 and special orders 13,5 and 14,5 in the shop, notice board 16,8 in the tavern). A usable event on a wall or table needs priority Same as characters.
- While I serve at the shop counter I stay put until I press Leave counter (Q). While I peek I am not on that map (hidden, in nobody's way, no walking): check TM.SplitScreen.isPeeking().
- Every event I can use has <tm:shine> in its Note, once per object.
- Dungeons use MZ's own monsters, animations and sounds. Their battle backgrounds are our own, one 960x720 PNG per floor in img/battlebacks1 (TM_Cave1 to 3, TM_Mine1 to 3), set by "picture", "air" (dust) and "lights" (flicker) on each floor in data/TM_Mercs.json. Without a "picture" the floor falls back to MZ's "back". They also use the elements of Database > Types ("element", "weak" and "resist" in data/TM_Mercs.json).
- Inside a window or scene, do not reuse MZ method names, and remember that activate() selects the current row again.
- All characters are adults.

## How to work
- Read the current file from this repo before changing it. Do not ask me to attach files that are here.
- js/plugins.js holds the real load order and plugin parameter values. Check it, not just the defaults.
- First list your plan and any questions, then wait for my OK.
- Reuse the functions in the existing TM_ plugins. Do not rename or rewrite them without telling me.
- If something this task needs is not built yet, use a small clearly marked stand-in.
- Give complete plugin files with MZ annotations, not fragments.
- Put changes on a new branch and open a pull request. Do not push to main.
- Do not edit maps, events or database JSON unless I ask. Give me editor setup steps instead.
- Then give me the setup steps and a test checklist. Check syntax, and tell me what you could not test inside MZ.
- When a task changes plugin versions or rules, update this file and docs/ in the same pull request.
