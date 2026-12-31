# The Merchant (RPG Maker MZ, by Takumi Labs)

The design reference is docs/The_Merchant_Game_Plan.docx. Task prompts are in docs/The_Merchant_Beta_Prompts.docx and docs/The_Merchant_Alpha_Prompts.docx. Discord embeds are in docs/embeds/. Where a task message conflicts with the plan, the message wins.

## Beta scope
- Beta release date: January 10, 2027. All 14 beta steps ship then. Game plan section 18 has the test rounds.
- The beta covers the shop, the tavern, Lily, crafting with special orders, hired mercenaries with turn-based battles, Lily's four-chapter story with quests, my 84 open skills, all 120 of Lily's, and a first version of heat, regulars, affection, trust, Strain and private scenes.
- I am a merchant. I never enter a dungeon and I am never in a battle. I hire mercenaries and command them in turn-based battles (MZ's own system, front view) from the shop. Their ranks and skills suit certain dungeons and monsters. No dungeon maps to walk.
- Later alphas: town square, loan, brewing, clothworking, smelting, the Potions, Clothworking and Smelting branches, named NPCs and their scenes, dialogue picker, rotation, Advertise, replay log, instruction gates, supplier unlocks, foraging, rumors, room rental and tabs.
- The shop and tavern are separate MZ maps, with a version per time of day. Both are playable.
- Station state is stored as data. Maps and side panel only display it, because unloaded maps do not run.
- Scenes on Lily's side are data beats that advance one per tick, not common events, so they never block my message window.
- No countdowns or shift timers. Walking and short visual pauses are fine.

## Current plugins (load order)
- TM_SplitScreen v0.5: side panel, swap, peek, join, call Lily
- TM_CG v0.2: layered character art (data/TM_CG.json, img/tm_cg/)
- TM_Time v0.4: slots, calendar, shift rules, fatigue
- TM_TimeButton v1.0: testing tool, off for release
- TM_Stock v0.5.1: stock, prices, restock, cash box, item icons (data/TM_Items.json, img/tm_icons/)
- TM_Shift v0.14: shop and tavern shifts, queue, orders, bed, time-of-day maps
- TM_Lily v0.6: her station, choices and pose (data/TM_Lily.json)
- TM_Skills v0.3: skill trees, XP, your stamina (data/TM_Skills.json)
- TM_Craft v0.1.5: workbench, materials, recipes, special orders (data/TM_Craft.json)
- TM_Mercs v0.1.1: notice board, hiring, ranks, trips, loot, reports (data/TM_Mercs.json)
- TM_Battle v0.1: turn-based battles for the hired crew, made from data/TM_Mercs.json at the start of the game (database ids 901 and up)
- TM_Story v0.1.4: quests, talks with Lily, journal, affection and trust, shop sign (data/TM_Story.json)
- TM_Traits v0.1.1: her traits, the stat formula, the Lily menu page (data/TM_Traits.json, table in docs/Lily_Trait_Tables.xlsx)
- TM_Outfit v0.1: Work and Showy, changed at Dawn (data/TM_Outfit.json)
- TM_Decisions v0.1: decision cards and the side panel badge (data/TM_Decisions.json)
- TM_Scenes v0.1: heat, regulars, Strain, private scenes and their setting (data/TM_Scenes.json)
- TM_UI v0.3: theme, sounds, sparkle, main menu, ledger, first-use tips (data/TM_Tips.json)

## Shared rules
- Screen 1280x720: map/main panel 960x720, side panel 320 px on the right.
- All saved data lives under $gameSystem.tm. When a save from an older version loads, fill in what is missing.
- Plugins are prefixed TM_. All planned beta plugins are built.
- Tunable numbers and lists go in plugin parameters or JSON data files.
- Mechanics come first in every release. Private scene images stay placeholders until I add my own (img/tm_scenes/). For anything else new, use placeholder images, and do not wait for art or ask me for it.
- Art in place: Lily (img/tm_cg/lily/), mercenary faces (img/faces/TM_Mercs.png), 10 monsters (img/enemies/TM_*), two battle backgrounds (img/battlebacks1/TM_*), shop sign (img/pictures/TM_ShopSign.png), workbench and notice board (img/characters/!$TM_*). Lily's outfit files are the whole figure, so TM_CG.json lists no body, hair or accessory parts; faces and overlays are drawn over the standing head and moved by "head".
- Every stat goes through one function, TM.Traits.stat(base, outfitFlat, traitMult, strain, min, max). Lily's own stats, with traits, outfit, skills and Strain, come from TM.Traits.lily(name).
- Skill effects come from TM.Skills (mod, flat and its hooks). New code keeps calling them.
- Shop customers come for a display and pick any item on it (chosen by me). Goods added by plugins go through TM.Stock.addGoods, and materials through TM.Craft.give and take.
- Mercenary matters go through TM.Mercs (deepest, reported, addStory, weaken, crewOut, onEvent; the plugin help has the list). A battle never touches the real party, gold or items.
- Affection and trust change only through TM.Story.addAffection and addTrust. Choices are TM.Story.flag values. New quests, talks and favors go in data/TM_Story.json (format in the TM_Story help). Names there are filled in from its "names" list.
- New rows in Lily's talk menu go through TM.Story.addTalkOption.
- Pages about Lily go through TM.Traits.addPage, and side panel badges through TM.Decisions.addBadge.
- The main menu, the ledger (Today, Stock, Earnings, Special orders, Mercenaries) and first-use tips belong to TM_UI. Tips are data in data/TM_Tips.json, each tied to a plugin command or a scene.
- Saving is allowed everywhere except while a crew is inside a dungeon. Anything new under $gameSystem.tm must survive a save in the middle of a shift.
- Whatever starts by itself on the map (talks, reports, scenes, cards) first checks $gameTemp._tmScene and _tmDecide, so two never overlap.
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
