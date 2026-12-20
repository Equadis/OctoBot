"""Customisation builder. Needs the client Data folder: set OCTO_DATA_DIR (for example D:/Octowow/Data), else the tests are skipped."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools', 'models'))
import customisation  # noqa: E402

DATA = os.environ.get('OCTO_DATA_DIR')


@unittest.skipUnless(DATA and os.path.isdir(DATA), 'set OCTO_DATA_DIR to the client Data folder')
class FromClientTables(unittest.TestCase):
    def build(self, race, sex):
        import octo_mpq
        builder = customisation.Builder(octo_mpq.Client(DATA))
        return builder, builder.build(race, sex)

    def test_goblin_male_options_and_ids(self):
        builder, data = self.build(9, 0)
        names = [o['Name'] for o in data['Options']]
        self.assertEqual(names, ['Skin Color', 'Face', 'Hair Style', 'Hair Color', 'Features'])
        ids = [e['Id'] for o in data['Options'] for c in o['Choices'] for e in c['Elements']]
        self.assertEqual(len(ids), len(set(ids)))
        for key in ('Materials', 'TextureLayers', 'TextureSections'):
            self.assertTrue(data[key])
        for files in data['TextureFiles'].values():
            self.assertGreaterEqual(files[0]['FileDataId'], customisation.FIRST_TEXTURE_ID)

    def test_every_material_has_texture_files(self):
        builder, data = self.build(10, 1)
        for o in data['Options']:
            for c in o['Choices']:
                for e in c['Elements']:
                    if e['Material']:
                        self.assertIn(str(e['Material']['MaterialResourcesID']), data['TextureFiles'])


    def test_option_names_follow_the_body(self):
        import octo_mpq
        client = octo_mpq.Client(DATA)
        names = {(r, g): [o['Name'] for o in customisation.Builder(client).build(r, g)['Options']][-1] for r, g in ((9, 0), (9, 1), (10, 0), (10, 1))}
        self.assertEqual(names, {(9, 0): 'Features', (9, 1): 'Features', (10, 0): 'Facial Hair', (10, 1): 'Earrings'})

    def test_npc_only_skins_and_missing_textures_are_left_out(self):
        import octo_mpq
        client = octo_mpq.Client(DATA)
        builder = customisation.Builder(client)
        data = builder.build(10, 0)
        self.assertEqual(len(data['Options'][0]['Choices']), 11)
        self.assertEqual(len(builder.missing), 5)
        for path in builder.missing:
            self.assertFalse(client.has(path))

    def test_undead_male_has_the_clients_full_hair_and_keeps_library_ids(self):
        _, data = self.build(5, 0)
        options = {o['Name']: o for o in data['Options']}
        self.assertEqual({n: len(o['Choices']) for n, o in options.items()},
                         {'Skin Color': 6, 'Face': 10, 'Hair Style': 16, 'Hair Color': 11, 'Features': 17})
        # Saved and shared outfits hold the ids of the library's own data, so the choices it already had keep them.
        self.assertEqual([options[n]['Id'] for n in ('Skin Color', 'Face', 'Hair Style', 'Hair Color', 'Features')], [58, 59, 60, 61, 62])
        self.assertEqual([c['Id'] for c in options['Hair Style']['Choices'][:10]], list(range(17581, 17591)))
        self.assertEqual([c['Id'] for c in options['Hair Color']['Choices'][:10]], list(range(17591, 17601)))
        ids = [c['Id'] for o in data['Options'] for c in o['Choices']]
        self.assertEqual(len(ids), len(set(ids)))
        # Every hair style but the bald one has a hair texture for every colour.
        colours = {c['Id'] for c in options['Hair Color']['Choices']}
        for style in options['Hair Style']['Choices'][1:]:
            self.assertEqual({e['VariationChoiceID'] for e in style['Elements'] if e['Material'] and e['Material']['TextureTarget'] == 10}, colours)

    def test_every_original_body_has_the_clients_options_under_the_library_names_and_ids(self):
        import octo_mpq
        client = octo_mpq.Client(DATA)
        for race in range(1, 9):
            for sex in (0, 1):
                with self.subTest(race=race, sex=sex):
                    builder = customisation.Builder(client)
                    data = builder.build(race, sex)
                    library = customisation.LIBRARY[str(race * 2 - 1 + sex)]['options']
                    self.assertEqual([(o['Name'], o['Id']) for o in data['Options']], [(name, ident) for name, ident, _ in library])
                    for option, (_, _, known) in zip(data['Options'], library):
                        ids = [c['Id'] for c in option['Choices']]
                        self.assertEqual(ids[:len(known)], known[:len(ids)], option['Name'])
                    styles = sum(1 for g in builder.hair_geosets if g[1] == race and g[2] == sex)
                    self.assertEqual(len(data['Options'][2]['Choices']), styles)
                    ids = [c['Id'] for o in data['Options'] for c in o['Choices']]
                    self.assertEqual(len(ids), len(set(ids)))
                    # A hair texture for every colour on every style, bald included: beards and brows use it too.
                    hair = {(c['Id'], e['VariationChoiceID']) for c in data['Options'][2]['Choices'] for e in c['Elements']
                            if e['Material'] and e['Material']['TextureTarget'] == customisation.T_HAIR}
                    if race != 6:      # Tauren models have no hair texture slot
                        self.assertEqual(len(hair), styles * len(data['Options'][3]['Choices']))

    def test_blood_elf_skins_switch_the_eye_glow_geoset_on(self):
        _, data = self.build(10, 1)
        for choice in data['Options'][0]['Choices']:
            self.assertTrue(any(e['Geoset'] == {'GeosetType': 17, 'GeosetID': 2, 'Modifier': -1} for e in choice['Elements']))


if __name__ == '__main__':
    unittest.main()
