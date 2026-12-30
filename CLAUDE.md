# The Merchant (RPG Maker MZ, by Takumi Labs)

The design reference is docs/The_Merchant_Game_Plan.docx. Task prompts are in docs/The_Merchant_Beta_Prompts.docx. Where a task message conflicts with the plan, the message wins.

## Beta scope
- The beta covers only the shop, the tavern, Lily, my 60 open skills, all 120 of Lily's, and a first version of heat, regulars, affection, trust, Strain and private scenes.
- Later alphas: loan, dungeons, foraging, brewing, crafting, clothworking, smelting, locked skill branches, named NPCs and their scenes, rotation, Advertise, replay log, instruction gates, dialogue picker, supplier unlocks, rumors, room rental and tabs.
- The shop and tavern are separate MZ maps, with a version per time of day. Both are playable.
- Station state is stored as data. Maps and side panel only display it, because unloaded maps do not run.
- Scenes on Lily's side are data beats that advance one per tick, not common events, so they never block my message window.
- No countdowns or shift timers. Walking and short visual pauses are fine.

## Current plugins (load order)
- TM_SplitScreen v0.5: side panel, swap, peek, join, call Lily
- TM_CG v0.2: layered character art (data/TM_CG.json, img/tm_cg/)
- TM_Time v0.4: slots, calendar, shift rules, fatigue
- TM_TimeButton v1.0: testing tool, off for release
- TM_Stock v0.4: stock, prices, restock, cash box (data/TM_Items.json)
- TM_Shift v0.11: shop and tavern shifts, queue, orders, bed, time-of-day maps
- TM_Lily v0.4: her station, choices and pose (data/TM_Lily.json)
- TM_Skills v0.1: skill trees, XP, your stamina (data/TM_Skills.json)
- TM_UI v0.2: theme, sounds, sparkle

## Shared rules
- Screen 1280x720: map/main panel 960x720, side panel 320 px on the right.
- All saved data lives under $gameSystem.tm.
- Plugins are prefixed TM_. Not yet built: TM_Traits, TM_Outfit, TM_Decisions, TM_Scenes.
- Tunable numbers and lists go in plugin parameters or JSON data files.
- Final art and CGs come last in the beta, just before packaging. Until then use placeholder images, and do not wait for art or ask me for it.
- Every stat goes through one function, TM.Traits.stat(base, outfitFlat, traitMult, strain, min, max). StrainPenalty is 0 until TM_Scenes is built.
- Skill effects come from TM.Skills (mod, flat and its hooks). New code keeps calling them.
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
