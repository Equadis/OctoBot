# Character skin audit

Expected 64 race and sex skins (tools/models/skin_baseline.json); 64 are present with their texture in the build.

| Race | Gender | Expected | Correct before | Wrongly mapped before | Available now | Missing | Broken |
|---|---|---:|---:|---:|---:|---:|---:|
| Human | male | 6 | 6 | 0 | 6 | 0 | 0 |
| Human | female | 5 | 2 | 1 | 5 | 0 | 0 |
| Dwarf | male | 7 | 7 | 0 | 7 | 0 | 0 |
| Dwarf | female | 5 | 2 | 0 | 5 | 0 | 0 |
| Night Elf | male | 6 | 5 | 0 | 6 | 0 | 0 |
| Night Elf | female | 4 | 2 | 0 | 4 | 0 | 0 |
| Gnome | male | 2 | 2 | 0 | 2 | 0 | 0 |
| Gnome | female | 2 | 2 | 0 | 2 | 0 | 0 |
| High Elf | male | 2 | 2 | 0 | 2 | 0 | 0 |
| High Elf | female | 2 | 2 | 0 | 2 | 0 | 0 |
| Orc | male | 8 | 7 | 0 | 8 | 0 | 0 |
| Orc | female | 2 | 2 | 0 | 2 | 0 | 0 |
| Undead | male | 1 | 1 | 0 | 1 | 0 | 0 |
| Undead | female | 2 | 2 | 0 | 2 | 0 | 0 |
| Tauren | male | 2 | 2 | 0 | 2 | 0 | 0 |
| Tauren | female | 2 | 1 | 0 | 2 | 0 | 0 |
| Troll | male | 3 | 3 | 0 | 3 | 0 | 0 |
| Troll | female | 3 | 3 | 0 | 3 | 0 | 0 |

## Skin by skin

| Race | Gender | Skin | Token | Before | State | Client texture | Archive | Basis | Confidence |
|---|---|---|---:|---|---|---|---|---|---|
| Human | male | Mark of Death I | 81210 | present | Present | Textures\BakedNpcTextures\deathknighthumanshop.blp | patch-4.mpq | name+visual | high |
| Human | male | Mark of Frost Affinity | 83091 | present | Present | Character\Human\Male\HumanMaleSkin00_103NecroBlue.blp | patch-4.mpq | visual | medium |
| Human | male | Mark of the Dalaran Legacy | 83090 | present | Present | Character\Human\Male\HumanMale_Magic.blp | patch-4.mpq | visual | medium |
| Human | male | Mark of Fel Power | 50291 | present | Present | Character\Human\Male\HumanMaleSkin00_104WizardFel.blp | patch-4.mpq | name+visual | high |
| Human | male | Mark of the Arcane Binder | 50292 | present | Present | Character\Human\Male\HumanMaleSkin00_105WizardArcane.blp | patch-4.mpq | name+visual | medium |
| Human | male | Mark of Necromancy I | 50106 | present | Present | Textures\BakedNpcTextures\necrohumanshop.blp | patch-4.mpq | visual | medium |
| Human | female | Mark of the Dalaran Legacy | 83090 | missing | Present | Textures\BakedNpcTextures\bluefemhumanmageshop.blp | patch-4.mpq | visual | medium |
| Human | female | Mark of Azotha | 50290 | present | Present | Textures\BakedNpcTextures\azothahumanshop.blp | patch-4.mpq | name+visual | high |
| Human | female | Mark of the Arcane Binder | 50292 | missing | Present | Character\Human\Female\HumanFemaleSkin00_103Evil.blp | patch-4.mpq | name+visual | medium |
| Human | female | Mark of Necromancy I | 50106 | wrongly mapped | Present | Character\Human\Female\HumanFemaleSkin00_101.blp | patch-4.mpq | visual | medium |
| Human | female | Mark of the Scarlet Crusade | 50105 | present | Present | Textures\BakedNpcTextures\scarlethumanshop.blp | patch-4.mpq | name+visual | high |
| Dwarf | male | Mark of Death II | 81229 | present | Present | Textures\BakedNpcTextures\dwarfdeathknightshop.blp | patch-4.mpq | name | high |
| Dwarf | male | Mark of the Earthen Dwarves | 50206 | present | Present | Character\Dwarf\Male\DwarfMaleSkin00_102.blp | texture.MPQ | visual | medium |
| Dwarf | male | Mark of the Dark Iron Clan | 50205 | present | Present | Textures\BakedNpcTextures\darkironshop.blp | patch-4.mpq | name | high |
| Dwarf | male | Mark of the Wildhammer Clan I | 50204 | present | Present | Textures\BakedNpcTextures\wildhammershop1.blp | patch-4.mpq | ordinal | medium |
| Dwarf | male | Mark of the Wildhammer Clan II | 50250 | present | Present | Textures\BakedNpcTextures\wildhammershop2.blp | patch-4.mpq | ordinal | medium |
| Dwarf | male | Mark of the Wildhammer Clan III | 50251 | present | Present | Textures\BakedNpcTextures\wildhammershop3.blp | patch-4.mpq | ordinal | medium |
| Dwarf | male | Mark of the Wildhammer Clan IV | 50252 | present | Present | Textures\BakedNpcTextures\wildhammershop4.blp | patch-4.mpq | ordinal | medium |
| Dwarf | female | Mark of the Dark Iron Clan | 50205 | present | Present | Character\Dwarf\Female\DwarfFemaleSkin00_101.blp | patch-4.mpq | name | high |
| Dwarf | female | Mark of the Wildhammer Clan I | 50204 | present | Present | Character\Dwarf\Female\DwarfFemaleSkin00_100.blp | texture.MPQ | ordinal | medium |
| Dwarf | female | Mark of the Wildhammer Clan II | 50250 | missing | Present | Character\Dwarf\Female\DwarfFemaleSkin00_12.blp | patch-3.mpq | ordinal | medium |
| Dwarf | female | Mark of the Wildhammer Clan III | 50251 | missing | Present | Character\Dwarf\Female\DwarfFemaleSkin00_13.blp | patch-3.mpq | ordinal | medium |
| Dwarf | female | Mark of the Wildhammer Clan IV | 50252 | missing | Present | Character\Dwarf\Female\DwarfFemaleSkin00_15.blp | patch-3.mpq | ordinal | medium |
| Night Elf | male | Mark of Nature I | 83092 | present | Present | Textures\BakedNpcTextures\natureelfshop1.blp | patch-4.mpq | ordinal | medium |
| Night Elf | male | Mark of Nature II | 83099 | present | Present | Textures\BakedNpcTextures\natureelfshop3.blp | patch-4.mpq | visual | medium |
| Night Elf | male | Mark of Nature III | 83100 | present | Present | Textures\BakedNpcTextures\natureelfshop2.blp | patch-4.mpq | visual | medium |
| Night Elf | male | Night Elf: Demon | 61104 | present | Present | Textures\BakedNpcTextures\demonelfshop.blp | patch-4.mpq | name | high |
| Night Elf | male | Mark of the Demon Hunter | 61105 | present | Present | Character\NightElf\Male\NightElfMaleSkin00_102Illidan.blp | patch-4.mpq | name+visual | high |
| Night Elf | male | Mark of Necromancy II | 61106 | missing | Present | Textures\BakedNpcTextures\dreadlordelfshop1.blp | patch-4.mpq | visual | low |
| Night Elf | female | Mark of Nature I | 83092 | present | Present | Character\NightElf\Female\nelf_dryad0.blp | patch-3.mpq | ordinal | medium |
| Night Elf | female | Mark of Nature II | 83099 | missing | Present | Character\NightElf\Female\nelf_dryad1.blp | patch-3.mpq | visual | medium |
| Night Elf | female | Night Elf: Demon | 61104 | missing | Present | Character\NightElf\Female\NightElfFemaleSkin00_103Metamorph.blp | patch-4.mpq | name | high |
| Night Elf | female | Mark of the Demon Hunter | 61105 | present | Present | Character\NightElf\Female\NightElfFemaleSkin00_104DemonHunter.blp | patch-4.mpq | name+visual | high |
| Gnome | male | Mark of Necromancy III | 81230 | present | Present | Textures\BakedNpcTextures\necrognomeshop.blp | patch-4.mpq | name+visual | medium |
| Gnome | male | Mark of Radioactive Fallout | 50212 | present | Present | Textures\BakedNpcTextures\lepershop.blp | patch-4.mpq | visual | medium |
| Gnome | female | Mark of Necromancy III | 81230 | present | Present | Character\Gnome\Female\GnomeFemaleSkin00_100.blp | patch-4.mpq | name+visual | medium |
| Gnome | female | Mark of Radioactive Fallout | 50212 | present | Present | Character\Gnome\Female\GnomeFemaleSkin00_102Leper.blp | patch-4.mpq | visual | medium |
| High Elf | male | Mark of Magic Addiction | 81209 | present | Present | Character\BloodElf\Male\BloodElfMaleSkin00_107BloodElf.blp | patch-4.mpq | visual | high |
| High Elf | male | Mark of the Dark Ranger | 81206 | present | Present | Character\BloodElf\Male\BloodElfMaleSkin00_106DarkRanger.blp | patch-4.mpq | name | medium |
| High Elf | female | Mark of Magic Addiction | 81209 | present | Present | Character\BloodElf\Female\BloodElfFemaleSkin00_105.blp | patch-4.mpq | visual | high |
| High Elf | female | Mark of the Dark Ranger | 81206 | present | Present | Character\BloodElf\Female\BloodElfFemaleSkin00_106DarkRanger.blp | patch-4.mpq | name | medium |
| Orc | male | Orc: Blackrock II | 50220 | present | Present | Textures\BakedNpcTextures\orcmaleshop4.blp | patch-4.mpq | visual | low |
| Orc | male | Mark of the Dreadskull Clan I | 50223 | missing | Present | Character\Orc\Male\OrcMaleSkin00_106Chaos.blp | patch-4.mpq | visual | medium |
| Orc | male | Mark of the Dreadskull Clan II | 50224 | present | Present | Textures\BakedNpcTextures\orcmaleshop1.blp | patch-4.mpq | visual | low |
| Orc | male | Mark of the Dreadskull Clan III | 81255 | present | Present | Textures\BakedNpcTextures\orcmaleshop3.blp | patch-4.mpq | visual | low |
| Orc | male | Mark of the Blackrock Clan II | 50221 | present | Present | Character\Orc\Male\OrcMaleSkin00_100.blp | texture.MPQ | visual | low |
| Orc | male | Mark of Mag'har Heritage | 50209 | present | Present | Character\Orc\Male\OrcMaleSkin00_103.blp | patch-4.mpq | visual | medium |
| Orc | male | Mark of the Burning Blade | 50208 | present | Present | Textures\BakedNpcTextures\orcmaleshop2.blp | patch-4.mpq | visual | low |
| Orc | male | Mark of Blackrock Clan I | 50207 | present | Present | Textures\BakedNpcTextures\orcmaleshop6.blp | patch-4.mpq | visual | low |
| Orc | female | Mark of the Blackrock Clan II | 50221 | present | Present | Character\Orc\Female\OrcFemaleSkin00_100.blp | patch-4.mpq | visual | low |
| Orc | female | Mark of the Burning Blade | 50208 | present | Present | Character\Orc\Female\OrcFemaleSkin00_101Chaos.blp | patch-4.mpq | visual | low |
| Undead | male | Mark of Darkness | 51920 | present | Present | Character\Scourge\Male\DeathKnightMaleSkin00_00.blp | patch-4.mpq | visual | medium |
| Undead | female | Mark of Darkness | 51920 | present | Present | Textures\BakedNpcTextures\wightundeadshop.blp | patch-4.mpq | visual | medium |
| Undead | female | Undead: Blood Widow | 51921 | present | Present | Character\Scourge\Female\ScourgeBloodWidowSkin00_00.blp | patch-4.mpq | name | high |
| Tauren | male | Mark of the Grim Totem | 81256 | present | Present | Character\Tauren\Male\TaurenMaleSkin00_21GrimTotem.blp | patch-4.mpq | name | high |
| Tauren | male | Mark of the Spirit Walker | 81228 | present | Present | Textures\BakedNpcTextures\spiritwalkertaurenshop.blp | patch-4.mpq | name | medium |
| Tauren | female | Mark of the Grim Totem | 81256 | present | Present | Character\Tauren\Female\TaurenFemaleSkin00_20GrimTotem.blp | patch-4.mpq | name | high |
| Tauren | female | Mark of the Spirit Walker | 81228 | missing | Present | Character\Tauren\Female\TaurenFemaleSkin00_19.blp | patch-4.mpq | name | medium |
| Troll | male | Mark of Zul'Farrak Curse | 81208 | present | Present | Textures\BakedNpcTextures\zombietrollshop.blp | patch-4.mpq | visual | high |
| Troll | male | Mark of the Frozen Trolls | 51011 | present | Present | Character\Troll\Male\TrollMaleSkin00_101.blp | patch-4.mpq | visual | medium |
| Troll | male | Mark of the Dark Trolls | 51010 | present | Present | Character\Troll\Male\TrollMaleSkin00_100.blp | patch-4.mpq | visual | high |
| Troll | female | Mark of Zul'Farrak Curse | 81208 | present | Present | Character\Troll\Female\TrollFemaleSkin00_108.blp | texture.MPQ | visual | high |
| Troll | female | Mark of the Frozen Trolls | 51011 | present | Present | Character\Troll\Female\TrollFemaleSkin00_101.blp | patch-4.mpq | visual | medium |
| Troll | female | Mark of the Dark Trolls | 51010 | present | Present | Character\Troll\Female\TrollFemaleSkin00_100.blp | patch-4.mpq | visual | high |

## Tokens the client names that are not in the expected inventory

* Forest Troll (token 50210, Troll): no texture linked
* Sandfury Trolls (token 50211, Troll): no texture linked
* Forest Troll II (token 50225, Troll): no texture linked
