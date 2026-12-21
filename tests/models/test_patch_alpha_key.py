"""Cut-out materials (hair) must get the shader that reads the texture's alpha; needs no client files."""
import os
import struct
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tools', 'models'))
import patch_alpha_key  # noqa: E402


def model(blends):
    body = bytearray(0x78) + b''.join(struct.pack('<HH', 4, blend) for blend in blends)
    struct.pack_into('<II', body, 0x70, len(blends), 0x78)
    return b'MD21' + struct.pack('<I', len(body)) + bytes(body)


def skin(batches):
    header = bytearray(64)
    struct.pack_into('<II', header, 36, len(batches), 64)
    return bytes(header) + b''.join(struct.pack('<BbHHHHHHHHHHH', 0, 0, shader, 0, 0, 65535, material, 0, mode, 0, 0, 0, 0)
                                    for shader, material, mode in batches)


def shaders(data):
    count, offset = struct.unpack_from('<II', data, 36)
    return [struct.unpack_from('<H', data, offset + 24 * k + 2)[0] for k in range(count)]


class CutOutBatches(unittest.TestCase):
    def test_single_texture_cut_out_and_blended_batches_read_alpha(self):
        fixed = patch_alpha_key.fix_skin(model([0, 1, 2]), skin([(0, 0, 1), (0, 1, 1), (16, 2, 1), (0, 1, 2)]))
        self.assertEqual(shaders(fixed), [0, 16, 16, 0])   # solid stays, hair is fixed, two-texture batches are left alone

    def test_running_it_twice_changes_nothing(self):
        once = patch_alpha_key.fix_skin(model([1]), skin([(0, 0, 1)]))
        self.assertEqual(patch_alpha_key.fix_skin(model([1]), once), once)


if __name__ == '__main__':
    unittest.main()
