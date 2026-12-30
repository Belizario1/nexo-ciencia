import math
import unittest

from fastapi.testclient import TestClient
from apps.api.app.graph import Edge
from apps.api.app.routes import RouteFinder
from apps.api.app.main import app


def edge(a, b, weight):
    return Edge(a, b, weight, ("shared",))


class RouteTests(unittest.TestCase):
    def setUp(self):
        self.finder = RouteFinder(["a", "b", "c", "d", "e", "isolated"], [
            edge("a", "d", .2), edge("a", "b", .95), edge("b", "c", .95),
            edge("c", "d", .95), edge("b", "e", .9), edge("e", "c", .9),
        ])

    def test_two_algorithms_and_metrics(self):
        pair = self.finder.compare("a", "d")
        self.assertEqual(pair["bfs"]["nodes"], ["a", "d"])
        self.assertEqual(pair["dijkstra"]["nodes"], ["a", "b", "c", "d"])
        self.assertEqual(pair["dijkstra"]["hops"], 3)
        self.assertEqual(pair["dijkstra"]["cost"], .15)
        self.assertEqual(pair["dijkstra"]["average_similarity"], .95)
        self.assertEqual(pair["dijkstra"]["steps"][0]["terms"], ["shared"])

    def test_no_path_and_isolated(self):
        for method in (self.finder.bfs, self.finder.dijkstra):
            self.assertIsNone(method("a", "isolated"))
            self.assertIsNone(method("isolated", "a"))
            self.assertEqual(method("isolated", "isolated"),
                             {"nodes": ["isolated"], "steps": [], "hops": 0,
                              "cost": 0.0, "average_similarity": None})

    def test_reverse_preserves_undirected_edge(self):
        result = self.finder.dijkstra("d", "a")
        self.assertEqual(result["nodes"], ["d", "c", "b", "a"])
        self.assertEqual(result["steps"][0]["source"], "d")
        self.assertEqual(result["steps"][0]["target"], "c")

    def test_equal_cost_zero_cycle_and_tie(self):
        graph = RouteFinder(["a", "b", "c", "d"], [
            edge("a", "c", 1), edge("a", "b", 1), edge("b", "c", 1),
            edge("b", "d", .8), edge("c", "d", .8),
        ])
        for method in (graph.bfs, graph.dijkstra):
            self.assertEqual(method("a", "d")["nodes"], ["a", "b", "d"])
        self.assertEqual(graph.dijkstra("a", "d")["cost"], .2)

    def test_reject_invalid_similarity_and_unknown_id(self):
        for value in (math.nan, math.inf, -.1, 1.01):
            with self.assertRaises(ValueError):
                RouteFinder(["a", "b"], [edge("a", "b", value)])
        with self.assertRaises(KeyError):
            self.finder.bfs("unknown", "a")
        with self.assertRaises(KeyError):
            self.finder.dijkstra("a", "unknown")

    def test_real_api_paths_use_existing_edges(self):
        with TestClient(app) as client:
            graph = client.get("/api/atlas").json()
            self.assertGreaterEqual(len(graph["nodes"]), 150)
            self.assertGreaterEqual(len(graph["edges"]), 380)
            schools = {node["research"]["id"]: node["research"]["school_id"] for node in graph["nodes"]}
            cross = [edge for edge in graph["edges"] if schools[edge["source"]] and schools[edge["target"]]
                     and schools[edge["source"]] != schools[edge["target"]]]
            self.assertEqual(len(cross), graph["interdisciplinary_connections"])
            if len(set(schools.values()) - {""}) > 1:
                self.assertTrue(cross)
            first = cross[0] if cross else graph["edges"][0]
            params = {"origin": first["source"], "destination": first["target"]}
            response = client.get("/api/routes", params=params)
            self.assertEqual(response.status_code, 200)
            pair = response.json()
            originals = {frozenset((e["source"], e["target"])): e for e in graph["edges"]}
            for algorithm in ("bfs", "dijkstra"):
                result = pair[algorithm]
                self.assertEqual(result["nodes"][0], params["origin"])
                self.assertEqual(result["nodes"][-1], params["destination"])
                for step in result["steps"]:
                    existing = originals[frozenset((step["source"], step["target"]))]
                    self.assertEqual(step["weight"], existing["weight"])
                    self.assertEqual(step["terms"], existing["terms"])
                    self.assertGreaterEqual(step["cost"], 0)
            self.assertLessEqual(pair["dijkstra"]["cost"], pair["bfs"]["cost"])
            self.assertEqual(client.get("/api/routes", params={"origin": "bad", "destination": params["destination"]}).status_code, 404)
