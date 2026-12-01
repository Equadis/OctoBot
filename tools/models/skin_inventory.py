"""Compares the character skins of a build with the expected inventory (skin_baseline.json) and writes the audit.

    python tools/models/skin_inventory.py <build folder> [--before <older catalogue.json>] [--json skin_audit.json] [--md SKIN_AUDIT.md]

<build folder> holds skins/catalogue.json and manifest.json (a merged build or the skins overlay). The audit says, for every expected race, sex and
skin: whether the build has it, which client file it uses and from which archive, whether that file is in the build, and how sure the link is.
Only names, ids and client paths are written; no game file is copied. Asset availability, implementation, automated checks and visual checks are
separate columns on purpose: a texture on disk is not proof that it is the right skin.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
RACES = {1: 'Human', 2: 'Orc', 3: 'Dwarf', 4: 'Night Elf', 5: 'Undead', 6: 'Tauren', 7: 'Gnome', 8: 'Troll', 9: 'Goblin', 10: 'High Elf'}
ORDER = ['Human', 'Dwarf', 'Night Elf', 'Gnome', 'High Elf', 'Orc', 'Undead', 'Tauren', 'Troll']
SEX = ('male', 'female')


def race_of(variant):
    return (variant['body'] + 1 - variant['gender']) // 2


def load_baseline(path=None):
    data = json.load(open(path or os.path.join(HERE, 'skin_baseline.json'), encoding='utf-8'))
    renames = data.get('clientNames', {})
    rows = []
    for race in ORDER:
        for sex in SEX:
            for name in data['skins'][race][sex]:
                rows.append({'race': race, 'sex': sex, 'expected': name, 'clientName': renames.get(name, name)})
    return rows


def by_name(skins):
    out = {}
    for skin in skins:
        if skin.get('tokenItemId'):
            out.setdefault(skin['name'], []).append(skin)
    return out


def classify(skin, variant, files):
    """(state, why). 'Not present' and 'Unavailable' never count as working."""
    if variant is None:
        return 'Missing', 'no look for this race and sex in the build'
    file_id = variant.get('textureFileId')
    if f'textures/{file_id}.webp' not in files:
        return 'Broken', 'the texture file is not in the build'
    texture = variant['texture']
    if (texture.get('secondFileId') and f"textures/{texture['secondFileId']}.webp" not in files):
        return 'Broken', 'the second texture file is not in the build'
    return 'Present', ''


def audit(build, baseline, before_catalogue=None):
    catalogue = json.load(open(os.path.join(build, 'skins', 'catalogue.json'), encoding='utf-8'))['skins']
    files = set(json.load(open(os.path.join(build, 'manifest.json')))['files'])
    names = by_name(catalogue)
    before_names = by_name(before_catalogue) if before_catalogue else None
    rows, seen = [], {}
    for item in baseline:
        race_id = next(k for k, v in RACES.items() if v == item['race'])
        gender = SEX.index(item['sex'])
        matches = names.get(item['clientName'], [])
        skin = next((s for s in matches if race_id in s['races']), None)
        variant = next((v for v in (skin['variants'] if skin else []) if v['gender'] == gender and race_of(v) == race_id), None)
        state, why = classify(skin, variant, files)
        row = {'race': item['race'], 'sex': item['sex'], 'expected': item['expected'], 'clientName': item['clientName'],
               'tokenItemId': skin['tokenItemId'] if skin else None, 'skinId': skin['id'] if skin else None,
               'body': variant['body'] if variant else None, 'state': state, 'why': why}
        if variant:
            texture = variant['texture']
            row |= {'texturePath': texture['path'], 'textureKind': texture['kind'], 'archive': texture.get('archive'),
                    'selectableAtCreation': bool(texture.get('selectable')), 'assetInBuild': state == 'Present',
                    'basis': skin['mapping']['basis'], 'confidence': skin['mapping']['confidence'],
                    'visualCheck': skin['verification']['visual'], 'alternates': skin['mapping'].get('alternates', []),
                    'corrected': skin['mapping'].get('corrected', {}).get('mf'[gender], '')}
        before = None
        if before_names is not None:
            old = next((s for s in before_names.get(item['clientName'], []) if race_id in s['races']), None)
            before = bool(old and any(v['gender'] == gender and race_of(v) == race_id for v in old['variants']))
        # A look that was there but pointed at the wrong texture is not "available before": skin_links.json records the correction.
        row['wrongBefore'] = bool(before and row.get('corrected'))
        row['presentBefore'] = bool(before and not row['wrongBefore']) if before is not None else None
        rows.append(row)
        seen.setdefault((item['race'], item['sex']), []).append(row)
    table = []
    for race in ORDER:
        for sex in SEX:
            group = seen[(race, sex)]
            table.append({'race': race, 'sex': sex, 'expected': len(group), 'present': sum(1 for r in group if r['state'] == 'Present'),
                          'wrongBefore': sum(1 for r in group if r['wrongBefore']),
                          'missing': sum(1 for r in group if r['state'] == 'Missing'), 'broken': sum(1 for r in group if r['state'] == 'Broken'),
                          'presentBefore': sum(1 for r in group if r['presentBefore']) if before_names is not None else None})
    expected_names = {item['clientName'] for item in baseline}
    extras = [{'tokenItemId': s['tokenItemId'], 'name': s['name'], 'races': [RACES[r] for r in s['races']], 'looks': len(s['variants'])}
              for s in catalogue if s.get('tokenItemId') and s['name'] not in expected_names]
    unlabelled = sum(1 for s in catalogue if not s.get('tokenItemId'))
    return {'expected': len(rows), 'present': sum(1 for r in rows if r['state'] == 'Present'), 'table': table, 'skins': rows,
            'extraTokensInTheClientCache': extras, 'unlabelledTextures': unlabelled}


def markdown(result):
    lines = ['# Character skin audit', '', f"Expected {result['expected']} race and sex skins (tools/models/skin_baseline.json); {result['present']} are present with their texture in the build.", '',
             '| Race | Gender | Expected | Correct before | Wrongly mapped before | Available now | Missing | Broken |', '|---|---|---:|---:|---:|---:|---:|---:|']
    for t in result['table']:
        before = '-' if t['presentBefore'] is None else t['presentBefore']
        lines.append(f"| {t['race']} | {t['sex']} | {t['expected']} | {before} | {t['wrongBefore']} | {t['present']} | {t['missing']} | {t['broken']} |")
    lines += ['', '## Skin by skin', '', '| Race | Gender | Skin | Token | Before | State | Client texture | Archive | Basis | Confidence |', '|---|---|---|---:|---|---|---|---|---|---|']
    for r in result['skins']:
        before = 'wrongly mapped' if r['wrongBefore'] else {None: '-', True: 'present', False: 'missing'}[r['presentBefore']]
        lines.append(f"| {r['race']} | {r['sex']} | {r['expected']} | {r.get('tokenItemId') or '-'} | {before} | {r['state']} | {r.get('texturePath', '-')} | "
                     f"{r.get('archive') or '-'} | {r.get('basis') or '-'} | {r.get('confidence') or '-'} |")
    if result['extraTokensInTheClientCache']:
        lines += ['', '## Tokens the client names that are not in the expected inventory', '']
        for e in result['extraTokensInTheClientCache']:
            lines.append(f"* {e['name']} (token {e['tokenItemId']}, {', '.join(e['races'])}): {'a look is linked' if e['looks'] else 'no texture linked'}")
    return '\n'.join(lines) + '\n'


def main(argv):
    if not argv or argv[0].startswith('--'):
        print(__doc__)
        return 2
    opts = {a: argv[i + 1] for i, a in enumerate(argv) if a in ('--before', '--json', '--md', '--baseline') and i + 1 < len(argv)}
    before = json.load(open(opts['--before'], encoding='utf-8'))['skins'] if '--before' in opts else None
    result = audit(argv[0], load_baseline(opts.get('--baseline')), before)
    if '--json' in opts:
        json.dump(result, open(opts['--json'], 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    if '--md' in opts:
        open(opts['--md'], 'w', encoding='utf-8').write(markdown(result))
    print(f"{result['present']} of {result['expected']} expected skins present")
    for t in result['table']:
        if t['present'] != t['expected']:
            print(' ', t)
    return 0 if result['present'] == result['expected'] else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
