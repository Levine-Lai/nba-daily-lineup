import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('review_collector', Path(__file__).with_name('collect-review.py'))
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)

class ForecastArchiveTests(unittest.TestCase):
    def setUp(self):
        self.model = {'date': '2026-11-25', 'deadline': '2026-11-24T23:45:00Z',
                      'meta': {'fetchedAt': '2026-11-24T18:00:00Z', 'recommendationMode': 'balanced'},
                      'games': [], 'rows': [{'id': 'a', 'logs': []}],
                      'lineup': ['mean'], 'survival': {'lineup': ['simulation']}}

    def test_postlock_rejected(self):
        self.assertIsNone(collector.compact(self.model, self.model['deadline'], 'test'))

    def test_recommendation_policy_preserved(self):
        self.assertEqual(collector.compact(self.model, '2026-11-24T19:00:00Z', 'test')['lineup'], ['mean'])
        del self.model['meta']['recommendationMode']
        self.assertEqual(collector.compact(self.model, '2026-11-24T19:00:00Z', 'test')['lineup'], ['simulation'])

    def test_rank_policy_archives_the_published_choice(self):
        self.model['meta']['recommendationMode'] = 'rank'
        self.model['ranking'] = {'lineup': ['rank']}
        archive = collector.compact(self.model, '2026-11-24T19:00:00Z', 'test')
        self.assertEqual(archive['policy'], 'rank')
        self.assertEqual(archive['lineup'], ['rank'])
        self.assertEqual(archive['meanLineup'], ['mean'])

    def test_future_labels_rejected(self):
        self.model['rows'][0]['logs'] = [{'dateCN': '2026-11-25'}]
        self.assertIsNone(collector.compact(self.model, '2026-11-24T19:00:00Z', 'test'))

if __name__ == '__main__':
    unittest.main()
