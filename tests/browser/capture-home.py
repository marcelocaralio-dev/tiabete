"""Captura visual da tela Início em modos, temas e larguras móveis.

Os dados são sintéticos (tests/seed-analise.js). Nenhum dado pessoal é usado.
As capturas são artefatos temporários do GitHub Actions, não alteram o app.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
WWW = ROOT / "www" / "index.html"
SEED = ROOT / "tests" / "seed-analise.js"
OUT = ROOT / "artifacts" / "home-audit"
OUT.mkdir(parents=True, exist_ok=True)

VIEWPORTS = [
    {"name": "compacto-320", "width": 320, "height": 740},
    {"name": "mobile-360", "width": 360, "height": 800},
    {"name": "mobile-390", "width": 390, "height": 844},
]
THEMES = ["dark", "light"]
MODES = ["standard", "experience"]
errors = []
report = []

with sync_playwright() as p:
    browser = p.chromium.launch()
    for vp in VIEWPORTS:
        context = browser.new_context(
            viewport={"width": vp["width"], "height": vp["height"]},
            device_scale_factor=1,
            is_mobile=True,
            has_touch=True,
            locale="pt-BR",
            color_scheme="dark",
        )
        page = context.new_page()
        page_errors = []
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        page.goto(WWW.as_uri(), wait_until="load", timeout=60000)
        page.wait_for_function(
            "typeof S !== 'undefined' && S.irReady === true",
            timeout=45000,
        )
        page.add_style_tag(content="""
            #rw-bg, #tb-gate, #tb-splash { display:none !important; pointer-events:none !important; }
            *, *::before, *::after { animation:none !important; transition:none !important; }
        """)
        page.add_script_tag(path=str(SEED))
        page.wait_for_function(
            "typeof S !== 'undefined' && Array.isArray(S.records) && S.records.length >= 100",
            timeout=30000,
        )

        for theme in THEMES:
            for mode in MODES:
                page.evaluate("""({theme, mode}) => {
                    // Autoriza Premium somente nesta sessão isolada de teste.
                    gxhAuthReal = () => true;
                    mdSave({v: 1, mode, ok: Date.now()});
                    document.documentElement.setAttribute('data-theme', theme);
                    S.pm = null;
                    S.inEdit = false;
                    if (typeof pnlSet === 'function') pnlSet('cards');
                    // Usa a navegação oficial para sincronizar também o hash.
                    // A seed de análise deixa estado de rota anterior no carregamento.
                    go('painel');
                }""", {"theme": theme, "mode": mode})
                page.wait_for_timeout(900)
                metrics = page.evaluate("""() => ({
                    title: document.title,
                    route: S.route,
                    cards: document.querySelectorAll('#view .pn-c, #view .in-card, #view .card').length,
                    badges: document.querySelectorAll('#view .badge, #view .tag, #view .chip').length,
                    pageHeight: Math.max(document.body.scrollHeight, document.documentElement.scrollHeight),
                    text: (document.querySelector('#view')?.innerText || '').slice(0, 5000),
                    modeEffective: typeof mdActive === 'function' ? mdActive() : 'unknown'
                })""")
                expected = "experience" if mode == "experience" else "standard"
                if metrics["modeEffective"] != expected:
                    errors.append(f"Modo esperado {expected}, obtido {metrics['modeEffective']} em {vp['name']}/{theme}")
                if metrics["route"] != "painel":
                    errors.append(f"Rota Início não carregou em {vp['name']}/{theme}/{mode}")
                filename = f"inicio-{vp['name']}-{theme}-{mode}.png"
                page.screenshot(path=str(OUT / filename), full_page=True, animations="disabled")
                report.append({
                    "screenshot": filename,
                    "viewport": vp,
                    "theme": theme,
                    "mode": mode,
                    "metrics": metrics,
                })
        errors.extend(f"{vp['name']}: {e}" for e in page_errors)
        context.close()
    browser.close()

(OUT / "relatorio.json").write_text(
    json.dumps({"captures": report, "errors": errors}, ensure_ascii=False, indent=2),
    encoding="utf-8",
)
(OUT / "README.txt").write_text(
    "Auditoria visual automatizada do Início GLUXO.\n"
    "12 capturas: 3 larguras × 2 temas × 2 modos.\n"
    "Os dados usados são sintéticos. A autorização Premium é simulada apenas no navegador de teste.\n"
    "Consulte relatorio.json para dimensões, contagens, texto renderizado e erros JavaScript.\n",
    encoding="utf-8",
)
print(f"Capturas geradas: {len(report)}")
print(f"Erros JavaScript/estado: {len(errors)}")
for err in errors:
    print("ERRO:", err)
if errors:
    raise SystemExit(1)
