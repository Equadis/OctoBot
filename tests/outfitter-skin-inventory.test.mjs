import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {encode,decode,normalise,emptyOutfit} from '../docs/outfitter/state.mjs';
import {parseCatalogue,compatibility,resolveSkin,skinsForBody,bodyId,raceOfBody,SKIN_CHOICE_FIRST} from '../docs/outfitter/skins.mjs';

// The expected inventory comes from the OctoWoW in-game skin catalogue (tools/models/skin_baseline.json). skin_audit.json is what tools/models/skin_inventory.py
// wrote from the build that holds the skins: names, ids and client paths only, no game file. These tests keep the two, the links file and the page's own
// skin logic in agreement. They prove the inventory and the implementation; that each texture is the right one is a visual check (SKIN_AUDIT.md).
const read=name=>JSON.parse(readFileSync(new URL('../tools/models/'+name,import.meta.url),'utf8'));
const baseline=read('skin_baseline.json'),audit=read('skin_audit.json'),links=read('skin_links.json').links;
const RACE_ID={Human:1,Orc:2,Dwarf:3,'Night Elf':4,Undead:5,Tauren:6,Gnome:7,Troll:8,'High Elf':10};
const SEX={male:0,female:1};
// The totals as the maintainer supplied them (males, females) per race.
const EXPECTED={Human:[6,5],Dwarf:[7,5],'Night Elf':[6,4],Gnome:[2,2],'High Elf':[2,2],Orc:[8,2],Undead:[1,2],Tauren:[2,2],Troll:[3,3]};

test('the baseline lists exactly the 64 skins of the 18 race and sex combinations',()=>{
  let total=0;
  for(const [race,[males,females]] of Object.entries(EXPECTED)) {
    assert.equal(baseline.skins[race].male.length,males,`${race} male`);
    assert.equal(baseline.skins[race].female.length,females,`${race} female`);
    total+=males+females;
    for(const sex of ['male','female'])assert.equal(new Set(baseline.skins[race][sex]).size,baseline.skins[race][sex].length,`${race} ${sex} has a repeated name`);
  }
  assert.equal(total,64);
  assert.equal(Object.keys(baseline.skins).length,9,'Goblins have no shop skins');
  assert.equal(audit.skins.length,64);
});

test('every race and sex has all the skins expected of it, and none missing or broken',()=>{
  assert.equal(audit.table.length,18);
  for(const row of audit.table) {
    const [males,females]=EXPECTED[row.race];
    assert.equal(row.expected,row.sex==='male'?males:females,`${row.race} ${row.sex}`);
    assert.deepEqual([row.present,row.missing,row.broken],[row.expected,0,0],`${row.race} ${row.sex}`);
  }
  assert.equal(audit.present,64);
  const nightElfWomen=audit.skins.filter(s=>s.race==='Night Elf'&&s.sex==='female').map(s=>s.expected).sort();
  assert.deepEqual(nightElfWomen,['Mark of Nature I','Mark of Nature II','Mark of the Demon Hunter','Night Elf: Demon']);
});

test('the audit has one row per expected skin, in the expected race and sex, with the name the client uses',()=>{
  for(const [i,row] of audit.skins.entries()) {
    assert.ok(baseline.skins[row.race][row.sex].includes(row.expected),`${row.race} ${row.sex} ${row.expected}`);
    assert.equal(row.clientName,baseline.clientNames[row.expected]||row.expected);
    assert.equal(row.state,'Present',row.expected);
    assert.ok(Number.isSafeInteger(row.tokenItemId),`${row.expected} has no token`);
    assert.ok(i===audit.skins.findIndex(o=>o.race===row.race&&o.sex===row.sex&&o.expected===row.expected),'a skin is listed twice');
  }
});

test('skin ids are unique within a race and sex, and no texture stands in for two skins of one body',()=>{
  for(const race of Object.keys(EXPECTED))for(const sex of ['male','female']) {
    const rows=audit.skins.filter(s=>s.race===race&&s.sex===sex);
    assert.equal(new Set(rows.map(r=>r.skinId)).size,rows.length,`${race} ${sex}: repeated skin id`);
    assert.equal(new Set(rows.map(r=>r.texturePath.toLowerCase())).size,rows.length,`${race} ${sex}: one texture used by two skins`);
  }
});

test('every skin is for the body it says: race, sex and the viewer body id agree, and a Character texture path names the same race and sex',()=>{
  for(const row of audit.skins) {
    const race=RACE_ID[row.race],gender=SEX[row.sex];
    assert.equal(row.body,bodyId(race,gender),row.expected);
    assert.equal(raceOfBody(row.body,gender),race);
    const path=row.texturePath.replace(/\//g,'\\');
    const folder=path.match(/^Character\\([^\\]+)\\(Male|Female)\\/i);
    if(folder) {
      const expectedFolder={'Night Elf':'NightElf','High Elf':'BloodElf',Undead:'Scourge'}[row.race]||row.race;
      assert.equal(folder[1].toLowerCase(),expectedFolder.toLowerCase(),`${row.expected}: ${path}`);
      assert.equal(folder[2].toLowerCase(),row.sex,`${row.expected}: ${path}`);
    } else {
      assert.match(path,/^Textures\\BakedNpcTextures\\[^\\]+\.blp$/i,`${row.expected}: ${path}`);   // a baked shop texture names no race; its CreatureDisplayInfoExtra row does
    }
  }
});

test('every skin texture resolves to a client archive path and a file in the build',()=>{
  for(const row of audit.skins) {
    assert.match(row.texturePath,/\.blp$/i);
    assert.ok(row.archive,`${row.expected}: no archive`);
    assert.equal(row.assetInBuild,true,row.expected);
    assert.ok(['charsections','baked-npc'].includes(row.textureKind),row.textureKind);
  }
});

test('the links file agrees with the audit: each skin points at the texture the audit names, and every token in it is expected',()=>{
  const expectedTokens=new Set(audit.skins.map(s=>String(s.tokenItemId)));
  for(const token of Object.keys(links))assert.ok(expectedTokens.has(token),`token ${token} is linked but not expected`);
  for(const row of audit.skins) {
    const link=links[String(row.tokenItemId)];
    assert.ok(link,`token ${row.tokenItemId} has no link`);
    const linked=link[row.sex==='male'?'m':'f'];
    assert.equal(String(linked).replace(/\//g,'\\').toLowerCase(),row.texturePath.toLowerCase(),`${row.expected} (${row.sex})`);
    assert.ok(['high','medium','low'].includes(link.confidence),row.expected);
    assert.ok(link.basis&&link.checked,`${row.expected}: no basis or check date`);
  }
});

test('a token with a look for both sexes has one for each, and one for a single sex has only that one',()=>{
  const byToken=new Map();
  for(const row of audit.skins)byToken.set(row.tokenItemId,[...(byToken.get(row.tokenItemId)||[]),row.sex]);
  for(const [token,sexes] of byToken) {
    const inBaseline=Object.entries(baseline.skins).flatMap(([race,s])=>['male','female'].filter(sex=>s[sex].includes(audit.skins.find(r=>r.tokenItemId===token).expected)).map(sex=>`${race}:${sex}`));
    assert.equal(sexes.length,inBaseline.length,`token ${token}`);
  }
});

// What the page does with these skins: the audit rows stand in for the catalogue the service would serve.
const catalogue=parseCatalogue({skins:[...new Set(audit.skins.map(s=>s.skinId))].map((id,n)=>{
  const rows=audit.skins.filter(s=>s.skinId===id);
  return {id,name:rows[0].clientName,category:rows[0].race,races:[RACE_ID[rows[0].race]],genders:rows.map(r=>SEX[r.sex]),tokenItemId:rows[0].tokenItemId,status:'Recovered',
    mapping:{basis:rows[0].basis,confidence:rows[0].confidence},verification:{visual:rows[0].visualCheck},missing:[],
    variants:rows.map((r,k)=>({gender:SEX[r.sex],body:r.body,choiceId:SKIN_CHOICE_FIRST+n*2+k+1})),thumbnails:{}};
})});

test('each of the 64 looks is offered for its own body and refused for every other race and sex, with a reason and never a substitute',()=>{
  assert.equal(catalogue.length,40);
  for(const row of audit.skins) {
    const race=RACE_ID[row.race],gender=SEX[row.sex],skin=catalogue.find(s=>s.id===row.skinId);
    assert.ok(skinsForBody(catalogue,race,gender).some(s=>s.id===skin.id),`${row.expected} is not listed for ${row.race} ${row.sex}`);
    assert.equal(compatibility(skin,race,gender).ok,true);
    for(const [otherRace] of Object.entries(RACE_ID))for(const otherGender of [0,1]) {
      if(RACE_ID[otherRace]===race&&otherGender===gender)continue;
      const fit=compatibility(skin,RACE_ID[otherRace],otherGender);
      if(RACE_ID[otherRace]===race&&skin.variants.some(v=>v.gender===otherGender))continue;   // the other sex has its own look of the same skin
      assert.equal(fit.ok,false,`${row.expected} must not fit ${otherRace} ${otherGender}`);
      assert.ok(fit.reason.length>10);
    }
  }
});

test('a saved or shared outfit with a skin survives the link round trip, and switching race or sex drops only a skin that does not fit',()=>{
  for(const skin of catalogue) {
    for(const variant of skin.variants) {
      const outfit={...emptyOutfit(),race:variant.race,gender:variant.gender,gear:{3:47087,5:2000},skin:skin.id};
      const back=decode(encode(outfit));
      assert.deepEqual(back,normalise(outfit));
      assert.equal(back.skin,skin.id);
      assert.deepEqual(back.gear,{3:47087,5:2000},'equipment must stay when a skin is applied');
      const own=resolveSkin(catalogue,back.skin,back.race,back.gender);
      assert.equal(own.choiceId,variant.choiceId);
      assert.equal(own.problem,'');
      const other=resolveSkin(catalogue,back.skin,back.race===9?1:9,back.gender);       // a Goblin has none of these
      assert.equal(other.choiceId,0);
      assert.match(other.problem,/was removed/);
    }
  }
});

test('outfits saved before skins existed, and links naming a skin the catalogue no longer has, still load',()=>{
  const old=decode(encodeURIComponent(JSON.stringify({version:1,race:4,gender:1,gear:{3:47087},hideHead:false,hideBack:false,look:{}})));
  assert.equal(old.skin,undefined);
  assert.equal(resolveSkin(catalogue,old.skin,4,1).problem,'');
  const stale=decode(encodeURIComponent(JSON.stringify({version:1,race:4,gender:1,gear:{},skin:'skin-99999'})));
  assert.equal(stale.skin,'skin-99999');
  assert.match(resolveSkin(catalogue,stale.skin,4,1).problem,/not available/);
});

test('the client names a few more tokens than the expected inventory; they are reported, never counted',()=>{
  assert.ok(Array.isArray(audit.extraTokensInTheClientCache));
  for(const extra of audit.extraTokensInTheClientCache)assert.ok(!audit.skins.some(s=>s.tokenItemId===extra.tokenItemId));
});
