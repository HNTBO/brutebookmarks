"""Rebuild the localized contours after editing the stacked logo (fonttools, skia-pathops)."""
import json
import re
from pathlib import Path
from xml.etree import ElementTree

import pathops
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path

ROOT = Path(__file__).resolve().parents[1]
svg = ElementTree.parse(ROOT.parents[1] / "src/assets/brutebookmarks-stacked-logo.svg")
paths = svg.findall(".//{http://www.w3.org/2000/svg}path")


def contours(data, counts):
    pieces = iter(re.findall(r"M[^M]+", data))
    glyphs = []
    for count in counts:
        glyph = pathops.Path()
        parse_path("".join(next(pieces) for _ in range(count)), glyph.getPen())
        left = round(glyph.bounds[0], 3)
        curves = []
        # Union the designer's overlapping strokes before tracing their common edge.
        for loop in sorted(pathops.simplify(glyph).contours, key=lambda p: -abs(p.area)):
            pen = SVGPathPen(None, ntos=lambda n: str(round(n, 3)).removesuffix(".0"))
            loop.draw(TransformPen(pen, (1, 0, 0, 1, -left, -5.82)))
            curves.append(pen.getCommands())
        glyphs.append({"x": left, "curves": curves})
    assert next(pieces, None) is None
    return glyphs


art = {
    "brute": contours(paths[0].get("d"), [2, 3, 1, 2, 4]),
    "bookmarks": contours(paths[-1].get("d"), [2, 2, 2, 2, 1, 2, 3, 2, 1]),
}
(ROOT / "src/mark.json").write_text(json.dumps(art, indent=2) + "\n", encoding="utf-8")
