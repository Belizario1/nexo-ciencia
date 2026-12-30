import math
import time
import unittest

from apps.api.app.algorithms import SearchEngine
from apps.api.app.graph import AtlasGraph, THRESHOLD
from apps.api.app.repository import project, SOURCE


class AtlasTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.docs = project(SOURCE)
        cls.engine = SearchEngine(cls.docs)
        start = time.perf_counter()
        cls.graph = AtlasGraph(cls.engine)
        cls.elapsed = time.perf_counter() - start

    def test_catalog_and_groups(self):
        result = self.graph.public()
        self.assertEqual(len(result["nodes"]), 150)
        self.assertEqual(sum(g["count"] for g in result["groups"]), 150)
        self.assertEqual({n["research"]["id"] for n in result["nodes"]}, set(self.engine.documents))
        for node in result["nodes"]:
            self.assertTrue(all(math.isfinite(p) for p in node["position"]))
            self.assertEqual(node["position"][2], node["degree"] * 8)
            if node["group"] != "other":
                self.assertIn(node["group"], node["research"]["categories"])

    def test_weights_and_adjacency(self):
        self.assertEqual(len(set((e.source,e.target) for e in self.graph.edges)),len(self.graph.edges))
        for e in self.graph.edges:
            self.assertLess(e.source,e.target)
            self.assertGreaterEqual(e.weight,THRESHOLD)
            self.assertLessEqual(e.weight,1)
            a,b=self.engine.vectors[e.source],self.engine.vectors[e.target]
            self.assertAlmostEqual(e.weight,sum(a[t]*b[t] for t in a.keys() & b.keys()),places=4)
            self.assertTrue(set(e.terms)<=a.keys() & b.keys())
            self.assertIn(e,self.graph.adjacency[e.source])
            self.assertIn(e,self.graph.adjacency[e.target])
        for identity in self.graph.ids:
            weights=[e.weight for e in self.graph.adjacency[identity]]
            self.assertEqual(weights,sorted(weights,reverse=True))

    def test_reproducibility_and_isolates(self):
        self.assertEqual(self.graph.public(),AtlasGraph(SearchEngine(list(reversed(self.docs)))).public())
        self.assertEqual(self.graph.public()["isolated"],sum(not es for es in self.graph.adjacency.values()))

    def test_stats(self):
        print(f"Atlas real: {len(self.graph.ids)} nodes, {len(self.graph.edges)} edges, "
              f"{self.graph.public()['isolated']} isolated; build {self.elapsed:.3f}s")
        self.assertGreater(len(self.graph.edges),0)


if __name__ == "__main__":
    unittest.main()
