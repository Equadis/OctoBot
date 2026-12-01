# Character skin inventory and the black right shoulder (audit of 2026-11-30)

Scope: the 64 expected race and sex skins, and the equipment rendering bug where one shoulder (usually the right) is drawn black. Nothing here was deployed:
the live bucket, Worker and website are unchanged. Converted client files are not in this repository; the screenshots named below are kept locally for the same reason.

Evidence is labelled in four separate kinds. **Asset** = the file is in the client and in the build. **Implemented** = the build's catalogue and records point at it.
**Automated** = a test or the headless regression passes. **Visual** = I compared a real render with the shop's own picture or with the other side of the model.
An asset on disk is never counted as a fix by itself.

## 1. Skin inventory, before and after

The expected inventory (as supplied) is `skin_baseline.json`. Before = the live catalogue of build `3d17559b097507f6`; after = the rebuilt catalogue (`SKIN_AUDIT.md` has every row).

| Race | Gender | Expected | Correct before | Wrongly mapped before | Now | Missing now | Broken now |
|---|---|---:|---:|---:|---:|---:|---:|
| Human | male | 6 | 6 | 0 | 6 | 0 | 0 |
| Human | female | 5 | 2 | 1 | 5 | 0 | 0 |
| Dwarf | male | 7 | 7 | 0 | 7 | 0 | 0 |
| Dwarf | female | 5 | 2 | 0 | 5 | 0 | 0 |
| Night Elf | male | 6 | 5 | 0 | 6 | 0 | 0 |
| Night Elf | female | 4 | 2 | 0 | 4 | 0 | 0 |
| Gnome | male / female | 2 / 2 | 2 / 2 | 0 | 2 / 2 | 0 | 0 |
| High Elf | male / female | 2 / 2 | 2 / 2 | 0 | 2 / 2 | 0 | 0 |
| Orc | male | 8 | 7 | 0 | 8 | 0 | 0 |
| Orc | female | 2 | 2 | 0 | 2 | 0 | 0 |
| Undead | male / female | 1 / 2 | 1 / 2 | 0 | 1 / 2 | 0 | 0 |
| Tauren | male | 2 | 2 | 0 | 2 | 0 | 0 |
| Tauren | female | 2 | 1 | 0 | 2 | 0 | 0 |
| Troll | male / female | 3 / 3 | 3 / 3 | 0 | 3 / 3 | 0 | 0 |
| **Total** | | **64** | **53** | **1** | **64** | **0** | **0** |

Before, 54 looks were listed, one of them (Necromancy I, woman) wired to the wrong texture, and 10 were missing. The shop's own pictures agree with the expected sexes:
a token that has a `_1` and a `_2` picture in `Interface\ShopFrame\entries` is for both sexes (the shop code, `Turtle_ShopUI.lua`, picks `<token>_<sex>` when the entry is not
sex-locked), a token with one picture is for one sex. All 40 tokens match the expected inventory on that test.

## 2. Skin-level audit: what changed

| Race and sex | Skin | Token | Client texture | Archive | Kind | Evidence | Was |
|---|---|---:|---|---|---|---|---|
| Human woman | Dalaran Legacy | 83090 | `Textures\BakedNpcTextures\bluefemhumanmageshop.blp` | patch-4.mpq | baked shop texture | face with the cyan band across the eyes, tan skin, as in the shop picture | missing |
| Human woman | Arcane Binder | 50292 | `Character\Human\Female\HumanFemaleSkin00_103Evil.blp` | patch-4.mpq | CharSections row, flag 1 | glowing purple eyes and lips on tan skin | missing |
| Human woman | Necromancy I | 50106 | `Character\Human\Female\HumanFemaleSkin00_101.blp` | patch-4.mpq | CharSections row, flag 1 | pale grey with dark eye make-up and tear streak | **wrongly mapped** (103Evil, which is the Arcane Binder's) |
| Dwarf woman | Wildhammer II | 50250 | `Character\Dwarf\Female\DwarfFemaleSkin00_12.blp` | patch-3.mpq | CharSections row, selectable at creation | purple eye shadow, blue slashes on the shoulders | missing |
| Dwarf woman | Wildhammer III | 50251 | `Character\Dwarf\Female\DwarfFemaleSkin00_13.blp` | patch-3.mpq | same | blue mask across the eyes, slanted stripes on the forearms | missing |
| Dwarf woman | Wildhammer IV | 50252 | `Character\Dwarf\Female\DwarfFemaleSkin00_15.blp` | patch-3.mpq | same | Greek-key arm bands; `_14` is a look-alike | missing |
| Night Elf man | Necromancy II | 61106 | `Textures\BakedNpcTextures\dreadlordelfshop1.blp` | patch-4.mpq | baked shop texture | pale lavender-grey skin; **low** confidence (`NightElfMaleSkin00_103Dreadlord` has the same skin) | unavailable |
| Night Elf woman | Nature II | 83099 | `Character\NightElf\Female\nelf_dryad1.blp` | patch-3.mpq | CharSections row, flag 1 | green skin with leaf marks | missing |
| Night Elf woman | Night Elf: Demon | 61104 | `Character\NightElf\Female\NightElfFemaleSkin00_103Metamorph.blp` | patch-4.mpq | same | the only black Night Elf woman | missing |
| Orc man | Dreadskull I | 50223 | `Character\Orc\Male\OrcMaleSkin00_106Chaos.blp` | patch-4.mpq | same | red skin with green eyes and a green mouth glow | unavailable |
| Tauren woman | Spirit Walker | 81228 | `Character\Tauren\Female\TaurenFemaleSkin00_19.blp` | patch-4.mpq | same | the woman's own flagged row beside the man's `_19`; weakest match (see section 9) | missing |

Every texture is an unmodified file of the OctoWoW client (patch precedence read newest first by `octo_mpq.Client`; the archive column is the winner). No texture was recoloured,
invented or taken from outside the client. The female Wildhammer skins are CharSections rows that the creation screen also offers (colours 9 to 12); the shop skin uses the
same file, so those four are reachable both ways. Each skin is a **texture replacement** on the ordinary race model: no skin in this inventory needs its own M2, geoset or attachment.
Explanation of the Wildhammer set: `DwarfFemaleSkin00_100` is Wildhammer I (linked before), `_12`, `_13` and `_15` are II to IV, and `_14` is left over.

## 3. Verification of the skins

* **Asset**: all 64 looks resolve to a texture file that is in the build (`skin_inventory.py`, committed result `skin_audit.json`).
* **Implemented**: `skins.py build` writes them; the page's own skin logic accepts each only for its race and sex (tests below).
* **Automated**: `tests/outfitter-skin-inventory.test.mjs` (12 tests) and the 64-render run: all 64 labelled looks rendered in the real viewer with no failed request and no script error.
* **Visual**: every new or corrected look was compared with the shop picture of its token and sex (face crops and full renders). Confidence per skin is in `SKIN_AUDIT.md`.
  The client does not say which token applies which texture (the server does), so a link is evidence, not proof; the page already labels low and medium matches.

## 4. Recovered assets

Section 2 lists each file and the archive it came from. Besides the textures: three additional right-hand shoulder textures were converted from the client
(`Item\ObjectComponents\Shoulder\Shoulder_Plate_PVPAlliance_B_01Gold_Eagle(Right)`, `Shoulder_Plate_PVPAlliance_A_01GoldEagle`, `Shoulder_Plate_D_04Red`), see below.

## 5. Root cause of the black shoulder

The viewer draws a shoulder item as two models and textures the second one from the record's `Textures2` field. Zam's own shoulder records fill it (281 of 291 identical to
`Textures`, 4 deliberately different). The records `custom_props.py` built for OctoWoW's own shoulders (249 records, 296 displays that Zam does not have) set
`Textures2` to `null`, so the right pauldron had **no texture** and was drawn black. The builder read only `ItemDisplayInfo.dbc` column 3 (the left model's texture) and ignored
column 4, which is the right model's own texture (identical to column 3 for 571 of 587 shoulder displays, different for a few such as the gold PvP plate whose right pauldron carries the eagle).

Checked, not the cause: left and right model selection (two distinct models, `ExtraData` 0 and 1, in all 587 two-model records of the 594 shoulder items that use our own records), mirroring or winding (both models
are real files, not mirrored copies), shared materials (each model has its own), case-sensitive paths, MPQ precedence, and asynchronous loading (the loaded pictures are stable).

A second effect of the same cause: with no `Textures2` the viewer never cleared the right pauldron, so swapping one shoulder for another left the old item's texture on the right
(the regression below measures it: after the swap the deployed build differs from a fresh load by 31.6 against 54.2 for a different item; with the fix 0.4 against 67.0).

## 6. The fix

* `tools/models/custom_props.py`: a shoulder record gets `Textures` from column 3 and `Textures2` from column 4 (the left file when column 4 is empty or names the same texture).
  Asymmetric shoulders keep their own right texture; a missing right file falls back to the left one and is reported in `missing_textures`.
* `tools/models/patch_shoulders.py`: repairs an already built folder (the deployed build is one) from the client's own table: 246 records changed, 3 new texture files in a band
  of their own (9,750,000 up), 3 records left alone; a second run changes nothing. The Worker needs no change: it already serves the bucket's record when Zam has none.
* No lighting, culling or colour workaround was added. Nothing was duplicated from the working shoulder unless the client's own table says the right texture is the same file.

## 7. Other equipment problems

Found and fixed with the same change:
* The Combatant's Lamellar Pauldrons, Combatant's Plate Shoulderguards and similar PvP plates drew **no right pauldron** (invisible against the background) because it had no texture; with column 4 it shows the eagle design.
* The old shoulder's texture persisting on the right after a swap (section 5).

Checked and clean (headless regression, `equipment_regression.mjs`): equipment stays applied through every skin of the body (6 of 6), the same four items are applied on all 20 bodies
after switching race and sex, no failed request or script error.

Found and **not** fixed (documented in section 9): item ids above 1,000,000, items the public database gives no display id, and a black glow quad behind the Field Marshal's silk pauldrons.

## 8. Test results

| What | Where | Result |
|---|---|---|
| Skin inventory, 18 combinations, 64 skins, ids, compatibility, paths, saved and shared outfits, race and sex switching | `tests/outfitter-skin-inventory.test.mjs` | 12 pass |
| Existing skin logic | `tests/outfitter-skins.test.mjs` | 12 pass |
| Shoulder records, left and right textures, asymmetric shoulders, fallbacks | `tests/models/test_custom_props.py`, `tests/models/test_patch_shoulders.py` | pass (all of `tests/models`: 102 run, 20 skipped without a client folder) |
| Worker | `cloudflare/population` `npm test` | pass |
| Headless regression on the **deployed** build | `tools/models/equipment_regression.mjs` | skins, bodies pass; **FAIL**: swap colours, black silhouette (Netherwind Epaulets 1.9% pure black), two-pauldron coverage (Combatant's, right half 4,036 against 14,358 changed pixels) |
| Headless regression on the **fixed** build | same | all 7 checks pass (0 pure-black pixels; both pauldrons drawn in all 10 two-pauldron cases; swap 0.4 against 67.0) |
| Overlay validation | `validate_overlay.py` | 23,619 files, 0 unsound, 0 orphans, 690 missing texture references, **the same 690 as the deployed build** |

Screenshots (kept locally, not committed): `shoulder_before_after.png` (Netherwind Epaulets and the two Combatant's sets, deployed against fixed) and the contact sheets of all 64 skins
in `D:\Octowow\.eco-work\skins\audit` (`sheets4`, `eqreg-before`, `eqreg-after`).

## 9. Unresolved

* **Spirit Walker, woman** (and the man): the old shop picture (`81228`) is a pale blue-white tauren, the two current pictures (`_1`, `_2`) show brown fur under sunset light.
  `TaurenFemaleSkin00_19` / the man's baked texture match the old picture; the client has no brown flagged skin. Medium confidence, flagged as such.
* **Necromancy II** is a low-confidence match (`dreadlordelfshop1`); the picture's gold eye glow is not in any texture. The six Orc looks marked Probable are unchanged.
* **Three more tokens** the client names but the expected inventory does not: Forest Troll (50210), Sandfury Trolls (50211), Forest Troll II (50225). No texture is linked; they stay listed as unavailable.
* **Items with ids above 1,000,000** (4,708 in the item cache) are refused by the Worker and by `state.mjs` by design; Stormrage Mantle (1018833) and Darkmantle Spaulders (1022814) therefore do not render.
  Items whose database page has no Display ID (Giantstalker's Epaulets 134118) have no appearance either; the client's item cache holds their display ids, a fallback table could use them. Not changed here.
* **Field Marshal's Silk Spaulders** show black translucent quads behind the spikes from behind. The model and record are Zam's own files served unchanged, so this is the upstream viewer's handling of that model, not data this project produced.
* **690 texture references** in the converted models point at files the build lacks; identical in the deployed build, so not a regression, and not investigated here.

## 10. To put this live (not done)

Rebuild the skins overlay (`skins.py build`), merge it with the official build (`merge_overlays.py`), run `patch_shoulders.py` on the merged folder and `validate_overlay.py`, then upload with the usual guards
(`--owner-confirmed <build> --backup <dir>`, version last). Against the deployed build this changes 486 files (7.7 MB): 246 shoulder records, 220 textures (the skin textures and thumbnails are numbered in the order
they are used, so adding looks renumbers the 9,900,000 band; the old catalogue and the new one must not be mixed, which is why `version.json` goes last), 18 skin choice files, the catalogue and `version.json`. Nothing is removed from the bucket.
