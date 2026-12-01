"""patch_shoulders.py: the rules for the right pauldron's texture, and that a record already textured is never touched."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools', 'models'))
import patch_shoulders as P  # noqa: E402

LEFT_ONLY = {'Model': 0, 'Textures': {'2': 111}, 'Textures2': None, 'ModelFiles': {'1': []}}


class RightTexturePlan(unittest.TestCase):
    def test_same_name_in_either_case_means_the_left_file(self):
        self.assertEqual(P.right_texture_plan('Shoulder_A_Blue', 'Shoulder_A_Blue'), 'same')
        self.assertEqual(P.right_texture_plan('Shoulder_A_Blue', 'shoulder_a_blue '), 'same')

    def test_an_empty_right_column_means_the_left_file(self):
        self.assertEqual(P.right_texture_plan('Shoulder_A_Blue', ''), 'same')
        self.assertEqual(P.right_texture_plan('Shoulder_A_Blue', None), 'same')

    def test_a_different_name_is_the_right_pauldrons_own_texture(self):
        self.assertEqual(P.right_texture_plan('Shoulder_Plate_A_Gold', 'Shoulder_Plate_A_GoldEagle'), 'own')
        self.assertEqual(P.right_texture_plan('', 'Shoulder_Plate_D_04Red'), 'own')

    def test_no_names_means_nothing_to_do(self):
        self.assertEqual(P.right_texture_plan('', ''), 'none')


class PatchedRecord(unittest.TestCase):
    def test_the_left_texture_is_copied_for_a_same_plan(self):
        out = P.patched_record(LEFT_ONLY, 'same', 111, None)
        self.assertEqual(out['Textures2'], {'2': 111})
        self.assertEqual(out['Textures'], {'2': 111})

    def test_an_own_plan_uses_the_new_file_and_leaves_the_left_texture(self):
        out = P.patched_record(LEFT_ONLY, 'own', 111, 222)
        self.assertEqual((out['Textures'], out['Textures2']), ({'2': 111}, {'2': 222}))

    def test_the_input_is_not_modified(self):
        P.patched_record(LEFT_ONLY, 'same', 111, None)
        self.assertIsNone(LEFT_ONLY['Textures2'])

    def test_a_record_that_has_a_right_texture_is_left_alone_so_a_second_run_changes_nothing(self):
        done = dict(LEFT_ONLY, Textures2={'2': 222})
        self.assertIsNone(P.patched_record(done, 'same', 111, None))

    def test_nothing_is_invented_without_a_texture_to_use(self):
        self.assertIsNone(P.patched_record(LEFT_ONLY, 'none', None, None))
        self.assertIsNone(P.patched_record(LEFT_ONLY, 'same', None, None))
        self.assertIsNone(P.patched_record(LEFT_ONLY, 'own', 111, None))
        self.assertIsNone(P.patched_record('not a record', 'same', 1, 1))


if __name__ == '__main__':
    unittest.main()
