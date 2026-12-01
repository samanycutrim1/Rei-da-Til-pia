# -*- coding: utf-8 -*-
"""
Programa de impressão do caixa (usado quando o sistema roda na nuvem).

O servidor na nuvem guarda as comandas numa fila. Este programa, no computador do caixa (Windows, com a
Bematech instalada), pergunta ao servidor a cada poucos segundos se há comanda nova e imprime.
Se o caixa estiver desligado, as comandas esperam (até 12 horas) e saem quando ele ligar.

Uso isolado:  python agente_impressao.py https://reidatilapia.com.br CHAVE [nome da impressora]
Dentro do programa do caixa: lê %LOCALAPPDATA%\\ReiDaTilapia\\nuvem.json  {"url": "...", "chave": "..."}.
Só usa a biblioteca padrão do Python.
"""
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request

import impressora as IMP

INTERVALO = 2          # segundos entre perguntas ao servidor
INTERVALO_MAXIMO = 20  # espera máxima quando a internet cai
USER_AGENT = "ReiDaTilapia-Caixa/1.0"


class Agente:
    def __init__(self, url, chave, impressora="", ao_status=None):
        self.url = url.rstrip("/")
        self.chave = chave
        self.impressora = impressora  # vazio = procura a Bematech
        self.ao_status = ao_status or (lambda msg: print("Impressão:", msg))
        self.parar = threading.Event()
        self.conectado = None

    def _chamar(self, metodo, caminho, corpo=None):
        dados = json.dumps(corpo).encode("utf-8") if corpo is not None else None
        req = urllib.request.Request(self.url + caminho, data=dados, method=metodo, headers={
            "X-Token": self.chave, "User-Agent": USER_AGENT, "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read().decode("utf-8") or "{}")

    def _impressora(self, nome_do_item):
        if self.impressora:
            return self.impressora
        if nome_do_item:
            return nome_do_item
        return IMP.detectar(IMP.listar())

    def imprimir_item(self, item):
        linhas = [(t, e) for t, e in item["linhas"]]
        IMP.imprimir(self._impressora(item.get("nome")), linhas, item.get("modo", "direto"),
                     int(item.get("colunas") or 48), int(item.get("vias") or 1))

    def uma_rodada(self):
        """Busca e imprime o que houver. Retorna quantas comandas foram tratadas."""
        itens = self._chamar("GET", "/api/publico/agente/fila").get("itens", [])
        for item in itens:
            try:
                self.imprimir_item(item)
                resultado = {"ok": True}
            except IMP.ErroImpressao as e:
                resultado = {"ok": False, "erro": str(e)}
            except Exception as e:  # impressora desligada, sem papel, driver…
                print("Impressão:", repr(e))
                resultado = {"ok": False, "erro": "Falha na impressora. Confira se está ligada, com papel e instalada."}
            self._chamar("POST", f"/api/publico/agente/fila/{item['id']}", resultado)
        return len(itens)

    def rodar(self):
        espera = INTERVALO
        while not self.parar.is_set():
            try:
                self.uma_rodada()
                if self.conectado is not True:
                    self.conectado = True
                    self.ao_status("conectado ao servidor")
                espera = INTERVALO
            except urllib.error.HTTPError as e:
                if e.code == 401:
                    self.ao_status("chave inválida: gere uma nova no sistema (Sistema e backup > Impressora)")
                else:
                    self.ao_status(f"erro {e.code} no servidor")
                self.conectado = False
                espera = INTERVALO_MAXIMO
            except Exception as e:
                if self.conectado is not False:
                    self.ao_status(f"sem conexão com o servidor ({e.__class__.__name__}); tentando de novo…")
                self.conectado = False
                espera = min(INTERVALO_MAXIMO, espera * 2)
            self.parar.wait(espera)

    def iniciar_em_segundo_plano(self):
        t = threading.Thread(target=self.rodar, daemon=True)
        t.start()
        return t


def ler_config(pasta):
    """nuvem.json da pasta do programa; None se o caixa não usa a nuvem."""
    caminho = os.path.join(pasta, "nuvem.json")
    try:
        with open(caminho, encoding="utf-8-sig") as f:
            c = json.load(f)
    except (OSError, ValueError):
        return None
    if not str(c.get("url", "")).startswith("http") or not c.get("chave"):
        return None
    return {"url": c["url"].strip().rstrip("/"), "chave": c["chave"].strip(), "impressora": c.get("impressora", "")}


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 1
    ag = Agente(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "")
    print("Programa de impressão ligado. Deixe esta janela aberta. (Ctrl+C para sair)")
    try:
        ag.rodar()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
