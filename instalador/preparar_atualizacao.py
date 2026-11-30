# -*- coding: utf-8 -*-
"""Prepara a pasta download/ para o programa instalado oferecer a versão nova.

Uso:  python instalador/preparar_atualizacao.py <instalador.exe> "O que mudou"

Copia o instalador para download/, apaga os anteriores e grava download/atualizacao.json com a
versão, o tamanho e a assinatura SHA-256 do arquivo. Depois envie os dois ao GitHub no mesmo commit.
"""
import hashlib
import json
import os
import re
import shutil
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESTINO = os.path.join(RAIZ, "download")


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    origem, notas = os.path.abspath(sys.argv[1]), sys.argv[2].strip()
    with open(os.path.join(RAIZ, "app", "servidor.py"), encoding="utf-8") as f:
        versao = re.search(r'^VERSAO = "([\d.]+)"', f.read(), re.M).group(1)
    nome = f"ReiDaTilapia_Instalador_v{versao}.exe"
    if os.path.basename(origem) != nome:
        raise SystemExit(f"ERRO: a versão do código é {versao}; o instalador precisa se chamar {nome}.")
    os.makedirs(DESTINO, exist_ok=True)
    alvo = os.path.join(DESTINO, nome)
    if origem != alvo:
        shutil.copy2(origem, alvo)
    for outro in os.listdir(DESTINO):
        if outro != nome and re.fullmatch(r"ReiDaTilapia_Instalador_v[\d.]+\.exe", outro):
            os.remove(os.path.join(DESTINO, outro))
    with open(alvo, "rb") as f:
        dados = f.read()
    manifesto = {"versao": versao, "arquivo": nome, "tamanho": len(dados),
                 "sha256": hashlib.sha256(dados).hexdigest(), "notas": notas}
    with open(os.path.join(DESTINO, "atualizacao.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifesto, f, ensure_ascii=False, indent=2)
    print(f"Pronto: versão {versao} em download/ ({len(dados)} bytes).")


if __name__ == "__main__":
    main()
