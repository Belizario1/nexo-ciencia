"""Shortest paths over the verified undirected thematic graph."""
from collections import deque
from decimal import Decimal
from heapq import heappop, heappush
import math
from typing import Iterable

from .graph import Edge


class RouteFinder:
    def __init__(self, ids: Iterable[str], edges: Iterable[Edge]):
        self.adjacency: dict[str, list[tuple[str, Edge, Decimal]]] = {
            identity: [] for identity in ids
        }
        for edge in edges:
            if edge.source not in self.adjacency or edge.target not in self.adjacency:
                raise ValueError("Edge references an unknown research")
            if not math.isfinite(edge.weight) or not 0 <= edge.weight <= 1:
                raise ValueError("Similarity must be finite and in [0, 1]")
            cost = Decimal(1) - Decimal(str(edge.weight))
            self.adjacency[edge.source].append((edge.target, edge, cost))
            self.adjacency[edge.target].append((edge.source, edge, cost))
        for entries in self.adjacency.values():
            entries.sort(key=lambda item: (item[0], item[2]))

    def _check(self, origin: str, destination: str):
        if origin not in self.adjacency or destination not in self.adjacency:
            raise KeyError("Unknown research")

    def _reconstruct(self, origin, destination, predecessors):
        if destination != origin and destination not in predecessors:
            return None
        ids = [destination]
        steps = []
        current = destination
        while current != origin:
            previous, edge, cost = predecessors[current]
            steps.append({
                "source": previous, "target": current, "weight": edge.weight,
                "cost": float(cost), "terms": list(edge.terms),
            })
            current = previous
            ids.append(current)
        steps.reverse()
        ids.reverse()
        total = sum((Decimal(1) - Decimal(str(step["weight"])) for step in steps), Decimal(0))
        similarity = Decimal(1) - total / len(steps) if steps else None
        return {"nodes": ids, "steps": steps, "hops": len(steps), "cost": float(total),
                "average_similarity": float(similarity) if similarity is not None else None}

    def bfs(self, origin: str, destination: str):
        """Minimum hops using a FIFO queue, visiting each node once."""
        self._check(origin, destination)
        queue = deque([origin])
        visited = {origin}
        predecessors = {}
        while queue:
            current = queue.popleft()
            if current == destination:
                return self._reconstruct(origin, destination, predecessors)
            for target, edge, cost in self.adjacency[current]:
                if target not in visited:
                    visited.add(target)
                    predecessors[target] = (current, edge, cost)
                    queue.append(target)
        return None

    def dijkstra(self, origin: str, destination: str):
        """Minimum accumulated 1 - similarity, breaking cost ties by fewer hops."""
        self._check(origin, destination)
        distance = {origin: (Decimal(0), 0)}
        queue = [(Decimal(0), 0, origin)]
        predecessors = {}
        while queue:
            total, hops, current = heappop(queue)
            if distance.get(current) != (total, hops):
                continue
            if current == destination:
                return self._reconstruct(origin, destination, predecessors)
            for target, edge, cost in self.adjacency[current]:
                candidate = (total + cost, hops + 1)
                if target not in distance or candidate < distance[target]:
                    distance[target] = candidate
                    predecessors[target] = (current, edge, cost)
                    heappush(queue, (*candidate, target))
        return None

    def compare(self, origin: str, destination: str):
        return {"origin": origin, "destination": destination,
                "bfs": self.bfs(origin, destination),
                "dijkstra": self.dijkstra(origin, destination)}
