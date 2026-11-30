# -*- coding: utf-8 -*-
"""Roda o servidor.py dentro do navegador (Pyodide): sem rede, sem threads, sem câmeras."""
import email.message
import io
import json
import os
import sqlite3

import servidor as S

# recursos que dependem do computador do caixa
INDISPONIVEIS = ("/api/ia/", "/api/tunel", "/api/app/", "/api/impr", "/api/atualizacao")


class Pedido(S.Handler):
    """Reaproveita o Handler HTTP sem abrir conexão nenhuma."""

    def __init__(self, metodo, caminho, cabecalhos, corpo):  # não chama o __init__ do socket
        self.command = metodo
        self.path = caminho
        self.headers = email.message.Message()
        for k, v in cabecalhos.items():
            if v is not None:
                self.headers[k] = str(v)
        if corpo:
            del self.headers["Content-Length"]
            self.headers["Content-Length"] = str(len(corpo))
        self.rfile = io.BytesIO(corpo)
        self.wfile = io.BytesIO()
        self.client_address = ("127.0.0.1", 0)
        self.close_connection = False
        self.status = 500
        self.saida = {}

    def send_response(self, status, message=None):
        self.status = status

    def send_header(self, chave, valor):
        self.saida[chave.lower()] = str(valor)

    def end_headers(self):
        pass


def iniciar():
    S.ip_local = lambda: "127.0.0.1"
    S.IMP.DISPONIVEL = False  # no navegador a impressão é pela janela de impressão
    S.iniciar_banco()
    S.backup_automatico()


def atender(metodo, caminho, cabecalhos_json, corpo):
    corpo = bytes(corpo.to_py()) if hasattr(corpo, "to_py") else bytes(corpo)
    if caminho.startswith(INDISPONIVEIS):
        msg = json.dumps({"erro": "Disponível somente no programa instalado no computador."}, ensure_ascii=False)
        return 400, json.dumps({"content-type": "application/json; charset=utf-8"}), msg.encode("utf-8")
    p = Pedido(metodo, caminho, json.loads(cabecalhos_json), corpo)
    p._tratar(metodo)
    return p.status, json.dumps(p.saida), p.wfile.getvalue()


def restaurar(dados):
    """Troca o banco pelo arquivo enviado. Retorna "" se deu certo ou a mensagem de erro."""
    dados = bytes(dados.to_py()) if hasattr(dados, "to_py") else bytes(dados)
    invalido = "Este arquivo não é uma cópia de segurança do Rei da Tilápia."
    if not dados.startswith(b"SQLite format 3\x00"):
        return invalido
    tmp = S.DB_PATH + ".novo"
    with open(tmp, "wb") as f:
        f.write(dados)
    try:
        con = sqlite3.connect(tmp)
        try:
            tabelas = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            integro = con.execute("PRAGMA quick_check").fetchone()[0] == "ok"
        finally:
            con.close()
    except sqlite3.Error:
        tabelas, integro = set(), False
    if not integro or not {"usuarios", "produtos", "vendas", "venda_itens", "config"} <= tabelas:
        os.remove(tmp)
        return invalido
    if os.path.exists(S.DB_PATH):  # guarda o banco atual antes de substituir
        os.replace(S.DB_PATH, os.path.join(S.BACKUPS, "antes_de_restaurar.db"))
    os.replace(tmp, S.DB_PATH)
    S.iniciar_banco()  # atualiza cópias de versões anteriores
    con = S.conectar()
    con.execute("DELETE FROM sessoes")
    con.commit()
    con.close()
    return ""
