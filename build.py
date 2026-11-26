"""OpenVI bundler — inlines src/ modules into single-file HTML pages + a reusable library bundle.

Usage:  python build.py

Outputs (dist/):
  OpenVI_STUDIO_Rack_Composer.html  <- src/index.html          (full rack composer app)
  openvi-elements-demo.html         <- src/elements-demo.html  (standalone custom elements)
  openvi-widgets.js / .css          <- core + widgets + elements + composer, for reuse in other pages
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
DIST = ROOT / "dist"

PAGES = {
    "index.html": "OpenVI_STUDIO_Rack_Composer.html",
    "elements-demo.html": "openvi-elements-demo.html",
}

LIB_CSS = [
    "core/tokens.css",
    "widgets/seven-segment/seven-segment.css",
    "widgets/analog-meter/analog-meter.css",
    "widgets/rotary-knob/rotary-knob.css",
    "widgets/crt-fmc/crt-fmc.css",
    "elements/openvi-elements.css",
    "composer/rack-composer.css",
]
LIB_JS = [
    "core/registry.js",
    "core/audio.js",
    "core/light-bus.js",
    "core/vibration-bus.js",
    "core/chassis-kernel.js",
    "widgets/seven-segment/seven-segment.js",
    "widgets/analog-meter/analog-meter.js",
    "widgets/rotary-knob/rotary-knob.js",
    "widgets/crt-fmc/crt-fmc.js",
    "elements/openvi-elements.js",
    "composer/rack-composer.js",
]

LINK_RE = re.compile(r'^(?P<indent>[ \t]*)<link rel="stylesheet" href="(?P<href>[^"]+)">[ \t]*$', re.M)
SCRIPT_RE = re.compile(r'^(?P<indent>[ \t]*)<script src="(?P<src>[^"]+)"></script>[ \t]*$', re.M)


def read(rel: str) -> str:
    path = SRC / rel
    if not path.is_file():
        raise SystemExit(f"build.py: missing module {path}")
    return path.read_text(encoding="utf-8").rstrip("\n")


def inline_page(html: str) -> str:
    def css(m):
        return f'{m["indent"]}<style data-src="{m["href"]}">\n{read(m["href"])}\n{m["indent"]}</style>'

    def js(m):
        code = read(m["src"]).replace("</script", "<\\/script")
        return f'{m["indent"]}<script data-src="{m["src"]}">\n{code}\n{m["indent"]}</script>'

    html = LINK_RE.sub(css, html)
    return SCRIPT_RE.sub(js, html)


def banner(rel: str) -> str:
    return f"/* ===== {rel} ===== */"


def main():
    DIST.mkdir(exist_ok=True)
    for src_name, out_name in PAGES.items():
        html = inline_page((SRC / src_name).read_text(encoding="utf-8"))
        leftovers = LINK_RE.findall(html) + SCRIPT_RE.findall(html)
        if leftovers:
            raise SystemExit(f"build.py: unresolved includes in {src_name}: {leftovers}")
        (DIST / out_name).write_text(html, encoding="utf-8", newline="\n")
        print(f"built dist/{out_name}  ({len(html) // 1024} KB)")

    css = "\n\n".join(f"{banner(p)}\n{read(p)}" for p in LIB_CSS) + "\n"
    js = "\n\n".join(f"{banner(p)}\n{read(p)}" for p in LIB_JS) + "\n"
    (DIST / "openvi-widgets.css").write_text(css, encoding="utf-8", newline="\n")
    (DIST / "openvi-widgets.js").write_text(js, encoding="utf-8", newline="\n")
    print(f"built dist/openvi-widgets.css ({len(css) // 1024} KB), dist/openvi-widgets.js ({len(js) // 1024} KB)")


if __name__ == "__main__":
    main()
