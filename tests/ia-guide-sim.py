# Jornada de configuração da IA do APK (Capacitor mockado). Uso: python3 tests/ia-guide-sim.py [URL do www/index.html]
# Padrão: http://localhost:8766/index.html (sirva a pasta www/ nessa porta) ou passe um endereço file:// .
import asyncio, re, json, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8766/index.html'
src = open('tests/ai-sim.py', encoding='utf-8').read()
MOCK = re.search(r'MOCK = r"""(.*?)"""', src, re.S).group(1)
SECRET = 'AIzaSyD-SEGREDO-MUITO-LONGO-1234567890'
EXTRA = "Capacitor.Plugins.Browser.addListener=(n,f)=>{window.__bl=f;return {remove(){}}}; navigator.clipboard.readText = async()=>window.__clip||''; navigator.clipboard.writeText = async t=>{window.__copied=t}"
async def boot(ctx, errs):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'favicon' not in m.text else None)
    await pg.add_init_script(MOCK); await pg.add_init_script(EXTRA)
    await pg.goto(URL); await pg.wait_for_selector('#tb-splash', state='detached', timeout=8000); await pg.wait_for_timeout(800)
    if await pg.query_selector('#gate-skip'): await pg.click('#gate-skip'); await pg.wait_for_timeout(200)
    for i in range(6):
        if await pg.query_selector('#rw-ok'): await pg.click('#rw-ok'); await pg.wait_for_timeout(150)
    return pg
async def main():
    bad = 0
    def ok(n, c):
        nonlocal bad
        print(('OK   ' if c else 'FALHA'), n); bad += 0 if c else 1
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 400, 'height': 900}); errs = []
        pg = await boot(ctx, errs)
        T = lambda: pg.evaluate(r"document.getElementById('view').textContent.replace(/\s+/g,' ')")
        W = lambda: pg.wait_for_timeout(350)
        await pg.evaluate("go('ia')"); await pg.wait_for_timeout(700)
        t = await T()
        # entrada: uma ideia por vez, sem as antigas seções empilhadas
        ok('entrada simples', 'Ative a IA do GLUXO' in t and await pg.evaluate("document.querySelectorAll('h2.sec').length") == 0)
        ok('uma ação principal', await pg.evaluate("document.querySelectorAll('.iaf-go').length") == 1)
        ok('sem campos nem lista técnica', 'Endereço da API' not in t and 'Groq' not in t and await pg.evaluate("document.querySelectorAll('input').length") == 0)
        await pg.click('[data-act=ai-start]'); await W(); t = await T()
        # etapa 1: recomendação + opções secundárias recolhidas
        ok('etapa 1 de 5', 'Etapa 1 de 5' in t and await pg.evaluate("document.querySelector('.iaf-pg').getAttribute('aria-valuenow')") == '1')
        ok('recomendação principal (OpenRouter)', 'OpenRouter' in t and 'Recomendado' in t and 'Usar OpenRouter' in t)
        ok('outras opções recolhidas', 'Groq' not in t and 'Ver outras opções' in t)
        await pg.click('[data-act=ai-all]'); await W(); t = await T()
        ok('outras opções agrupadas (gratuitas / crédito)', all(x in t for x in ['Gratuitos, com limites', 'Exigem crédito', 'Google Gemini', 'Groq', 'Mistral AI', 'Claude (Anthropic)', 'ChatGPT (OpenAI)', 'Outro (compatível com OpenAI)']))
        ok('limitações visíveis nas opções', 'pode usar o que você enviar' in t and 'Não tem plano gratuito' in t)
        # escolher provedor avança sozinho
        await pg.click('.iaf-opt[data-p=gemini]'); await W(); t = await T()
        ok('etapa 2 após escolher', 'Etapa 2 de 5' in t and 'Crie a sua chave no Google Gemini' in t)
        await pg.click('[data-act=ai-open]'); await W()
        ok('abre página da chave', await pg.evaluate("__open.slice(-1)[0]") == 'https://aistudio.google.com/apikey')
        await pg.click('[data-act=ai-copy]'); await W()
        ok('copiar endereço', await pg.evaluate("window.__copied") == 'https://aistudio.google.com/apikey')
        await pg.evaluate("window.__bl()"); await W()
        ok('ao fechar o navegador avança para colar a chave', 'Etapa 3 de 5' in await T())
        # colar chave: valida e avança sozinho
        await pg.evaluate("window.__clip=%s" % json.dumps(SECRET)); await pg.click('[data-act=ai-paste]'); await pg.wait_for_timeout(800); t = await T()
        ok('chave válida avança para o modelo', 'Etapa 4 de 5' in t and 'Gemini 3.8 Flash' in t)
        raw = await pg.evaluate("""(async()=>{const db=await new Promise(r=>{const q=indexedDB.open('tb-secure');q.onsuccess=()=>r(q.result)});const v=await new Promise(r=>{const q=db.transaction('k').objectStore('k').get('s:ai-key-draft');q.onsuccess=()=>r(q.result)});return v?JSON.stringify(Array.from(new Uint8Array(v.ct)))+'|'+(typeof v.ct):null})()""")
        ok('rascunho cifrado (sem texto claro)', raw is not None and 'SEGREDO' not in raw)
        ok('modelo recomendado já selecionado', await pg.evaluate("document.querySelector('.iaf-m.on').dataset.m") == 'gemini-3.8-flash')
        # sair e voltar: progresso e rascunho recuperados
        await pg.close(); pg = await boot(ctx, errs); T = lambda: pg.evaluate(r"document.getElementById('view').textContent.replace(/\s+/g,' ')"); W = lambda: pg.wait_for_timeout(350)
        await pg.evaluate("go('ia')"); await pg.wait_for_timeout(900); t = await T()
        ok('retoma na etapa do modelo e avisa', 'Etapa 4 de 5' in t and 'Continuando de onde você parou' in t)
        ok('provedor e modelo restaurados', 'gemini-3.8-flash' in await pg.evaluate("document.querySelector('.iaf-m.on').dataset.m"))
        await pg.click('[data-act=ai-mgo]'); await W(); t = await T()
        ok('etapa 5: teste', 'Etapa 5 de 5' in t and 'Google Gemini' in t)
        await pg.click('[data-act=ai-test]'); await W()
        ok('exige ciência', 'Marque a caixa' in await T() and not await pg.evaluate("TB_SECURE.has('ai-key')"))
        await pg.click('#ai-consent'); await pg.click('[data-act=ai-test]'); await pg.wait_for_timeout(900); t = await T()
        ok('teste real ok leva ao resumo', 'IA conectada' in t and 'Tudo pronto' in t and await pg.evaluate("document.querySelector('.iaf-conn').classList.contains('ok')"))
        ok('chave salva e rascunho apagado', await pg.evaluate("TB_SECURE.has('ai-key')") and not await pg.evaluate("TB_SECURE.has('ai-key-draft')"))
        cfg = await pg.evaluate("TB_SECURE.getCfg('ai')")
        ok('configuração salva com consentimento', cfg and cfg['provider'] == 'gemini' and cfg['model'] == 'gemini-3.8-flash' and cfg['consent'] is True)
        ok('IA usável pelas outras áreas', await pg.evaluate("TB_AI.config().then(c=>!!c&&c.provider==='gemini'&&c.model==='gemini-3.8-flash')"))
        # quem já configurou abre direto no resumo, sem repetir nada
        await pg.close(); pg = await boot(ctx, errs); T = lambda: pg.evaluate(r"document.getElementById('view').textContent.replace(/\s+/g,' ')"); W = lambda: pg.wait_for_timeout(350)
        await pg.evaluate("go('ia')"); await pg.wait_for_timeout(900); t = await T()
        ok('abre no resumo', 'IA conectada' in t and 'Trocar o modelo' in t and 'Etapa' not in t)
        ok('avançado recolhido', await pg.evaluate("!document.querySelector('.iaf-adv').open") and 'Configurações avançadas' in t)
        # falha com eco da chave
        await pg.evaluate("Capacitor.Plugins.CapacitorHttp.request=async x=>({status:401,data:{error:{message:'chave inválida: %s'}}})" % SECRET)
        await pg.click('[data-act=ai-retest]'); await pg.wait_for_timeout(800); t = await T()
        ok('erro 401 explicado', 'recusou a chave' in t and 'O que fazer' in t)
        ok('chave NÃO aparece na mensagem', 'SEGREDO' not in t and '•••' in t)
        ok('chave fora do backup', await pg.evaluate("(async()=>{const t=backupText();return !(t||'').includes('SEGREDO')})()"))
        # trocar provedor e desistir: a configuração em uso não muda
        await pg.close(); pg = await boot(ctx, errs); T = lambda: pg.evaluate(r"document.getElementById('view').textContent.replace(/\s+/g,' ')"); W = lambda: pg.wait_for_timeout(350)
        await pg.evaluate("go('ia')"); await pg.wait_for_timeout(900)
        await pg.click('[data-act=ai-edit][data-s=choose]'); await W(); await pg.click('.iaf-cta [data-act=ai-pick]'); await W()
        ok('trocar provedor percorre a jornada', 'Etapa 2 de 5' in await T() and 'OpenRouter' in await T())
        await pg.click('[data-act=ai-exit]'); await pg.wait_for_timeout(500)
        await pg.evaluate("go('ia')"); await pg.wait_for_timeout(500); t = await T()
        ok('desistir mantém a IA anterior', 'IA conectada' in t and 'Google Gemini' in t and (await pg.evaluate("TB_SECURE.getCfg('ai')"))['provider'] == 'gemini')
        # trocar modelo e voltar
        await pg.click('[data-act=ai-edit][data-s=model]'); await pg.wait_for_timeout(500)
        ok('trocar modelo abre a etapa 4', 'Etapa 4 de 5' in await T())
        await pg.click('[data-act=ai-back]'); await W()
        ok('voltar retorna ao resumo', 'IA conectada' in await T())
        # navegador (avançado)
        await pg.evaluate("window.__open=[]"); await pg.evaluate("document.querySelector('.iaf-adv').open=true")
        await pg.fill('#ai-url', 'openrouter.ai/keys'); await pg.click('[data-act=ai-browse]'); await W()
        ok('navegador abre https', await pg.evaluate("__open.slice(-1)[0]") == 'https://openrouter.ai/keys')
        await pg.fill('#ai-url', 'http://inseguro.com'); await pg.click('[data-act=ai-browse]'); await W()
        ok('navegador recusa http', await pg.evaluate("__open.length") == 1)
        # remover chave: dois toques
        await pg.click('[data-act=ai-del]'); await W()
        ok('remover pede confirmação', await pg.evaluate("TB_SECURE.has('ai-key')") and 'Toque de novo' in await T())
        await pg.click('[data-act=ai-del]'); await W()
        ok('chave removida e volta ao início', not await pg.evaluate("TB_SECURE.has('ai-key')") and 'Ative a IA do GLUXO' in await T())
        ok('sem rolagem horizontal', await pg.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"))
        errs[:] = [e for e in errs if 'Failed to load resource' not in e]; ok('sem erros de script', not errs)
        print('erros', errs); print('FALHAS', bad); await b.close()
asyncio.run(main())
