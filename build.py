#!/usr/bin/env python3
"""Inline src/ into a single, portable Dashivo-TaskFlow.html"""
from pathlib import Path
import base64
root = Path(__file__).parent
src = root / "src"
css = (src / "styles.css").read_text() + (src / "themes.css").read_text() + (src / "shell.css").read_text() + (src / "mobile.css").read_text() + (src / "gallery.css").read_text() + (src / "standard.css").read_text()
js = "\n".join((src / f).read_text() for f in ["core.js", "ui.js", "coltable.js", "csvio.js", "i18n_data.js", "i18n_brand.js", "i18n_tasks2.js", "i18n.js", "themes.js", "shell.js", "mobile.js", "checklist.js", "views1.js", "views2.js", "library.js", "views3.js", "gallery.js", "tour.js"])
def b64(p, mime):
    return f"data:{mime};base64," + base64.b64encode((root / "assets" / p).read_bytes()).decode()
logo_src = b64("logo.png", "image/png")
logo_white = b64("logo-white.png", "image/png")
mark_src = b64("mark.png", "image/png")
html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="TaskFlow">
<link rel="apple-touch-icon" href="{mark_src}">
<title>TaskFlow</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiByeD0iMTUiIGZpbGw9IiNjODAwMGEiLz48ZyBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iNC41IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxwYXRoIGQ9Ik0xMyAyMGw1IDUgOS0xME0xMyA0Mmw1IDUgOS0xME0zNiAyMWgxNk0zNiA0M2gxNiIvPjwvZz48L3N2Zz4=">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Montserrat:wght@700;800;900&display=swap">
<style>
{css}
</style>
</head>
<body>
<div class="app">
  <aside class="side" id="side"></aside>
  <div class="main">
    <header class="top" id="top"></header>
    <main class="page" id="view"></main>
  </div>
</div>
<div class="back" id="back"></div>
<aside class="drawer" id="drawer"></aside>
<div class="modal pal" id="pal"></div>
<div id="toasts"></div>
<div id="tip"></div>
<script>
const LOGO_SRC = "{logo_src}";
const LOGO_WHITE = "{logo_white}";
{js}
App.boot();
</script>
</body>
</html>
"""
out = root / "Dashivo-TaskFlow.html"
out.write_text(html)
print("built", out, len(html) // 1024, "KB")
