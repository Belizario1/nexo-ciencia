"""Weighted thematic graph independent of rendering and camera."""
from collections import defaultdict
from dataclasses import dataclass
import math

from .algorithms import CATEGORIES, LABELS, SearchEngine, normalize
import re

THRESHOLD = .12
NEIGHBORS = 5


@dataclass(frozen=True)
class Edge:
    source: str
    target: str
    weight: float
    terms: tuple[str, ...]


class AtlasGraph:
    def __init__(self, engine: SearchEngine):
        self.engine = engine
        self.ids = sorted(engine.documents)
        self.adjacency: dict[str, list[Edge]] = {identity: [] for identity in self.ids}
        edges = {}
        for identity in self.ids:
            for relation in engine.related(identity, NEIGHBORS):
                target = relation["research"]["id"]
                pair = tuple(sorted((identity, target)))
                edges[pair] = Edge(*pair, relation["score"], tuple(relation["terms"]))
        self.edges = [edges[pair] for pair in sorted(edges)]
        for edge in self.edges:
            self.adjacency[edge.source].append(edge)
            self.adjacency[edge.target].append(edge)
        for identity in self.ids:
            self.adjacency[identity].sort(
                key=lambda edge: (-edge.weight, edge.target if edge.source == identity else edge.source))
        self.groups = defaultdict(list)
        for identity in self.ids:
            document = engine.documents[identity]
            text = normalize(" ".join([document.title, *document.keywords]))
            matches = [(len(re.findall(pattern, text)), key) for key, _, pattern in CATEGORIES]
            score, group = max(matches, key=lambda item: item[0])
            self.groups[group if score else "other"].append(identity)
        self.regions = {}
        self.position = self.layout()

    def layout(self):
        """Allocate rectangular regions by count, then relax within each region."""
        groups = sorted(self.groups.items(), key=lambda item: (-len(item[1]), item[0]))
        result = {}

        def partition(items, x, y, width, height):
            if len(items) == 1:
                group, members = items[0]
                self.regions[group] = [x, y, width, height]
                grid = max(1, math.ceil(math.sqrt(len(members) * width / height)))
                rows = math.ceil(len(members) / grid)
                step_x, step_y = width / grid, height / rows
                for index, identity in enumerate(members):
                    result[identity] = [x + (index % grid + .5) * step_x,
                                        y + (index // grid + .5) * step_y]
                # Weighted neighbor attraction plus short-range repulsion, bounded to the region.
                member_set = set(members)
                spacing = min(step_x, step_y)
                for _ in range(80):
                    delta = {identity: [0., 0.] for identity in members}
                    for i, source in enumerate(members):
                        sx, sy = result[source]
                        for target in members[i+1:]:
                            dx, dy = sx-result[target][0], sy-result[target][1]
                            distance = max(math.hypot(dx, dy), .1)
                            force = max(0, spacing * .84 - distance) * .15 / distance
                            delta[source][0] += dx*force
                            delta[source][1] += dy*force
                            delta[target][0] -= dx*force
                            delta[target][1] -= dy*force
                        for edge in self.adjacency[source]:
                            target = edge.target if edge.source == source else edge.source
                            if target in member_set:
                                dx, dy = result[target][0]-sx, result[target][1]-sy
                                distance = max(math.hypot(dx, dy), .1)
                                force = max(0, distance-spacing) * edge.weight * .035 / distance
                                delta[source][0] += dx*force
                                delta[source][1] += dy*force
                    for identity in members:
                        px, py = result[identity]
                        dx, dy = delta[identity]
                        margin = min(spacing*.38, width*.2, height*.2)
                        result[identity] = [min(x+width-margin,max(x+margin,px+dx)),
                                            min(y+height-margin,max(y+margin,py+dy))]
                return
            total = sum(len(members) for _, members in items)
            split = min(range(1,len(items)), key=lambda i: abs(sum(len(m) for _,m in items[:i])-total/2))
            ratio = sum(len(m) for _,m in items[:split])/total
            gap = 16
            if width >= height:
                cut = width*ratio
                partition(items[:split],x,y,cut-gap/2,height)
                partition(items[split:],x+cut+gap/2,y,width-cut-gap/2,height)
            else:
                cut = height*ratio
                partition(items[:split],x,y,width,cut-gap/2)
                partition(items[split:],x,y+cut+gap/2,width,height-cut-gap/2)

        if groups:
            partition(groups,-480,-300,960,600)
        return result

    def public(self):
        nodes = []
        groups = []
        documents = self.engine.documents
        between_schools = between_universities = 0
        for edge in self.edges:
            a, b = documents[edge.source], documents[edge.target]
            if a.university_id != b.university_id:
                between_universities += 1
            if a.school_id and b.school_id and a.school_id != b.school_id:
                between_schools += 1
        for group, ids in sorted(self.groups.items()):
            for identity in ids:
                nodes.append({"research": self.engine.documents[identity].public(), "group": group,
                              "position": [*self.position[identity], len(self.adjacency[identity])*8],
                              "degree": len(self.adjacency[identity])})
            groups.append({"id": group, "label": LABELS.get(group,"Sin clasificación automática"),
                           "count": len(ids), "region": self.regions[group],
                           "position": [sum(self.position[i][axis] for i in ids)/len(ids) for axis in (0,1)]})
        return {"nodes": nodes, "groups": groups,
                "edges": [{"source": e.source, "target": e.target, "weight": e.weight, "terms": e.terms}
                          for e in self.edges],
                "universities": self.engine.universities(),
                "interdisciplinary_connections": between_schools,
                "interuniversity_connections": between_universities,
                "threshold": THRESHOLD, "neighbors": NEIGHBORS,
                "isolated": sum(not neighbors for neighbors in self.adjacency.values())}

