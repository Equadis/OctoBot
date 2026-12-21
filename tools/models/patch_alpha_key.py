"""Makes hair and other cut-out parts see-through where their texture says so (repairs folders built before m2v274.py did).

    python tools/models/patch_alpha_key.py <build folder>

The viewer reads a texture's alpha only for batches with shader 16. Alpha-key (blend 1) batches were written with shader 0, so the cut-out parts of
hair drew black. This rewrites those shader ids in the skin files and updates the manifest and version.json. Running it twice changes nothing. The
build folder must be under tools/models/out or outside the repository.
"""
import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_overlay  # noqa: E402
import m2v274  # noqa: E402


def fix_skin(model, skin):
    """The skin with every batch's shader set to what its material needs. `model` is the whole .m2 file."""
    body = model[8:]
    count, offset = struct.unpack_from('<II', body, 0x70)
    blends = [struct.unpack_from('<H', body, offset + 4 * k + 2)[0] for k in range(count)]
    out = bytearray(skin)
    count, offset = struct.unpack_from('<II', skin, 36)
    for k in range(count):
        at = offset + 24 * k
        material, textures = struct.unpack_from('<H', skin, at + 10)[0], struct.unpack_from('<H', skin, at + 14)[0]
        if material < len(blends) and textures <= 1:
            struct.pack_into('<H', out, at + 2, m2v274.batch_shader(blends[material], textures))
    return bytes(out)


def main(argv):
    if len(argv) != 1:
        print(__doc__)
        return 2
    folder = build_overlay.check_output_folder(argv[0])
    manifest_path = os.path.join(folder, 'manifest.json')
    manifest = json.load(open(manifest_path))
    changed = 0
    for key in sorted(k for k in manifest['files'] if k.startswith('m2/')):
        model = open(os.path.join(folder, key), 'rb').read()
        at, chunks = 0, {}
        while at + 8 <= len(model):
            size = struct.unpack_from('<I', model, at + 4)[0]
            chunks[model[at:at + 4]] = model[at + 8:at + 8 + size]
            at += 8 + size
        for skin_id in struct.unpack(f"<{len(chunks[b'SFID']) // 4}I", chunks[b'SFID']):
            name = f'skin/{skin_id}.skin'
            if name not in manifest['files']:
                continue
            skin = open(os.path.join(folder, name), 'rb').read()
            fixed = fix_skin(model, skin)
            if fixed != skin:
                build_overlay.write(folder, name, fixed, manifest)
                changed += 1
    version = build_overlay.compute_version(manifest['files'])
    build_overlay.write(folder, 'version.json', json.dumps({'version': version, 'files': len(manifest['files'])}).encode(), manifest)
    manifest['version'] = version
    manifest['totals'] = {'files': len(manifest['files']), 'bytes': sum(f['bytes'] for f in manifest['files'].values())}
    json.dump(manifest, open(manifest_path, 'w'), indent=1)
    print(f'{changed} skin files fixed, version {version}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
