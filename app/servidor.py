# -*- coding: utf-8 -*-
"""
Rei da Tilápia - Sistema de Gestão (Vendas, Estoque, Financeiro, Cardápio e Pedidos Online)
Servidor local: roda no computador do caixa e atende PC e celulares pela rede Wi-Fi.
Opcionalmente publica o cardápio na internet (Cloudflare Tunnel) para pedidos de fora.
Requer apenas Python 3.9+ (sem bibliotecas extras).
"""
import atexit
import base64
import csv
import hashlib
import io
import json
import mimetypes
import os
import platform
import re
import secrets
import shutil
import socket
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, unquote, urlparse

import ia_cameras as IA
import impressora as IMP

try:
    import deps_ia  # noqa: F401  (garante módulos usados pelos componentes de câmera)
except ImportError:
    pass

VERSAO = "3.10"
PORTA = int(os.environ.get("REI_PORTA", "8080"))
if getattr(sys, "frozen", False):  # executável gerado pelo PyInstaller
    BASE = os.path.dirname(sys.executable)
    if os.path.isdir(os.path.join(BASE, "app")):  # usa a mesma pasta de dados da versão Python
        BASE = os.path.join(BASE, "app")
    STATIC = os.path.join(getattr(sys, "_MEIPASS", BASE), "static")
else:
    BASE = os.path.dirname(os.path.abspath(__file__))
    STATIC = os.path.join(BASE, "static")
DADOS = os.environ.get("REI_DADOS") or os.path.join(BASE, "dados")
IA.configurar_componentes(os.path.join(os.path.dirname(os.path.abspath(DADOS)), "componentes"))
DB_PATH = os.path.join(DADOS, "rei_da_tilapia.db")
BACKUPS = os.path.join(DADOS, "backups")
MIDIAS = os.path.join(DADOS, "midias")
FERRAMENTAS = os.path.join(DADOS, "ferramentas")
SESSAO_HORAS = 16
CATEGORIAS = ["Porções", "Pratos", "Bebidas", "Sobremesas", "Outros"]
PAGAMENTOS = ["Dinheiro", "PIX", "Cartão de Débito", "Cartão de Crédito", "Outro"]
PAGAMENTO_BRINDE = "Brinde"  # venda 100% brinde: sem cobrança
PAGAMENTO_ABERTO = "Conta aberta"  # pedido de mesa ainda não pago
PAGAMENTO_MISTO = "Misto"  # conta paga com mais de uma forma
PAGAMENTOS_CLIENTE = ["PIX", "Dinheiro", "Cartão de Débito", "Cartão de Crédito"]
TIPOS_PEDIDO = {"mesa": "Mesa", "retirada": "Retirada", "delivery": "Delivery"}
STATUS_PEDIDO = ["novo", "aceito", "preparo", "pronto", "saiu", "entregue", "cancelado"]
FOTO_TIPOS = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}
VIDEO_TIPOS = {"video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov"}
FOTO_MAX = 10 * 1024 * 1024
VIDEO_MAX = 80 * 1024 * 1024
MIDIAS_POR_PRODUTO = 10

CONFIG_PADRAO = {
    "oleo_preco": "0",   # centavos pagos na compra do óleo
    "oleo_litros": "18",  # litros dessa compra (ex.: galão de 18 L)
    "nome": "Rei da Tilápia - Bar e Gastronomia",
    "loja_aberta": "1",
    "aceita_mesa": "1",
    "aceita_retirada": "1",
    "aceita_delivery": "1",
    "taxa_entrega": "700",
    "pedido_minimo": "0",
    "tempo_preparo": "30 a 45 min",
    "whatsapp": "",
    "pix_chave": "",
    "pix_nome": "",
    "endereco": "",
    "horario": "",
    "aviso": "",
    "qtd_mesas": "10",
    "url_publica": "",
    "acesso_remoto_equipe": "0",
    "tunel_modo": "off",
    "tunel_token": "",
    # auditoria por câmeras (IA)
    "ia_ativo": "0",
    "ia_chave_api": "",
    "ia_modelo": IA.MODELO_PADRAO,
    "ia_limite_dia": "400",
    "ia_intervalo": "10",
    "ia_sensibilidade": "50",
    "ia_usar_local": "1",
    "ia_retencao_dias": "30",
    "ia_tolerancia": "10",
    "ia_confianca_min": "0.6",
    "ia_cotacao": "5.50",
    # página do GitHub que leva os celulares até este computador
    "site_url": "https://samanycutrim1.github.io/Rei-da-Til-pia/",
    # calculadora de preços: percentuais iniciais (o administrador ajusta aos do restaurante)
    "calc_perdas": "5",
    "calc_fixas": "25",
    "calc_impostos": "6",
    "calc_cartao": "3",
    "calc_margem": "20",
    # impressora de comandas
    "imp_nome": "",
    "imp_modo": "direto",
    "imp_auto": "1",
    "imp_colunas": "48",
    "imp_vias": "1",
    # cópia do cardápio que aparece quando o caixa está desligado (Cloudflare Worker)
    "espelho_url": "",
    "espelho_chave": "",
}
CONFIG_PUBLICA = ["nome", "loja_aberta", "aceita_mesa", "aceita_retirada", "aceita_delivery", "taxa_entrega",
                  "pedido_minimo", "tempo_preparo", "whatsapp", "endereco", "horario", "aviso", "qtd_mesas"]

LOCK = threading.RLock()


# ----------------------------------------------------------------- banco ---
def agora():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def hoje():
    return datetime.now().strftime("%Y-%m-%d")


def conectar():
    con = sqlite3.connect(DB_PATH, timeout=30)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def hash_senha(senha, sal=None):
    sal = sal or secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac("sha256", senha.encode("utf-8"), sal.encode(), 120_000).hex()
    return f"{sal}${h}"


def confere_senha(senha, guardado):
    try:
        sal, _ = guardado.split("$", 1)
    except ValueError:
        return False
    return secrets.compare_digest(hash_senha(senha, sal), guardado)


def adicionar_coluna(con, tabela, coluna, definicao):
    cols = [r["name"] for r in con.execute(f"PRAGMA table_info({tabela})")]
    if coluna not in cols:
        con.execute(f"ALTER TABLE {tabela} ADD COLUMN {coluna} {definicao}")


def copia_pre_migracao(con, nome="antes_dos_brindes.db"):
    """Cópia do banco ANTES de acrescentar colunas de uma versão nova (só na primeira vez)."""
    try:
        destino = os.path.join(BACKUPS, nome)
        if not os.path.exists(destino):
            os.makedirs(BACKUPS, exist_ok=True)
            dst = sqlite3.connect(destino)
            con.backup(dst)
            dst.close()
    except Exception as e:
        print("Aviso: não foi possível guardar a cópia anterior à atualização:", e)


def iniciar_banco():
    for d in (DADOS, BACKUPS, MIDIAS, FERRAMENTAS):
        os.makedirs(d, exist_ok=True)
    novo = not os.path.exists(DB_PATH)
    con = conectar()
    con.executescript(
        """
        CREATE TABLE IF NOT EXISTS usuarios (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT NOT NULL,
            login TEXT NOT NULL UNIQUE COLLATE NOCASE,
            senha TEXT NOT NULL,
            perfil TEXT NOT NULL CHECK (perfil IN ('admin','funcionario')),
            ativo INTEGER NOT NULL DEFAULT 1,
            trocar_senha INTEGER NOT NULL DEFAULT 0,
            criado_em TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessoes (
            token TEXT PRIMARY KEY,
            usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
            expira_em TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS produtos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT NOT NULL,
            categoria TEXT NOT NULL,
            preco INTEGER NOT NULL DEFAULT 0,
            custo INTEGER NOT NULL DEFAULT 0,
            estoque INTEGER NOT NULL DEFAULT 0,
            estoque_minimo INTEGER NOT NULL DEFAULT 0,
            controla_estoque INTEGER NOT NULL DEFAULT 1,
            ativo INTEGER NOT NULL DEFAULT 1,
            criado_em TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS midias (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            produto_id INTEGER NOT NULL REFERENCES produtos(id),
            tipo TEXT NOT NULL CHECK (tipo IN ('foto','video')),
            arquivo TEXT NOT NULL,
            ordem INTEGER NOT NULL DEFAULT 0,
            criado_em TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS ix_midias_produto ON midias(produto_id);
        CREATE TABLE IF NOT EXISTS vendas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            data_hora TEXT NOT NULL,
            data TEXT NOT NULL,
            usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
            mesa TEXT,
            observacao TEXT,
            pagamento TEXT NOT NULL,
            total INTEGER NOT NULL,
            desconto INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'ok',
            cancelada_por INTEGER,
            cancelada_em TEXT,
            motivo_cancelamento TEXT
        );
        CREATE INDEX IF NOT EXISTS ix_vendas_data ON vendas(data);
        CREATE TABLE IF NOT EXISTS venda_itens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            venda_id INTEGER NOT NULL REFERENCES vendas(id),
            produto_id INTEGER NOT NULL REFERENCES produtos(id),
            nome TEXT NOT NULL,
            categoria TEXT NOT NULL,
            quantidade INTEGER NOT NULL,
            preco_unit INTEGER NOT NULL,
            custo_unit INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS ix_itens_venda ON venda_itens(venda_id);
        CREATE TABLE IF NOT EXISTS contas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            mesa TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'aberta',
            aberta_em TEXT NOT NULL,
            aberta_por INTEGER,
            fechada_em TEXT,
            fechada_por INTEGER,
            pagamento TEXT,
            total INTEGER NOT NULL DEFAULT 0
        );
        CREATE UNIQUE INDEX IF NOT EXISTS ix_conta_aberta ON contas(mesa) WHERE status='aberta';
        CREATE TABLE IF NOT EXISTS erros_pedido (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            venda_id INTEGER NOT NULL REFERENCES vendas(id),
            data_hora TEXT NOT NULL,
            data TEXT NOT NULL,
            usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
            motivo TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pendente',
            resolvido_por INTEGER,
            resolvido_em TEXT,
            resposta TEXT,
            valor_retirado INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS ix_erros_data ON erros_pedido(data);
        CREATE INDEX IF NOT EXISTS ix_erros_venda ON erros_pedido(venda_id);
        CREATE TABLE IF NOT EXISTS erro_itens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            erro_id INTEGER NOT NULL REFERENCES erros_pedido(id),
            venda_item_id INTEGER NOT NULL,
            produto_id INTEGER NOT NULL REFERENCES produtos(id),
            nome TEXT NOT NULL,
            quantidade INTEGER NOT NULL,
            destino TEXT NOT NULL CHECK (destino IN ('descartar','estoque')),
            preco_unit INTEGER NOT NULL,
            custo_unit INTEGER NOT NULL,
            brinde INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS ix_erro_itens ON erro_itens(erro_id);
        CREATE TABLE IF NOT EXISTS movimentos_estoque (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            data_hora TEXT NOT NULL,
            produto_id INTEGER NOT NULL REFERENCES produtos(id),
            tipo TEXT NOT NULL,
            quantidade INTEGER NOT NULL,
            custo_unit INTEGER NOT NULL DEFAULT 0,
            observacao TEXT,
            usuario_id INTEGER
        );
        CREATE TABLE IF NOT EXISTS despesas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            data TEXT NOT NULL,
            descricao TEXT NOT NULL,
            categoria TEXT NOT NULL,
            valor INTEGER NOT NULL,
            usuario_id INTEGER,
            criado_em TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS pedidos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            codigo TEXT NOT NULL UNIQUE,
            criado_em TEXT NOT NULL,
            data TEXT NOT NULL,
            atualizado_em TEXT NOT NULL,
            tipo TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'novo',
            cliente_nome TEXT NOT NULL,
            telefone TEXT,
            mesa TEXT,
            endereco TEXT,
            referencia TEXT,
            observacao TEXT,
            pagamento TEXT NOT NULL,
            troco_para INTEGER NOT NULL DEFAULT 0,
            subtotal INTEGER NOT NULL,
            taxa_entrega INTEGER NOT NULL DEFAULT 0,
            total INTEGER NOT NULL,
            venda_id INTEGER,
            atendido_por INTEGER,
            motivo TEXT,
            ip TEXT
        );
        CREATE INDEX IF NOT EXISTS ix_pedidos_status ON pedidos(status);
        CREATE TABLE IF NOT EXISTS pedido_itens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            pedido_id INTEGER NOT NULL REFERENCES pedidos(id),
            produto_id INTEGER NOT NULL REFERENCES produtos(id),
            nome TEXT NOT NULL,
            quantidade INTEGER NOT NULL,
            preco_unit INTEGER NOT NULL,
            observacao TEXT
        );
        CREATE INDEX IF NOT EXISTS ix_pedido_itens ON pedido_itens(pedido_id);
        CREATE TABLE IF NOT EXISTS config (
            chave TEXT PRIMARY KEY,
            valor TEXT
        );
        CREATE TABLE IF NOT EXISTS ia_cameras (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT NOT NULL,
            setor TEXT NOT NULL,
            url TEXT NOT NULL,
            zona TEXT,
            ativa INTEGER NOT NULL DEFAULT 1,
            criado_em TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS ia_eventos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            camera_id INTEGER,
            data_hora TEXT NOT NULL,
            data TEXT NOT NULL,
            fonte TEXT NOT NULL,
            status TEXT NOT NULL,
            fotos TEXT,
            resposta TEXT,
            observacao TEXT,
            erro TEXT,
            modelo TEXT,
            tokens_in INTEGER NOT NULL DEFAULT 0,
            tokens_out INTEGER NOT NULL DEFAULT 0,
            custo_usd REAL NOT NULL DEFAULT 0,
            analisado_em TEXT,
            gravacao_id INTEGER
        );
        CREATE INDEX IF NOT EXISTS ix_ia_eventos_data ON ia_eventos(data);
        CREATE TABLE IF NOT EXISTS ia_deteccoes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            evento_id INTEGER NOT NULL REFERENCES ia_eventos(id),
            camera_id INTEGER,
            setor TEXT,
            data_hora TEXT NOT NULL,
            data TEXT NOT NULL,
            produto_id INTEGER,
            nome TEXT NOT NULL,
            quantidade INTEGER NOT NULL,
            confianca REAL NOT NULL DEFAULT 0,
            descricao TEXT,
            status TEXT NOT NULL,
            fonte TEXT NOT NULL DEFAULT 'ao_vivo',
            revisado_por INTEGER,
            revisado_em TEXT
        );
        CREATE INDEX IF NOT EXISTS ix_ia_det_data ON ia_deteccoes(data);
        CREATE TABLE IF NOT EXISTS ia_cobertura (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            camera_id INTEGER NOT NULL,
            setor TEXT NOT NULL,
            inicio TEXT NOT NULL,
            fim TEXT NOT NULL,
            fonte TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS ia_gravacoes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            camera_id INTEGER NOT NULL,
            arquivo TEXT NOT NULL,
            nome_original TEXT,
            inicio TEXT NOT NULL,
            status TEXT NOT NULL,
            erro TEXT,
            eventos INTEGER NOT NULL DEFAULT 0,
            criado_em TEXT NOT NULL
        );
        """
    )
    # migrações da versão 1.0
    adicionar_coluna(con, "produtos", "descricao", "TEXT NOT NULL DEFAULT ''")
    adicionar_coluna(con, "produtos", "no_cardapio", "INTEGER NOT NULL DEFAULT 1")
    if not novo and "brinde" not in [r["name"] for r in con.execute("PRAGMA table_info(venda_itens)")]:
        copia_pre_migracao(con)  # 1ª abertura com brindes: guarda cópia do banco antes de qualquer alteração
    adicionar_coluna(con, "venda_itens", "brinde", "INTEGER NOT NULL DEFAULT 0")
    adicionar_coluna(con, "venda_itens", "preco_tabela", "INTEGER")
    adicionar_coluna(con, "vendas", "brinde_motivo", "TEXT")
    adicionar_coluna(con, "produtos", "destaque", "INTEGER NOT NULL DEFAULT 0")
    adicionar_coluna(con, "vendas", "taxa_entrega", "INTEGER NOT NULL DEFAULT 0")
    adicionar_coluna(con, "vendas", "origem", "TEXT NOT NULL DEFAULT 'balcao'")
    adicionar_coluna(con, "vendas", "pedido_id", "INTEGER")
    adicionar_coluna(con, "vendas", "conta_id", "INTEGER")
    adicionar_coluna(con, "vendas", "entregue_em", "TEXT")
    adicionar_coluna(con, "vendas", "entregue_por", "INTEGER")
    con.execute("CREATE INDEX IF NOT EXISTS ix_vendas_conta ON vendas(conta_id)")
    adicionar_coluna(con, "pedidos", "origem", "TEXT NOT NULL DEFAULT 'cardapio'")
    cols = [r["name"] for r in con.execute("PRAGMA table_info(produtos)")]
    if "setor" not in cols:
        con.execute("ALTER TABLE produtos ADD COLUMN setor TEXT NOT NULL DEFAULT 'cozinha'")
        con.execute("UPDATE produtos SET setor='bar' WHERE categoria='Bebidas'")
    # versão 3.6: perfil de cobrança, nome do cliente na mesa, troca de mesa e pedidos de bar/cozinha
    if not novo and "setor" not in [r["name"] for r in con.execute("PRAGMA table_info(vendas)")]:
        copia_pre_migracao(con, "antes_da_versao_3.6.db")
    # a cobrança é um "funcionario" com outra função (assim a tabela antiga não precisa ser recriada)
    adicionar_coluna(con, "usuarios", "funcao", "TEXT NOT NULL DEFAULT 'pedidos'")
    # dados cadastrais do funcionário e custo do óleo por item
    for col in ("telefone", "endereco", "pix", "conta_bancaria"):
        adicionar_coluna(con, "usuarios", col, "TEXT NOT NULL DEFAULT ''")
    adicionar_coluna(con, "produtos", "usa_oleo", "INTEGER NOT NULL DEFAULT 0")
    adicionar_coluna(con, "produtos", "oleo_ml", "INTEGER NOT NULL DEFAULT 0")  # ml de óleo gastos por unidade
    adicionar_coluna(con, "contas", "cliente", "TEXT NOT NULL DEFAULT ''")
    adicionar_coluna(con, "vendas", "setor", "TEXT NOT NULL DEFAULT ''")  # '' = misto
    adicionar_coluna(con, "pedidos", "setor", "TEXT NOT NULL DEFAULT ''")
    adicionar_coluna(con, "pedidos", "grupo", "INTEGER")  # parte separada de um pedido do cardápio
    # versão 3.9: pronto e servido item por item
    if not novo and "qtd_pronta" not in [r["name"] for r in con.execute("PRAGMA table_info(pedido_itens)")]:
        copia_pre_migracao(con, "antes_da_versao_3.9.db")
    adicionar_coluna(con, "pedido_itens", "qtd_pronta", "INTEGER NOT NULL DEFAULT 0")
    adicionar_coluna(con, "pedido_itens", "qtd_servida", "INTEGER NOT NULL DEFAULT 0")
    con.execute("""CREATE TABLE IF NOT EXISTS trocas_mesa (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conta_id INTEGER NOT NULL REFERENCES contas(id),
        de TEXT NOT NULL,
        para TEXT NOT NULL,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
        data_hora TEXT NOT NULL
    )""")
    con.execute("""CREATE TABLE IF NOT EXISTS pagamentos_conta (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conta_id INTEGER NOT NULL REFERENCES contas(id),
        valor INTEGER NOT NULL,
        forma TEXT NOT NULL,
        tipo TEXT NOT NULL,
        data_hora TEXT NOT NULL,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
        estornado_em TEXT,
        estornado_por INTEGER,
        motivo_estorno TEXT
    )""")
    con.execute("CREATE INDEX IF NOT EXISTS ix_pagamentos_conta ON pagamentos_conta(conta_id)")
    con.execute("""CREATE TABLE IF NOT EXISTS fichas_custo (
        produto_id INTEGER PRIMARY KEY REFERENCES produtos(id),
        dados TEXT NOT NULL,
        atualizado_em TEXT NOT NULL,
        usuario_id INTEGER
    )""")
    # pedidos de mesa lançados antes desta versão e ainda não entregues passam a aparecer em Pedidos
    for v in con.execute(
        """SELECT v.id FROM vendas v JOIN contas c ON c.id=v.conta_id WHERE v.status='ok' AND c.status='aberta'
           AND v.pedido_id IS NULL AND v.entregue_em IS NULL ORDER BY v.id""").fetchall():
        criar_pedido_equipe(con, v["id"])
    for k, v in CONFIG_PADRAO.items():
        con.execute("INSERT OR IGNORE INTO config (chave, valor) VALUES (?,?)", (k, v))

    if novo:
        con.execute(
            "INSERT INTO usuarios (nome, login, senha, perfil, trocar_senha, criado_em) VALUES (?,?,?,?,1,?)",
            ("Administrador", "admin", hash_senha("admin123"), "admin", agora()),
        )
        exemplos = [
            ("Porção de Tilápia Frita", "Porções", 5990, 2200, 40, 5, "Iscas de tilápia empanadas e crocantes, acompanham limão e molho tártaro. Serve 2 pessoas.", 1),
            ("Porção de Isca de Tilápia", "Porções", 4990, 1800, 40, 5, "Tiras de tilápia fritas na hora, com molho da casa.", 0),
            ("Porção de Batata Frita", "Porções", 2990, 800, 50, 5, "Batata frita sequinha. Adicione cheddar e bacon pedindo nas observações.", 0),
            ("Tilápia Grelhada c/ Arroz e Salada", "Pratos", 4590, 1600, 30, 5, "Filé de tilápia grelhado, arroz branco, salada verde e vinagrete. Individual.", 1),
            ("Moqueca de Tilápia", "Pratos", 7990, 2800, 20, 3, "Moqueca cremosa com leite de coco e dendê, arroz e pirão. Serve 2 pessoas.", 1),
            ("Cerveja Lata 350ml", "Bebidas", 790, 380, 120, 24, "Bem gelada.", 0),
            ("Refrigerante Lata", "Bebidas", 690, 300, 80, 12, "Coca-Cola, Guaraná ou Soda. Informe o sabor nas observações.", 0),
            ("Água Mineral 500ml", "Bebidas", 450, 150, 60, 12, "Com ou sem gás.", 0),
            ("Suco Natural", "Bebidas", 990, 300, 40, 5, "Laranja, limão, maracujá ou abacaxi com hortelã (500ml).", 0),
            ("Pudim", "Sobremesas", 1290, 400, 15, 3, "Pudim de leite condensado caseiro.", 0),
        ]
        for nome, cat, preco, custo, est, mn, desc, dest in exemplos:
            cur = con.execute(
                """INSERT INTO produtos (nome, categoria, preco, custo, estoque, estoque_minimo, descricao, destaque, criado_em)
                   VALUES (?,?,?,?,?,?,?,?,?)""",
                (nome, cat, preco, custo, est, mn, desc, dest, agora()),
            )
            if cat == "Bebidas":
                con.execute("UPDATE produtos SET setor='bar' WHERE id=?", (cur.lastrowid,))
            registrar_mov(con, cur.lastrowid, "entrada", est, custo, "Estoque inicial (exemplo)", 1)
    con.execute("DELETE FROM sessoes WHERE expira_em < ?", (agora(),))
    con.commit()
    con.close()


def registrar_mov(con, produto_id, tipo, qtd, custo, obs, usuario_id, ts=None):
    con.execute(
        "INSERT INTO movimentos_estoque (data_hora, produto_id, tipo, quantidade, custo_unit, observacao, usuario_id) VALUES (?,?,?,?,?,?,?)",
        (ts or agora(), produto_id, tipo, qtd, custo, obs, usuario_id),
    )


def cfg(con, chave=None):
    d = {r["chave"]: r["valor"] for r in con.execute("SELECT chave, valor FROM config")}
    for k, v in CONFIG_PADRAO.items():
        d.setdefault(k, v)
    return d if chave is None else d.get(chave, "")


def backup_automatico(atualizar=False):
    """Guarda uma cópia do banco por dia (mantém os últimos 30 dias).
    atualizar=True regrava a cópia de hoje com as vendas mais recentes."""
    try:
        destino = os.path.join(BACKUPS, f"backup_{hoje()}.db")
        if atualizar or not os.path.exists(destino):
            parcial = destino + ".parcial"  # só troca a cópia de hoje quando a nova estiver completa
            src = conectar()
            dst = sqlite3.connect(parcial)
            src.backup(dst)
            dst.close()
            src.close()
            os.replace(parcial, destino)
        arquivos = sorted(f for f in os.listdir(BACKUPS) if f.startswith("backup_") and f.endswith(".db"))
        for velho in arquivos[:-30]:
            os.remove(os.path.join(BACKUPS, velho))
    except Exception as e:  # nunca derrubar o servidor por causa do backup
        print("Aviso: falha no backup automático:", e)


# ------------------------------------------------------------- utilidades ---
class ErroApi(Exception):
    def __init__(self, status, msg):
        super().__init__(msg)
        self.status = status
        self.msg = msg


def exigir(cond, msg, status=400):
    if not cond:
        raise ErroApi(status, msg)


def inteiro(v, nome, minimo=None, maximo=None):
    try:
        n = int(v)
    except (TypeError, ValueError):
        raise ErroApi(400, f"Valor inválido para {nome}.")
    if minimo is not None and n < minimo:
        raise ErroApi(400, f"{nome.capitalize()} deve ser no mínimo {minimo}.")
    if maximo is not None and n > maximo:
        raise ErroApi(400, f"{nome.capitalize()} deve ser no máximo {maximo}.")
    return n


def texto(v, nome, obrigatorio=True, maximo=200):
    s = v.strip() if isinstance(v, str) else ("" if v is None else str(v).strip())
    if obrigatorio:
        exigir(s, f"Informe {nome}.")
    return s[:maximo]


def data_valida(s, padrao):
    s = (s or "").strip() or padrao
    try:
        datetime.strptime(s, "%Y-%m-%d")
    except ValueError:
        raise ErroApi(400, "Data inválida.")
    return s


def linhas(rows):
    return [dict(r) for r in rows]


def reais(c):
    return f"{c / 100:.2f}".replace(".", ",")


class Limitador:
    """Limita tentativas por IP (login errado, pedidos públicos)."""

    def __init__(self, maximo, janela_seg):
        self.maximo, self.janela = maximo, janela_seg
        self.reg = {}
        self.lock = threading.Lock()

    def excedeu(self, chave):
        with self.lock:
            agora_ = time.time()
            lst = [t for t in self.reg.get(chave, []) if agora_ - t < self.janela]
            self.reg[chave] = lst
            return len(lst) >= self.maximo

    def marcar(self, chave):
        with self.lock:
            self.reg.setdefault(chave, []).append(time.time())


LIMITE_LOGIN = Limitador(8, 15 * 60)
LIMITE_PEDIDO = Limitador(6, 10 * 60)


# ------------------------------------------------------ túnel (internet) ---
class Tunel:
    """Controla o cloudflared para publicar o cardápio na internet."""

    URL_DOWNLOAD = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"

    def __init__(self):
        self.proc = None
        self.estado = "desligado"   # desligado | baixando | conectando | ativo | erro
        self.url = ""
        self.erro = ""
        self.modo = "off"
        self.token = ""
        self.lock = threading.Lock()
        self.geracao = 0

    def status(self):
        return {"estado": self.estado, "url": self.url, "erro": self.erro, "modo": self.modo}

    def executavel(self):
        nome = "cloudflared.exe" if os.name == "nt" else "cloudflared"
        local = os.path.join(FERRAMENTAS, nome)
        if os.path.isfile(local):
            return local
        return shutil.which("cloudflared") or ""

    def configurar(self, modo, token, url_fixa):
        with self.lock:
            self._parar()
            self.geracao += 1
            self.modo, self.token = modo, token
            self.url = url_fixa if modo == "fixo" else ""
            self.erro = ""
            if modo == "off":
                self.estado = "desligado"
                return
            self.estado = "conectando"
            threading.Thread(target=self._rodar, args=(self.geracao,), daemon=True).start()

    def _parar(self):
        if self.proc and self.proc.poll() is None:
            try:
                self.proc.terminate()
                self.proc.wait(5)
            except Exception:
                try:
                    self.proc.kill()
                except Exception:
                    pass
        self.proc = None

    def parar(self):
        with self.lock:
            self.geracao += 1
            self._parar()

    def _baixar(self):
        if os.name != "nt" or platform.machine().lower() not in ("amd64", "x86_64"):
            raise RuntimeError("Instale o cloudflared manualmente (https://github.com/cloudflare/cloudflared).")
        self.estado = "baixando"
        destino = os.path.join(FERRAMENTAS, "cloudflared.exe")
        tmp = destino + ".part"
        urllib.request.urlretrieve(self.URL_DOWNLOAD, tmp)
        os.replace(tmp, destino)
        return destino

    def _rodar(self, geracao):
        tentativas = 0
        while geracao == self.geracao:
            try:
                exe = self.executavel() or self._baixar()
                if geracao != self.geracao:
                    return
                self.estado = "conectando"
                if self.modo == "fixo":
                    exigir(self.token, "Informe o token do túnel fixo.")
                    cmd = [exe, "tunnel", "--no-autoupdate", "run", "--token", self.token]
                else:
                    cmd = [exe, "tunnel", "--no-autoupdate", "--url", f"http://localhost:{PORTA}"]
                flags = 0x08000000 if os.name == "nt" else 0  # CREATE_NO_WINDOW
                with self.lock:
                    if geracao != self.geracao:
                        return
                    self.proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                                 text=True, encoding="utf-8", errors="replace", creationflags=flags)
                proc = self.proc
                for linha in proc.stdout:
                    if geracao != self.geracao:
                        break
                    m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", linha)
                    if m and self.modo == "temporario":
                        self.url = m.group(0)
                        self.estado = "ativo"
                        tentativas = 0
                        print(f"   Cardápio na internet: {self.url}/cardapio")
                    if self.modo == "fixo" and ("Registered tunnel connection" in linha or "Connection registered" in linha):
                        self.estado = "ativo"
                        tentativas = 0
                proc.wait()
                if geracao != self.geracao:
                    return
                self.estado = "erro"
                self.erro = "A conexão com a internet caiu. Tentando novamente…"
            except ErroApi as e:
                self.estado, self.erro = "erro", e.msg
                return
            except Exception as e:
                self.estado, self.erro = "erro", f"Não foi possível ativar: {e}"
            tentativas += 1
            time.sleep(min(60, 5 * tentativas))


TUNEL = Tunel()
atexit.register(TUNEL.parar)


# ------------------------------------------------------------------ rotas ---
ROTAS = []
REVISAO = [secrets.token_hex(4), 0]  # muda a cada alteração: as telas abertas percebem e se atualizam
SEM_REVISAO = {"api_login", "api_logout", "api_imprimir", "api_impressora_teste", "api_app_mostrar",
               "api_atualizacao_instalar"}


def rota(metodo, caminho, perfil=None, upload=False, trava=True):
    """perfil: None = público | 'logado' | 'pedidos' (lança pedidos: todos menos o "só cobrança") |
    'cobranca' (recebe e fecha conta: todos menos o "só pedidos") | 'admin'.  upload: False | 'midia' | 'foto_ia' | 'gravacao'.
    trava=False: a rota pode demorar (câmera) e não segura a trava global do banco."""
    partes = caminho.strip("/").split("/")
    if upload is True:
        upload = "midia"

    def deco(fn):
        ROTAS.append((metodo, partes, perfil, fn, upload, trava))
        return fn

    return deco


def casar(partes_rota, partes_url):
    if len(partes_rota) != len(partes_url):
        return None
    params = {}
    for a, b in zip(partes_rota, partes_url):
        if a.startswith("{"):
            nome = a[1:-1]
            if nome == "codigo":
                if not re.fullmatch(r"[A-Za-z0-9_-]{6,40}", b):
                    return None
                params[nome] = b
            elif nome == "arquivo":
                if not re.fullmatch(r"[A-Za-z0-9_-]{4,80}\.jpg", b):
                    return None
                params[nome] = b
            else:
                if not b.isdigit():
                    return None
                params[nome] = int(b)
        elif a != b:
            return None
    return params


# ---- autenticação
@rota("GET", "/api/config")
def api_config(ctx):
    return {"nome": cfg(ctx.con, "nome"), "categorias": CATEGORIAS, "pagamentos": PAGAMENTOS, "versao": VERSAO,
            "rede": f"{ip_local()}:{PORTA}", "desktop": APP["desktop"], "site": cfg(ctx.con, "site_url"),
            "impressora": bool(impressora_em_uso(cfg(ctx.con)))}


@rota("POST", "/api/login")
def api_login(ctx):
    exigir(not LIMITE_LOGIN.excedeu(ctx.ip), "Muitas tentativas erradas. Aguarde 15 minutos.", 429)
    login = texto(ctx.body.get("login"), "o usuário")
    senha = ctx.body.get("senha") or ""
    u = ctx.con.execute("SELECT * FROM usuarios WHERE login=?", (login,)).fetchone()
    if not (u and confere_senha(senha, u["senha"])):
        LIMITE_LOGIN.marcar(ctx.ip)
        raise ErroApi(401, "Usuário ou senha incorretos.")
    exigir(u["ativo"], "Este usuário está desativado. Procure o administrador.", 403)
    token = secrets.token_urlsafe(32)
    expira = (datetime.now() + timedelta(hours=SESSAO_HORAS)).strftime("%Y-%m-%d %H:%M:%S")
    ctx.con.execute("INSERT INTO sessoes VALUES (?,?,?)", (token, u["id"], expira))
    ctx.con.commit()
    return {"token": token, "usuario": usuario_publico(u)}


# funcionario = atendente (pedidos e cobrança); pedidos = só pedidos, sem valores; caixa = só cobrança
PERFIS = ("admin", "funcionario", "pedidos", "caixa")
# no banco os três últimos são "funcionario"; a coluna funcao diz qual é ('pedidos', o padrão = atendente completo)
FUNCOES = {"pedidos": "so_pedidos", "caixa": "cobranca"}


def perfil_de(u):
    if u["perfil"] != "funcionario":
        return u["perfil"]
    return next((p for p, f in FUNCOES.items() if f == u["funcao"]), "funcionario")


def perfil_no_banco(perfil):
    """(perfil, funcao) gravados para o perfil escolhido na tela."""
    if perfil in FUNCOES:
        return "funcionario", FUNCOES[perfil]
    return perfil, "pedidos"


def usuario_publico(u):
    return {
        "id": u["id"], "nome": u["nome"], "login": u["login"], "perfil": perfil_de(u),
        "ativo": bool(u["ativo"]), "trocar_senha": bool(u["trocar_senha"]), "criado_em": u["criado_em"],
    }


@rota("POST", "/api/logout", "logado")
def api_logout(ctx):
    ctx.con.execute("DELETE FROM sessoes WHERE token=?", (ctx.token,))
    ctx.con.commit()
    return {"ok": True}


@rota("GET", "/api/eu", "logado")
def api_eu(ctx):
    return usuario_publico(ctx.usuario)


@rota("PUT", "/api/eu/senha", "logado")
def api_minha_senha(ctx):
    atual = ctx.body.get("atual") or ""
    nova = ctx.body.get("nova") or ""
    exigir(confere_senha(atual, ctx.usuario["senha"]), "Senha atual incorreta.")
    exigir(len(nova) >= 6, "A nova senha precisa ter pelo menos 6 caracteres.")
    exigir(nova != atual, "A nova senha deve ser diferente da atual.")
    ctx.con.execute("UPDATE usuarios SET senha=?, trocar_senha=0 WHERE id=?", (hash_senha(nova), ctx.usuario["id"]))
    ctx.con.execute("DELETE FROM sessoes WHERE usuario_id=? AND token<>?", (ctx.usuario["id"], ctx.token))
    ctx.con.commit()
    return {"ok": True}


# ---- usuários (admin)
CAMPOS_FUNC = {"telefone": 30, "endereco": 200, "pix": 100, "conta_bancaria": 200}


def dados_funcionario(b, atual=None):
    """Telefone, endereço, Pix e conta bancária (todos opcionais)."""
    return {k: texto(b.get(k, atual[k] if atual else ""), "", obrigatorio=False, maximo=m) for k, m in CAMPOS_FUNC.items()}


@rota("GET", "/api/usuarios", "admin")
def api_usuarios(ctx):
    return [{**usuario_publico(u), **{k: u[k] or "" for k in CAMPOS_FUNC}}
            for u in ctx.con.execute("SELECT * FROM usuarios ORDER BY ativo DESC, nome")]


@rota("POST", "/api/usuarios", "admin")
def api_usuario_criar(ctx):
    b = ctx.body
    nome = texto(b.get("nome"), "o nome")
    login = texto(b.get("login"), "o usuário de acesso", maximo=40).lower()
    exigir(re.fullmatch(r"[a-z0-9._-]+", login), "O usuário de acesso deve ter só letras, números, ponto ou traço (sem espaços e acentos).")
    senha = b.get("senha") or ""
    exigir(len(senha) >= 6, "A senha precisa ter pelo menos 6 caracteres.")
    perfil = b.get("perfil")
    exigir(perfil in PERFIS, "Perfil inválido.")
    existe = ctx.con.execute("SELECT 1 FROM usuarios WHERE login=?", (login,)).fetchone()
    exigir(not existe, "Já existe um usuário com esse login.")
    f = dados_funcionario(b)
    ctx.con.execute(
        "INSERT INTO usuarios (nome, login, senha, perfil, funcao, trocar_senha, criado_em, telefone, endereco, pix, conta_bancaria)"
        " VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        (nome, login, hash_senha(senha), *perfil_no_banco(perfil), 1 if b.get("trocar_senha", True) else 0, agora(),
         f["telefone"], f["endereco"], f["pix"], f["conta_bancaria"]),
    )
    ctx.con.commit()
    return {"ok": True}


@rota("PUT", "/api/usuarios/{id}", "admin")
def api_usuario_editar(ctx, id):
    u = ctx.con.execute("SELECT * FROM usuarios WHERE id=?", (id,)).fetchone()
    exigir(u, "Usuário não encontrado.", 404)
    b = ctx.body
    nome = texto(b.get("nome", u["nome"]), "o nome")
    perfil = b.get("perfil", perfil_de(u))
    exigir(perfil in PERFIS, "Perfil inválido.")
    ativo = 1 if b.get("ativo", bool(u["ativo"])) else 0
    if id == ctx.usuario["id"]:
        exigir(ativo == 1, "Você não pode desativar o seu próprio usuário.")
        exigir(perfil == "admin", "Você não pode remover o seu próprio acesso de administrador.")
    if u["perfil"] == "admin" and (perfil != "admin" or not ativo):
        outros = ctx.con.execute(
            "SELECT COUNT(*) FROM usuarios WHERE perfil='admin' AND ativo=1 AND id<>?", (id,)
        ).fetchone()[0]
        exigir(outros > 0, "É preciso manter pelo menos um administrador ativo.")
    f = dados_funcionario(b, u)
    ctx.con.execute("UPDATE usuarios SET nome=?, perfil=?, funcao=?, ativo=?, telefone=?, endereco=?, pix=?, conta_bancaria=? WHERE id=?",
                    (nome, *perfil_no_banco(perfil), ativo, f["telefone"], f["endereco"], f["pix"], f["conta_bancaria"], id))
    if b.get("nova_senha"):
        exigir(len(b["nova_senha"]) >= 6, "A senha precisa ter pelo menos 6 caracteres.")
        ctx.con.execute("UPDATE usuarios SET senha=?, trocar_senha=1 WHERE id=?", (hash_senha(b["nova_senha"]), id))
    if not ativo or b.get("nova_senha") or perfil != perfil_de(u):
        ctx.con.execute("DELETE FROM sessoes WHERE usuario_id=?", (id,))
    ctx.con.commit()
    return {"ok": True}


# ---- produtos / estoque
def midias_por_produto(con, ids=None):
    sql = "SELECT * FROM midias"
    args = []
    if ids is not None:
        if not ids:
            return {}
        sql += f" WHERE produto_id IN ({','.join('?' * len(ids))})"
        args = list(ids)
    sql += " ORDER BY ordem, id"
    out = {}
    for m in con.execute(sql, args):
        out.setdefault(m["produto_id"], []).append(
            {"id": m["id"], "tipo": m["tipo"], "url": f"/midia/{m['arquivo']}"}
        )
    return out


def reservados(con):
    """Quantidades em pedidos online ainda não confirmados (reservadas do estoque)."""
    return {
        r["produto_id"]: r["q"]
        for r in con.execute(
            """SELECT i.produto_id, SUM(i.quantidade) q FROM pedido_itens i JOIN pedidos p ON p.id=i.pedido_id
               WHERE p.status='novo' GROUP BY i.produto_id"""
        )
    }


@rota("GET", "/api/produtos", "pedidos")
def api_produtos(ctx):
    todos = ctx.q.get("todos") == "1" and ctx.admin
    sql = "SELECT * FROM produtos" + ("" if todos else " WHERE ativo=1") + " ORDER BY categoria, nome"
    vendidos = {
        r["produto_id"]: r["q"]
        for r in ctx.con.execute(
            """SELECT i.produto_id, SUM(i.quantidade) q FROM venda_itens i JOIN vendas v ON v.id=i.venda_id
               WHERE v.data=? AND v.status='ok' GROUP BY i.produto_id""",
            (hoje(),),
        )
    }
    res = reservados(ctx.con)
    litro = oleo_por_litro(ctx.con)
    prods = ctx.con.execute(sql).fetchall()
    mids = midias_por_produto(ctx.con, [p["id"] for p in prods])
    out = []
    for p in prods:
        d = dict(p)
        d["vendidos_hoje"] = vendidos.get(p["id"], 0)
        d["reservado"] = res.get(p["id"], 0)
        d["midias"] = mids.get(p["id"], [])
        d["setor_pedido"] = setor_do_pedido(p)
        d["custo_oleo"] = custo_oleo_item(ctx.con, p, litro)
        if not ctx.admin:
            d = sem_valores(d)
            d.pop("vendidos_hoje", None)
        out.append(d)
    return out


def oleo_por_litro(con):
    """Centavos por litro de óleo = preço pago / litros comprados."""
    try:
        litros = float(str(cfg(con, "oleo_litros")).replace(",", "."))
        return int(cfg(con, "oleo_preco") or 0) / litros if litros > 0 else 0
    except ValueError:
        return 0


def custo_oleo_item(con, p, por_litro=None):
    ml = p["oleo_ml"] or 0
    if ml <= 0:
        return 0
    return round(ml / 1000 * (oleo_por_litro(con) if por_litro is None else por_litro))


def custo_do_item(con, p):
    """Custo de uma unidade vendida: custo do produto + o óleo gasto nela."""
    return p["custo"] + custo_oleo_item(con, p)


@rota("GET", "/api/oleo", "admin")
def api_oleo_ler(ctx):
    return {"preco": inteiro(cfg(ctx.con, "oleo_preco") or 0, "preço", 0), "litros": cfg(ctx.con, "oleo_litros"),
            "por_litro": round(oleo_por_litro(ctx.con))}


@rota("PUT", "/api/oleo", "admin")
def api_oleo(ctx):
    """Preço e litros da compra do óleo; o custo por item é calculado sozinho a partir disso."""
    preco = inteiro(ctx.body.get("preco"), "preço do óleo", 0, 100000000)
    try:
        litros = float(str(ctx.body.get("litros")).replace(",", "."))
    except ValueError:
        litros = 0
    exigir(0 < litros <= 10000, "Informe quantos litros vieram na compra.")
    for k, v in (("oleo_preco", str(preco)), ("oleo_litros", f"{litros:g}")):
        ctx.con.execute("INSERT OR REPLACE INTO config (chave, valor) VALUES (?,?)", (k, v))
    ctx.con.commit()
    return {"ok": True}


def dados_produto(b, atual=None):
    atual = atual or {}
    nome = texto(b.get("nome", atual.get("nome")), "o nome do produto", maximo=80)
    cat = b.get("categoria", atual.get("categoria"))
    exigir(cat in CATEGORIAS, "Categoria inválida.")
    return {
        "nome": nome,
        "categoria": cat,
        "preco": inteiro(b.get("preco", atual.get("preco")), "preço", 0),
        "custo": inteiro(b.get("custo", atual.get("custo", 0)), "custo", 0),
        "estoque_minimo": inteiro(b.get("estoque_minimo", atual.get("estoque_minimo", 0)), "estoque mínimo", 0),
        "controla_estoque": 1 if b.get("controla_estoque", atual.get("controla_estoque", 1)) else 0,
        "ativo": 1 if b.get("ativo", atual.get("ativo", 1)) else 0,
        "descricao": texto(b.get("descricao", atual.get("descricao", "")), "", obrigatorio=False, maximo=500),
        "no_cardapio": 1 if b.get("no_cardapio", atual.get("no_cardapio", 1)) else 0,
        "destaque": 1 if b.get("destaque", atual.get("destaque", 0)) else 0,
        "oleo_ml": inteiro(b.get("oleo_ml", atual.get("oleo_ml", 0)) or 0, "óleo por item (ml)", 0, 5000),
        "setor": setor_produto(b.get("setor", atual.get("setor")), cat),
    }


def setor_produto(v, categoria):
    if v in ("cozinha", "bar", "nenhum"):
        return v
    return "bar" if categoria == "Bebidas" else "cozinha"


# ---- para onde vai o pedido: cozinha ou bar
SETORES_PEDIDO = {"cozinha": "Cozinha", "bar": "Bar"}


def setor_do_pedido(p):
    """'nenhum' é só para as câmeras: para o pedido vale a categoria."""
    if p["setor"] in SETORES_PEDIDO:
        return p["setor"]
    return "bar" if p["categoria"] == "Bebidas" else "cozinha"


def por_setor(itens, produto):
    """Separa itens em {setor: [itens]}, sempre com a cozinha primeiro."""
    grupos = {s: [] for s in SETORES_PEDIDO}
    for item in itens:
        grupos[setor_do_pedido(produto(item))].append(item)
    return {s: v for s, v in grupos.items() if v}


def itens_com_setor(con, tabela, coluna, ident):
    """Itens de uma venda ou pedido, cada um com o setor do produto."""
    itens = linhas(con.execute(
        f"""SELECT i.*, p.setor produto_setor, p.categoria produto_categoria FROM {tabela} i
            JOIN produtos p ON p.id=i.produto_id WHERE i.{coluna}=? ORDER BY i.id""", (ident,)))
    for i in itens:
        i["setor"] = setor_do_pedido({"setor": i.pop("produto_setor"), "categoria": i.pop("produto_categoria")})
    return itens


@rota("PUT", "/api/produtos/setores", "admin")
def api_produtos_setores(ctx):
    """Conferência rápida: define de uma vez quais produtos saem pela cozinha e quais pelo bar."""
    setores = ctx.body.get("setores")
    exigir(isinstance(setores, dict) and 0 < len(setores) <= 2000, "Nada para salvar.")
    for chave, setor in setores.items():
        exigir(setor in SETORES_PEDIDO, "Escolha cozinha ou bar.")
        ctx.con.execute("UPDATE produtos SET setor=? WHERE id=?", (setor, inteiro(chave, "produto")))
    ctx.con.commit()
    return {"ok": True, "alterados": len(setores)}


@rota("POST", "/api/produtos", "admin")
def api_produto_criar(ctx):
    d = dados_produto(ctx.body)
    d["estoque"] = inteiro(ctx.body.get("estoque", 0), "estoque inicial", 0)
    d["criado_em"] = agora()
    cols = ",".join(d)
    cur = ctx.con.execute(f"INSERT INTO produtos ({cols}) VALUES ({','.join('?' * len(d))})", list(d.values()))
    if d["estoque"]:
        registrar_mov(ctx.con, cur.lastrowid, "entrada", d["estoque"], d["custo"], "Estoque inicial", ctx.usuario["id"])
    ctx.con.commit()
    return {"ok": True, "id": cur.lastrowid}


@rota("PUT", "/api/produtos/{id}", "admin")
def api_produto_editar(ctx, id):
    p = ctx.con.execute("SELECT * FROM produtos WHERE id=?", (id,)).fetchone()
    exigir(p, "Produto não encontrado.", 404)
    d = dados_produto(ctx.body, dict(p))
    ctx.con.execute(f"UPDATE produtos SET {', '.join(k + '=?' for k in d)} WHERE id=?", [*d.values(), id])
    ctx.con.commit()
    return {"ok": True}


def apagar_arquivo_midia(nome):
    try:
        caminho = os.path.join(MIDIAS, os.path.basename(nome))
        if os.path.isfile(caminho):
            os.remove(caminho)
    except OSError:
        pass


@rota("DELETE", "/api/produtos/{id}", "admin")
def api_produto_excluir(ctx, id):
    usado = ctx.con.execute(
        "SELECT 1 FROM venda_itens WHERE produto_id=? UNION SELECT 1 FROM pedido_itens WHERE produto_id=? "
        "UNION SELECT 1 FROM erro_itens WHERE produto_id=? LIMIT 1", (id, id, id)
    ).fetchone()
    if usado:
        ctx.con.execute("UPDATE produtos SET ativo=0 WHERE id=?", (id,))
        ctx.con.commit()
        return {"ok": True, "msg": "O produto já tem vendas registradas, então foi apenas desativado."}
    arquivos = [m["arquivo"] for m in ctx.con.execute("SELECT arquivo FROM midias WHERE produto_id=?", (id,))]
    ctx.con.execute("DELETE FROM midias WHERE produto_id=?", (id,))
    ctx.con.execute("DELETE FROM fichas_custo WHERE produto_id=?", (id,))
    ctx.con.execute("DELETE FROM movimentos_estoque WHERE produto_id=?", (id,))
    ctx.con.execute("DELETE FROM produtos WHERE id=?", (id,))
    ctx.con.commit()
    for a in arquivos:
        apagar_arquivo_midia(a)
    return {"ok": True, "msg": "Produto excluído."}


# ---- mídias (fotos e vídeos)
def checar_upload(tipo_mime, tamanho):
    tipo_mime = (tipo_mime or "").split(";")[0].strip().lower()
    if tipo_mime in FOTO_TIPOS:
        exigir(tamanho <= FOTO_MAX, f"Foto muito grande (máx. {FOTO_MAX // 1048576} MB).", 413)
        return "foto", FOTO_TIPOS[tipo_mime]
    if tipo_mime in VIDEO_TIPOS:
        exigir(tamanho <= VIDEO_MAX, f"Vídeo muito grande (máx. {VIDEO_MAX // 1048576} MB). Grave em resolução menor ou corte o vídeo.", 413)
        return "video", VIDEO_TIPOS[tipo_mime]
    raise ErroApi(415, "Formato não aceito. Use foto JPG, PNG ou WEBP, ou vídeo MP4, WEBM ou MOV.")


@rota("POST", "/api/produtos/{id}/midias", "admin", upload="midia")
def api_midia_enviar(ctx, id):
    p = ctx.con.execute("SELECT id FROM produtos WHERE id=?", (id,)).fetchone()
    exigir(p, "Produto não encontrado.", 404)
    qtd = ctx.con.execute("SELECT COUNT(*), COALESCE(MAX(ordem),0) FROM midias WHERE produto_id=?", (id,)).fetchone()
    exigir(qtd[0] < MIDIAS_POR_PRODUTO, f"Limite de {MIDIAS_POR_PRODUTO} fotos/vídeos por produto.")
    cur = ctx.con.execute(
        "INSERT INTO midias (produto_id, tipo, arquivo, ordem, criado_em) VALUES (?,?,?,?,?)",
        (id, ctx.upload_tipo, ctx.upload_nome, qtd[1] + 1, agora()),
    )
    ctx.con.commit()
    ctx.upload_usado = True
    return {"ok": True, "id": cur.lastrowid, "url": f"/midia/{ctx.upload_nome}", "tipo": ctx.upload_tipo}


@rota("DELETE", "/api/midias/{id}", "admin")
def api_midia_excluir(ctx, id):
    m = ctx.con.execute("SELECT * FROM midias WHERE id=?", (id,)).fetchone()
    exigir(m, "Arquivo não encontrado.", 404)
    ctx.con.execute("DELETE FROM midias WHERE id=?", (id,))
    ctx.con.commit()
    apagar_arquivo_midia(m["arquivo"])
    return {"ok": True}


@rota("POST", "/api/midias/{id}/capa", "admin")
def api_midia_capa(ctx, id):
    m = ctx.con.execute("SELECT * FROM midias WHERE id=?", (id,)).fetchone()
    exigir(m, "Arquivo não encontrado.", 404)
    minimo = ctx.con.execute("SELECT COALESCE(MIN(ordem),0) FROM midias WHERE produto_id=?", (m["produto_id"],)).fetchone()[0]
    ctx.con.execute("UPDATE midias SET ordem=? WHERE id=?", (minimo - 1, id))
    ctx.con.commit()
    return {"ok": True}


@rota("POST", "/api/estoque", "admin")
def api_estoque(ctx):
    b = ctx.body
    pid = inteiro(b.get("produto_id"), "produto")
    p = ctx.con.execute("SELECT * FROM produtos WHERE id=?", (pid,)).fetchone()
    exigir(p, "Produto não encontrado.", 404)
    tipo = b.get("tipo")
    obs = texto(b.get("observacao"), "", obrigatorio=False)
    if tipo == "entrada":
        qtd = inteiro(b.get("quantidade"), "quantidade", 1)
        custo = inteiro(b.get("custo_unit", p["custo"]), "custo", 0)
        ctx.con.execute("UPDATE produtos SET estoque=estoque+?, custo=? WHERE id=?", (qtd, custo, pid))
        mov = qtd
    elif tipo == "ajuste":
        novo = inteiro(b.get("quantidade"), "quantidade", 0)
        mov = novo - p["estoque"]
        custo = p["custo"]
        exigir(mov != 0, "O estoque já está com essa quantidade.")
        exigir(obs, "Informe o motivo do ajuste (ex.: perda, contagem).")
        ctx.con.execute("UPDATE produtos SET estoque=? WHERE id=?", (novo, pid))
    else:
        raise ErroApi(400, "Tipo de movimento inválido.")
    registrar_mov(ctx.con, pid, tipo, mov, custo, obs, ctx.usuario["id"])
    ctx.con.commit()
    return {"ok": True}


@rota("GET", "/api/estoque/movimentos", "admin")
def api_movimentos(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    return linhas(ctx.con.execute(
        """SELECT m.*, p.nome produto, u.nome usuario FROM movimentos_estoque m
           JOIN produtos p ON p.id=m.produto_id LEFT JOIN usuarios u ON u.id=m.usuario_id
           WHERE substr(m.data_hora,1,10) BETWEEN ? AND ? ORDER BY m.id DESC LIMIT 1000""",
        (ini, fim),
    ))


# ---- pedidos lançados pela equipe
def criar_pedido_equipe(con, venda_id):
    """Coloca na fila de Pedidos (cozinha) o que o funcionário lançou. A venda já existe: o pedido
    entra confirmado e acompanha preparo, pronto e entregue."""
    v = con.execute("SELECT * FROM vendas WHERE id=?", (venda_id,)).fetchone()
    mesa = v["mesa"] or ""
    na_mesa = mesa.isdigit()
    ts = v["data_hora"]
    cur = con.execute(
        """INSERT INTO pedidos (codigo, criado_em, data, atualizado_em, tipo, status, cliente_nome, mesa, observacao,
           pagamento, subtotal, taxa_entrega, total, venda_id, atendido_por, origem, setor)
           VALUES (?,?,?,?,?,'aceito',?,?,?,?,?,0,?,?,?,'equipe',?)""",
        (secrets.token_urlsafe(9), ts, v["data"], ts, "mesa" if na_mesa else "retirada",
         "" if na_mesa else mesa.removeprefix("Balcão: "), mesa if na_mesa else "", v["observacao"], v["pagamento"],
         v["total"] + v["desconto"], v["total"], venda_id, v["usuario_id"], v["setor"]))
    pid = cur.lastrowid
    con.execute(
        """INSERT INTO pedido_itens (pedido_id, produto_id, nome, quantidade, preco_unit, observacao)
           SELECT ?, produto_id, nome, quantidade, preco_unit, '' FROM venda_itens WHERE venda_id=? ORDER BY id""",
        (pid, venda_id))
    con.execute("UPDATE vendas SET pedido_id=? WHERE id=?", (pid, venda_id))
    return pid


# ---- mesas (conta aberta)
# Cada pedido continua sendo uma venda. Enquanto a conta da mesa está aberta, a venda fica com o
# pagamento "Conta aberta"; o administrador escolhe a forma de pagamento ao fechar a mesa.
CAMPOS_VALOR = ("total", "subtotal", "desconto", "taxa_entrega", "troco_para", "preco", "preco_unit",
                "preco_tabela", "custo", "custo_oleo", "custo_unit", "valor_retirado", "valor", "pago", "falta", "pagamentos")


CAMPOS_CUSTO = ("custo", "custo_oleo", "custo_unit", "valor_retirado")  # a cobrança vê o preço, não o custo


def sem_valores(obj, campos=CAMPOS_VALOR):
    """Retira qualquer valor em dinheiro das respostas enviadas a funcionários."""
    if isinstance(obj, dict):
        return {k: sem_valores(v, campos) for k, v in obj.items() if k not in campos}
    if isinstance(obj, list):
        return [sem_valores(x, campos) for x in obj]
    return obj


def numero_mesa(v):
    s = str(v or "").strip()
    return str(int(s)) if s.isdigit() and int(s) > 0 else s


def obter_conta(con, mesa, usuario_id):
    c = con.execute("SELECT id FROM contas WHERE mesa=? AND status='aberta'", (mesa,)).fetchone()
    if c:
        return c["id"]
    return con.execute("INSERT INTO contas (mesa, aberta_em, aberta_por) VALUES (?,?,?)",
                       (mesa, agora(), usuario_id)).lastrowid


def conta_aberta(con, conta_id):
    return bool(conta_id and con.execute("SELECT 1 FROM contas WHERE id=? AND status='aberta'", (conta_id,)).fetchone())


def pagamentos_ativos(con, conta_id):
    return linhas(con.execute(
        "SELECT * FROM pagamentos_conta WHERE conta_id=? AND estornado_em IS NULL ORDER BY id", (conta_id,)))


def total_conta(con, conta_id):
    return con.execute("SELECT COALESCE(SUM(total),0) FROM vendas WHERE conta_id=? AND status='ok'", (conta_id,)).fetchone()[0]


def situacao_pagamento(total, pago):
    if pago <= 0:
        return ""
    return "devolver" if pago > total else "pago" if pago == total else "parcial"


def liberar_conta_vazia(con, conta_id, usuario_id):
    """Se todos os pedidos da conta foram cancelados, a mesa fica livre."""
    # com pagamento antecipado a mesa continua aberta até a cobrança devolver o dinheiro e fechar
    if conta_id and not pagamentos_ativos(con, conta_id) \
            and not con.execute("SELECT 1 FROM vendas WHERE conta_id=? AND status='ok'", (conta_id,)).fetchone():
        con.execute("UPDATE contas SET status='cancelada', fechada_em=?, fechada_por=?, total=0 WHERE id=? AND status='aberta'",
                    (agora(), usuario_id, conta_id))


def rotulo_mesa(mesa):
    return f"Mesa {mesa}" if mesa.isdigit() else mesa


def minutos_entre(inicio, fim):
    return max(0, int((_momento(fim) - _momento(inicio)).total_seconds() // 60))


def _momento(s):
    return datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S")


def resumo_conta(con, c):
    r = con.execute(
        """SELECT COUNT(*) pedidos, COALESCE(SUM(total),0) total, COALESCE(SUM(entregue_em IS NULL),0) a_entregar
           FROM vendas WHERE conta_id=? AND status='ok'""", (c["id"],)).fetchone()
    falta = {x["setor"]: x["n"] for x in con.execute(
        """SELECT setor, COUNT(*) n FROM vendas WHERE conta_id=? AND status='ok' AND entregue_em IS NULL
           GROUP BY setor ORDER BY setor DESC""", (c["id"],))}
    pago = sum(p["valor"] for p in pagamentos_ativos(con, c["id"]))
    return {"conta_id": c["id"], "mesa": c["mesa"], "rotulo": rotulo_mesa(c["mesa"]), "status": c["status"],
            "pago": pago, "falta": r["total"] - pago, "pagamento_situacao": situacao_pagamento(r["total"], pago),
            "cliente": c["cliente"], "a_entregar_setor": falta,
            "aberta_em": c["aberta_em"], "fechada_em": c["fechada_em"],
            "minutos": minutos_entre(c["aberta_em"], c["fechada_em"] or agora()),
            "pedidos": r["pedidos"], "a_entregar": r["a_entregar"], "total": r["total"]}


@rota("GET", "/api/mesas", "logado")
def api_mesas(ctx):
    qtd = int(cfg(ctx.con, "qtd_mesas") or 10)
    abertas = {c["mesa"]: resumo_conta(ctx.con, c)
               for c in ctx.con.execute("SELECT * FROM contas WHERE status='aberta' ORDER BY aberta_em").fetchall()}
    novos = {}
    for p in ctx.con.execute("SELECT mesa FROM pedidos WHERE status='novo' AND tipo='mesa'"):
        m = numero_mesa(p["mesa"])
        novos[m] = novos.get(m, 0) + 1
    nomes = [str(n) for n in range(1, qtd + 1)]
    nomes += [m for m in list(abertas) + list(novos) if m not in nomes]
    mesas = []
    for m in dict.fromkeys(nomes):
        d = abertas.get(m) or {"conta_id": None, "mesa": m, "rotulo": rotulo_mesa(m), "pedidos": 0, "a_entregar": 0,
                               "minutos": 0, "total": 0, "aberta_em": None, "cliente": "", "a_entregar_setor": {},
                               "pago": 0, "falta": 0, "pagamento_situacao": ""}
        d["ocupada"] = bool(d["conta_id"])
        d["novos"] = novos.get(m, 0)
        mesas.append(d)
    r = {"qtd_mesas": qtd, "mesas": mesas, "ocupadas": len(abertas),
         "total": sum(max(0, x["falta"]) for x in abertas.values())}  # o que ainda há a receber
    if ctx.admin:
        return r
    if ctx.cobra:  # vê o valor de cada comanda, não a soma do restaurante
        r.pop("total")
        return r
    return sem_valores(r)


@rota("GET", "/api/contas/{id}", "logado")
def api_conta(ctx, id):
    c = ctx.con.execute("SELECT * FROM contas WHERE id=?", (id,)).fetchone()
    exigir(c, "Conta não encontrada.", 404)
    exigir(ctx.admin or c["status"] == "aberta", "Conta já fechada: somente o administrador.", 403)
    r = resumo_conta(ctx.con, c)
    r["pagamento"] = c["pagamento"]
    r["vendas"] = vendas_com_itens(ctx.con, "v.conta_id=?", [id], ctx.cobra)
    r["trocas"] = linhas(ctx.con.execute(
        """SELECT t.de, t.para, t.data_hora, u.nome usuario FROM trocas_mesa t JOIN usuarios u ON u.id=t.usuario_id
           WHERE t.conta_id=? ORDER BY t.id""", (id,)))
    # forma de pagamento que o cliente indicou ao pedir pelo cardápio
    s = ctx.con.execute("SELECT pagamento FROM pedidos p WHERE venda_id IN (SELECT id FROM vendas WHERE conta_id=?) "
                        "ORDER BY id DESC LIMIT 1", (id,)).fetchone()
    r["pagamento_sugerido"] = s["pagamento"] if s else ""
    r["pagamentos"] = linhas(ctx.con.execute(
        """SELECT g.*, u.nome usuario, e.nome estornado_por_nome FROM pagamentos_conta g
           JOIN usuarios u ON u.id=g.usuario_id LEFT JOIN usuarios e ON e.id=g.estornado_por
           WHERE g.conta_id=? ORDER BY g.id""", (id,)))
    if ctx.admin:
        return r
    return sem_valores(r, CAMPOS_CUSTO) if ctx.cobra else sem_valores(r)


@rota("POST", "/api/contas/{id}/fechar", "cobranca")
def api_conta_fechar(ctx, id):
    c = ctx.con.execute("SELECT * FROM contas WHERE id=?", (id,)).fetchone()
    exigir(c, "Conta não encontrada.", 404)
    exigir(c["status"] == "aberta", "Esta conta já foi fechada.")
    antecipados = pagamentos_ativos(ctx.con, id)
    falta = total_conta(ctx.con, id) - sum(p["valor"] for p in antecipados)
    pagamento = ctx.body.get("pagamento")
    if not antecipados or falta:  # com tudo pago antes, não há o que escolher
        exigir(pagamento in PAGAMENTOS, "Escolha a forma de pagamento.")
    if c["mesa"].isdigit():
        novos = [p for p in ctx.con.execute("SELECT mesa FROM pedidos WHERE status='novo' AND tipo='mesa'")
                 if numero_mesa(p["mesa"]) == c["mesa"]]
        exigir(not novos, "Há pedido novo desta mesa aguardando. É preciso confirmar ou recusar em Pedidos antes de fechar.")
    exigir(not ctx.con.execute(
        "SELECT 1 FROM erros_pedido e JOIN vendas v ON v.id=e.venda_id WHERE v.conta_id=? AND e.status='pendente'", (id,)
    ).fetchone(), "Há um pedido errado desta mesa aguardando sua confirmação. Resolva antes de fechar.")
    if "total_conferido" in ctx.body:
        atual = ctx.con.execute("SELECT COALESCE(SUM(total),0) FROM vendas WHERE conta_id=? AND status='ok'", (id,)).fetchone()[0]
        exigir(ctx.body["total_conferido"] == atual, "A conta mudou enquanto você fechava. Confira o novo total e confirme de novo.")
    if "pago_conferido" in ctx.body:
        exigir(ctx.body["pago_conferido"] == sum(p["valor"] for p in antecipados),
               "Entrou ou saiu um pagamento enquanto você fechava. Confira de novo.")
    ts = agora()
    pagamento_conta = pagamento
    if antecipados:
        if falta:  # recebe o restante, ou registra a devolução do que sobrou
            registrar_pagamento(ctx.con, id, falta, pagamento, "fechamento" if falta > 0 else "devolucao", ctx.usuario["id"], ts)
        formas = list(dict.fromkeys(p["forma"] for p in pagamentos_ativos(ctx.con, id) if p["valor"] > 0))
        pagamento_conta = " + ".join(formas)
        pagamento = formas[0] if len(formas) == 1 else PAGAMENTO_MISTO
    ctx.con.execute("UPDATE vendas SET pagamento=? WHERE conta_id=? AND status='ok' AND pagamento=?",
                    (pagamento, id, PAGAMENTO_ABERTO))
    ctx.con.execute("UPDATE vendas SET entregue_em=?, entregue_por=? WHERE conta_id=? AND status='ok' AND entregue_em IS NULL",
                    (ts, ctx.usuario["id"], id))
    ctx.con.execute(
        """UPDATE pedidos SET status='entregue', pagamento=?, atualizado_em=?
           WHERE venda_id IN (SELECT id FROM vendas WHERE conta_id=?) AND status NOT IN ('entregue','cancelado')""",
        (pagamento, ts, id))
    total = ctx.con.execute("SELECT COALESCE(SUM(total),0) FROM vendas WHERE conta_id=? AND status='ok'", (id,)).fetchone()[0]
    ctx.con.execute("UPDATE contas SET status='fechada', fechada_em=?, fechada_por=?, pagamento=?, total=? WHERE id=?",
                    (ts, ctx.usuario["id"], pagamento_conta, total, id))
    ctx.con.commit()
    return {"ok": True, "total": total}


# ---- pagamento antecipado (a mesa continua aberta)
def registrar_pagamento(con, conta_id, valor, forma, tipo, usuario_id, ts):
    con.execute("INSERT INTO pagamentos_conta (conta_id, valor, forma, tipo, data_hora, usuario_id) VALUES (?,?,?,?,?,?)",
                (conta_id, valor, forma, tipo, ts, usuario_id))


@rota("POST", "/api/contas/{id}/pagamentos", "cobranca")
def api_conta_pagar(ctx, id):
    c = ctx.con.execute("SELECT * FROM contas WHERE id=?", (id,)).fetchone()
    exigir(c, "Conta não encontrada.", 404)
    exigir(c["status"] == "aberta", "Esta conta já foi fechada.")
    forma = ctx.body.get("pagamento")
    exigir(forma in PAGAMENTOS, "Escolha a forma de pagamento.")
    pago = sum(p["valor"] for p in pagamentos_ativos(ctx.con, id))
    if "pago_conferido" in ctx.body:
        exigir(ctx.body["pago_conferido"] == pago, "Já entrou outro pagamento nesta conta. Confira antes de registrar.")
    falta = total_conta(ctx.con, id) - pago
    exigir(falta > 0, "Não há valor em aberto nesta conta.")
    valor = inteiro(ctx.body.get("valor"), "valor", 1)
    exigir(valor <= falta, f"O valor é maior do que falta pagar (R$ {reais(falta)}).")
    registrar_pagamento(ctx.con, id, valor, forma, "antecipado", ctx.usuario["id"], agora())
    ctx.con.commit()
    return {"ok": True, "falta": falta - valor}


@rota("POST", "/api/contas/{id}/pagamentos/{pid}/estornar", "admin")
def api_conta_estornar(ctx, id, pid):
    """Desfaz um pagamento lançado errado; fica registrado quem desfez e por quê."""
    exigir(conta_aberta(ctx.con, id), "Esta conta já foi fechada.")
    g = ctx.con.execute("SELECT * FROM pagamentos_conta WHERE id=? AND conta_id=?", (pid, id)).fetchone()
    exigir(g, "Pagamento não encontrado.", 404)
    exigir(not g["estornado_em"], "Este pagamento já foi desfeito.")
    motivo = texto(ctx.body.get("motivo"), "o motivo", maximo=160)
    ctx.con.execute("UPDATE pagamentos_conta SET estornado_em=?, estornado_por=?, motivo_estorno=? WHERE id=?",
                    (agora(), ctx.usuario["id"], motivo, pid))
    liberar_conta_vazia(ctx.con, id, ctx.usuario["id"])
    ctx.con.commit()
    return {"ok": True}


# ---- nome do cliente e troca de mesa
def nome_cliente(v):
    return texto(v, "", obrigatorio=False, maximo=30)


@rota("PUT", "/api/contas/{id}/cliente", "pedidos")
def api_conta_cliente(ctx, id):
    c = ctx.con.execute("SELECT * FROM contas WHERE id=?", (id,)).fetchone()
    exigir(c, "Conta não encontrada.", 404)
    exigir(c["status"] == "aberta", "Esta conta já foi fechada.")
    ctx.con.execute("UPDATE contas SET cliente=? WHERE id=?", (nome_cliente(ctx.body.get("cliente")), id))
    ctx.con.commit()
    return {"ok": True}


@rota("POST", "/api/contas/{id}/transferir", "pedidos")
def api_conta_transferir(ctx, id):
    """Leva a conta inteira (pedidos, nome e tempo de mesa) para uma mesa livre."""
    c = ctx.con.execute("SELECT * FROM contas WHERE id=?", (id,)).fetchone()
    exigir(c, "Conta não encontrada.", 404)
    exigir(c["status"] == "aberta", "Esta conta já foi fechada.")
    qtd = int(cfg(ctx.con, "qtd_mesas") or 10)
    destino = str(inteiro(ctx.body.get("mesa_num"), "mesa", 1, qtd))
    origem = c["mesa"]
    exigir(destino != origem, "O cliente já está nessa mesa.")
    exigir(not ctx.con.execute("SELECT 1 FROM contas WHERE mesa=? AND status='aberta'", (destino,)).fetchone(),
           f"A Mesa {destino} está ocupada. Escolha uma mesa livre.")
    novos = ctx.con.execute("SELECT id, mesa FROM pedidos WHERE status='novo' AND tipo='mesa'").fetchall()
    exigir(not any(numero_mesa(p["mesa"]) == destino for p in novos),
           f"A Mesa {destino} tem pedido do cardápio aguardando confirmação. Escolha outra.")
    ts = agora()
    cliente = c["cliente"] or ("" if origem.isdigit() else origem.removeprefix("Balcão: ")[:30])
    ctx.con.execute("UPDATE contas SET mesa=?, cliente=? WHERE id=?", (destino, cliente, id))
    ctx.con.execute("UPDATE vendas SET mesa=? WHERE conta_id=?", (destino, id))
    ctx.con.execute("""UPDATE pedidos SET mesa=?, tipo='mesa', atualizado_em=?
                       WHERE venda_id IN (SELECT id FROM vendas WHERE conta_id=?)""", (destino, ts, id))
    if origem.isdigit():  # pedido feito pelo QR Code e ainda não confirmado vai junto
        for p in novos:
            if numero_mesa(p["mesa"]) == origem:
                ctx.con.execute("UPDATE pedidos SET mesa=?, atualizado_em=? WHERE id=?", (destino, ts, p["id"]))
    ctx.con.execute("INSERT INTO trocas_mesa (conta_id, de, para, usuario_id, data_hora) VALUES (?,?,?,?,?)",
                    (id, origem, destino, ctx.usuario["id"], ts))
    ctx.con.commit()
    return {"ok": True, "mesa": destino, "impressao": imprimir_troca(ctx.con, id, origem, destino, ctx.usuario["nome"])}


def imprimir_troca(con, conta_id, de, para, quem):
    """Avisa no papel a cozinha e o bar, quando há pedido ainda não entregue."""
    try:
        c = cfg(con)
        if c.get("imp_auto") != "1" or not impressora_em_uso(c):
            return None
        falta = con.execute(
            """SELECT i.quantidade, i.nome, v.setor FROM venda_itens i JOIN vendas v ON v.id=i.venda_id
               WHERE v.conta_id=? AND v.status='ok' AND v.entregue_em IS NULL ORDER BY v.setor DESC, i.id""",
            (conta_id,)).fetchall()
        if not falta:
            return None
        cliente = con.execute("SELECT cliente FROM contas WHERE id=?", (conta_id,)).fetchone()["cliente"]
        itens = [{"quantidade": i["quantidade"], "nome": i["nome"], "setor": SETORES_PEDIDO.get(i["setor"], "")}
                 for i in falta]
        return imprimir_depois(c, [IMP.montar_troca(
            {"loja": c["nome"], "de": rotulo_mesa(de), "para": rotulo_mesa(para), "cliente": cliente,
             "quem": quem, "data_hora": _data_br(agora()), "itens": itens}, int(c.get("imp_colunas") or 48))])
    except Exception as e:
        print("Aviso de troca de mesa:", repr(e))
        return {"ok": False, "erro": "A mesa foi trocada, mas o aviso não foi impresso."}


@rota("POST", "/api/vendas/{id}/entregar", "pedidos")
def api_venda_entregar(ctx, id):
    """'Dar baixa': marca o pedido como entregue ao cliente (não recebe pagamento nem fecha a mesa)."""
    v = ctx.con.execute("SELECT * FROM vendas WHERE id=?", (id,)).fetchone()
    exigir(v, "Pedido não encontrado.", 404)
    exigir(v["status"] == "ok", "Este pedido foi cancelado.")
    exigir(not v["entregue_em"], "Este pedido já foi entregue.")
    ts = agora()
    ctx.con.execute("UPDATE vendas SET entregue_em=?, entregue_por=? WHERE id=?", (ts, ctx.usuario["id"], id))
    if v["pedido_id"]:
        ctx.con.execute("UPDATE pedidos SET status='entregue', atualizado_em=? WHERE id=? AND status<>'cancelado'",
                        (ts, v["pedido_id"]))
    ctx.con.commit()
    return {"ok": True}


def historico_mesas(con, ini, fim):
    contas = linhas(con.execute(
        """SELECT c.*, a.nome aberta_por_nome, f.nome fechada_por_nome FROM contas c
           LEFT JOIN usuarios a ON a.id=c.aberta_por LEFT JOIN usuarios f ON f.id=c.fechada_por
           WHERE c.status='fechada' AND substr(c.fechada_em,1,10) BETWEEN ? AND ? ORDER BY c.fechada_em DESC""", (ini, fim)))
    por_mesa = {}
    for c in contas:
        c["rotulo"] = rotulo_mesa(c["mesa"])
        c["minutos"] = minutos_entre(c["aberta_em"], c["fechada_em"])
        chave = c["mesa"] if c["mesa"].isdigit() else "Balcão / viagem"
        m = por_mesa.setdefault(chave, {"rotulo": rotulo_mesa(chave), "vezes": 0, "minutos": 0, "total": 0})
        m["vezes"] += 1
        m["minutos"] += c["minutos"]
        m["total"] += c["total"]
    for m in por_mesa.values():
        m["media_minutos"] = round(m["minutos"] / m["vezes"])
    return {"contas": contas, "por_mesa": sorted(por_mesa.values(), key=lambda x: -x["total"])}


@rota("GET", "/api/mesas/historico", "admin")
def api_mesas_historico(ctx):
    return historico_mesas(ctx.con, data_valida(ctx.q.get("de"), hoje()), data_valida(ctx.q.get("ate"), hoje()))


@rota("GET", "/api/exportar/mesas.csv", "admin")
def api_exportar_mesas(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    dados = [[c["rotulo"], c["cliente"], c["aberta_em"], c["fechada_em"], c["minutos"], reais(c["total"]), c["pagamento"],
              c["aberta_por_nome"] or "", c["fechada_por_nome"] or ""] for c in historico_mesas(ctx.con, ini, fim)["contas"]]
    return csv_resposta(f"mesas_{ini}_a_{fim}.csv", ["Mesa", "Cliente", "Aberta em", "Fechada em", "Minutos ocupada", "Valor",
                                                     "Pagamento", "Aberta por", "Fechada por"], dados)


@rota("GET", "/api/cardapio-link", "pedidos")
def api_cardapio_link(ctx):
    c = cfg(ctx.con)
    t = TUNEL.status()
    if t["estado"] == "ativo" and t["url"]:
        base, publico = t["url"], True
    elif c["tunel_modo"] == "fixo" and c["url_publica"]:
        base, publico = c["url_publica"], True
    else:
        base, publico = f"http://{ip_local()}:{PORTA}", False
    return {"url": base + "/cardapio", "publico": publico}


def vendas_com_itens(con, where, args, admin):
    vendas = linhas(con.execute(
        f"""SELECT v.*, u.nome vendedor, c.nome cancelada_por_nome FROM vendas v
            JOIN usuarios u ON u.id=v.usuario_id LEFT JOIN usuarios c ON c.id=v.cancelada_por
            WHERE {where} ORDER BY v.id DESC""", args))
    if vendas:
        ids = [v["id"] for v in vendas]
        itens = {}
        marcas = ",".join("?" * len(ids))
        for i in con.execute(f"SELECT * FROM venda_itens WHERE venda_id IN ({marcas})", ids):
            itens.setdefault(i["venda_id"], []).append(dict(i))
        erros = {}
        for e in buscar_erros(con, f"e.venda_id IN ({marcas})", ids, admin):
            erros.setdefault(e["venda_id"], []).append(e)
        obs = {}
        for p in con.execute(f"""SELECT v.id venda_id, i.nome, i.observacao FROM vendas v JOIN pedido_itens i
                                 ON i.pedido_id=v.pedido_id WHERE v.id IN ({marcas}) AND i.observacao<>''""", ids):
            obs.setdefault(p["venda_id"], []).append(f"{p['nome']}: {p['observacao']}")
        andamento = {}
        for i in con.execute(f"""SELECT v.id venda_id, p.status, i.* FROM vendas v JOIN pedidos p ON p.id=v.pedido_id
                                 JOIN pedido_itens i ON i.pedido_id=p.id WHERE v.id IN ({marcas})
                                 AND p.status IN ('aceito','preparo','pronto') ORDER BY i.id""", ids):
            pronta, servida = situacao_item(i["status"], i)
            andamento.setdefault(i["venda_id"], []).append(
                {"nome": i["nome"], "quantidade": i["quantidade"], "pronta": pronta, "servida": servida})
        for v in vendas:
            parte = andamento.get(v["id"], [])
            v["andamento"] = parte if any(x["pronta"] for x in parte) else []
            v["itens"] = itens.get(v["id"], [])
            v["erros"] = erros.get(v["id"], [])
            v["obs_itens"] = obs.get(v["id"], [])
    return vendas if admin else sem_valores(vendas)


# ---- impressora de comandas (no computador do caixa)
def impressora_em_uso(c):
    """Nome da impressora escolhida; vazio = automática (Bematech, se instalada); '-' = desligada."""
    if not IMP.DISPONIVEL or c.get("imp_nome") == "-":
        return ""
    try:
        return c.get("imp_nome") or IMP.detectar(IMP.listar())
    except Exception as e:
        print("Impressora:", repr(e))
        return ""


def _data_br(ts):
    return f"{ts[8:10]}/{ts[5:7]}/{ts[:4]} {ts[11:16]}"


def folha_venda(con, venda_id, colunas, valores=True):
    v = con.execute("SELECT v.*, u.nome vendedor FROM vendas v JOIN usuarios u ON u.id=v.usuario_id WHERE v.id=?",
                    (venda_id,)).fetchone()
    exigir(v, "Venda não encontrada.", 404)
    mesa = (v["mesa"] or "").strip()
    conta = con.execute("SELECT cliente FROM contas WHERE id=?", (v["conta_id"],)).fetchone()
    d = {"loja": cfg(con, "nome"), "numero": "", "data_hora": _data_br(v["data_hora"]),
         "atendente": v["vendedor"], "destaque": f"Mesa {mesa}" if mesa.isdigit() else mesa,
         "setor": SETORES_PEDIDO.get(v["setor"], ""), "cliente": conta["cliente"] if conta else "",
         "itens": itens_com_setor(con, "venda_itens", "venda_id", venda_id),
         "taxa": v["taxa_entrega"], "desconto": v["desconto"], "total": v["total"],
         "pagamento": "" if v["pagamento"] == PAGAMENTO_BRINDE else v["pagamento"],
         "observacao": v["observacao"], "brinde_motivo": v["brinde_motivo"],
         "aviso": "VENDA CANCELADA" if v["status"] != "ok" else ""}
    if v["pedido_id"]:  # pedido pelo cardápio: leva as observações de cada item e os dados do cliente
        p = con.execute("SELECT * FROM pedidos WHERE id=?", (v["pedido_id"],)).fetchone()
        if p and p["origem"] == "cardapio":
            d.update(dados_pedido(con, p))
            if conta and conta["cliente"]:
                d["cliente"] = conta["cliente"]
    d["sem_valores"] = not valores
    return IMP.montar_comanda(d, colunas)


def folha_conta(con, conta_id, colunas):
    c = con.execute("SELECT * FROM contas WHERE id=?", (conta_id,)).fetchone()
    exigir(c, "Conta não encontrada.", 404)
    vendas = con.execute("SELECT * FROM vendas WHERE conta_id=? AND status='ok'", (conta_id,)).fetchall()
    exigir(vendas, "Não há consumo nesta conta.")
    itens = linhas(con.execute(
        """SELECT i.nome, i.preco_unit, i.brinde, SUM(i.quantidade) quantidade FROM venda_itens i
           JOIN vendas v ON v.id=i.venda_id WHERE v.conta_id=? AND v.status='ok'
           GROUP BY i.nome, i.preco_unit, i.brinde ORDER BY MIN(i.id)""", (conta_id,)))
    fim = c["fechada_em"] or agora()
    pago = sum(p["valor"] for p in pagamentos_ativos(con, conta_id)) if c["status"] == "aberta" else 0
    return IMP.montar_comanda({
        "pago": pago,
        "loja": cfg(con, "nome"), "titulo": "CONTA", "destaque": rotulo_mesa(c["mesa"]), "cliente": c["cliente"],
        "numero": "", "data_hora": _data_br(fim),
        "observacao": f"Mesa aberta às {c['aberta_em'][11:16]} ({minutos_entre(c['aberta_em'], fim)} min)",
        "itens": itens, "desconto": sum(v["desconto"] for v in vendas),
        "taxa": sum(v["taxa_entrega"] for v in vendas), "total": sum(v["total"] for v in vendas),
        "pagamento": c["pagamento"] or "",
    }, colunas)


def dados_pedido(con, p):
    tipo = TIPOS_PEDIDO.get(p["tipo"], p["tipo"])
    return {"titulo": f"PEDIDO PELO CARDÁPIO #{p['id']}",
            "destaque": f"Mesa {p['mesa']}" if p["tipo"] == "mesa" else tipo,
            "cliente": p["cliente_nome"], "telefone": p["telefone"], "endereco": p["endereco"],
            "referencia": p["referencia"], "observacao": p["observacao"], "troco_para": p["troco_para"],
            "setor": SETORES_PEDIDO.get(p["setor"], ""),
            "itens": itens_com_setor(con, "pedido_itens", "pedido_id", p["id"])}


def folha_pedido(con, pedido_id, colunas, valores=True):
    p = con.execute("SELECT * FROM pedidos WHERE id=?", (pedido_id,)).fetchone()
    exigir(p, "Pedido não encontrado.", 404)
    if p["venda_id"] and p["status"] != "cancelado":
        return folha_venda(con, p["venda_id"], colunas, valores)
    d = {"sem_valores": not valores,
         "loja": cfg(con, "nome"), "numero": f"Pedido #{p['id']}", "data_hora": _data_br(p["criado_em"]),
         "taxa": p["taxa_entrega"], "total": p["total"], "pagamento": p["pagamento"],
         "aviso": "PEDIDO CANCELADO" if p["status"] == "cancelado" else "AGUARDANDO CONFIRMAÇÃO"}
    d.update(dados_pedido(con, p))
    return IMP.montar_comanda(d, colunas)


def enviar_impressora(c, folha, nome=None):
    """Imprime sem travar o sistema. Retorna {ok, erro}."""
    nome = nome or impressora_em_uso(c)
    res = {}

    def rodar():
        try:
            IMP.imprimir(nome, folha, c.get("imp_modo", "direto"), int(c.get("imp_colunas") or 48),
                         int(c.get("imp_vias") or 1))
            res.update(ok=True, erro="")
        except IMP.ErroImpressao as e:
            res.update(ok=False, erro=str(e))
        except Exception as e:
            print("Impressora:", repr(e))
            res.update(ok=False, erro="Falha na impressora. Confira se está ligada e instalada no Windows.")

    t = threading.Thread(target=rodar, daemon=True)
    t.start()
    t.join(6)
    return dict(res) or {"ok": False, "erro": "A impressora está demorando a responder. Confira se está ligada e com papel."}


def imprimir_depois(c, folhas):
    """As comandas são montadas agora e enviadas depois que o banco é liberado, para uma impressora
    lenta ou sem papel não travar os outros aparelhos. Retorna a função que envia."""
    nome = impressora_em_uso(c)

    def enviar():
        r = None
        for folha in folhas:
            r = enviar_impressora(c, folha, nome)
            if not r["ok"]:
                break
        return r

    return enviar


def impressao_automatica(con, *venda_ids):
    """Comandas logo após a venda (uma para a cozinha e outra para o bar).
    Nunca atrapalha a venda, mesmo se a impressora falhar."""
    try:
        c = cfg(con)
        if c.get("imp_auto") != "1" or not impressora_em_uso(c):
            return None
        return imprimir_depois(c, [folha_venda(con, v, int(c.get("imp_colunas") or 48)) for v in venda_ids])
    except Exception as e:
        print("Impressão automática:", repr(e))
        return {"ok": False, "erro": "A venda foi registrada, mas a comanda não foi impressa."}


@rota("GET", "/api/impressora", "admin")
def api_impressora(ctx):
    c = cfg(ctx.con)
    nomes = IMP.listar() if IMP.DISPONIVEL else []
    return {"disponivel": IMP.DISPONIVEL, "impressoras": nomes, "detectada": IMP.detectar(nomes),
            "em_uso": impressora_em_uso(c), "nome": c["imp_nome"], "modo": c["imp_modo"],
            "auto": c["imp_auto"] == "1", "colunas": int(c["imp_colunas"]), "vias": int(c["imp_vias"])}


@rota("PUT", "/api/impressora", "admin")
def api_impressora_salvar(ctx):
    b = ctx.body
    novos = {}
    if "nome" in b:
        novos["imp_nome"] = texto(b["nome"], "", obrigatorio=False, maximo=220)
    if "modo" in b:
        exigir(b["modo"] in ("direto", "driver"), "Modo de impressão inválido.")
        novos["imp_modo"] = b["modo"]
    if "auto" in b:
        novos["imp_auto"] = "1" if b["auto"] else "0"
    if "colunas" in b:
        novos["imp_colunas"] = str(inteiro(b["colunas"], "colunas", 24, 64))
    if "vias" in b:
        novos["imp_vias"] = str(inteiro(b["vias"], "vias", 1, 3))
    for k, v in novos.items():
        ctx.con.execute("INSERT OR REPLACE INTO config (chave, valor) VALUES (?,?)", (k, v))
    ctx.con.commit()
    return {"ok": True}


@rota("POST", "/api/impressora/teste", "admin", trava=False)
def api_impressora_teste(ctx):
    c = cfg(ctx.con)
    nome = impressora_em_uso(c)
    exigir(nome, "Nenhuma impressora escolhida ou encontrada. Instale o driver da Bematech e escolha a impressora.")
    r = enviar_impressora(c, IMP.montar_teste(c["nome"], nome, int(c["imp_colunas"])), nome)
    exigir(r["ok"], r["erro"])
    return {"ok": True, "impressora": nome}


@rota("POST", "/api/imprimir", "logado", trava=False)
def api_imprimir(ctx):
    c = cfg(ctx.con)
    exigir(impressora_em_uso(c), "Nenhuma impressora configurada no computador do caixa.")
    tipo = ctx.body.get("tipo")
    ident = inteiro(ctx.body.get("id"), "número")
    colunas = int(c["imp_colunas"])
    tabela = {"venda": "vendas", "pedido": "pedidos", "erro": "erros_pedido", "conta": "contas"}.get(tipo)
    exigir(tabela, "Tipo de impressão inválido.")
    if ctx.caixa or (tipo == "conta" and not ctx.admin):
        exigir(ctx.cobra and tipo == "conta" and conta_aberta(ctx.con, ident),
               "Seu acesso permite imprimir somente a conta de mesas abertas.", 403)
    else:
        exigir(ctx.admin or tipo in ("venda", "pedido"), "Somente o administrador pode imprimir este documento.", 403)
    reg = ctx.con.execute(f"SELECT * FROM {tabela} WHERE id=?", (ident,)).fetchone()
    exigir(reg, "Registro não encontrado.", 404)
    exigir(ctx.admin or tipo in ("pedido", "conta") or reg["data"] == hoje() or conta_aberta(ctx.con, reg["conta_id"]),
           "Registros de outros dias: somente o administrador.", 403)
    if tipo == "venda":
        folha = folha_venda(ctx.con, ident, colunas, ctx.admin)
    elif tipo == "pedido":
        folha = folha_pedido(ctx.con, ident, colunas, ctx.admin)
    elif tipo == "conta":
        folha = folha_conta(ctx.con, ident, colunas)
    else:
        e = buscar_erros(ctx.con, "e.id=?", (ident,), ctx.admin)[0]
        e["data_hora"] = _data_br(e["data_hora"])
        folha = IMP.montar_aviso_erro(e, c["nome"], colunas)
    r = enviar_impressora(c, folha)
    exigir(r["ok"], r["erro"])
    return {"ok": True}


# ---- vendas
def criar_venda(con, usuario_id, linhas_venda, pagamento, mesa="", obs="", desconto=0, taxa=0,
                origem="balcao", pedido_id=None, reserva_ignorada=None, brinde_motivo=""):
    """linhas_venda: lista de (produto_row, quantidade, preco_unit[, brinde]). Baixa o estoque.
    Linha com brinde=True sai sem cobrança (preço 0), mas baixa o estoque e conta no custo."""
    res = reservados(con)
    for pid, q in (reserva_ignorada or {}).items():
        res[pid] = res.get(pid, 0) - q
    linhas_venda = [(l[0], l[1], l[2], bool(l[3]) if len(l) > 3 else False) for l in linhas_venda]
    pedido_por_produto = {}
    for p, qtd, preco, _b in linhas_venda:
        pedido_por_produto[p["id"]] = pedido_por_produto.get(p["id"], 0) + qtd
    total = 0
    visto = set()
    for p, qtd, preco, brinde in linhas_venda:
        if p["controla_estoque"] and p["id"] not in visto:
            visto.add(p["id"])
            disponivel = p["estoque"] - max(0, res.get(p["id"], 0))
            exigir(disponivel >= pedido_por_produto[p["id"]],
                   f"Estoque insuficiente de \"{p['nome']}\": disponível {max(0, disponivel)}.")
        if not brinde:
            total += preco * qtd
    exigir(desconto <= total, "O desconto não pode ser maior que o total.")
    tem_brinde = any(l[3] for l in linhas_venda)
    setores = {setor_do_pedido(l[0]) for l in linhas_venda}
    ts = agora()
    cur = con.execute(
        """INSERT INTO vendas (data_hora, data, usuario_id, mesa, observacao, pagamento, total, desconto,
           taxa_entrega, origem, pedido_id, brinde_motivo, setor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (ts, ts[:10], usuario_id, mesa, obs, pagamento, total - desconto + taxa, desconto, taxa, origem, pedido_id,
         brinde_motivo if tem_brinde else None, setores.pop() if len(setores) == 1 else ""),
    )
    vid = cur.lastrowid
    for p, qtd, preco, brinde in linhas_venda:
        con.execute(
            """INSERT INTO venda_itens (venda_id, produto_id, nome, categoria, quantidade, preco_unit, custo_unit,
               brinde, preco_tabela) VALUES (?,?,?,?,?,?,?,?,?)""",
            (vid, p["id"], p["nome"], p["categoria"], qtd, 0 if brinde else preco, custo_do_item(con, p),
             1 if brinde else 0, preco),
        )
        if p["controla_estoque"]:
            con.execute("UPDATE produtos SET estoque=estoque-? WHERE id=?", (qtd, p["id"]))
            registrar_mov(con, p["id"], "venda", -qtd, custo_do_item(con, p),
                          f"{'Brinde' if brinde else 'Venda'} nº {vid}", usuario_id, ts)
    return vid, total - desconto + taxa


def cancelar_venda(con, venda_id, usuario_id, motivo):
    v = con.execute("SELECT * FROM vendas WHERE id=?", (venda_id,)).fetchone()
    exigir(v, "Venda não encontrada.", 404)
    exigir(v["status"] == "ok", "Esta venda já foi cancelada.")
    ts = agora()
    con.execute(
        "UPDATE vendas SET status='cancelada', cancelada_por=?, cancelada_em=?, motivo_cancelamento=? WHERE id=?",
        (usuario_id, ts, motivo, venda_id),
    )
    for i in con.execute(
        "SELECT i.*, p.controla_estoque FROM venda_itens i JOIN produtos p ON p.id=i.produto_id WHERE venda_id=?", (venda_id,)
    ).fetchall():
        if i["controla_estoque"]:
            con.execute("UPDATE produtos SET estoque=estoque+? WHERE id=?", (i["quantidade"], i["produto_id"]))
            registrar_mov(con, i["produto_id"], "cancelamento", i["quantidade"], i["custo_unit"],
                          f"Cancelamento da venda nº {venda_id}", usuario_id, ts)
    con.execute(
        """UPDATE erros_pedido SET status='recusado', resolvido_por=?, resolvido_em=?,
           resposta='A venda inteira foi cancelada' WHERE venda_id=? AND status='pendente'""",
        (usuario_id, ts, venda_id),
    )
    liberar_conta_vazia(con, v["conta_id"], usuario_id)
    return v


# ---- pedido incluído errado / descartes
DESTINOS = {"descartar": "Descartar", "estoque": "Volta ao estoque"}
ROTULO_ERRO = {"pendente": "Aguardando confirmação", "confirmado": "Confirmado", "recusado": "Recusado"}


def aplicar_erro(con, erro_id, usuario_id):
    """Tira da venda os itens incluídos errado. Item 'descartar' não volta ao estoque (vira perda);
    item 'estoque' volta. Se nada sobrar, a venda fica cancelada."""
    e = con.execute("SELECT * FROM erros_pedido WHERE id=?", (erro_id,)).fetchone()
    v = con.execute("SELECT * FROM vendas WHERE id=?", (e["venda_id"],)).fetchone()
    exigir(v["status"] == "ok", "Esta venda já foi cancelada.")
    itens = con.execute("SELECT * FROM erro_itens WHERE erro_id=? ORDER BY id", (erro_id,)).fetchall()
    atuais = {r["id"]: dict(r) for r in con.execute("SELECT * FROM venda_itens WHERE venda_id=?", (v["id"],))}
    sobra = {i: r["quantidade"] for i, r in atuais.items()}
    for it in itens:
        exigir(sobra.get(it["venda_item_id"], 0) >= it["quantidade"],
               "Os itens desta venda mudaram. Recuse este aviso e registre novamente.")
        sobra[it["venda_item_id"]] -= it["quantidade"]
    ts = agora()
    for it in itens:
        p = con.execute("SELECT controla_estoque FROM produtos WHERE id=?", (it["produto_id"],)).fetchone()
        if p and p["controla_estoque"]:
            # o histórico mostra o estorno e, se for descarte, a saída por perda (o saldo não muda)
            registrar_mov(con, it["produto_id"], "estorno", it["quantidade"], it["custo_unit"],
                          f"Pedido errado: retirado da venda nº {v['id']}", usuario_id, ts)
            if it["destino"] == "estoque":
                con.execute("UPDATE produtos SET estoque=estoque+? WHERE id=?", (it["quantidade"], it["produto_id"]))
            else:
                registrar_mov(con, it["produto_id"], "descarte", -it["quantidade"], it["custo_unit"],
                              f"Descarte (pedido errado, venda nº {v['id']})", usuario_id, ts)
    tudo = not any(sobra.values())
    if tudo:  # nada ficou: a venda é cancelada (os itens continuam visíveis no histórico)
        novo_total = 0
        con.execute(
            "UPDATE vendas SET status='cancelada', cancelada_por=?, cancelada_em=?, motivo_cancelamento=? WHERE id=?",
            (usuario_id, ts, f"Pedido incluído errado: {e['motivo']}", v["id"]),
        )
    else:
        for i, q in sobra.items():
            if q == 0:
                con.execute("DELETE FROM venda_itens WHERE id=?", (i,))
            elif q != atuais[i]["quantidade"]:
                con.execute("UPDATE venda_itens SET quantidade=? WHERE id=?", (q, i))
        resto = con.execute(
            """SELECT COALESCE(SUM(quantidade*preco_unit),0) valor, COALESCE(SUM(brinde=0),0) pagos
               FROM venda_itens WHERE venda_id=?""", (v["id"],)).fetchone()
        desconto = min(v["desconto"], resto["valor"])
        novo_total = resto["valor"] - desconto + v["taxa_entrega"]
        pagamento = PAGAMENTO_BRINDE if not resto["pagos"] and not v["taxa_entrega"] else v["pagamento"]
        con.execute("UPDATE vendas SET total=?, desconto=?, pagamento=? WHERE id=?",
                    (novo_total, desconto, pagamento, v["id"]))
    if v["pedido_id"]:
        if tudo:
            con.execute("UPDATE pedidos SET status='cancelado', motivo=?, atualizado_em=? WHERE id=? AND status<>'cancelado'",
                        (e["motivo"], ts, v["pedido_id"]))
        else:
            for it in itens:
                falta = it["quantidade"]
                for pi in con.execute(
                    "SELECT * FROM pedido_itens WHERE pedido_id=? AND produto_id=? AND preco_unit=? ORDER BY id",
                    (v["pedido_id"], it["produto_id"], it["preco_unit"]),
                ).fetchall():
                    tira = min(falta, pi["quantidade"])
                    if tira == pi["quantidade"]:
                        con.execute("DELETE FROM pedido_itens WHERE id=?", (pi["id"],))
                    elif tira:
                        con.execute("UPDATE pedido_itens SET quantidade=quantidade-? WHERE id=?", (tira, pi["id"]))
                    falta -= tira
            subtotal = con.execute("SELECT COALESCE(SUM(quantidade*preco_unit),0) FROM pedido_itens WHERE pedido_id=?",
                                   (v["pedido_id"],)).fetchone()[0]
            con.execute("UPDATE pedidos SET subtotal=?, total=?, atualizado_em=? WHERE id=?",
                        (subtotal, novo_total, ts, v["pedido_id"]))
            avancar_pelos_itens(con, v["pedido_id"], usuario_id, ts)
    con.execute(
        "UPDATE erros_pedido SET status='confirmado', resolvido_por=?, resolvido_em=?, valor_retirado=? WHERE id=?",
        (usuario_id, ts, v["total"] - novo_total, erro_id),
    )
    liberar_conta_vazia(con, v["conta_id"], usuario_id)


def buscar_erros(con, where, args, admin):
    erros = linhas(con.execute(
        f"""SELECT e.*, u.nome usuario, r.nome resolvido_por_nome, v.mesa, v.data_hora venda_data_hora
            FROM erros_pedido e JOIN usuarios u ON u.id=e.usuario_id JOIN vendas v ON v.id=e.venda_id
            LEFT JOIN usuarios r ON r.id=e.resolvido_por WHERE {where} ORDER BY e.id DESC LIMIT 1000""", args))
    por_id = {e["id"]: e for e in erros}
    for e in erros:
        e["itens"] = []
        e["status_rotulo"] = ROTULO_ERRO.get(e["status"], e["status"])
    if por_id:
        marcas = ",".join("?" * len(por_id))
        for i in con.execute(f"SELECT * FROM erro_itens WHERE erro_id IN ({marcas}) ORDER BY id", list(por_id)):
            d = dict(i)
            if not admin:
                d.pop("custo_unit", None)
            por_id[i["erro_id"]]["itens"].append(d)
    return erros


@rota("POST", "/api/vendas/{id}/erro", "pedidos")
def api_erro_criar(ctx, id):
    v = ctx.con.execute("SELECT * FROM vendas WHERE id=?", (id,)).fetchone()
    exigir(v, "Venda não encontrada.", 404)
    exigir(v["status"] == "ok", "Esta venda já foi cancelada.")
    exigir(ctx.admin or v["data"] == hoje() or conta_aberta(ctx.con, v["conta_id"]),
           "Vendas de outros dias: somente o administrador pode corrigir.", 403)
    exigir(not ctx.con.execute("SELECT 1 FROM erros_pedido WHERE venda_id=? AND status='pendente'", (id,)).fetchone(),
           "Esta venda já tem um aviso aguardando o administrador.")
    motivo = texto(ctx.body.get("motivo"), "o que foi incluído errado (motivo)", maximo=160)
    itens = ctx.body.get("itens") or []
    exigir(isinstance(itens, list) and 0 < len(itens) <= 100, "Marque pelo menos um item incluído errado.")
    da_venda = {r["id"]: r for r in ctx.con.execute("SELECT * FROM venda_itens WHERE venda_id=?", (id,))}
    usados, linhas_erro = {}, []
    for it in itens:
        exigir(isinstance(it, dict), "Item inválido.")
        iid = inteiro(it.get("item_id"), "item")
        qtd = inteiro(it.get("quantidade"), "quantidade", 1, 999)
        destino = it.get("destino")
        exigir(destino in ("descartar", "estoque"), "Diga se o item será descartado ou volta ao estoque.")
        i = da_venda.get(iid)
        exigir(i, "Um dos itens não pertence a esta venda. Atualize a tela.")
        usados[iid] = usados.get(iid, 0) + qtd
        exigir(usados[iid] <= i["quantidade"], f"A quantidade errada de \"{i['nome']}\" é maior que a da venda.")
        linhas_erro.append((iid, i["produto_id"], i["nome"], qtd, destino, i["preco_unit"], i["custo_unit"], i["brinde"]))
    ts = agora()
    cur = ctx.con.execute(
        "INSERT INTO erros_pedido (venda_id, data_hora, data, usuario_id, motivo) VALUES (?,?,?,?,?)",
        (id, ts, ts[:10], ctx.usuario["id"], motivo))
    eid = cur.lastrowid
    for linha_e in linhas_erro:
        ctx.con.execute(
            """INSERT INTO erro_itens (erro_id, venda_item_id, produto_id, nome, quantidade, destino, preco_unit,
               custo_unit, brinde) VALUES (?,?,?,?,?,?,?,?,?)""", (eid, *linha_e))
    if ctx.admin:  # o administrador já confirma ao registrar
        aplicar_erro(ctx.con, eid, ctx.usuario["id"])
    ctx.con.commit()
    return {"ok": True, "id": eid, "status": "confirmado" if ctx.admin else "pendente"}


@rota("GET", "/api/erros", "admin")
def api_erros(ctx):
    ini = data_valida(ctx.q.get("de"), hoje()) if ctx.admin else hoje()
    fim = data_valida(ctx.q.get("ate"), hoje()) if ctx.admin else hoje()
    # os avisos pendentes aparecem sempre, mesmo fora do período
    return buscar_erros(ctx.con, "(e.data BETWEEN ? AND ?) OR e.status='pendente'", (ini, fim), ctx.admin)


@rota("POST", "/api/erros/{id}/resolver", "admin")
def api_erro_resolver(ctx, id):
    e = ctx.con.execute("SELECT * FROM erros_pedido WHERE id=?", (id,)).fetchone()
    exigir(e, "Aviso não encontrado.", 404)
    exigir(e["status"] == "pendente", "Este aviso já foi resolvido.")
    acao = ctx.body.get("acao")
    if acao == "recusar":
        resposta = texto(ctx.body.get("resposta"), "o motivo da recusa", maximo=160)
        ctx.con.execute(
            "UPDATE erros_pedido SET status='recusado', resolvido_por=?, resolvido_em=?, resposta=? WHERE id=?",
            (ctx.usuario["id"], agora(), resposta, id))
    else:
        exigir(acao == "confirmar", "Ação inválida.")
        destinos = ctx.body.get("destinos") or {}
        exigir(isinstance(destinos, dict), "Dados inválidos.")
        for chave, destino in destinos.items():
            exigir(destino in ("descartar", "estoque"), "Destino inválido.")
            ctx.con.execute("UPDATE erro_itens SET destino=? WHERE id=? AND erro_id=?",
                            (destino, inteiro(chave, "item"), id))
        aplicar_erro(ctx.con, id, ctx.usuario["id"])
    ctx.con.commit()
    return {"ok": True}


@rota("GET", "/api/exportar/descartes.csv", "admin")
def api_exportar_descartes(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    dados = []
    for e in reversed(buscar_erros(ctx.con, "e.data BETWEEN ? AND ?", (ini, fim), True)):
        for i in e["itens"]:
            descarte = i["destino"] == "descartar"
            dados.append([e["id"], e["data_hora"], e["venda_id"], e["mesa"] or "", i["nome"], i["quantidade"],
                          DESTINOS[i["destino"]], reais(i["quantidade"] * i["custo_unit"]) if descarte else "",
                          reais(i["quantidade"] * i["preco_unit"]), e["motivo"], e["usuario"], e["status_rotulo"],
                          e["resolvido_por_nome"] or "", e["resposta"] or ""])
    return csv_resposta(f"pedidos_errados_{ini}_a_{fim}.csv",
                        ["Aviso", "Data/Hora", "Venda", "Mesa/Cliente", "Produto", "Qtd", "Destino", "Custo da perda",
                         "Valor de venda", "Motivo", "Informado por", "Situação", "Resolvido por", "Resposta"], dados)


@rota("POST", "/api/vendas", "pedidos")
def api_venda_criar(ctx):
    b = ctx.body
    itens = b.get("itens") or []
    exigir(isinstance(itens, list) and itens, "Adicione pelo menos um item.")
    mesa = texto(b.get("mesa"), "", obrigatorio=False, maximo=30)
    destino = None  # conta aberta: número da mesa ou "Balcão: nome"
    if b.get("mesa_num"):
        qtd_mesas = int(cfg(ctx.con, "qtd_mesas") or 10)
        destino = mesa = str(inteiro(b["mesa_num"], "mesa", 1, qtd_mesas))
    elif b.get("abrir_conta") or not ctx.admin:
        exigir(mesa, "Escolha a mesa ou informe o nome do cliente (balcão / viagem).")
        destino = mesa = "Balcão: " + mesa.removeprefix("Balcão: ")
    obs = texto(b.get("observacao"), "", obrigatorio=False, maximo=200)
    desconto = inteiro(b.get("desconto", 0), "desconto", 0)
    if desconto and not ctx.admin:
        raise ErroApi(403, "Somente o administrador pode dar desconto.")
    agrupado = {}
    for it in itens:
        pid = inteiro(it.get("produto_id"), "produto")
        qtd = inteiro(it.get("quantidade"), "quantidade", 1, 999)
        brinde = inteiro(it.get("brinde", 0) or 0, "quantidade de brinde", 0, 999)
        exigir(brinde <= qtd, "A quantidade de brinde não pode ser maior que a quantidade do item.")
        a = agrupado.setdefault(pid, [0, 0])
        a[0] += qtd
        a[1] += brinde
        exigir(a[1] <= a[0], "A quantidade de brinde não pode ser maior que a quantidade do item.")
    if not ctx.admin and any(qb for _, qb in agrupado.values()):
        raise ErroApi(403, "Somente o administrador pode lançar brinde.")
    linhas_venda = []
    for pid, (qtd, qb) in agrupado.items():
        p = ctx.con.execute("SELECT * FROM produtos WHERE id=? AND ativo=1", (pid,)).fetchone()
        exigir(p, "Um dos produtos não está mais disponível. Atualize a tela.")
        if qtd - qb > 0:
            linhas_venda.append((p, qtd - qb, p["preco"], False))
        if qb > 0:
            linhas_venda.append((p, qb, p["preco"], True))
    tudo_brinde = all(l[3] for l in linhas_venda)
    brinde_motivo = ""
    if any(l[3] for l in linhas_venda):
        brinde_motivo = texto(b.get("brinde_motivo"), "para quem é o brinde / o motivo", maximo=120)
    if tudo_brinde:
        exigir(not desconto, "Venda toda de brinde não tem desconto.")
        pagamento = PAGAMENTO_BRINDE
    elif destino:
        pagamento = PAGAMENTO_ABERTO
    else:
        pagamento = b.get("pagamento")
        exigir(pagamento in PAGAMENTOS, "Escolha a forma de pagamento.")
    exigir(desconto <= sum(l[2] * l[1] for l in linhas_venda if not l[3]), "O desconto não pode ser maior que o total.")
    vendas = []
    if destino:  # vai para uma conta: um pedido para a cozinha e outro para o bar
        grupos = por_setor(linhas_venda, lambda l: l[0])
        obs_bar = texto(b.get("observacao_bar"), "", obrigatorio=False, maximo=200)
        conta_id = obter_conta(ctx.con, destino, ctx.usuario["id"])
        if destino.isdigit() and nome_cliente(b.get("cliente")):
            ctx.con.execute("UPDATE contas SET cliente=? WHERE id=?", (nome_cliente(b.get("cliente")), conta_id))
        falta_desconto = desconto
        for setor, linhas_setor in grupos.items():
            cobrado = sum(l[2] * l[1] for l in linhas_setor if not l[3])
            parte = min(falta_desconto, cobrado)
            falta_desconto -= parte
            pag = PAGAMENTO_BRINDE if all(l[3] for l in linhas_setor) else PAGAMENTO_ABERTO
            obs_setor = obs_bar if setor == "bar" and len(grupos) > 1 else obs
            vid, total = criar_venda(ctx.con, ctx.usuario["id"], linhas_setor, pag, mesa, obs_setor, parte,
                                     brinde_motivo=brinde_motivo)
            ctx.con.execute("UPDATE vendas SET conta_id=? WHERE id=?", (conta_id, vid))
            vendas.append({"id": vid, "setor": setor, "total": total, "observacao": obs_setor,
                           "pedido_id": criar_pedido_equipe(ctx.con, vid)})
    else:  # venda de balcão paga na hora (administrador): um recibo só, já sai entregue
        vid, total = criar_venda(ctx.con, ctx.usuario["id"], linhas_venda, pagamento, mesa, obs, desconto,
                                 brinde_motivo=brinde_motivo)
        ctx.con.execute("UPDATE vendas SET entregue_em=data_hora, entregue_por=usuario_id WHERE id=?", (vid,))
        vendas.append({"id": vid, "setor": "", "total": total, "observacao": obs, "pedido_id": None})
    ctx.con.commit()
    r = {"ok": True, "id": vendas[0]["id"], "total": sum(v["total"] for v in vendas), "pagamento": pagamento,
         "mesa": mesa, "pedido_id": vendas[-1]["pedido_id"], "vendas": vendas,
         "impressao": impressao_automatica(ctx.con, *[v["id"] for v in vendas])}
    return r if ctx.admin else sem_valores(r)


def buscar_vendas(con, ini, fim, admin, usuario_id=None):
    where, args = "v.data BETWEEN ? AND ?", [ini, fim]
    if usuario_id:
        where += " AND v.usuario_id=?"
        args.append(usuario_id)
    return vendas_com_itens(con, where, args, admin)


@rota("GET", "/api/vendas/hoje", "admin")
def api_vendas_hoje(ctx):
    return buscar_vendas(ctx.con, hoje(), hoje(), ctx.admin)


@rota("GET", "/api/vendas/{id}", "pedidos")
def api_venda_ver(ctx, id):
    v = ctx.con.execute("SELECT data FROM vendas WHERE id=?", (id,)).fetchone()
    exigir(v, "Venda não encontrada.", 404)
    v2 = ctx.con.execute("SELECT conta_id FROM vendas WHERE id=?", (id,)).fetchone()
    exigir(ctx.admin or v["data"] == hoje() or conta_aberta(ctx.con, v2["conta_id"]),
           "Vendas de outros dias: somente o administrador.", 403)
    return next(x for x in buscar_vendas(ctx.con, v["data"], v["data"], ctx.admin) if x["id"] == id)


@rota("GET", "/api/vendas", "admin")
def api_vendas(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    uid = ctx.q.get("usuario")
    return buscar_vendas(ctx.con, ini, fim, True, int(uid) if uid and uid.isdigit() else None)


def exigir_pode_cancelar(ctx, venda_id):
    """Funcionário cancela somente pedido ainda não entregue e não pago."""
    if ctx.admin:
        return
    v = ctx.con.execute(
        """SELECT v.entregue_em, v.pagamento, v.data, v.total, v.conta_id, c.status conta, p.status pedido FROM vendas v
           LEFT JOIN contas c ON c.id=v.conta_id LEFT JOIN pedidos p ON p.id=v.pedido_id WHERE v.id=?""",
        (venda_id,)).fetchone()
    exigir(v, "Pedido não encontrado.", 404)
    exigir(not v["entregue_em"] and v["pedido"] != "entregue",
           "Pedido já entregue: somente o administrador pode cancelar.", 403)
    exigir(v["conta"] == "aberta" or (v["conta"] is None and v["pedido"] is not None),
           "Pedido já pago ou fechado: somente o administrador pode cancelar.", 403)
    pago = sum(p["valor"] for p in pagamentos_ativos(ctx.con, v["conta_id"]))
    exigir(not pago or total_conta(ctx.con, v["conta_id"]) - v["total"] >= pago,
           "Este pedido já foi pago antecipado: somente o administrador pode cancelar.", 403)


@rota("POST", "/api/vendas/{id}/cancelar", "pedidos")
def api_venda_cancelar(ctx, id):
    motivo = texto(ctx.body.get("motivo"), "a justificativa do cancelamento")
    exigir(len(motivo) >= 4, "Explique o motivo do cancelamento.")
    exigir_pode_cancelar(ctx, id)
    v = cancelar_venda(ctx.con, id, ctx.usuario["id"], motivo)
    if v["pedido_id"]:
        ctx.con.execute(
            "UPDATE pedidos SET status='cancelado', motivo=?, atualizado_em=? WHERE id=? AND status<>'cancelado'",
            (motivo, agora(), v["pedido_id"]),
        )
    ctx.con.commit()
    return {"ok": True}


# ---- cardápio público e pedidos online
ROTULO_STATUS = {
    "novo": "Aguardando confirmação",
    "aceito": "Pedido confirmado",
    "preparo": "Em preparo",
    "pronto": "Pronto",
    "saiu": "Saiu para entrega",
    "entregue": "Concluído",
    "cancelado": "Cancelado",
}


def rotulo_status(status, tipo):
    if status == "pronto":
        return {"retirada": "Pronto para retirada", "delivery": "Pronto, aguardando entregador", "mesa": "Pronto, a caminho da mesa"}.get(tipo, "Pronto")
    if status == "entregue":
        return {"retirada": "Retirado", "delivery": "Entregue", "mesa": "Servido"}.get(tipo, "Concluído")
    return ROTULO_STATUS.get(status, status)


def montar_cardapio(con):
    c = cfg(con)
    res = reservados(con)
    prods = con.execute(
        "SELECT * FROM produtos WHERE ativo=1 AND no_cardapio=1 ORDER BY destaque DESC, nome"
    ).fetchall()
    mids = midias_por_produto(con, [p["id"] for p in prods])
    itens = []
    for p in prods:
        disp = None
        if p["controla_estoque"]:
            disp = max(0, p["estoque"] - res.get(p["id"], 0))
        itens.append({
            "id": p["id"], "nome": p["nome"], "categoria": p["categoria"], "preco": p["preco"],
            "descricao": p["descricao"], "destaque": bool(p["destaque"]), "midias": mids.get(p["id"], []),
            "disponivel": disp is None or disp > 0, "max": min(disp, 50) if disp is not None else 50,
        })
    loja = {k: c[k] for k in CONFIG_PUBLICA}
    loja["pix"] = bool(c["pix_chave"])
    return {"loja": loja, "categorias": [x for x in CATEGORIAS if any(i["categoria"] == x for i in itens)],
            "pagamentos": PAGAMENTOS_CLIENTE, "itens": itens}


@rota("GET", "/api/publico/cardapio")
def api_cardapio(ctx):
    return montar_cardapio(ctx.con)


# ---- cópia do cardápio para quando o caixa está desligado (Cloudflare Worker, ver cloudflare/)
class Espelho:
    """Enquanto o sistema está ligado, envia ao Worker da Cloudflare uma cópia do cardápio (e dos arquivos que
    ele usa). Se o caixa desligar, o Worker mostra essa cópia em vez do erro 1033."""

    ARQUIVOS = ["/cardapio.html", "/cardapio.js", "/cardapio.css", "/cardapio.webmanifest", "/logo.jpg",
                "/favicon.ico", "/icon-64.png", "/icon-192.png", "/icon-512.png"]
    MAX_MIDIA = 4 * 1024 * 1024  # fotos maiores e vídeos ficam de fora da cópia
    INTERVALO = 300

    def __init__(self):
        self.estado = "desligado"   # desligado | ok | erro
        self.erro = ""
        self.ultimo_envio = ""
        self.ultimo_hash = ""
        self.evento = threading.Event()
        self.parar_ev = threading.Event()
        self.thread = None

    def status(self):
        return {"estado": self.estado, "erro": self.erro, "ultimo_envio": self.ultimo_envio}

    def iniciar(self):
        if self.thread is None:
            self.thread = threading.Thread(target=self._laco, daemon=True)
            self.thread.start()

    def parar(self):
        self.parar_ev.set()
        self.evento.set()

    def agora(self):
        """Envia já (depois de salvar a configuração ou de mudar o cardápio)."""
        self.ultimo_hash = ""
        self.evento.set()

    def _laco(self):
        while not self.parar_ev.is_set():
            try:
                self.enviar()
            except Exception as e:
                print("Cópia do cardápio:", repr(e))
            self.evento.wait(self.INTERVALO)
            self.evento.clear()

    def _chamar(self, base, chave, metodo, caminho, corpo, tipo="application/json", extra=None):
        req = urllib.request.Request(base + caminho, data=corpo, method=metodo, headers={
            "X-Chave": chave, "Content-Type": tipo, "User-Agent": "ReiDaTilapia-Caixa/1.0", **(extra or {})})
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8") or "{}")

    def montar(self):
        with LOCK:
            con = conectar()
            try:
                c = cfg(con)
                dados = montar_cardapio(con)
            finally:
                con.close()
        aviso = ("O sistema está fora do ar no momento, então os pedidos pelo site estão pausados. "
                 "Você pode ver o cardápio" + (" e pedir pelo WhatsApp." if c["whatsapp"] else "."))
        dados["loja"]["loja_aberta"] = "0"
        dados["loja"]["aviso"] = aviso
        arquivos = {}
        for it in dados["itens"]:
            boas = []
            for m in it["midias"]:
                nome = os.path.basename(m["url"])
                caminho = os.path.join(MIDIAS, nome)
                if m["tipo"] == "foto" and os.path.isfile(caminho) and os.path.getsize(caminho) <= self.MAX_MIDIA:
                    boas.append(m)
                    arquivos["/midia/" + nome] = caminho
            it["midias"] = boas
        for a in self.ARQUIVOS:
            caminho = os.path.join(STATIC, a.lstrip("/"))
            if os.path.isfile(caminho):
                arquivos[a] = caminho
        return dados, arquivos

    @staticmethod
    def _sha(caminho):
        h = hashlib.sha1()
        with open(caminho, "rb") as f:
            for bloco in iter(lambda: f.read(65536), b""):
                h.update(bloco)
        return h.hexdigest()

    def enviar(self):
        con = conectar()
        try:
            base = cfg(con, "espelho_url").strip().rstrip("/")
            chave = cfg(con, "espelho_chave").strip()
        finally:
            con.close()
        if not base or not chave:
            self.estado, self.erro = "desligado", ""
            return
        dados, arquivos = self.montar()
        corpo = json.dumps(dados, ensure_ascii=False, sort_keys=True).encode("utf-8")
        h = hashlib.sha1(corpo).hexdigest()
        if h == self.ultimo_hash:
            return
        try:
            shas = {k: self._sha(v) for k, v in arquivos.items()}
            falta = self._chamar(base + "/__espelho", chave, "POST", "/falta",
                                 json.dumps({"arquivos": shas}).encode("utf-8")).get("faltam", [])
            for k in falta:
                if k not in arquivos:
                    continue
                with open(arquivos[k], "rb") as f:
                    self._chamar(base + "/__espelho", chave, "PUT", "/f" + k, f.read(),
                                 tipo=mimetypes.guess_type(arquivos[k])[0] or "application/octet-stream",
                                 extra={"X-Sha": shas[k]})
            self._chamar(base + "/__espelho", chave, "POST", "/cardapio", corpo)
            self.ultimo_hash = h
            self.estado, self.erro, self.ultimo_envio = "ok", "", agora()
        except urllib.error.HTTPError as e:
            self.estado = "erro"
            self.erro = ("Chave incorreta." if e.code == 401 else
                         "Endereço incorreto (o Worker não respondeu)." if e.code in (404, 530) else f"Erro {e.code}.")
        except Exception as e:
            self.estado, self.erro = "erro", "Sem conexão com a Cloudflare: " + e.__class__.__name__


ESPELHO = Espelho()


@rota("GET", "/api/espelho", "admin")
def api_espelho(ctx):
    c = cfg(ctx.con)
    return {"url": c["espelho_url"], "tem_chave": bool(c["espelho_chave"]), **ESPELHO.status()}


@rota("PUT", "/api/espelho", "admin")
def api_espelho_salvar(ctx):
    b = ctx.body
    url = texto(b.get("url"), "", obrigatorio=False, maximo=200).rstrip("/")
    exigir(not url or url.startswith("https://"), "O endereço precisa começar com https://")
    ctx.con.execute("INSERT OR REPLACE INTO config (chave, valor) VALUES ('espelho_url', ?)", (url,))
    if b.get("chave"):
        ctx.con.execute("INSERT OR REPLACE INTO config (chave, valor) VALUES ('espelho_chave', ?)",
                        (texto(b["chave"], "", obrigatorio=False, maximo=100),))
    if b.get("desligar"):
        ctx.con.execute("INSERT OR REPLACE INTO config (chave, valor) VALUES ('espelho_url', '')")
    ctx.con.commit()
    ESPELHO.agora()
    return {"ok": True}


@rota("POST", "/api/espelho/enviar", "admin", trava=False)
def api_espelho_enviar(ctx):
    ESPELHO.ultimo_hash = ""
    ESPELHO.enviar()
    exigir(ESPELHO.estado != "erro", ESPELHO.erro or "Não foi possível enviar.")
    exigir(ESPELHO.estado == "ok", "Preencha o endereço e a chave primeiro.")
    return {"ok": True, "ultimo_envio": ESPELHO.ultimo_envio}


def telefone_valido(t):
    dig = re.sub(r"\D", "", t or "")
    return dig if 10 <= len(dig) <= 13 else ""


@rota("POST", "/api/publico/pedidos")
def api_pedido_criar(ctx):
    exigir(not LIMITE_PEDIDO.excedeu(ctx.ip), "Você fez muitos pedidos em pouco tempo. Aguarde alguns minutos ou fale com a gente.", 429)
    c = cfg(ctx.con)
    b = ctx.body
    exigir(c["loja_aberta"] == "1", "No momento não estamos recebendo pedidos pelo cardápio. Peça a um atendente.")
    tipo = b.get("tipo")
    exigir(tipo in TIPOS_PEDIDO, "Escolha como deseja receber o pedido.")
    exigir(c.get(f"aceita_{tipo}") == "1", f"No momento não estamos aceitando pedidos de {TIPOS_PEDIDO[tipo].lower()}.")
    nome = texto(b.get("nome"), "seu nome", maximo=60)
    telefone = texto(b.get("telefone"), "", obrigatorio=False, maximo=20)
    mesa = endereco = referencia = ""
    if tipo == "mesa":
        mesa = numero_mesa(texto(b.get("mesa"), "o número da mesa", maximo=10))
        exigir(mesa.isdigit() and int(mesa) <= int(c["qtd_mesas"] or 10), "Número de mesa inválido. Chame o garçom.")
    else:
        exigir(telefone_valido(telefone), "Informe um telefone/WhatsApp válido com DDD.")
    if tipo == "delivery":
        endereco = texto(b.get("endereco"), "o endereço de entrega", maximo=200)
        exigir(len(endereco) >= 8, "Informe o endereço completo (rua, número e bairro).")
        referencia = texto(b.get("referencia"), "", obrigatorio=False, maximo=120)
    pagamento = b.get("pagamento")
    exigir(pagamento in PAGAMENTOS_CLIENTE, "Escolha a forma de pagamento.")
    obs = texto(b.get("observacao"), "", obrigatorio=False, maximo=200)
    itens = b.get("itens") or []
    exigir(isinstance(itens, list) and 0 < len(itens) <= 40, "Seu carrinho está vazio.")

    res = reservados(ctx.con)
    agrupado = {}
    for it in itens:
        pid = inteiro(it.get("produto_id"), "produto")
        qtd = inteiro(it.get("quantidade"), "quantidade", 1, 50)
        o = texto(it.get("observacao"), "", obrigatorio=False, maximo=120)
        agrupado.setdefault((pid, o), 0)
        agrupado[(pid, o)] += qtd
    por_produto = {}
    for (pid, _), q in agrupado.items():
        por_produto[pid] = por_produto.get(pid, 0) + q
    subtotal = 0
    prods = {}
    for pid, q in por_produto.items():
        p = ctx.con.execute("SELECT * FROM produtos WHERE id=? AND ativo=1 AND no_cardapio=1", (pid,)).fetchone()
        exigir(p, "Um item do carrinho não está mais disponível. Atualize o cardápio.", 409)
        if p["controla_estoque"]:
            disp = p["estoque"] - res.get(pid, 0)
            exigir(disp >= q, f"Temos apenas {max(0, disp)} unidade(s) de \"{p['nome']}\" no momento.", 409)
        prods[pid] = p
        subtotal += p["preco"] * q
    minimo = int(c["pedido_minimo"] or 0)
    if tipo != "mesa" and minimo:
        exigir(subtotal >= minimo, f"O pedido mínimo é de R$ {reais(minimo)}.")
    taxa = int(c["taxa_entrega"] or 0) if tipo == "delivery" else 0
    total = subtotal + taxa
    troco = 0
    if pagamento == "Dinheiro" and b.get("troco_para"):
        troco = inteiro(b.get("troco_para"), "troco", 0)
        exigir(troco == 0 or troco >= total, "O valor para troco deve ser maior que o total do pedido.")

    codigo = secrets.token_urlsafe(9)
    ts = agora()
    cur = ctx.con.execute(
        """INSERT INTO pedidos (codigo, criado_em, data, atualizado_em, tipo, cliente_nome, telefone, mesa, endereco,
           referencia, observacao, pagamento, troco_para, subtotal, taxa_entrega, total, ip)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (codigo, ts, ts[:10], ts, tipo, nome, telefone, mesa, endereco, referencia, obs, pagamento, troco,
         subtotal, taxa, total, ctx.ip),
    )
    for (pid, o), q in agrupado.items():
        ctx.con.execute(
            "INSERT INTO pedido_itens (pedido_id, produto_id, nome, quantidade, preco_unit, observacao) VALUES (?,?,?,?,?,?)",
            (cur.lastrowid, pid, prods[pid]["nome"], q, prods[pid]["preco"], o),
        )
    ctx.con.commit()
    LIMITE_PEDIDO.marcar(ctx.ip)
    return {"ok": True, "codigo": codigo, "numero": cur.lastrowid}


def situacao_item(status, item):
    """(unidades prontas, unidades servidas). A situação do pedido inteiro vale para todos os itens;
    antes disso, vale o que foi marcado item por item."""
    q = item["quantidade"]
    if status == "entregue":
        return q, q
    servida = min(item["qtd_servida"], q)
    if status in ("pronto", "saiu"):
        return q, servida
    return min(max(item["qtd_pronta"], servida), q), servida


def avancar_pelos_itens(con, pedido_id, usuario_id, ts):
    """Quando todos os itens ficam prontos (ou servidos), o pedido inteiro avança. Nunca volta."""
    p = con.execute("SELECT * FROM pedidos WHERE id=?", (pedido_id,)).fetchone()
    if not p or p["status"] not in ("aceito", "preparo", "pronto"):
        return p["status"] if p else None
    sit = [(i["quantidade"], *situacao_item(p["status"], i))
           for i in con.execute("SELECT * FROM pedido_itens WHERE pedido_id=?", (pedido_id,))]
    novo = p["status"]
    if sit and all(servida == q for q, _, servida in sit):
        novo = "entregue"
    elif sit and all(pronta == q for q, pronta, _ in sit):
        novo = "pronto"
    elif any(pronta for _, pronta, _ in sit) and novo == "aceito":
        novo = "preparo"
    con.execute("UPDATE pedidos SET status=?, atualizado_em=? WHERE id=?", (novo, ts, pedido_id))
    if novo == "entregue":  # dar baixa
        con.execute("UPDATE vendas SET entregue_em=?, entregue_por=? WHERE pedido_id=? AND entregue_em IS NULL",
                    (ts, usuario_id, pedido_id))
    return novo


def pedido_completo(con, p, publico=False):
    d = dict(p)
    d["itens"] = []
    for i in itens_com_setor(con, "pedido_itens", "pedido_id", p["id"]):
        item = {k: i[k] for k in ("id", "produto_id", "nome", "quantidade", "preco_unit", "observacao", "setor")}
        item["pronta"], item["servida"] = situacao_item(p["status"], i)
        d["itens"].append(item)
    conta = con.execute("SELECT c.id, c.cliente FROM vendas v JOIN contas c ON c.id=v.conta_id WHERE v.id=?",
                        (p["venda_id"],)).fetchone()
    d["cliente_mesa"] = conta["cliente"] if conta else ""
    troca_mesa = conta and con.execute("SELECT de FROM trocas_mesa WHERE conta_id=? ORDER BY id DESC LIMIT 1",
                                       (conta["id"],)).fetchone()
    d["veio_de"] = rotulo_mesa(troca_mesa["de"]) if troca_mesa else ""
    d["status_rotulo"] = rotulo_status(p["status"], p["tipo"])
    d["tipo_rotulo"] = TIPOS_PEDIDO.get(p["tipo"], p["tipo"])
    if p["origem"] == "equipe" and p["tipo"] == "retirada":
        d["tipo_rotulo"] = "Balcão / viagem"
    if publico:
        for k in ("ip", "atendido_por", "venda_id", "cliente_mesa", "veio_de", "grupo"):
            d.pop(k, None)
    return d


def juntar_partes(d, partes):
    ativas = [x for x in partes if x["status"] != "cancelado"]
    base = ativas or partes
    d["itens"] = [i for x in base for i in x["itens"]]
    for k in ("subtotal", "taxa_entrega", "total"):
        d[k] = sum(x[k] for x in base)
    atrasada = min(base, key=lambda x: STATUS_PEDIDO.index(x["status"]))
    for k in ("status", "status_rotulo", "motivo"):
        d[k] = atrasada[k]
    d["atualizado_em"] = max(x["atualizado_em"] for x in partes)


@rota("GET", "/api/publico/pedidos/{codigo}")
def api_pedido_acompanhar(ctx, codigo):
    p = ctx.con.execute("SELECT * FROM pedidos WHERE codigo=?", (codigo,)).fetchone()
    exigir(p, "Pedido não encontrado.", 404)
    d = pedido_completo(ctx.con, p, publico=True)
    partes = ctx.con.execute("SELECT * FROM pedidos WHERE grupo=? ORDER BY id", (p["id"],)).fetchall()
    if partes:  # o cliente acompanha como um pedido só, mesmo separado entre cozinha e bar
        juntar_partes(d, [d] + [pedido_completo(ctx.con, x, publico=True) for x in partes])
    c = cfg(ctx.con)
    d["loja"] = {"nome": c["nome"], "whatsapp": c["whatsapp"], "tempo_preparo": c["tempo_preparo"], "endereco": c["endereco"]}
    if p["pagamento"] == "PIX" and d["status"] != "cancelado":
        d["pix"] = {"chave": c["pix_chave"], "nome": c["pix_nome"]}
    return d


@rota("GET", "/api/pedidos", "pedidos")
def api_pedidos(ctx):
    filtro = ctx.q.get("filtro", "abertos")
    if filtro == "abertos":
        where, args = "status IN ('novo','aceito','preparo','pronto','saiu')", []
    else:
        dia = data_valida(ctx.q.get("data"), hoje())
        where, args = "data=? AND status IN ('entregue','cancelado')", [dia]
    ps = ctx.con.execute(f"SELECT p.*, u.nome atendente FROM pedidos p LEFT JOIN usuarios u ON u.id=p.atendido_por WHERE {where} ORDER BY p.id DESC LIMIT 300", args).fetchall()
    out = [pedido_completo(ctx.con, p) for p in ps]
    if ctx.admin:
        return out
    for d in out:
        d.pop("codigo", None)  # o link de acompanhamento mostra valores
    return sem_valores(out)


HORAS_AVISO_PRONTO = 4  # pedido esquecido como "pronto" para de avisar depois disso


def pedidos_prontos(con, usuario_id):
    """Itens prontos, ainda não servidos, de pedidos que este usuário atendeu: lançou ou confirmou o
    pedido, abriu a conta ou lançou outro pedido da mesma mesa. Sem valores: serve a qualquer perfil."""
    desde = (datetime.now() - timedelta(hours=HORAS_AVISO_PRONTO)).strftime("%Y-%m-%d %H:%M:%S")
    ps = con.execute(
        """SELECT p.id, p.status, p.tipo, p.mesa, p.cliente_nome, p.origem, p.setor, c.cliente
           FROM pedidos p LEFT JOIN vendas v ON v.id=p.venda_id LEFT JOIN contas c ON c.id=v.conta_id
           WHERE p.status IN ('aceito','preparo','pronto') AND p.atualizado_em>=?
             AND (p.atendido_por=? OR c.aberta_por=?
                  OR EXISTS(SELECT 1 FROM vendas o WHERE o.conta_id=v.conta_id AND o.usuario_id=? AND o.status='ok'))
           ORDER BY p.atualizado_em, p.id""", (desde, usuario_id, usuario_id, usuario_id)).fetchall()
    avisos = []
    for p in ps:
        itens, falta = [], []
        for i in con.execute("SELECT * FROM pedido_itens WHERE pedido_id=? ORDER BY id", (p["id"],)):
            pronta, servida = situacao_item(p["status"], i)
            if pronta > servida:
                itens.append({"id": i["id"], "pronta": pronta, "texto": f"{pronta - servida}x {i['nome']}"})
            if i["quantidade"] > pronta:
                falta.append(f"{i['quantidade'] - pronta}x {i['nome']}")
        if not itens:
            continue
        if p["tipo"] == "mesa":
            titulo, cliente = rotulo_mesa(numero_mesa(p["mesa"])), p["cliente"] or p["cliente_nome"]
        else:
            balcao = p["origem"] == "equipe" and p["tipo"] == "retirada"
            titulo = f"{'Balcão / viagem' if balcao else TIPOS_PEDIDO.get(p['tipo'], p['tipo'])} #{p['id']}"
            cliente = p["cliente_nome"]
        avisos.append({"id": p["id"], "titulo": titulo, "cliente": cliente or "", "setor": p["setor"] or "",
                       "itens": itens, "falta": falta})
    return avisos


@rota("GET", "/api/pedidos/resumo", "logado")
def api_pedidos_resumo(ctx):
    r = ctx.con.execute(
        "SELECT SUM(status='novo') novos, SUM(status IN ('aceito','preparo','pronto','saiu')) andamento, MAX(id) ultimo FROM pedidos"
    ).fetchone()
    pend = ctx.con.execute("SELECT COUNT(*) FROM erros_pedido WHERE status='pendente'").fetchone()[0]
    return {"novos": r["novos"] or 0, "andamento": r["andamento"] or 0, "ultimo": r["ultimo"] or 0,
            "erros_pendentes": pend, "loja_aberta": cfg(ctx.con, "loja_aberta") == "1",
            "prontos": pedidos_prontos(ctx.con, ctx.usuario["id"]),
            "rev": f"{REVISAO[0]}-{REVISAO[1]}"}


def separar_pedido_mesa(con, p, setores):
    """Pedido do cardápio para a mesa com comida e bebida: o primeiro setor fica no pedido original
    e os outros viram pedidos ligados a ele. Retorna [(pedido_id, setor)]."""
    primeiro, *outros = setores
    partes = [(p["id"], primeiro)]
    if outros and p["troco_para"]:
        con.execute("UPDATE pedidos SET troco_para=0, observacao=? WHERE id=?",
                    (f"{p['observacao'] or ''} Troco para R$ {reais(p['troco_para'])}".strip(), p["id"]))
    for setor in outros:
        cur = con.execute(
            """INSERT INTO pedidos (codigo, criado_em, data, atualizado_em, tipo, status, cliente_nome, telefone,
               mesa, observacao, pagamento, subtotal, total, ip, origem, grupo)
               SELECT ?, criado_em, data, atualizado_em, tipo, status, cliente_nome, telefone, mesa, observacao,
               pagamento, 0, 0, ip, origem, id FROM pedidos WHERE id=?""", (secrets.token_urlsafe(9), p["id"]))
        for i in setores[setor]:
            con.execute("UPDATE pedido_itens SET pedido_id=? WHERE id=?", (cur.lastrowid, i["id"]))
        partes.append((cur.lastrowid, setor))
    for pid, setor in partes:
        sub = sum(i["quantidade"] * i["preco_unit"] for i in setores[setor])
        con.execute("UPDATE pedidos SET subtotal=?, total=?+taxa_entrega WHERE id=?", (sub, sub, pid))
    return partes


def confirmar_pedido(con, p, usuario_id):
    """Transforma o pedido do cardápio em venda. Na mesa, separa cozinha e bar; retirada e entrega
    seguem juntas (um pacote e um pagamento só). Retorna [(pedido_id, venda_id)]."""
    itens = con.execute("SELECT * FROM pedido_itens WHERE pedido_id=? ORDER BY id", (p["id"],)).fetchall()
    produtos = {i["produto_id"]: con.execute("SELECT * FROM produtos WHERE id=?", (i["produto_id"],)).fetchone()
                for i in itens}
    setores = por_setor(itens, lambda i: produtos[i["produto_id"]])
    na_mesa = p["tipo"] == "mesa"
    if na_mesa:
        partes = separar_pedido_mesa(con, p, setores)
        conta_id = obter_conta(con, numero_mesa(p["mesa"]), usuario_id)
        con.execute("UPDATE contas SET cliente=? WHERE id=? AND cliente=''", (p["cliente_nome"][:30], conta_id))
    else:
        partes = [(p["id"], next(iter(setores)) if len(setores) == 1 else "")]
    res = []
    for pid, setor in partes:
        parte = con.execute("SELECT * FROM pedidos WHERE id=?", (pid,)).fetchone()
        agrup = {}
        for i in con.execute("SELECT * FROM pedido_itens WHERE pedido_id=? ORDER BY id", (pid,)):
            chave = (i["produto_id"], i["preco_unit"])
            agrup[chave] = agrup.get(chave, 0) + i["quantidade"]
        linhas_venda, reserva = [], {}
        for (produto_id, preco), q in agrup.items():
            linhas_venda.append((produtos[produto_id], q, preco))
            reserva[produto_id] = reserva.get(produto_id, 0) + q
        ident = f"{TIPOS_PEDIDO[p['tipo']]}: {p['cliente_nome']}"
        vid, _ = criar_venda(
            con, usuario_id, linhas_venda, PAGAMENTO_ABERTO if na_mesa else p["pagamento"],
            numero_mesa(p["mesa"]) if na_mesa else ident[:30], f"Pedido online #{p['id']}",
            0, parte["taxa_entrega"], f"app-{p['tipo']}", pid, reserva_ignorada=reserva,
        )
        if na_mesa:  # entra na conta da mesa; o pagamento é escolhido ao fechar
            con.execute("UPDATE vendas SET conta_id=? WHERE id=?", (conta_id, vid))
        con.execute("UPDATE pedidos SET venda_id=?, atendido_por=?, setor=? WHERE id=?", (vid, usuario_id, setor, pid))
        res.append((pid, vid))
    return res


@rota("POST", "/api/pedidos/{id}/status", "pedidos")
def api_pedido_status(ctx, id):
    p = ctx.con.execute("SELECT * FROM pedidos WHERE id=?", (id,)).fetchone()
    exigir(p, "Pedido não encontrado.", 404)
    novo = ctx.body.get("status")
    exigir(novo in STATUS_PEDIDO, "Situação inválida.")
    atual = p["status"]
    exigir(atual not in ("entregue", "cancelado"), "Este pedido já foi finalizado.")
    exigir(novo != atual, "O pedido já está nessa situação.")
    ts = agora()
    if novo == "cancelado":
        motivo = texto(ctx.body.get("motivo"), "o motivo")
        if p["venda_id"]:
            exigir(len(motivo) >= 4, "Explique o motivo do cancelamento.")
            exigir_pode_cancelar(ctx, p["venda_id"])
            cancelar_venda(ctx.con, p["venda_id"], ctx.usuario["id"], f"Pedido #{id}: {motivo}")
        ctx.con.execute("UPDATE pedidos SET status='cancelado', motivo=?, atualizado_em=?, atendido_por=COALESCE(atendido_por, ?) WHERE id=?",
                        (motivo, ts, ctx.usuario["id"], id))
        ctx.con.commit()
        return {"ok": True}
    exigir(novo != "novo", "Não é possível voltar o pedido para 'novo'.")
    exigir(STATUS_PEDIDO.index(novo) > STATUS_PEDIDO.index(atual), "Não é possível voltar a situação do pedido.")
    exigir(not (novo == "saiu" and p["tipo"] != "delivery"), "'Saiu para entrega' vale só para delivery.")
    vendas = confirmar_pedido(ctx.con, p, ctx.usuario["id"]) if atual == "novo" else []
    ids = [pid for pid, _ in vendas] or [id]
    for pid in ids:
        ctx.con.execute("UPDATE pedidos SET status=?, atualizado_em=? WHERE id=?", (novo, ts, pid))
        if novo == "entregue":  # dar baixa
            ctx.con.execute("UPDATE vendas SET entregue_em=?, entregue_por=? WHERE pedido_id=? AND entregue_em IS NULL",
                            (ts, ctx.usuario["id"], pid))
    ctx.con.commit()
    return {"ok": True, "impressao": impressao_automatica(ctx.con, *[v for _, v in vendas]) if vendas else None}


@rota("POST", "/api/pedidos/{id}/itens/{item}", "pedidos")
def api_pedido_item(ctx, id, item):
    """Marca parte do pedido como pronta ou servida (o que sai primeiro não precisa esperar o resto).
    `ate` é o total de unidades do item que ficam marcadas, para dois toques não somarem em dobro."""
    p = ctx.con.execute("SELECT * FROM pedidos WHERE id=?", (id,)).fetchone()
    exigir(p, "Pedido não encontrado.", 404)
    exigir(p["status"] != "novo", "Confirme o pedido antes de marcar os itens.")
    exigir(p["status"] in ("aceito", "preparo", "pronto"), "Este pedido já saiu ou foi finalizado.")
    i = ctx.con.execute("SELECT * FROM pedido_itens WHERE id=? AND pedido_id=?", (item, id)).fetchone()
    exigir(i, "Item não encontrado neste pedido.", 404)
    acao = ctx.body.get("acao")
    exigir(acao in ("pronto", "servido"), "Ação inválida.")
    exigir(not (acao == "servido" and p["tipo"] == "delivery"), "Na entrega o pedido sai completo.")
    ate = inteiro(ctx.body.get("ate"), "quantidade", 1, i["quantidade"])
    pronta, servida = situacao_item(p["status"], i)
    exigir(ate > (pronta if acao == "pronto" else servida), "Este item já foi marcado. Confira a tela.", 409)
    if acao == "servido":
        servida = ate
    ctx.con.execute("UPDATE pedido_itens SET qtd_pronta=?, qtd_servida=? WHERE id=?",
                    (max(pronta, ate), servida, i["id"]))
    status = avancar_pelos_itens(ctx.con, p["id"], ctx.usuario["id"], agora())
    ctx.con.commit()
    return {"ok": True, "status": status}


# ---- configurações da loja / internet (admin)
@rota("GET", "/api/loja", "admin")
def api_loja(ctx):
    c = cfg(ctx.con)
    c["tunel_token"] = "••••••" if c["tunel_token"] else ""
    c["espelho_chave"] = "••••••" if c["espelho_chave"] else ""
    return {"config": c, "tunel": TUNEL.status(), "ip_local": ip_local(), "porta": PORTA,
            "cloudflared_instalado": bool(TUNEL.executavel())}


@rota("PUT", "/api/loja", "admin")
def api_loja_salvar(ctx):
    b = ctx.body
    novos = {}
    for k in ("loja_aberta", "aceita_mesa", "aceita_retirada", "aceita_delivery", "acesso_remoto_equipe"):
        if k in b:
            novos[k] = "1" if b[k] else "0"
    for k in ("taxa_entrega", "pedido_minimo"):
        if k in b:
            novos[k] = str(inteiro(b[k], k.replace("_", " "), 0))
    if "qtd_mesas" in b:
        novos["qtd_mesas"] = str(inteiro(b["qtd_mesas"], "quantidade de mesas", 1, 300))
    limites = {"nome": 80, "tempo_preparo": 40, "whatsapp": 20, "pix_chave": 80, "pix_nome": 60,
               "endereco": 200, "horario": 200, "aviso": 200}
    for k, lim in limites.items():
        if k in b:
            novos[k] = texto(b[k], "", obrigatorio=False, maximo=lim)
    if "nome" in novos:
        exigir(novos["nome"], "Informe o nome do restaurante.")
    if "url_publica" in b:
        u = texto(b["url_publica"], "", obrigatorio=False, maximo=120).rstrip("/")
        if u and not u.startswith("http"):
            u = "https://" + u
        exigir(not u or re.fullmatch(r"https?://[A-Za-z0-9.-]+(:\d+)?", u), "Endereço público inválido. Ex.: https://pedidos.reidatilapia.com.br")
        novos["url_publica"] = u
    if "site_url" in b:  # endereço do site da equipe (GitHub Pages, com ou sem domínio próprio)
        u = texto(b["site_url"], "o endereço do site", maximo=120)
        if "://" not in u:
            u = "https://" + u
        exigir(re.fullmatch(r"https://[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(/[A-Za-z0-9._-]+)*/?", u),
               "Endereço do site inválido. Ex.: https://reidatilapia.com.br")
        novos["site_url"] = u.rstrip("/") + "/"
    for k, v in novos.items():
        ctx.con.execute("INSERT OR REPLACE INTO config (chave, valor) VALUES (?,?)", (k, v))
    ctx.con.commit()
    return {"ok": True}


@rota("POST", "/api/tunel", "admin")
def api_tunel(ctx):
    modo = ctx.body.get("modo")
    exigir(modo in ("off", "temporario", "fixo"), "Modo inválido.")
    token = cfg(ctx.con, "tunel_token")
    novo_token = (ctx.body.get("token") or "").strip()
    if novo_token and "•" not in novo_token:
        exigir(re.fullmatch(r"[A-Za-z0-9_=.+/-]{40,}", novo_token), "Token inválido. Copie o token completo do painel da Cloudflare.")
        token = novo_token
    if modo == "fixo":
        exigir(token, "Cole o token do túnel fixo.")
        exigir(cfg(ctx.con, "url_publica"), "Salve primeiro o endereço público fixo (seu domínio).")
    ctx.con.execute("INSERT OR REPLACE INTO config VALUES ('tunel_modo', ?)", (modo,))
    ctx.con.execute("INSERT OR REPLACE INTO config VALUES ('tunel_token', ?)", (token,))
    ctx.con.commit()
    TUNEL.configurar(modo, token, cfg(ctx.con, "url_publica"))
    return {"ok": True, "tunel": TUNEL.status()}


@rota("GET", "/api/tunel", "admin")
def api_tunel_status(ctx):
    return TUNEL.status()


# ---- despesas
@rota("GET", "/api/despesas", "admin")
def api_despesas(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    return linhas(ctx.con.execute(
        """SELECT d.*, u.nome usuario FROM despesas d LEFT JOIN usuarios u ON u.id=d.usuario_id
           WHERE d.data BETWEEN ? AND ? ORDER BY d.data DESC, d.id DESC""",
        (ini, fim),
    ))


@rota("POST", "/api/despesas", "admin")
def api_despesa_criar(ctx):
    b = ctx.body
    data = data_valida(b.get("data"), hoje())
    desc = texto(b.get("descricao"), "a descrição", maximo=120)
    cat = texto(b.get("categoria"), "a categoria", maximo=40)
    valor = inteiro(b.get("valor"), "valor", 1)
    ctx.con.execute(
        "INSERT INTO despesas (data, descricao, categoria, valor, usuario_id, criado_em) VALUES (?,?,?,?,?,?)",
        (data, desc, cat, valor, ctx.usuario["id"], agora()),
    )
    ctx.con.commit()
    return {"ok": True}


@rota("DELETE", "/api/despesas/{id}", "admin")
def api_despesa_excluir(ctx, id):
    ctx.con.execute("DELETE FROM despesas WHERE id=?", (id,))
    ctx.con.commit()
    return {"ok": True}


# ---- calculadora de custos e preços
CALC_PERCENTUAIS = ("perdas", "fixas", "impostos", "cartao", "margem")
CALC_UNIDADES = ("kg", "g", "L", "ml", "un")


def numero(v, nome, maximo=10_000_000):
    try:
        n = float(v or 0)
    except (TypeError, ValueError):
        raise ErroApi(400, f"Valor inválido para {nome}.")
    exigir(0 <= n <= maximo, f"Valor inválido para {nome}.")  # também recusa NaN
    return round(n, 4)


def percentuais(b):
    p = {k: numero(b.get(k), k, 99) for k in CALC_PERCENTUAIS}
    return p


def ficha_valida(b):
    exigir(isinstance(b, dict), "Ficha inválida.")
    itens = b.get("itens") or []
    exigir(isinstance(itens, list) and len(itens) <= 60, "Ficha com itens demais.")
    limpos = []
    for i in itens:
        exigir(isinstance(i, dict), "Item inválido.")
        unidade, uso_unidade = i.get("unidade"), i.get("uso_unidade")
        exigir(unidade in CALC_UNIDADES and uso_unidade in CALC_UNIDADES, "Unidade inválida.")
        limpos.append({
            "nome": texto(i.get("nome"), "", obrigatorio=False, maximo=60),
            "qtd": numero(i.get("qtd"), "quantidade comprada"), "unidade": unidade,
            "preco": inteiro(i.get("preco", 0), "preço pago", 0, 100_000_000),
            "uso": numero(i.get("uso"), "quantidade usada"), "uso_unidade": uso_unidade,
        })
    rendimento = numero(b.get("rendimento"), "rendimento", 100_000)
    exigir(rendimento > 0, "O rendimento precisa ser maior que zero.")
    return {"itens": limpos, "rendimento": rendimento, "extras": inteiro(b.get("extras", 0), "outros custos", 0, 100_000_000),
            **percentuais(b)}


@rota("GET", "/api/calculadora", "admin")
def api_calculadora(ctx):
    c = cfg(ctx.con)
    inicio = (datetime.now() - timedelta(days=29)).strftime("%Y-%m-%d")
    receita = ctx.con.execute("SELECT COALESCE(SUM(total),0) FROM vendas WHERE status='ok' AND data>=?", (inicio,)).fetchone()[0]
    despesas = ctx.con.execute("SELECT COALESCE(SUM(valor),0) FROM despesas WHERE data>=?", (inicio,)).fetchone()[0]
    return {
        "padrao": {k: float(c[f"calc_{k}"] or 0) for k in CALC_PERCENTUAIS},
        "produtos": linhas(ctx.con.execute(
            "SELECT id, nome, categoria, preco, custo FROM produtos WHERE ativo=1 ORDER BY categoria, nome")),
        "fichas": {r["produto_id"]: json.loads(r["dados"]) for r in ctx.con.execute("SELECT * FROM fichas_custo")},
        "ultimos_30_dias": {"receita": receita, "despesas": despesas},
    }


@rota("PUT", "/api/calculadora/padrao", "admin")
def api_calculadora_padrao(ctx):
    p = percentuais(ctx.body)
    exigir(p["fixas"] + p["impostos"] + p["cartao"] + p["margem"] < 100,
           "Despesas, impostos, cartão e lucro precisam somar menos de 100%.")
    for k, v in p.items():
        ctx.con.execute("INSERT OR REPLACE INTO config (chave, valor) VALUES (?,?)", (f"calc_{k}", f"{v:g}"))
    ctx.con.commit()
    return {"ok": True}


@rota("PUT", "/api/calculadora/ficha/{id}", "admin")
def api_calculadora_ficha(ctx, id):
    """Guarda a ficha do produto e, se pedido, leva o custo e/ou o preço calculado para o cadastro."""
    exigir(ctx.con.execute("SELECT 1 FROM produtos WHERE id=?", (id,)).fetchone(), "Produto não encontrado.", 404)
    ficha = ficha_valida(ctx.body.get("ficha"))
    ctx.con.execute("INSERT OR REPLACE INTO fichas_custo (produto_id, dados, atualizado_em, usuario_id) VALUES (?,?,?,?)",
                    (id, json.dumps(ficha, ensure_ascii=False), agora(), ctx.usuario["id"]))
    for campo in ("custo", "preco"):
        if ctx.body.get(campo) is not None:
            ctx.con.execute(f"UPDATE produtos SET {campo}=? WHERE id=?",
                            (inteiro(ctx.body[campo], campo.replace("preco", "preço"), 0, 100_000_000), id))
    ctx.con.commit()
    return {"ok": True}


# ---- financeiro / apuração
ROTULO_ORIGEM = {"balcao": "Balcão / garçom", "app-mesa": "App - mesa", "app-retirada": "App - retirada", "app-delivery": "App - delivery"}


def formas_de_pagamento(con, ini, fim):
    """[{pagamento, n, valor}] das vendas do período; a soma é sempre igual ao faturamento."""
    contas = {}
    for g in con.execute("SELECT conta_id, forma, SUM(valor) valor FROM pagamentos_conta WHERE estornado_em IS NULL "
                         "GROUP BY conta_id, forma ORDER BY MIN(id)"):
        contas.setdefault(g["conta_id"], []).append((g["forma"], g["valor"]))
    soma = {}

    def somar(forma, valor, vendas=0):
        x = soma.setdefault(forma, {"pagamento": forma, "n": 0, "valor": 0})
        x["valor"] += valor
        x["n"] += vendas

    for v in con.execute("SELECT pagamento, total, conta_id FROM vendas WHERE data BETWEEN ? AND ? AND status='ok'", (ini, fim)).fetchall():
        partes = contas.get(v["conta_id"])
        if not partes or not v["total"]:
            somar(v["pagamento"], v["total"], 1)
            continue
        pago = sum(valor for _, valor in partes)
        base = max(total_conta(con, v["conta_id"]), pago)
        partes = partes + ([(PAGAMENTO_ABERTO, base - pago)] if base > pago else [])
        principal = max(partes, key=lambda x: x[1])[0]
        acumulado = anterior = 0
        for forma, valor in partes:  # divide em centavos sem sobrar nem faltar
            acumulado += valor
            ate_aqui = round(v["total"] * acumulado / base) if base else v["total"]
            somar(forma, ate_aqui - anterior, 1 if forma == principal else 0)
            anterior = ate_aqui
    return sorted((x for x in soma.values() if x["valor"] or x["n"]), key=lambda x: -x["valor"])


def apuracao(con, ini, fim):
    c = con.execute
    ok = "v.data BETWEEN ? AND ? AND v.status='ok'"
    tot = c(f"""SELECT COUNT(*) n, COALESCE(SUM(total),0) receita, COALESCE(SUM(desconto),0) descontos,
                COALESCE(SUM(taxa_entrega),0) taxas FROM vendas v WHERE {ok}""", (ini, fim)).fetchone()
    canc = c("SELECT COUNT(*) n, COALESCE(SUM(total),0) valor FROM vendas v WHERE v.data BETWEEN ? AND ? AND v.status='cancelada'", (ini, fim)).fetchone()
    cmv = c(f"SELECT COALESCE(SUM(i.quantidade*i.custo_unit),0) FROM venda_itens i JOIN vendas v ON v.id=i.venda_id WHERE {ok}", (ini, fim)).fetchone()[0]
    itens_qtd = c(f"SELECT COALESCE(SUM(i.quantidade),0) FROM venda_itens i JOIN vendas v ON v.id=i.venda_id WHERE {ok}", (ini, fim)).fetchone()[0]
    desp = c("SELECT COALESCE(SUM(valor),0) FROM despesas WHERE data BETWEEN ? AND ?", (ini, fim)).fetchone()[0]
    br = c(f"""SELECT COUNT(DISTINCT v.id) vendas, COALESCE(SUM(i.quantidade),0) qtd,
               COALESCE(SUM(i.quantidade*i.custo_unit),0) custo, COALESCE(SUM(i.quantidade*COALESCE(i.preco_tabela,0)),0) valor
               FROM venda_itens i JOIN vendas v ON v.id=i.venda_id WHERE {ok} AND i.brinde=1""", (ini, fim)).fetchone()
    so_brinde = c(f"SELECT COUNT(*) FROM vendas v WHERE {ok} AND v.pagamento=?", (ini, fim, PAGAMENTO_BRINDE)).fetchone()[0]
    filtro_desc = """FROM erro_itens i JOIN erros_pedido e ON e.id=i.erro_id
                     WHERE e.data BETWEEN ? AND ? AND e.status='confirmado' AND i.destino='descartar'"""
    desc = c(f"""SELECT COALESCE(SUM(i.quantidade),0) quantidade, COALESCE(SUM(i.quantidade*i.custo_unit),0) custo,
                 COALESCE(SUM(i.quantidade*i.preco_unit),0) valor {filtro_desc}""", (ini, fim)).fetchone()
    pend = c("SELECT COUNT(*) FROM erros_pedido WHERE status='pendente'").fetchone()[0]
    perdas = desc["custo"]
    receita = tot["receita"]
    por_origem = linhas(c(f"SELECT origem, COUNT(*) n, SUM(total) valor FROM vendas v WHERE {ok} GROUP BY origem ORDER BY valor DESC", (ini, fim)))
    for o in por_origem:
        o["rotulo"] = ROTULO_ORIGEM.get(o["origem"], o["origem"])
    formas = formas_de_pagamento(con, ini, fim)
    return {
        "de": ini, "ate": fim,
        "a_receber": sum(x["valor"] for x in formas if x["pagamento"] == PAGAMENTO_ABERTO),
        "vendas": tot["n"], "receita": receita, "descontos": tot["descontos"], "taxas_entrega": tot["taxas"],
        "ticket_medio": round(receita / (tot["n"] - so_brinde)) if tot["n"] - so_brinde > 0 else 0,
        "brindes": {"vendas": br["vendas"], "quantidade": br["qtd"], "custo": br["custo"], "valor_tabela": br["valor"]},
        "por_brinde": linhas(c(
            f"""SELECT i.produto_id, i.nome, SUM(i.quantidade) quantidade, SUM(i.quantidade*i.custo_unit) custo,
                SUM(i.quantidade*COALESCE(i.preco_tabela,0)) valor_tabela
                FROM venda_itens i JOIN vendas v ON v.id=i.venda_id WHERE {ok} AND i.brinde=1
                GROUP BY i.produto_id ORDER BY custo DESC""", (ini, fim))),
        "brindes_lista": linhas(c(
            f"""SELECT v.id, v.data_hora, v.brinde_motivo motivo, u.nome vendedor,
                SUM(i.quantidade) quantidade, SUM(i.quantidade*i.custo_unit) custo
                FROM vendas v JOIN usuarios u ON u.id=v.usuario_id JOIN venda_itens i ON i.venda_id=v.id
                WHERE {ok} AND i.brinde=1 GROUP BY v.id ORDER BY v.id DESC LIMIT 200""", (ini, fim))),
        "itens_vendidos": itens_qtd,
        "canceladas": canc["n"], "valor_cancelado": canc["valor"],
        "cmv": cmv, "lucro_bruto": receita - cmv, "despesas": desp,
        "perdas": perdas, "descartes": dict(desc), "erros_pendentes": pend,
        "por_descarte": linhas(c(
            f"""SELECT i.produto_id, i.nome, SUM(i.quantidade) quantidade, SUM(i.quantidade*i.custo_unit) custo
                {filtro_desc} GROUP BY i.produto_id ORDER BY custo DESC""", (ini, fim))),
        "resultado": receita - cmv - perdas - desp,
        "margem": round((receita - cmv - perdas - desp) * 100 / receita, 1) if receita else 0,
        "por_origem": por_origem,
        "por_pagamento": formas,
        "por_categoria": linhas(c(
            f"""SELECT i.categoria, SUM(i.quantidade) quantidade, SUM(i.quantidade*i.preco_unit) valor,
                SUM(i.quantidade*i.custo_unit) custo FROM venda_itens i JOIN vendas v ON v.id=i.venda_id
                WHERE {ok} GROUP BY i.categoria ORDER BY valor DESC""", (ini, fim))),
        "por_produto": linhas(c(
            f"""SELECT i.produto_id, i.nome, i.categoria, SUM(i.quantidade) quantidade, SUM(i.quantidade*i.preco_unit) valor,
                SUM(i.quantidade*i.custo_unit) custo, p.estoque, p.controla_estoque FROM venda_itens i
                JOIN vendas v ON v.id=i.venda_id JOIN produtos p ON p.id=i.produto_id
                WHERE {ok} GROUP BY i.produto_id ORDER BY quantidade DESC""", (ini, fim))),
        "por_dia": linhas(c(f"SELECT data, COUNT(*) n, SUM(total) valor FROM vendas v WHERE {ok} GROUP BY data ORDER BY data", (ini, fim))),
        "por_vendedor": linhas(c(
            f"""SELECT u.nome, COUNT(*) n, SUM(v.total) valor FROM vendas v JOIN usuarios u ON u.id=v.usuario_id
                WHERE {ok} GROUP BY u.id ORDER BY valor DESC""", (ini, fim))),
        "despesas_por_categoria": linhas(c("SELECT categoria, SUM(valor) valor FROM despesas WHERE data BETWEEN ? AND ? GROUP BY categoria ORDER BY valor DESC", (ini, fim))),
    }


@rota("GET", "/api/financeiro", "admin")
def api_financeiro(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    exigir(ini <= fim, "A data inicial deve ser anterior à final.")
    r = apuracao(ctx.con, ini, fim)
    r["estoque_baixo"] = linhas(ctx.con.execute(
        "SELECT id, nome, categoria, estoque, estoque_minimo FROM produtos WHERE ativo=1 AND controla_estoque=1 AND estoque<=estoque_minimo ORDER BY estoque"
    ))
    r["valor_estoque"] = ctx.con.execute(
        "SELECT COALESCE(SUM(estoque*custo),0) FROM produtos WHERE ativo=1 AND controla_estoque=1 AND estoque>0"
    ).fetchone()[0]
    return r


@rota("GET", "/api/resumo-dia", "admin")
def api_resumo_dia(ctx):
    r = apuracao(ctx.con, hoje(), hoje())
    return {
        "data": hoje(),
        "vendas": r["vendas"],
        "itens_vendidos": r["itens_vendidos"],
        "por_categoria": [{"categoria": x["categoria"], "quantidade": x["quantidade"]} for x in r["por_categoria"]],
        "por_produto": [{"nome": x["nome"], "categoria": x["categoria"], "quantidade": x["quantidade"],
                         "estoque": x["estoque"], "controla_estoque": x["controla_estoque"]} for x in r["por_produto"]],
    }


# ---- arquivos (download)
def csv_resposta(nome, cabecalho, dados):
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(cabecalho)
    w.writerows(dados)
    return ("arquivo", nome, "text/csv; charset=utf-8", ("﻿" + buf.getvalue()).encode("utf-8"))


@rota("GET", "/api/exportar/vendas.csv", "admin")
def api_exportar_vendas(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    rows = ctx.con.execute(
        """SELECT v.id, v.data_hora, u.nome, v.mesa, v.pagamento, v.status, v.origem, i.nome, i.categoria, i.quantidade,
                  i.preco_unit, i.custo_unit, i.brinde, v.brinde_motivo FROM vendas v JOIN usuarios u ON u.id=v.usuario_id
           JOIN venda_itens i ON i.venda_id=v.id WHERE v.data BETWEEN ? AND ? ORDER BY v.id""",
        (ini, fim),
    ).fetchall()
    dados = [[r[0], r[1], r[2], r[3] or "", r[4], r[5], ROTULO_ORIGEM.get(r[6], r[6]), r[7], r[8], r[9],
              reais(r[10]), reais(r[9] * r[10]), reais(r[9] * r[11]),
              "Sim" if r[12] else "", r[13] or ""] for r in rows]
    return csv_resposta(f"vendas_{ini}_a_{fim}.csv",
                        ["Venda", "Data/Hora", "Funcionário", "Mesa/Cliente", "Pagamento", "Status", "Origem", "Produto",
                         "Categoria", "Qtd", "Preço Unit.", "Total Item", "Custo Item", "Brinde", "Brinde para/motivo"], dados)


@rota("GET", "/api/exportar/financeiro.csv", "admin")
def api_exportar_fin(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    r = apuracao(ctx.con, ini, fim)
    d = [["APURAÇÃO", f"{ini} a {fim}"], [],
         ["Nº de vendas", r["vendas"]], ["Itens vendidos", r["itens_vendidos"]],
         ["Receita (faturamento)", reais(r["receita"])], ["  dos quais taxas de entrega", reais(r["taxas_entrega"])],
         ["Descontos concedidos", reais(r["descontos"])],
         ["Custo das mercadorias (CMV)", reais(r["cmv"])], ["Lucro bruto", reais(r["lucro_bruto"])],
         ["Perdas com descarte (pedidos errados)", reais(r["perdas"])],
         ["Itens descartados (unidades)", r["descartes"]["quantidade"]],
         ["Despesas", reais(r["despesas"])], ["RESULTADO", reais(r["resultado"])],
         ["Margem (%)", str(r["margem"]).replace(".", ",")], ["Ticket médio", reais(r["ticket_medio"])],
         ["Vendas canceladas", r["canceladas"]], ["Valor cancelado", reais(r["valor_cancelado"])],
         ["Brindes (unidades)", r["brindes"]["quantidade"]], ["Brindes (custo, já incluído no CMV)", reais(r["brindes"]["custo"])],
         ["Brindes (valor de tabela)", reais(r["brindes"]["valor_tabela"])], [],
         ["ORIGEM DA VENDA", "Vendas", "Valor"]]
    d += [[x["rotulo"], x["n"], reais(x["valor"])] for x in r["por_origem"]]
    d += [[], ["FORMA DE PAGAMENTO", "Vendas", "Valor"]]
    d += [[x["pagamento"], x["n"], reais(x["valor"])] for x in r["por_pagamento"]]
    d += [[], ["CATEGORIA", "Quantidade", "Valor", "Custo"]]
    d += [[x["categoria"], x["quantidade"], reais(x["valor"]), reais(x["custo"])] for x in r["por_categoria"]]
    d += [[], ["PRODUTO", "Categoria", "Quantidade", "Valor", "Custo", "Lucro"]]
    d += [[x["nome"], x["categoria"], x["quantidade"], reais(x["valor"]), reais(x["custo"]), reais(x["valor"] - x["custo"])] for x in r["por_produto"]]
    d += [[], ["DESCARTE (PEDIDO ERRADO)", "Quantidade", "Custo"]]
    d += [[x["nome"], x["quantidade"], reais(x["custo"])] for x in r["por_descarte"]]
    d += [[], ["DESPESA POR CATEGORIA", "Valor"]]
    d += [[x["categoria"], reais(x["valor"])] for x in r["despesas_por_categoria"]]
    return csv_resposta(f"apuracao_{ini}_a_{fim}.csv", [cfg(ctx.con, "nome")], d)


@rota("GET", "/api/backup", "admin")
def api_backup(ctx):
    tmp = os.path.join(BACKUPS, f"_download_{secrets.token_hex(4)}.db")
    dst = sqlite3.connect(tmp)
    ctx.con.backup(dst)
    dst.close()
    with open(tmp, "rb") as f:
        conteudo = f.read()
    os.remove(tmp)
    nome = f"backup_rei_da_tilapia_{datetime.now().strftime('%Y-%m-%d_%H%M')}.db"
    return ("arquivo", nome, "application/octet-stream", conteudo)


# ============================================================ IA / CÂMERAS ==
import math  # noqa: E402

MONITOR = None
SETORES = {"cozinha": "Cozinha", "bar": "Bar", "nenhum": "Não conferir"}
UPLOAD_LIMITES = {"midia": None, "foto_ia": 10 * 1024 * 1024, "gravacao": 4 * 1024 * 1024 * 1024}
EXT_GRAVACAO = (".mp4", ".avi", ".mkv", ".mov", ".dav", ".asf", ".ts", ".h264", ".264")


def monitor():
    exigir(MONITOR is not None, "Módulo de câmeras não iniciado.", 503)
    return MONITOR


def camera_publica(c):
    d = dict(c)
    d["url"] = IA.mascarar_url(c["url"])
    try:
        d["zona"] = json.loads(c["zona"]) if c["zona"] else None
    except Exception:
        d["zona"] = None
    return d


def validar_zona(z):
    if z in (None, "", []):
        return None
    exigir(isinstance(z, list) and len(z) == 4, "Área de saída inválida.")
    try:
        x1, y1, x2, y2 = [max(0.0, min(1.0, float(v))) for v in z]
    except (TypeError, ValueError):
        raise ErroApi(400, "Área de saída inválida.")
    x1, x2 = sorted((x1, x2))
    y1, y2 = sorted((y1, y2))
    exigir(x2 - x1 >= 0.03 and y2 - y1 >= 0.03, "A área de saída está pequena demais.")
    return json.dumps([round(x1, 4), round(y1, 4), round(x2, 4), round(y2, 4)])


def validar_url_camera(url, atual=""):
    url = texto(url, "o endereço da câmera", maximo=400)
    if "***" in url:
        url = IA.trocar_senha_mascarada(url, atual)
    exigir(re.match(r"^(rtsp|rtsps|http|https)://", url, re.I), "O endereço deve começar com rtsp:// (ou http:// para câmeras com MJPEG).")
    return url


@rota("GET", "/api/ia/status", "admin")
def api_ia_status(ctx):
    c = cfg(ctx.con)
    hoje_ = hoje()
    ev = ctx.con.execute(
        """SELECT COUNT(*) n, SUM(status IN ('analisado','sem_itens')) analisados, SUM(status='erro') erros,
                  SUM(status='ignorado_local') ignorados, SUM(status='pendente') fila, COALESCE(SUM(custo_usd),0) custo
           FROM ia_eventos WHERE data=?""", (hoje_,)).fetchone()
    mes = ctx.con.execute("SELECT COALESCE(SUM(custo_usd),0) FROM ia_eventos WHERE substr(data,1,7)=?", (hoje_[:7],)).fetchone()[0]
    pend = ctx.con.execute("SELECT COUNT(*) FROM ia_deteccoes WHERE status='pendente' AND fonte<>'teste'").fetchone()[0]
    return {
        "config": {k: c[k] for k in c if k.startswith("ia_") and k != "ia_chave_api"},
        "chave_configurada": bool(c["ia_chave_api"]),
        "chave_final": c["ia_chave_api"][-4:] if c["ia_chave_api"] else "",
        "modelos": [{"id": k, "rotulo": v[0], "entrada": v[1], "saida": v[2]} for k, v in IA.MODELOS.items()],
        "cameras": [camera_publica(x) for x in ctx.con.execute("SELECT * FROM ia_cameras ORDER BY setor, nome")],
        "monitor": MONITOR.status() if MONITOR else {"componentes": IA.componentes_instalados()},
        "hoje": {"eventos": ev["n"], "analisados": ev["analisados"] or 0, "erros": ev["erros"] or 0,
                 "ignorados": ev["ignorados"] or 0, "fila": ev["fila"] or 0, "custo_usd": round(ev["custo"], 4)},
        "custo_mes_usd": round(mes, 4),
        "revisar": pend,
        "setores": SETORES,
    }


@rota("PUT", "/api/ia/config", "admin")
def api_ia_config(ctx):
    b = ctx.body
    novos = {}
    if "ia_ativo" in b:
        novos["ia_ativo"] = "1" if b["ia_ativo"] else "0"
    if "ia_usar_local" in b:
        novos["ia_usar_local"] = "1" if b["ia_usar_local"] else "0"
    if "ia_modelo" in b:
        exigir(b["ia_modelo"] in IA.MODELOS, "Modelo inválido.")
        novos["ia_modelo"] = b["ia_modelo"]
    faixas = {"ia_limite_dia": (0, 20000), "ia_intervalo": (3, 600), "ia_sensibilidade": (0, 100),
              "ia_retencao_dias": (1, 365), "ia_tolerancia": (0, 100)}
    for k, (a, z) in faixas.items():
        if k in b:
            novos[k] = str(inteiro(b[k], k.replace("ia_", "").replace("_", " "), a, z))
    if "ia_confianca_min" in b:
        try:
            v = float(str(b["ia_confianca_min"]).replace(",", "."))
        except ValueError:
            raise ErroApi(400, "Confiança mínima inválida.")
        exigir(0 <= v <= 1, "Confiança mínima deve ser entre 0 e 1.")
        novos["ia_confianca_min"] = str(v)
    if "ia_cotacao" in b:
        try:
            v = float(str(b["ia_cotacao"]).replace(",", "."))
        except ValueError:
            raise ErroApi(400, "Cotação inválida.")
        exigir(0 < v < 100, "Cotação inválida.")
        novos["ia_cotacao"] = f"{v:.2f}"
    chave = (b.get("ia_chave_api") or "").strip()
    if chave:
        exigir(re.fullmatch(r"sk-ant-[A-Za-z0-9_-]{20,}", chave), "Chave inválida. Ela começa com sk-ant- (copie do console da Anthropic).")
        novos["ia_chave_api"] = chave
    if b.get("remover_chave"):
        novos["ia_chave_api"] = ""
    for k, v in novos.items():
        ctx.con.execute("INSERT OR REPLACE INTO config (chave, valor) VALUES (?,?)", (k, v))
    ctx.con.commit()
    if MONITOR and ("ia_ativo" in novos or "ia_usar_local" in novos):
        threading.Thread(target=MONITOR.sincronizar, daemon=True).start()
    return {"ok": True}


@rota("POST", "/api/ia/cameras", "admin")
def api_ia_camera_criar(ctx):
    b = ctx.body
    setor = b.get("setor")
    exigir(setor in ("cozinha", "bar", "ambos"), "Escolha o setor da câmera.")
    cur = ctx.con.execute(
        "INSERT INTO ia_cameras (nome, setor, url, zona, ativa, criado_em) VALUES (?,?,?,?,?,?)",
        (texto(b.get("nome"), "o nome da câmera", maximo=40), setor, validar_url_camera(b.get("url")),
         validar_zona(b.get("zona")), 1 if b.get("ativa", True) else 0, agora()))
    ctx.con.commit()
    if MONITOR:
        threading.Thread(target=MONITOR.sincronizar, daemon=True).start()
    return {"ok": True, "id": cur.lastrowid}


@rota("PUT", "/api/ia/cameras/{id}", "admin")
def api_ia_camera_editar(ctx, id):
    c = ctx.con.execute("SELECT * FROM ia_cameras WHERE id=?", (id,)).fetchone()
    exigir(c, "Câmera não encontrada.", 404)
    b = ctx.body
    setor = b.get("setor", c["setor"])
    exigir(setor in ("cozinha", "bar", "ambos"), "Setor inválido.")
    ctx.con.execute(
        "UPDATE ia_cameras SET nome=?, setor=?, url=?, zona=?, ativa=? WHERE id=?",
        (texto(b.get("nome", c["nome"]), "o nome da câmera", maximo=40), setor,
         validar_url_camera(b.get("url", IA.mascarar_url(c["url"])), c["url"]),
         validar_zona(b["zona"]) if "zona" in b else c["zona"],
         (1 if b["ativa"] else 0) if "ativa" in b else c["ativa"], id))
    ctx.con.commit()
    if MONITOR:
        threading.Thread(target=MONITOR.sincronizar, daemon=True).start()
    return {"ok": True}


@rota("DELETE", "/api/ia/cameras/{id}", "admin")
def api_ia_camera_excluir(ctx, id):
    ctx.con.execute("UPDATE ia_cameras SET ativa=0 WHERE id=?", (id,))
    usada = ctx.con.execute("SELECT 1 FROM ia_eventos WHERE camera_id=? LIMIT 1", (id,)).fetchone()
    if not usada:
        ctx.con.execute("DELETE FROM ia_cobertura WHERE camera_id=?", (id,))
        ctx.con.execute("DELETE FROM ia_cameras WHERE id=?", (id,))
    ctx.con.commit()
    if MONITOR:
        threading.Thread(target=MONITOR.sincronizar, daemon=True).start()
    return {"ok": True, "msg": "Câmera excluída." if not usada else "A câmera tem histórico, então foi apenas desativada."}


@rota("GET", "/api/ia/cameras/{id}/quadro", "admin", trava=False)
def api_ia_quadro(ctx, id):
    c = ctx.con.execute("SELECT * FROM ia_cameras WHERE id=?", (id,)).fetchone()
    exigir(c, "Câmera não encontrada.", 404)
    ctx.con.close()
    try:
        jpg = monitor().quadro_jpeg(dict(c))
    except RuntimeError as e:
        raise ErroApi(400, str(e))
    return {"imagem": "data:image/jpeg;base64," + base64.b64encode(jpg).decode()}


@rota("POST", "/api/ia/cameras/testar", "admin", trava=False)
def api_ia_testar_url(ctx):
    atual = ""
    if ctx.body.get("id"):
        r = ctx.con.execute("SELECT url FROM ia_cameras WHERE id=?", (int(ctx.body["id"]),)).fetchone()
        atual = r["url"] if r else ""
    url = validar_url_camera(ctx.body.get("url"), atual)
    ctx.con.close()
    try:
        jpg = monitor().quadro_jpeg({"id": -1, "nome": "teste", "setor": "cozinha", "url": url, "zona": None})
    except RuntimeError as e:
        raise ErroApi(400, str(e))
    return {"imagem": "data:image/jpeg;base64," + base64.b64encode(jpg).decode()}


def _fotos(ev):
    try:
        return json.loads(ev["fotos"] or "[]")
    except Exception:
        return []


@rota("GET", "/api/ia/deteccoes", "admin")
def api_ia_deteccoes(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    sql = """SELECT d.*, c.nome camera, e.fotos, e.observacao, u.nome revisor, p.preco FROM ia_deteccoes d
             LEFT JOIN ia_cameras c ON c.id=d.camera_id LEFT JOIN ia_eventos e ON e.id=d.evento_id
             LEFT JOIN usuarios u ON u.id=d.revisado_por LEFT JOIN produtos p ON p.id=d.produto_id
             WHERE d.data BETWEEN ? AND ? AND d.fonte<>'teste'"""
    args = [ini, fim]
    st = ctx.q.get("status")
    if st in ("pendente", "auto", "confirmada", "descartada"):
        sql += " AND d.status=?"
        args.append(st)
    if ctx.q.get("setor") in ("cozinha", "bar"):
        sql += " AND d.setor=?"
        args.append(ctx.q["setor"])
    if ctx.q.get("produto", "").isdigit():
        sql += " AND d.produto_id=?"
        args.append(int(ctx.q["produto"]))
    sql += " ORDER BY d.data_hora DESC, d.id DESC LIMIT 500"
    out = []
    for r in ctx.con.execute(sql, args):
        d = dict(r)
        d["fotos"] = _fotos(r)
        out.append(d)
    return out


@rota("PUT", "/api/ia/deteccoes/{id}", "admin")
def api_ia_deteccao_revisar(ctx, id):
    d = ctx.con.execute("SELECT * FROM ia_deteccoes WHERE id=?", (id,)).fetchone()
    exigir(d, "Detecção não encontrada.", 404)
    b = ctx.body
    status = b.get("status", d["status"])
    exigir(status in ("confirmada", "descartada", "pendente"), "Situação inválida.")
    pid, nome = d["produto_id"], d["nome"]
    if "produto_id" in b:
        if b["produto_id"] in (None, ""):
            pid = None
        else:
            p = ctx.con.execute("SELECT id, nome FROM produtos WHERE id=?", (inteiro(b["produto_id"], "produto"),)).fetchone()
            exigir(p, "Produto não encontrado.")
            pid, nome = p["id"], p["nome"]
    qtd = inteiro(b.get("quantidade", d["quantidade"]), "quantidade", 1, 50)
    exigir(not (status == "confirmada" and pid is None), "Escolha o produto antes de confirmar.")
    ctx.con.execute("UPDATE ia_deteccoes SET status=?, produto_id=?, nome=?, quantidade=?, revisado_por=?, revisado_em=? WHERE id=?",
                    (status, pid, nome, qtd, ctx.usuario["id"], agora(), id))
    ctx.con.commit()
    return {"ok": True}


@rota("POST", "/api/ia/eventos/{id}/adicionar", "admin")
def api_ia_evento_adicionar(ctx, id):
    """Adiciona manualmente um item que a IA não viu no evento."""
    e = ctx.con.execute("SELECT e.*, c.setor FROM ia_eventos e LEFT JOIN ia_cameras c ON c.id=e.camera_id WHERE e.id=?", (id,)).fetchone()
    exigir(e, "Evento não encontrado.", 404)
    p = ctx.con.execute("SELECT * FROM produtos WHERE id=?", (inteiro(ctx.body.get("produto_id"), "produto"),)).fetchone()
    exigir(p, "Produto não encontrado.")
    qtd = inteiro(ctx.body.get("quantidade", 1), "quantidade", 1, 50)
    ctx.con.execute(
        """INSERT INTO ia_deteccoes (evento_id, camera_id, setor, data_hora, data, produto_id, nome, quantidade, confianca,
           descricao, status, fonte, revisado_por, revisado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (id, e["camera_id"], e["setor"] or p["setor"], e["data_hora"], e["data"], p["id"], p["nome"], qtd, 1.0,
         "Adicionado na revisão", "confirmada", e["fonte"], ctx.usuario["id"], agora()))
    ctx.con.commit()
    return {"ok": True}


@rota("GET", "/api/ia/eventos", "admin")
def api_ia_eventos(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    sql = """SELECT e.*, c.nome camera, c.setor FROM ia_eventos e LEFT JOIN ia_cameras c ON c.id=e.camera_id
             WHERE e.data BETWEEN ? AND ?"""
    args = [ini, fim]
    if ctx.q.get("status"):
        sql += " AND e.status=?"
        args.append(ctx.q["status"])
    sql += " ORDER BY e.id DESC LIMIT 300"
    evs = []
    for r in ctx.con.execute(sql, args):
        d = dict(r)
        d["fotos"] = _fotos(r)
        d.pop("resposta", None)
        d["itens"] = linhas(ctx.con.execute(
            "SELECT id, produto_id, nome, quantidade, confianca, status FROM ia_deteccoes WHERE evento_id=?", (r["id"],)))
        evs.append(d)
    return evs


@rota("GET", "/api/ia/eventos/{id}", "admin")
def api_ia_evento(ctx, id):
    r = ctx.con.execute("SELECT e.*, c.nome camera FROM ia_eventos e LEFT JOIN ia_cameras c ON c.id=e.camera_id WHERE e.id=?", (id,)).fetchone()
    exigir(r, "Evento não encontrado.", 404)
    d = dict(r)
    d["fotos"] = _fotos(r)
    d["itens"] = linhas(ctx.con.execute("SELECT * FROM ia_deteccoes WHERE evento_id=?", (id,)))
    return d


@rota("GET", "/api/ia/foto/{arquivo}", "admin")
def api_ia_foto(ctx, arquivo):
    caminho = os.path.join(monitor().fotos, arquivo)
    exigir(arquivo.endswith(".jpg") and os.path.isfile(caminho), "Foto não encontrada (pode ter sido apagada pela retenção).", 404)
    with open(caminho, "rb") as f:
        return ("imagem", "image/jpeg", f.read())


@rota("POST", "/api/ia/testar", "admin", upload="foto_ia", trava=False)
def api_ia_testar_foto(ctx):
    exigir(cfg(ctx.con, "ia_chave_api"), "Configure a chave da API da Anthropic primeiro.")
    setor = ctx.q.get("setor") if ctx.q.get("setor") in ("cozinha", "bar") else "ambos"
    with open(ctx.upload_caminho, "rb") as f:
        dados = f.read()
    ctx.upload_usado = False  # arquivo temporário é apagado
    cv2, np = IA.cv()
    if cv2:
        img = cv2.imdecode(np.frombuffer(dados, np.uint8), cv2.IMREAD_COLOR)
        exigir(img is not None, "Não foi possível ler a imagem.")
        dados = IA.para_jpeg(IA.redimensionar(img))
    else:
        exigir(dados[:2] == b"\xff\xd8", "Sem os componentes de IA instalados, envie a foto em JPG.")
    ctx.con.close()
    eid = monitor().testar_foto(dados, setor)
    return {"ok": True, "evento_id": eid}


@rota("POST", "/api/ia/gravacoes", "admin", upload="gravacao")
def api_ia_gravacao_enviar(ctx):
    exigir(IA.componentes_instalados(), "Instale o componente de câmeras (Auditoria IA › Instalar agora) para analisar gravações.")
    cam = ctx.con.execute("SELECT * FROM ia_cameras WHERE id=?", (inteiro(ctx.q.get("camera"), "câmera"),)).fetchone()
    exigir(cam, "Escolha a câmera que fez a gravação (para usar a área de saída dela).")
    ini = (ctx.q.get("inicio") or "").replace("T", " ")
    try:
        ini_dt = datetime.strptime(ini[:16], "%Y-%m-%d %H:%M")
    except ValueError:
        raise ErroApi(400, "Informe a data e hora em que a gravação começa.")
    exigir(ini_dt <= datetime.now() + timedelta(hours=1), "A data da gravação está no futuro.")
    cur = ctx.con.execute(
        "INSERT INTO ia_gravacoes (camera_id, arquivo, nome_original, inicio, status, criado_em, eventos) VALUES (?,?,?,?,?,?,0)",
        (cam["id"], ctx.upload_nome, texto(ctx.q.get("nome"), "", obrigatorio=False, maximo=120), ini_dt.strftime("%Y-%m-%d %H:%M:%S"), "na_fila", agora()))
    ctx.con.commit()
    ctx.upload_usado = True
    monitor().processar_gravacao({"id": cur.lastrowid, "caminho": ctx.upload_caminho, "inicio": ini_dt.strftime("%Y-%m-%d %H:%M:%S")}, dict(cam))
    return {"ok": True, "id": cur.lastrowid}


@rota("GET", "/api/ia/gravacoes", "admin")
def api_ia_gravacoes(ctx):
    st = MONITOR.status()["gravacoes"] if MONITOR else {}
    out = []
    for r in ctx.con.execute("SELECT g.*, c.nome camera FROM ia_gravacoes g LEFT JOIN ia_cameras c ON c.id=g.camera_id ORDER BY g.id DESC LIMIT 50"):
        d = dict(r)
        d["andamento"] = st.get(r["id"])
        out.append(d)
    return out


@rota("DELETE", "/api/ia/gravacoes/{id}", "admin")
def api_ia_gravacao_cancelar(ctx, id):
    if MONITOR and id in MONITOR.jobs:
        MONITOR.jobs[id].parar()
    ctx.con.execute("UPDATE ia_gravacoes SET status='cancelado' WHERE id=? AND status IN ('na_fila','processando')", (id,))
    ctx.con.commit()
    return {"ok": True}


@rota("GET", "/api/ia/componentes", "admin")
def api_ia_componentes(ctx):
    inst = IA.componentes_instalados()
    return {"instalados": inst, "pode_baixar": IA.pode_baixar_componentes(), **IA.ESTADO_COMP,
            "erro_import": "" if inst else IA.ULTIMO_ERRO_IMPORT}


@rota("POST", "/api/ia/componentes", "admin")
def api_ia_componentes_instalar(ctx):
    exigir(not IA.componentes_instalados(), "Os componentes já estão instalados.")
    exigir(IA.pode_baixar_componentes(), "Neste modo, instale com: pip install opencv-python-headless numpy")
    IA.instalar_componentes()
    return {"ok": True}


@rota("POST", "/api/ia/limpar", "admin", trava=False)
def api_ia_limpar(ctx):
    ctx.con.close()
    n = monitor().limpeza_periodica(forcar=True) or 0
    return {"ok": True, "apagadas": n}


def mesclar_intervalos(iv):
    iv = sorted(iv)
    out = []
    for a, b in iv:
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return out


def _dt(s):
    return datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S")


def conferencia(con, ini, fim, setor_f=None):
    c = cfg(con)
    tol_pct = int(c.get("ia_tolerancia") or 10)
    ate = fim + " 23:59:59"
    prods = {p["id"]: dict(p) for p in con.execute("SELECT id, nome, categoria, preco, setor FROM produtos")}
    linhas_p = {}

    def linha(pid, nome=None):
        if pid not in linhas_p:
            p = prods.get(pid, {})
            linhas_p[pid] = {"produto_id": pid, "nome": p.get("nome") or nome or "Não identificado", "categoria": p.get("categoria", ""),
                             "setor": p.get("setor", "") if pid else "", "preco": p.get("preco", 0), "registrado": 0,
                             "detectado": 0, "a_revisar": 0, "cancelado": 0, "descartado": 0}
        return linhas_p[pid]

    por_hora = {}
    vendas = con.execute(
        """SELECT v.id, v.data_hora, v.status, v.cancelada_em, v.origem, i.produto_id, i.nome, i.quantidade, i.preco_unit
           FROM venda_itens i JOIN vendas v ON v.id=i.venda_id WHERE v.data BETWEEN ? AND ?""", (ini, fim)).fetchall()
    cancelados = []
    for v in vendas:
        p = prods.get(v["produto_id"], {})
        st = p.get("setor", "cozinha")
        if st == "nenhum" or (setor_f and st != setor_f):
            continue
        l = linha(v["produto_id"], v["nome"])
        if v["status"] == "ok":
            l["registrado"] += v["quantidade"]
            h = v["data_hora"][:13]
            por_hora.setdefault(h, {"registrado": 0, "detectado": 0})["registrado"] += v["quantidade"]
        else:
            l["cancelado"] += v["quantidade"]
            cancelados.append(v)
    dets = con.execute(
        "SELECT * FROM ia_deteccoes WHERE data BETWEEN ? AND ? AND status<>'descartada' AND fonte<>'teste'", (ini, fim)).fetchall()
    confirmadas = []
    for d in dets:
        st = prods.get(d["produto_id"], {}).get("setor") or d["setor"]
        if st == "nenhum" or (setor_f and st != setor_f):
            continue
        l = linha(d["produto_id"], d["nome"])
        if d["status"] == "pendente":
            l["a_revisar"] += d["quantidade"]
            continue
        l["detectado"] += d["quantidade"]
        confirmadas.append(d)
        h = d["data_hora"][:13]
        por_hora.setdefault(h, {"registrado": 0, "detectado": 0})["detectado"] += d["quantidade"]
    for d in con.execute(
            """SELECT i.produto_id, i.nome, SUM(i.quantidade) q FROM erro_itens i JOIN erros_pedido e ON e.id=i.erro_id
               WHERE e.data BETWEEN ? AND ? AND e.status='confirmado' AND i.destino='descartar'
               GROUP BY i.produto_id""", (ini, fim)).fetchall():
        st = prods.get(d["produto_id"], {}).get("setor", "cozinha")
        if st == "nenhum" or (setor_f and st != setor_f):
            continue
        linha(d["produto_id"], d["nome"])["descartado"] += d["q"]
    valor_alerta = 0
    for l in linhas_p.values():
        dif = l["detectado"] - l["registrado"]
        if dif > 0:  # item feito errado e descartado pode ter sido visto pela câmera
            dif = max(0, dif - l["descartado"])
        tol = math.floor(l["registrado"] * tol_pct / 100)
        l["diferenca"] = dif
        l["valor_diferenca"] = max(0, dif) * (l["preco"] or 0)
        if l["produto_id"] is None:
            l["situacao"] = "revisar" if (l["detectado"] or l["a_revisar"]) else "ok"
        elif dif > tol:
            l["situacao"] = "alerta"
            valor_alerta += l["valor_diferenca"]
        elif dif < -tol:
            l["situacao"] = "nao_visto"
        elif l["a_revisar"]:
            l["situacao"] = "revisar"
        else:
            l["situacao"] = "ok"
    ordem = {"alerta": 0, "revisar": 1, "nao_visto": 2, "ok": 3}
    produtos_out = sorted(linhas_p.values(), key=lambda x: (ordem[x["situacao"]], -abs(x["diferenca"]), x["nome"]))

    # cancelamentos com saída vista pela câmera (verificar)
    suspeitos = []
    for v in cancelados:
        if not v["cancelada_em"]:
            continue
        a = (_dt(v["data_hora"]) - timedelta(hours=2)).strftime("%Y-%m-%d %H:%M:%S")
        b = (_dt(v["cancelada_em"]) + timedelta(minutes=15)).strftime("%Y-%m-%d %H:%M:%S")
        vistos = [d for d in confirmadas if d["produto_id"] == v["produto_id"] and a <= d["data_hora"] <= b]
        if vistos:
            suspeitos.append({"venda_id": v["id"], "produto": v["nome"], "quantidade": v["quantidade"],
                              "vendido_em": v["data_hora"], "cancelado_em": v["cancelada_em"],
                              "vistos": [{"hora": d["data_hora"], "quantidade": d["quantidade"], "evento_id": d["evento_id"]} for d in vistos[:5]]})

    # cobertura das câmeras
    cams = {r["id"]: dict(r) for r in con.execute("SELECT id, nome, setor FROM ia_cameras")}
    cob = con.execute("SELECT * FROM ia_cobertura WHERE fim >= ? AND inicio <= ?", (ini + " 00:00:00", ate)).fetchall()
    por_setor = {}
    for r in cob:
        st = r["setor"]
        if setor_f and st not in (setor_f, "ambos"):
            continue
        a, b = max(r["inicio"], ini + " 00:00:00"), min(r["fim"], ate)
        if b > a:
            por_setor.setdefault(st, []).append((a, b))
    horas_mon = {}
    lacunas = []
    for st, iv in por_setor.items():
        m = mesclar_intervalos(iv)
        horas_mon[st] = round(sum((_dt(b) - _dt(a)).total_seconds() for a, b in m) / 3600, 1)
    # lacunas: horários com vendas sem nenhuma câmera ligada
    todos = mesclar_intervalos([x for iv in por_setor.values() for x in iv])
    sem_cobertura = 0
    for v in vendas:
        if v["status"] != "ok":
            continue
        if not any(a <= v["data_hora"] <= b for a, b in todos):
            sem_cobertura += v["quantidade"]
    for i in range(1, len(todos)):
        a, b = todos[i - 1][1], todos[i][0]
        if (_dt(b) - _dt(a)).total_seconds() >= 20 * 60:
            lacunas.append({"de": a, "ate": b})
    ev = con.execute(
        """SELECT COUNT(*) n, COALESCE(SUM(custo_usd),0) custo, SUM(status='erro') erros, SUM(status='limite') limite,
                  SUM(status='sem_ia') sem_ia FROM ia_eventos WHERE data BETWEEN ? AND ? AND fonte<>'teste'""", (ini, fim)).fetchone()
    tot_reg = sum(l["registrado"] for l in linhas_p.values())
    tot_det = sum(l["detectado"] for l in linhas_p.values())
    return {
        "de": ini, "ate": fim, "setor": setor_f or "todos", "tolerancia": tol_pct,
        "resumo": {"registrado": tot_reg, "detectado": tot_det, "a_revisar": sum(l["a_revisar"] for l in linhas_p.values()),
                   "alertas": sum(1 for l in linhas_p.values() if l["situacao"] == "alerta"),
                   "valor_alerta": valor_alerta, "eventos": ev["n"], "custo_usd": round(ev["custo"], 4),
                   "erros": ev["erros"] or 0, "limite": ev["limite"] or 0, "sem_ia": ev["sem_ia"] or 0,
                   "horas_monitoradas": horas_mon, "itens_sem_cobertura": sem_cobertura},
        "produtos": produtos_out,
        "por_hora": [{"hora": h, **v} for h, v in sorted(por_hora.items())],
        "cancelamentos_suspeitos": suspeitos,
        "lacunas": lacunas[:30],
        "cotacao": float(c.get("ia_cotacao") or 5.5),
    }


@rota("GET", "/api/ia/conferencia", "admin")
def api_ia_conferencia(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    exigir(ini <= fim, "A data inicial deve ser anterior à final.")
    setor = ctx.q.get("setor") if ctx.q.get("setor") in ("cozinha", "bar") else None
    return conferencia(ctx.con, ini, fim, setor)


@rota("GET", "/api/ia/conferencia.csv", "admin")
def api_ia_conferencia_csv(ctx):
    ini = data_valida(ctx.q.get("de"), hoje())
    fim = data_valida(ctx.q.get("ate"), hoje())
    setor = ctx.q.get("setor") if ctx.q.get("setor") in ("cozinha", "bar") else None
    r = conferencia(ctx.con, ini, fim, setor)
    rot = {"alerta": "SAIU MAIS DO QUE VENDEU", "nao_visto": "Câmera viu menos", "revisar": "Revisar", "ok": "OK"}
    dados = [[x["nome"], SETORES.get(x["setor"], x["setor"]), x["registrado"], x["detectado"], x["a_revisar"], x["diferenca"],
              reais(x["valor_diferenca"]), x["cancelado"], x["descartado"], rot[x["situacao"]]] for x in r["produtos"]]
    return csv_resposta(f"conferencia_cameras_{ini}_a_{fim}.csv",
                        ["Produto", "Setor", "Registrado (vendas)", "Visto pela câmera", "A revisar", "Diferença",
                         "Valor da diferença", "Cancelados", "Descartados (pedido errado)", "Situação"], dados)


# ------------------------------------------------------------ servidor HTTP --
class Ctx:
    pass


# Caminhos liberados para quem acessa pela internet (clientes)
PUBLICOS_ESTATICOS = {"/cardapio", "/cardapio.html", "/cardapio.js", "/cardapio.css", "/cardapio.webmanifest",
                      "/logo.jpg", "/favicon.ico", "/icon-64.png", "/icon-192.png", "/icon-512.png"}


class Handler(BaseHTTPRequestHandler):
    server_version = "ReiDaTilapia"
    sys_version = ""
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass  # silencioso

    def handle_one_request(self):
        try:
            super().handle_one_request()
        except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
            self.close_connection = True

    def _enviar(self, status, corpo, tipo="application/json; charset=utf-8", extra=None, cache="no-store"):
        self.send_response(status)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(corpo)

    def _json(self, status, obj):
        self._enviar(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"))

    def _descartar_corpo(self):
        try:
            restante = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            restante = 0
        if restante > 5 * 1024 * 1024:
            self.close_connection = True
            return
        while restante > 0:
            bloco = self.rfile.read(min(65536, restante))
            if not bloco:
                break
            restante -= len(bloco)

    def do_GET(self):
        self._tratar("GET")

    def do_HEAD(self):
        self._tratar("GET")

    def do_POST(self):
        self._tratar("POST")

    def do_PUT(self):
        self._tratar("PUT")

    def do_DELETE(self):
        self._tratar("DELETE")

    # --- origem da requisição
    def _ip(self):
        return (self.headers.get("Cf-Connecting-Ip") or self.client_address[0]).strip()

    def _pela_internet(self):
        return bool(self.headers.get("Cf-Connecting-Ip") or self.headers.get("Cf-Ray"))

    def _estatico(self, caminho):
        if caminho in ("", "/"):
            caminho = "/index.html"
        if caminho == "/cardapio":
            caminho = "/cardapio.html"
        alvo = os.path.normpath(os.path.join(STATIC, caminho.lstrip("/")))
        if not alvo.startswith(STATIC + os.sep) or not os.path.isfile(alvo):
            alvo = os.path.join(STATIC, "cardapio.html" if caminho.startswith("/cardapio") else "index.html")
        tipo = mimetypes.guess_type(alvo)[0] or "application/octet-stream"
        if alvo.endswith(".webmanifest"):
            tipo = "application/manifest+json"
        if tipo.startswith("text/") or tipo.endswith("javascript") or tipo.endswith("json"):
            tipo += "; charset=utf-8"
        cache = "public, max-age=86400" if alvo.endswith((".jpg", ".png", ".ico")) else "no-cache"
        with open(alvo, "rb") as f:
            self._enviar(200, f.read(), tipo, cache=cache)

    def _midia(self, nome):
        nome = os.path.basename(unquote(nome))
        alvo = os.path.join(MIDIAS, nome)
        if not re.fullmatch(r"[A-Za-z0-9_-]+\.(jpg|png|webp|gif|mp4|webm|mov)", nome) or not os.path.isfile(alvo):
            return self._enviar(404, b"Nao encontrado", "text/plain")
        tipo = mimetypes.guess_type(alvo)[0] or "application/octet-stream"
        if nome.endswith(".mov"):
            tipo = "video/mp4"  # a maioria dos celulares toca .mov (H.264) como mp4
        tamanho = os.path.getsize(alvo)
        inicio, fim, status = 0, tamanho - 1, 200
        faixa = self.headers.get("Range")
        m = re.fullmatch(r"bytes=(\d*)-(\d*)", faixa or "")
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                inicio = int(m.group(1))
                if m.group(2):
                    fim = min(int(m.group(2)), tamanho - 1)
            else:
                inicio = max(0, tamanho - int(m.group(2)))
            if inicio > fim or inicio >= tamanho:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{tamanho}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            status = 206
        comprimento = fim - inicio + 1
        self.send_response(status)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(comprimento))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "public, max-age=604800, immutable")
        if status == 206:
            self.send_header("Content-Range", f"bytes {inicio}-{fim}/{tamanho}")
        self.end_headers()
        if self.command == "HEAD":
            return
        with open(alvo, "rb") as f:
            f.seek(inicio)
            restante = comprimento
            while restante > 0:
                bloco = f.read(min(256 * 1024, restante))
                if not bloco:
                    break
                self.wfile.write(bloco)
                restante -= len(bloco)

    def _equipe_remota_liberada(self):
        try:
            con = conectar()
            try:
                return cfg(con, "acesso_remoto_equipe") == "1"
            finally:
                con.close()
        except Exception:
            return False

    def _tratar(self, metodo):
        url = urlparse(self.path)
        caminho = url.path
        remoto = self._pela_internet()
        if remoto and not caminho.startswith("/api/publico/") and not caminho.startswith("/midia/") \
                and caminho not in PUBLICOS_ESTATICOS and not self._equipe_remota_liberada():
            self._descartar_corpo()
            if caminho.startswith("/api/"):
                return self._json(403, {"erro": "O acesso da equipe pela internet está desativado."})
            destino = "/cardapio" + (("?" + url.query) if url.query else "")
            return self._enviar(302, b"", "text/plain", {"Location": destino})
        if caminho.startswith("/midia/") and metodo == "GET":
            return self._midia(caminho[len("/midia/"):])
        if not caminho.startswith("/api/"):
            self._descartar_corpo()
            if metodo != "GET":
                return self._json(404, {"erro": "Não encontrado."})
            return self._estatico(caminho)
        partes = caminho.strip("/").split("/")
        for m, pr, perfil, fn, upload, trava in ROTAS:
            if m != metodo:
                continue
            params = casar(pr, partes)
            if params is None:
                continue
            return self._executar(fn, perfil, params, url, upload, remoto, trava)
        self._descartar_corpo()
        self._json(404, {"erro": "Rota não encontrada."})

    def _autenticar(self, con, token):
        if not token:
            return None
        return con.execute(
            """SELECT u.* FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id
               WHERE s.token=? AND s.expira_em>? AND u.ativo=1""",
            (token, agora()),
        ).fetchone()

    def _receber_upload(self, ctx):
        """Grava o arquivo enviado em disco antes de entrar na trava do banco."""
        try:
            tamanho = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            tamanho = 0
        if tamanho <= 0:
            raise ErroApi(400, "Nenhum arquivo recebido.")
        # confere o login antes de aceitar o arquivo
        con = conectar()
        try:
            u = self._autenticar(con, ctx.token)
        finally:
            con.close()
        if not u or u["perfil"] != "admin":
            self.close_connection = True
            raise ErroApi(403, "Acesso permitido somente ao administrador.")
        tipo_up = ctx.upload_tipo_rota
        pasta = MIDIAS
        try:
            if tipo_up == "midia":
                tipo, ext = checar_upload(self.headers.get("Content-Type"), tamanho)
            elif tipo_up == "foto_ia":
                exigir(tamanho <= UPLOAD_LIMITES["foto_ia"], "Foto muito grande (máx. 10 MB).", 413)
                tipo, ext = "foto", ".img"
                pasta = MONITOR.gravacoes if MONITOR else DADOS
            else:
                exigir(tamanho <= UPLOAD_LIMITES["gravacao"], "Gravação muito grande (máx. 4 GB). Exporte um trecho menor.", 413)
                nome_orig = (ctx.q.get("nome") or "").lower()
                ext = os.path.splitext(nome_orig)[1]
                exigir(ext in EXT_GRAVACAO, "Formato de vídeo não aceito. Exporte do DVR em MP4 ou AVI.", 415)
                exigir(MONITOR is not None, "Módulo de câmeras não iniciado.", 503)
                tipo, pasta = "gravacao", MONITOR.gravacoes
                livre = shutil.disk_usage(pasta).free
                exigir(livre > tamanho + 500 * 1024 * 1024, "Pouco espaço no disco para receber esta gravação.", 507)
        except ErroApi:
            self.close_connection = True
            raise
        nome = f"{datetime.now().strftime('%Y%m%d')}_{secrets.token_hex(8)}{ext}"
        destino = os.path.join(pasta, nome)
        restante = tamanho
        try:
            with open(destino, "wb") as f:
                while restante > 0:
                    bloco = self.rfile.read(min(256 * 1024, restante))
                    if not bloco:
                        raise ErroApi(400, "O envio do arquivo foi interrompido.")
                    f.write(bloco)
                    restante -= len(bloco)
            with open(destino, "rb") as f:
                cab = f.read(16)
            valido = (
                tipo == "gravacao"
                or (tipo == "foto" and (cab.startswith(b"\xff\xd8") or cab.startswith(b"\x89PNG") or cab[:4] == b"RIFF" or cab[:3] == b"GIF"))
                or (tipo == "video" and (cab[4:8] in (b"ftyp", b"moov", b"wide", b"mdat") or cab.startswith(b"\x1a\x45\xdf\xa3")))
            )
            if not valido:
                raise ErroApi(415, "O arquivo não parece ser uma foto ou vídeo válido.")
        except Exception:
            self.close_connection = True
            _apagar(destino)
            raise
        ctx.upload_tipo, ctx.upload_nome, ctx.upload_usado = tipo, nome, False
        ctx.upload_caminho = destino

    def _executar(self, fn, perfil, params, url, upload, remoto, trava=True):
        ctx = Ctx()
        ctx.upload_tipo_rota = upload
        ctx.q = {k: v[0] for k, v in parse_qs(url.query).items()}
        ctx.body = {}
        ctx.ip = self._ip()
        ctx.remoto = remoto
        ctx.token = self.headers.get("X-Token") or ctx.q.get("token")
        if upload:
            try:
                self._receber_upload(ctx)
            except ErroApi as e:
                return self._json(e.status, {"erro": e.msg})
        else:
            try:
                tamanho = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                tamanho = 0
            if tamanho:
                if tamanho > 1_000_000:
                    self.close_connection = True
                    return self._json(413, {"erro": "Requisição grande demais."})
                try:
                    ctx.body = json.loads(self.rfile.read(tamanho).decode("utf-8") or "{}")
                except Exception:
                    return self._json(400, {"erro": "Dados inválidos."})
                if not isinstance(ctx.body, dict):
                    ctx.body = {}
        res = None
        with (LOCK if trava else threading.Lock()):
            ctx.con = conectar()
            try:
                ctx.usuario = self._autenticar(ctx.con, ctx.token)
                ctx.admin = bool(ctx.usuario and ctx.usuario["perfil"] == "admin")
                ctx.caixa = bool(ctx.usuario and perfil_de(ctx.usuario) == "caixa")
                ctx.cobra = bool(ctx.usuario and perfil_de(ctx.usuario) != "pedidos")  # vê contas e recebe
                if perfil and not ctx.usuario:
                    raise ErroApi(401, "Sua sessão expirou. Entre novamente.")
                if perfil == "admin" and not ctx.admin:
                    raise ErroApi(403, "Acesso permitido somente ao administrador.")
                if perfil == "pedidos" and ctx.caixa:
                    raise ErroApi(403, "Seu acesso é só para cobrança: não lança nem altera pedidos.")
                if perfil == "cobranca" and not ctx.cobra:
                    raise ErroApi(403, "Seu acesso é só para pedidos: não recebe pagamento nem fecha mesa.")
                if (perfil and ctx.usuario["trocar_senha"]
                        and fn not in (api_minha_senha, api_eu, api_logout)):
                    raise ErroApi(428, "Troque sua senha antes de continuar.")
                res = fn(ctx, **params)
            except ErroApi as e:
                _rollback(ctx.con)
                res = None
                erro = (e.status, {"erro": e.msg})
            except Exception as e:
                _rollback(ctx.con)
                res = None
                print("ERRO:", repr(e))
                erro = (500, {"erro": "Erro interno no servidor. Tente novamente."})
            else:
                erro = None
                if self.command != "GET" and fn.__name__ not in SEM_REVISAO:
                    REVISAO[1] += 1
            finally:
                try:
                    ctx.con.close()
                except Exception:
                    pass
                if upload and not getattr(ctx, "upload_usado", False):
                    _apagar(getattr(ctx, "upload_caminho", ""))
        if erro:
            return self._json(*erro)
        if isinstance(res, dict) and callable(res.get("impressao")):  # imprime já fora da trava do banco
            res["impressao"] = res["impressao"]()
        if isinstance(res, tuple) and res and res[0] == "imagem":
            return self._enviar(200, res[2], res[1], cache="private, max-age=3600")
        if isinstance(res, tuple) and res and res[0] == "arquivo":
            _, nome, tipo, conteudo = res
            return self._enviar(200, conteudo, tipo, {"Content-Disposition": f'attachment; filename="{nome}"'})
        self._json(200, res)


def _rollback(con):
    try:
        con.rollback()
    except Exception:
        pass


def _apagar(caminho):
    try:
        if caminho and os.path.isfile(caminho):
            os.remove(caminho)
    except OSError:
        pass


def ip_local():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


APP = {"mostrar": None, "desktop": False, "encerrar": None}


# ------------------------------------------- atualização dentro do programa ---
# Endereço fixo no programa: o arquivo de versão só pode indicar um instalador desta mesma pasta.
ATUALIZACAO_BASE = "https://raw.githubusercontent.com/samanycutrim1/Rei-da-Til-pia/main/download/"
ATUALIZACAO_MAX = 200 * 1024 * 1024


def numero_versao(v):
    return tuple(int(x) for x in v.split("."))


def ler_manifesto(bruto):
    """Confere o atualizacao.json. Qualquer coisa fora do esperado é recusada."""
    d = json.loads(bruto.decode("utf-8-sig"))
    versao, arquivo, sha, tamanho = (d.get(k) for k in ("versao", "arquivo", "sha256", "tamanho"))
    if not (isinstance(versao, str) and re.fullmatch(r"\d{1,3}(\.\d{1,3}){1,2}", versao)
            and arquivo == f"ReiDaTilapia_Instalador_v{versao}.exe"
            and isinstance(sha, str) and re.fullmatch(r"[0-9a-f]{64}", sha)
            and type(tamanho) is int and 0 < tamanho <= ATUALIZACAO_MAX):
        raise ValueError("arquivo de versão inválido")
    return {"versao": versao, "arquivo": arquivo, "sha256": sha, "tamanho": tamanho,
            "notas": str(d.get("notas") or "")[:600]}


def abrir_instalador(caminho):
    """O Windows pede a permissão de administrador; se for negada, levanta OSError."""
    os.startfile(caminho, arguments="/ATUALIZAR")  # noqa: só existe no Windows


class Atualizador:
    def __init__(self):
        self.lock = threading.Lock()
        self.estado, self.progresso, self.erro = "parado", 0, ""  # parado | baixando | instalando | erro
        self.info, self.falha_consulta, self.consultado = None, "", 0.0

    def consultar(self, forcar=False):
        validade = 600 if self.falha_consulta else 3600
        if not forcar and self.consultado and time.time() - self.consultado < validade:
            return self.info
        try:
            pedido = urllib.request.Request(f"{ATUALIZACAO_BASE}atualizacao.json?t={int(time.time())}",
                                            headers={"User-Agent": "ReiDaTilapia", "Cache-Control": "no-cache"})
            with urllib.request.urlopen(pedido, timeout=10) as r:
                self.info = ler_manifesto(r.read(20_000))
            self.falha_consulta = ""
        except Exception as e:
            print("Atualização:", repr(e))
            self.falha_consulta = "Não foi possível procurar atualizações. Confira a internet."
        self.consultado = time.time()
        return self.info

    def nova(self):
        i = self.info
        return i if i and numero_versao(i["versao"]) > numero_versao(VERSAO) else None

    def iniciar(self):
        with self.lock:
            exigir(self.estado not in ("baixando", "instalando"), "A atualização já está em andamento.")
            self.consultar(forcar=True)
            exigir(not self.falha_consulta, self.falha_consulta)
            info = self.nova()
            exigir(info, "O sistema já está na versão mais recente.")
            self.estado, self.progresso, self.erro = "baixando", 0, ""
        threading.Thread(target=self._rodar, args=(info,), daemon=True).start()

    def _baixar(self, info):
        pasta = os.path.join(DADOS, "atualizacoes")
        os.makedirs(pasta, exist_ok=True)
        for velho in os.listdir(pasta):
            _apagar(os.path.join(pasta, velho))
        destino = os.path.join(pasta, info["arquivo"])
        parcial, soma, recebido = destino + ".part", hashlib.sha256(), 0
        pedido = urllib.request.Request(ATUALIZACAO_BASE + info["arquivo"], headers={"User-Agent": "ReiDaTilapia"})
        with urllib.request.urlopen(pedido, timeout=60) as r, open(parcial, "wb") as f:
            while True:
                bloco = r.read(256 * 1024)
                if not bloco:
                    break
                recebido += len(bloco)
                if recebido > info["tamanho"]:
                    break
                soma.update(bloco)
                f.write(bloco)
                self.progresso = recebido * 100 // info["tamanho"]
        if recebido != info["tamanho"] or soma.hexdigest() != info["sha256"]:
            _apagar(parcial)
            raise ErroApi(400, "O arquivo baixado veio incompleto ou diferente do publicado. Tente novamente.")
        os.replace(parcial, destino)
        return destino

    def _rodar(self, info):
        try:
            caminho = self._baixar(info)
            with LOCK:
                backup_automatico(atualizar=True)  # cópia dos dados antes de trocar o programa
            self.estado = "instalando"
            try:
                abrir_instalador(caminho)
            except OSError as e:
                print("Atualização:", repr(e))
                raise ErroApi(400, "O Windows não autorizou a instalação. Toque em Atualizar de novo e responda SIM.")
            time.sleep(1)
            APP["encerrar"]()  # o instalador espera o programa fechar e abre a versão nova
        except ErroApi as e:
            self.estado, self.erro = "erro", e.msg
        except Exception as e:
            print("Atualização:", repr(e))
            self.estado, self.erro = "erro", "Não foi possível baixar a atualização. Confira a internet e tente novamente."


ATUALIZADOR = Atualizador()


def pode_atualizar(ctx):
    """Só na tela do computador do caixa: é lá que o Windows pede a autorização."""
    return bool(APP["desktop"] and APP["encerrar"] and ctx.ip in ("127.0.0.1", "::1") and not ctx.remoto)


@rota("GET", "/api/atualizacao", "admin", trava=False)
def api_atualizacao(ctx):
    ATUALIZADOR.consultar(forcar=ctx.q.get("forcar") == "1")
    nova = ATUALIZADOR.nova()
    return {"atual": VERSAO, "nova": nova["versao"] if nova else "", "notas": nova["notas"] if nova else "",
            "pode_instalar": pode_atualizar(ctx), "estado": ATUALIZADOR.estado, "progresso": ATUALIZADOR.progresso,
            "erro": ATUALIZADOR.erro or ATUALIZADOR.falha_consulta}


@rota("POST", "/api/atualizacao/instalar", "admin", trava=False)
def api_atualizacao_instalar(ctx):
    exigir(pode_atualizar(ctx), "Faça a atualização na tela do computador do caixa, no programa instalado.", 403)
    ATUALIZADOR.iniciar()
    return {"ok": True}


@rota("POST", "/api/app/mostrar")
def api_app_mostrar(ctx):
    """Usado pelo programa: um segundo clique no atalho só traz a janela para frente."""
    exigir(ctx.ip in ("127.0.0.1", "::1") and not ctx.remoto, "Não permitido.", 403)
    if APP["mostrar"]:
        threading.Thread(target=APP["mostrar"], daemon=True).start()
    return {"ok": True}


def iniciar_servidor():
    """Prepara banco e serviços e inicia o servidor HTTP em segundo plano.
    Retorna (servidor, info). Lança OSError se a porta estiver ocupada."""
    global MONITOR
    iniciar_banco()
    backup_automatico()
    srv = ThreadingHTTPServer(("0.0.0.0", PORTA), Handler)
    srv.daemon_threads = True
    MONITOR = IA.Monitor(conectar, LOCK, DADOS, cfg)
    con = conectar()
    c = cfg(con)
    con.close()
    if c["ia_ativo"] == "1" and IA.componentes_instalados():
        threading.Thread(target=MONITOR.sincronizar, daemon=True).start()
    if c["tunel_modo"] in ("temporario", "fixo"):
        TUNEL.configurar(c["tunel_modo"], c["tunel_token"], c["url_publica"])
    threading.Thread(target=srv.serve_forever, kwargs={"poll_interval": 0.5}, daemon=True).start()
    ESPELHO.iniciar()
    PARAR_BACKUP.clear()
    threading.Thread(target=_backup_periodico, daemon=True).start()
    ip = ip_local()
    return srv, {"ip": ip, "porta": PORTA, "dados": DADOS, "local": f"http://localhost:{PORTA}",
                 "rede": f"http://{ip}:{PORTA}", "versao": VERSAO, "ia_ligada": c["ia_ativo"] == "1",
                 "ia_componentes": IA.componentes_instalados(), "tunel": c["tunel_modo"]}


PARAR_BACKUP = threading.Event()


def _backup_periodico():
    while not PARAR_BACKUP.wait(30 * 60):
        with LOCK:
            backup_automatico(atualizar=True)


def encerrar_servidor(srv):
    PARAR_BACKUP.set()
    try:
        srv.shutdown()
        srv.server_close()
    except Exception:
        pass
    with LOCK:
        backup_automatico(atualizar=True)
    TUNEL.parar()
    ESPELHO.parar()
    if MONITOR:
        MONITOR.parar_tudo()


def main():
    """Modo console (python servidor.py)."""
    try:
        srv, info = iniciar_servidor()
    except OSError:
        print(f"\n  ERRO: a porta {PORTA} já está em uso. O sistema já pode estar aberto em outra janela.")
        input("  Pressione ENTER para sair...")
        sys.exit(1)
    print("=" * 66)
    print(f"   REI DA TILÁPIA - Sistema de Gestão v{VERSAO}  (NÃO FECHE ESTA JANELA)")
    print("=" * 66)
    print(f"   Neste computador:        {info['local']}")
    print(f"   Equipe (mesmo Wi-Fi):    {info['rede']}")
    print(f"   Endereço para o app:     {info['ip']}:{PORTA}")
    print(f"   Cardápio (mesmo Wi-Fi):  {info['rede']}/cardapio")
    print("-" * 66)
    print(f"   Dados salvos em: {DADOS}")
    print("   Para encerrar o sistema, feche esta janela.")
    print("=" * 66)
    if info["ia_ligada"] and not info["ia_componentes"]:
        print("   Auditoria por câmeras: instale os componentes (pip install opencv-python-headless numpy).")
    if "--sem-navegador" not in sys.argv:
        threading.Timer(1.2, lambda: webbrowser.open(info["local"])).start()
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        pass
    finally:
        encerrar_servidor(srv)


if __name__ == "__main__":
    main()
