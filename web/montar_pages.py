# -*- coding: utf-8 -*-
"""Monta o site do GitHub Pages na pasta _site, a partir da mesma pasta "app" do programa.

  index.html / cardapio.html          levam ao computador do caixa (dados em tempo real)
  demo.html / cardapio-demo.html      demonstração que roda só no navegador do aparelho

Uso:  python web/montar_pages.py
"""
import io
import json
import os
import re
import shutil

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(RAIZ, "app")
WEB = os.path.join(RAIZ, "web")
SITE = os.path.join(RAIZ, "_site")


def ler(caminho):
    with io.open(caminho, encoding="utf-8") as f:
        return f.read()


def gravar(caminho, conteudo):
    with io.open(caminho, "w", encoding="utf-8", newline="\n") as f:
        f.write(conteudo)


def trocar(nome, texto, antigo, novo):
    if antigo not in texto:
        raise SystemExit(f"ERRO: trecho não encontrado em {nome}: {antigo!r} (a tela mudou? ajuste montar_pages.py)")
    return texto.replace(antigo, novo)


def main():
    shutil.rmtree(SITE, ignore_errors=True)
    shutil.copytree(os.path.join(APP, "static"), SITE)
    os.makedirs(os.path.join(SITE, "py"))
    for origem in (os.path.join(APP, "servidor.py"), os.path.join(APP, "ia_cameras.py"), os.path.join(APP, "impressora.py"),
                   os.path.join(WEB, "motor_web.py")):
        shutil.copy(origem, os.path.join(SITE, "py"))
    for nome in ("navegador.js", "conectar.js", "conexao.json"):
        shutil.copy(os.path.join(WEB, nome), SITE)

    estaticos = "|".join(re.escape(n) for n in sorted(os.listdir(os.path.join(APP, "static")), key=len, reverse=True))
    # o Pages publica em /nome-do-repositorio/, então os caminhos precisam ser relativos
    absoluto = re.compile(r"""(?<=["'(])/(?=(?:%s)["')?])""" % estaticos)

    for nome in os.listdir(SITE):
        if not nome.endswith((".html", ".js", ".webmanifest", ".json", ".css")) or nome in (
                "navegador.js", "conectar.js", "conexao.json", "qrcode.js"):
            continue
        caminho = os.path.join(SITE, nome)
        t = absoluto.sub("", ler(caminho))
        if nome == "app.js":
            t = trocar(nome, t, 'href="/cardapio"', 'href="cardapio-demo.html"')
            t = trocar(nome, t, "${base.url}/cardapio", "${base.url}/cardapio-demo.html")
            t = trocar(nome, t, "${location.origin}/", '${new URL(".", location.href).href}')
        if nome == "cardapio.webmanifest":
            t = trocar(nome, t, '"start_url": "/cardapio"', '"start_url": "cardapio.html"')
            t = trocar(nome, t, '"scope": "/"', '"scope": "./"')
        if nome == "manifest.json":
            t = trocar(nome, t, '"start_url": "/"', '"start_url": "./"')
        if nome == "index.html":
            t = trocar(nome, t, '<script src="app.js"></script>', '<script src="navegador.js"></script>\n<script src="app.js"></script>')
        if nome == "cardapio.html":
            t = trocar(nome, t, '<script src="cardapio.js"></script>', '<script src="navegador.js"></script>\n<script src="cardapio.js"></script>')
        gravar(caminho, t)

    # a demonstração passa para outro nome; a entrada do site conecta ao caixa
    os.replace(os.path.join(SITE, "index.html"), os.path.join(SITE, "demo.html"))
    os.replace(os.path.join(SITE, "cardapio.html"), os.path.join(SITE, "cardapio-demo.html"))
    modelo = ler(os.path.join(WEB, "conectar.html"))
    for arquivo, pagina, titulo, manifesto in (
            ("index.html", "sistema", "Rei da Tilápia · Gestão", "manifest.json"),
            ("cardapio.html", "cardapio", "Rei da Tilápia · Cardápio", "cardapio.webmanifest")):
        t = modelo.replace("__PAGINA__", pagina).replace("__TITULO__", titulo).replace("__MANIFESTO__", manifesto)
        gravar(os.path.join(SITE, arquivo), t)

    # programa para Windows: o instalador mais recente de download/ vira um link de endereço fixo
    shutil.copy(os.path.join(WEB, "baixar.html"), SITE)
    manifesto = os.path.join(RAIZ, "download", "atualizacao.json")
    if os.path.exists(manifesto):
        info = json.loads(ler(manifesto))
        instalador = os.path.join(RAIZ, "download", info["arquivo"])
        if not os.path.exists(instalador):
            raise SystemExit(f"ERRO: {info['arquivo']} (citado em download/atualizacao.json) não está em download/")
        if os.path.getsize(instalador) != info["tamanho"]:
            raise SystemExit("ERRO: o instalador de download/ não confere com atualizacao.json (tamanho diferente)")
        os.makedirs(os.path.join(SITE, "app"), exist_ok=True)
        shutil.copy(instalador, os.path.join(SITE, "app", "ReiDaTilapia_Instalador.exe"))
        gravar(os.path.join(SITE, "app", "versao.json"),
               json.dumps({"versao": info["versao"], "tamanho": info["tamanho"], "sha256": info["sha256"]}))
    else:
        print("AVISO: sem download/atualizacao.json; a página de download ficará indisponível")

    gravar(os.path.join(SITE, ".nojekyll"), "")
    print("Site montado em", SITE)


if __name__ == "__main__":
    main()
