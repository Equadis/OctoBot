"""Gives the right shoulder of every built shoulder record its own texture (repairs builds made before custom_props.py did).

    python tools/models/patch_shoulders.py <build folder> <client Data folder>

The viewer draws a shoulder item as two models, the left one textured from `Textures` and the right one from `Textures2`. Records made before
2026-11-30 had no `Textures2`, so every OctoWoW shoulder drew its right pauldron untextured, which the viewer shows black. ItemDisplayInfo.dbc
names the right model's texture in column 4 (the same name as the left one's for 571 of 587 shoulder displays, a different one for a few, such
as the gold PvP plate whose right pauldron carries the eagle). This tool reads the column, adds the texture file when it is a new one (converted
from the client, never invented) and rewrites the record, the manifest and version.json. Records that already have `Textures2` are left alone, so
running it twice changes nothing. The build folder must be under tools/models/out or outside the repository.
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import blp  # noqa: E402
import build_overlay  # noqa: E402

OBJECT_SKIN_TYPE = '2'
SHOULDER_DIR = 'Item/ObjectComponents/Shoulder/'
FIRST_RIGHT_TEXTURE = 9750000        # a band of its own (the gear textures end near 9,707,200 and the skins start at 9,900,000), so a rebuild of either cannot collide


def right_texture_plan(left_name, right_name):
    """What the right pauldron's texture is, from the two names in ItemDisplayInfo (columns 3 and 4): 'same' (use the left one's file), 'own' (the
    right name is a different texture), or 'none' (neither column names one)."""
    left, right = (left_name or '').strip().lower(), (right_name or '').strip().lower()
    if right and right != left:
        return 'own'
    return 'same' if left else 'none'


def patched_record(record, plan, left_id, right_id):
    """The record with Textures2 set, or None when it already has one or there is nothing to set. Pure: the caller passes the texture file ids."""
    if not isinstance(record, dict) or record.get('Textures2'):
        return None
    if plan == 'none':
        return None
    texture = right_id if plan == 'own' else left_id
    if not texture:
        return None
    out = dict(record)
    out['Textures2'] = {OBJECT_SKIN_TYPE: texture}
    return out


def main(argv):
    if len(argv) != 2:
        print(__doc__)
        return 2
    folder = build_overlay.check_output_folder(argv[0])
    import helms
    import octo_mpq
    client = octo_mpq.Client(argv[1])
    info = helms.DisplayInfo(client)
    manifest_path = os.path.join(folder, 'manifest.json')
    manifest = json.load(open(manifest_path))
    taken = [int(m.group(1)) for k in manifest['files'] if (m := re.match(r'textures/(\d+)\.webp$', k))]
    next_texture = max([FIRST_RIGHT_TEXTURE - 1] + [i for i in taken if FIRST_RIGHT_TEXTURE <= i < 9800000]) + 1
    made = {}
    shoulders = os.path.join(folder, 'meta', 'armor', '3')
    changed = added = skipped = 0
    for name in sorted(os.listdir(shoulders)):
        if not re.fullmatch(r'\d+\.json', name):
            continue
        display = int(name[:-5])
        path = os.path.join(shoulders, name)
        record = json.load(open(path, encoding='utf-8'))
        row = info.rows.get(display)
        if record.get('Textures2') or not row:
            skipped += 1
            continue
        string = lambda column: info.string(row[column]) if row[column] else ''          # noqa: E731
        plan = right_texture_plan(string(3), string(4))
        left_id = (record.get('Textures') or {}).get(OBJECT_SKIN_TYPE)
        right_id = None
        if plan == 'own':
            blp_path = f'{SHOULDER_DIR}{string(4)}.blp'
            key = blp_path.lower()
            if key not in made:
                data = client.read(blp_path)
                if data is None:
                    print(f'  {display}: the client has no {blp_path}; the right pauldron keeps the left texture')
                    plan = 'same'
                else:
                    made[key] = next_texture
                    build_overlay.write(folder, f'textures/{next_texture}.webp', blp.blp_to_webp(data)[0], manifest)
                    next_texture += 1
                    added += 1
            right_id = made.get(key)
        fixed = patched_record(record, plan, left_id, right_id)
        if fixed is None:
            skipped += 1
            continue
        data = json.dumps(fixed, separators=(', ', ': ')).encode()
        build_overlay.write(folder, f'meta/armor/3/{name}', data, manifest)
        changed += 1
    version = build_overlay.compute_version(manifest['files'])
    build_overlay.write(folder, 'version.json', json.dumps({'version': version, 'files': len(manifest['files'])}).encode(), manifest)
    manifest['version'] = version
    manifest['totals'] = {'files': len(manifest['files']), 'bytes': sum(f['bytes'] for f in manifest['files'].values())}
    json.dump(manifest, open(manifest_path, 'w'), indent=1)
    uploaded = os.path.join(folder, '.uploaded.json')
    if os.path.exists(uploaded):                              # what changed must be sent again
        done = json.load(open(uploaded))
        for key, info_ in manifest['files'].items():
            if done.get(key) != info_['sha256']:
                done.pop(key, None)
        json.dump(done, open(uploaded, 'w'))
    print(f'{changed} shoulder records given a right-hand texture ({added} new texture files), {skipped} left as they were, version {version}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
