# -*- coding: utf-8 -*-
"""
Impressora de comandas (térmica 80 mm, ex.: Bematech MP-4200 TH) pela fila de impressão do Windows.

Dois modos:
  "direto"  envia texto puro para a impressora (sem acentos). Funciona tanto no modo ESC/Bema
            quanto no ESC/POS, corta o papel no fim e não sobra papel em branco.
  "driver"  desenha o texto pelo driver do Windows (com acentos e negrito).
"""
import os
import re
import textwrap
import unicodedata

DISPONIVEL = os.name == "nt"
PADRAO_BEMATECH = re.compile(r"4200|bematech|\bmp[- ]?(4\d{3}|2800|100s)", re.I)


class ErroImpressao(Exception):
    pass


# ------------------------------------------------------------------ layout --
def _dinheiro(c):
    return f"{c / 100:,.2f}".replace(",", "#").replace(".", ",").replace("#", ".")


class Folha:
    """Lista de linhas (texto, estilo). Estilos: '', 'negrito', 'grande'."""

    def __init__(self, colunas):
        self.colunas = colunas
        self.linhas = []

    def texto(self, t, estilo="", recuo=0):
        largura = self.colunas // 2 if estilo == "grande" else self.colunas
        t = " ".join(str(t).split())
        for p in textwrap.wrap(t, largura - recuo) or [""]:
            self.linhas.append((" " * recuo + p, estilo))

    def centro(self, t, estilo=""):
        largura = self.colunas // 2 if estilo == "grande" else self.colunas
        for p in textwrap.wrap(" ".join(str(t).split()), largura) or [""]:
            self.linhas.append((p.center(largura).rstrip(), estilo))

    def par(self, esquerda, direita, estilo="", recuo=0):
        """Texto à esquerda (quebra em várias linhas se precisar) e valor à direita."""
        largura = self.colunas
        partes = textwrap.wrap(" ".join(str(esquerda).split()), max(8, largura - len(direita) - 1 - recuo)) or [""]
        self.linhas.append(((" " * recuo + partes[0]).ljust(largura - len(direita)) + direita, estilo))
        for p in partes[1:]:
            self.linhas.append((" " * (recuo or 4) + p, estilo))

    def traco(self):
        self.linhas.append(("-" * self.colunas, ""))


def _cabecalho(f, loja):
    nome, _, sub = loja.partition(" - ")
    f.centro(nome.upper(), "negrito")
    if sub:
        f.centro(sub)
    f.traco()


NOMES_SETOR = {"cozinha": "COZINHA", "bar": "BAR"}


def _agrupar_setor(d):
    """Comanda com itens da cozinha e do bar: imprime em blocos. Retorna (itens, {posição: título})."""
    itens = list(d["itens"])
    if d.get("setor") or d.get("titulo") == "CONTA" or len({i.get("setor") for i in itens} & set(NOMES_SETOR)) < 2:
        return itens, {}
    itens.sort(key=lambda i: list(NOMES_SETOR).index(i["setor"]))
    titulos = {}
    for n, i in enumerate(itens):
        if not n or itens[n - 1]["setor"] != i["setor"]:
            titulos[n] = NOMES_SETOR[i["setor"]]
    return itens, titulos


def montar_comanda(d, colunas=48):
    """d: loja, setor ("Cozinha"/"Bar"; vazio quando os itens são dos dois), titulo, destaque, numero, data_hora, atendente, cliente, telefone, endereco, referencia,
    itens [{nome, quantidade, preco_unit, brinde, observacao}], taxa, desconto, total, pagamento, troco_para,
    observacao, aviso, sem_valores (reimpressão pelo funcionário)."""
    f = Folha(colunas)
    _cabecalho(f, d.get("loja") or "Rei da Tilápia - Bar e Gastronomia")
    if d.get("setor"):
        f.centro(d["setor"].upper(), "grande")
        f.traco()
    itens, titulos = _agrupar_setor(d)
    if d.get("titulo"):
        f.centro(d["titulo"], "negrito")
    if d.get("destaque"):
        f.centro(d["destaque"].upper(), "grande")
    if d.get("aviso"):
        f.centro(f"*** {d['aviso']} ***", "negrito")
    if d.get("numero"):
        f.par(d["numero"], d.get("data_hora", ""))
    else:
        f.centro(d.get("data_hora", ""))
    for rotulo, chave in (("Atendente", "atendente"), ("Cliente", "cliente"), ("Telefone", "telefone"),
                          ("Endereço", "endereco"), ("Referência", "referencia")):
        if d.get(chave):
            f.texto(f"{rotulo}: {d[chave]}")
    f.traco()
    if d.get("sem_valores"):
        f.texto("QTD ITEM", "negrito")
        for n, i in enumerate(itens):
            if n in titulos:
                f.centro(f"-- {titulos[n]} --", "negrito")
            f.texto(f"{i['quantidade']}x {i['nome']}", "negrito")
            if i.get("observacao"):
                f.texto(f"* {i['observacao']}", "negrito", recuo=4)
        f.traco()
        if d.get("observacao"):
            f.texto(f"OBS: {d['observacao']}", "negrito")
        f.centro("VIA DE PEDIDO")
        return f.linhas
    f.par("QTD ITEM", "VALOR", "negrito")
    subtotal = 0
    for n, i in enumerate(itens):
        if n in titulos:
            f.centro(f"-- {titulos[n]} --", "negrito")
        valor = 0 if i.get("brinde") else i["quantidade"] * i["preco_unit"]
        subtotal += valor
        f.par(f"{i['quantidade']}x {i['nome']}", "BRINDE" if i.get("brinde") else _dinheiro(valor), "negrito")
        if i["quantidade"] > 1 and not i.get("brinde"):
            f.texto(f"({i['quantidade']} x {_dinheiro(i['preco_unit'])})", recuo=4)
        if i.get("observacao"):
            f.texto(f"* {i['observacao']}", "negrito", recuo=4)
    f.traco()
    if d.get("taxa") or d.get("desconto"):
        f.par("Subtotal", _dinheiro(subtotal))
    if d.get("taxa"):
        f.par("Taxa de entrega", _dinheiro(d["taxa"]))
    if d.get("desconto"):
        f.par("Desconto", "-" + _dinheiro(d["desconto"]))
    f.par("TOTAL", "R$ " + _dinheiro(d["total"]), "negrito")
    if d.get("pago"):  # conta aberta com pagamento antecipado
        resto = d["total"] - d["pago"]
        f.par("Pago antecipado", "-" + _dinheiro(d["pago"]))
        if resto:
            f.par("FALTA PAGAR" if resto > 0 else "DEVOLVER", "R$ " + _dinheiro(abs(resto)), "negrito")
        else:
            f.centro("*** PAGO ANTECIPADO ***", "negrito")
    if d.get("pagamento"):
        f.texto(f"Pagamento: {d['pagamento']}")
    if d.get("troco_para"):
        f.texto(f"Troco para R$ {_dinheiro(d['troco_para'])} (devolver R$ {_dinheiro(d['troco_para'] - d['total'])})", "negrito")
    if d.get("observacao"):
        f.texto(f"OBS: {d['observacao']}", "negrito")
    if d.get("brinde_motivo"):
        f.texto(f"Brinde: {d['brinde_motivo']}")
    f.traco()
    f.centro("Foi um prazer receber você!")
    f.centro("Volte sempre e conte com a gente.")
    f.centro("NÃO É DOCUMENTO FISCAL")
    return f.linhas


def montar_troca(d, colunas=48):
    """d: loja, de, para, cliente, quem, data_hora, itens [{quantidade, nome, setor}] ainda não entregues."""
    f = Folha(colunas)
    _cabecalho(f, d["loja"])
    f.centro("TROCA DE MESA", "negrito")
    f.centro(f"{d['de']} -> {d['para']}".upper(), "grande")
    if d.get("cliente"):
        f.texto(f"Cliente: {d['cliente']}")
    f.par(d["quem"], d["data_hora"])
    f.traco()
    f.texto("Ainda falta entregar:", "negrito")
    for i in d["itens"]:
        setor = f" ({i['setor']})" if i.get("setor") else ""
        f.texto(f"{i['quantidade']}x {i['nome']}{setor}", "negrito", recuo=2)
    f.traco()
    return f.linhas


def montar_aviso_erro(e, loja, colunas=48):
    f = Folha(colunas)
    _cabecalho(f, loja)
    f.centro("PEDIDO INCLUÍDO ERRADO", "negrito")
    if e.get("mesa"):
        f.centro(e["mesa"].upper(), "grande")
    f.par(f"Venda nº {e['venda_id']}", e["data_hora"])
    f.texto(f"Informado por: {e['usuario']}")
    f.texto(f"Motivo: {e['motivo']}")
    f.texto(f"Situação: {e['status_rotulo']}")
    f.traco()
    for destino, titulo in (("descartar", "DESCARTAR:"), ("estoque", "VOLTA AO ESTOQUE:")):
        itens = [i for i in e["itens"] if i["destino"] == destino]
        if itens:
            f.texto(titulo, "negrito")
            for i in itens:
                f.texto(f"{i['quantidade']}x {i['nome']}", "negrito", recuo=2)
            f.traco()
    return f.linhas


def montar_teste(loja, nome, colunas=48):
    f = Folha(colunas)
    _cabecalho(f, loja)
    f.centro("TESTE DE IMPRESSÃO", "negrito")
    f.centro("MESA 1", "grande")
    f.texto(f"Impressora: {nome}")
    f.texto("Acentos: ação, pão, café, tilápia")
    f.par("1x Porção de Tilápia Frita", "59,90")
    f.par("TOTAL", "R$ 59,90", "negrito")
    f.traco()
    f.texto(("1234567890" * 6)[:colunas])
    f.texto("A linha de números acima deve caber inteira, sem quebrar.")
    return f.linhas


def bytes_diretos(linhas, colunas=48, vias=1):
    """Texto puro + avanço + corte parcial. Só usa comandos aceitos em ESC/Bema e ESC/POS."""
    saida = []
    for texto, estilo in linhas:
        if estilo == "grande":  # sem comando de letra grande: destaca com asteriscos
            texto = f"*** {texto.strip()} ***".center(colunas).rstrip()
        s = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore")
        saida.append(s)
    corpo = b"\x1b@" + b"\r\n".join(saida) + b"\r\n" * 6 + b"\x1bm"
    return corpo * vias


# ----------------------------------------------------------------- Windows --
def listar():
    if not DISPONIVEL:
        return []
    import ctypes
    from ctypes import wintypes as W

    class INFO4(ctypes.Structure):
        _fields_ = [("nome", W.LPWSTR), ("servidor", W.LPWSTR), ("atributos", W.DWORD)]

    ws = ctypes.WinDLL("winspool.drv", use_last_error=True)
    enum = ws.EnumPrintersW
    enum.argtypes = [W.DWORD, W.LPWSTR, W.DWORD, ctypes.c_void_p, W.DWORD, ctypes.POINTER(W.DWORD), ctypes.POINTER(W.DWORD)]
    enum.restype = W.BOOL
    preciso, qtd = W.DWORD(), W.DWORD()
    enum(2 | 4, None, 4, None, 0, ctypes.byref(preciso), ctypes.byref(qtd))
    if not preciso.value:
        return []
    buf = ctypes.create_string_buffer(preciso.value)
    if not enum(2 | 4, None, 4, buf, preciso.value, ctypes.byref(preciso), ctypes.byref(qtd)):
        return []
    itens = ctypes.cast(buf, ctypes.POINTER(INFO4))
    return sorted(itens[i].nome for i in range(qtd.value))


def definir_padrao(nome):
    """Deixa a impressora como padrão do Windows (usada pelo navegador ao imprimir)."""
    if not DISPONIVEL or not nome:
        return False
    import ctypes
    return bool(ctypes.WinDLL("winspool.drv").SetDefaultPrinterW(ctypes.c_wchar_p(nome)))


def detectar(nomes):
    return next((n for n in nomes if PADRAO_BEMATECH.search(n)), "")


def _falha(etapa):
    import ctypes
    cod = ctypes.get_last_error()
    detalhe = ctypes.FormatError(cod).strip() if cod else ""
    return ErroImpressao(f"Não foi possível imprimir ({etapa}). {detalhe} Confira se a impressora está ligada, "
                         "com papel e instalada no Windows.")


def versao_driver(nome):
    """3 = driver comum (aceita texto direto); 4 = driver novo do Windows, que descarta texto direto."""
    import ctypes
    from ctypes import wintypes as W

    ws = ctypes.WinDLL("winspool.drv", use_last_error=True)
    ws.OpenPrinterW.argtypes = [W.LPWSTR, ctypes.POINTER(W.HANDLE), ctypes.c_void_p]
    ws.GetPrinterDriverW.argtypes = [W.HANDLE, W.LPWSTR, W.DWORD, ctypes.c_void_p, W.DWORD, ctypes.POINTER(W.DWORD)]
    ws.ClosePrinter.argtypes = [W.HANDLE]
    h = W.HANDLE()
    if not ws.OpenPrinterW(nome, ctypes.byref(h), None):
        raise _falha("abrir a impressora")
    try:
        preciso = W.DWORD()
        ws.GetPrinterDriverW(h, None, 2, None, 0, ctypes.byref(preciso))
        if not preciso.value:
            return 3
        buf = ctypes.create_string_buffer(preciso.value)
        if not ws.GetPrinterDriverW(h, None, 2, buf, preciso.value, ctypes.byref(preciso)):
            return 3
        return W.DWORD.from_buffer(buf).value  # primeiro campo de DRIVER_INFO_2: versão
    finally:
        ws.ClosePrinter(h)


def _imprimir_direto(nome, dados, saida=None):
    import ctypes
    from ctypes import wintypes as W

    class DOC1(ctypes.Structure):
        _fields_ = [("nome", W.LPWSTR), ("arquivo", W.LPWSTR), ("tipo", W.LPWSTR)]

    ws = ctypes.WinDLL("winspool.drv", use_last_error=True)
    ws.OpenPrinterW.argtypes = [W.LPWSTR, ctypes.POINTER(W.HANDLE), ctypes.c_void_p]
    ws.StartDocPrinterW.argtypes = [W.HANDLE, W.DWORD, ctypes.POINTER(DOC1)]
    ws.StartDocPrinterW.restype = W.DWORD
    for fn in (ws.StartPagePrinter, ws.EndPagePrinter, ws.EndDocPrinter, ws.ClosePrinter):
        fn.argtypes = [W.HANDLE]
    ws.WritePrinter.argtypes = [W.HANDLE, ctypes.c_char_p, W.DWORD, ctypes.POINTER(W.DWORD)]
    h = W.HANDLE()
    if not ws.OpenPrinterW(nome, ctypes.byref(h), None):
        raise _falha("abrir a impressora")
    try:
        doc = DOC1("Comanda Rei da Tilapia", saida, "RAW")
        if not ws.StartDocPrinterW(h, 1, ctypes.byref(doc)):
            raise _falha("iniciar o documento; tente o modo 'Pelo driver do Windows'")
        try:
            ws.StartPagePrinter(h)
            escrito = W.DWORD()
            if not ws.WritePrinter(h, dados, len(dados), ctypes.byref(escrito)) or escrito.value != len(dados):
                raise _falha("enviar o texto")
            ws.EndPagePrinter(h)
        finally:
            ws.EndDocPrinter(h)
    finally:
        ws.ClosePrinter(h)


def _imprimir_driver(nome, linhas, colunas, vias, saida=None):
    import ctypes
    from ctypes import wintypes as W

    class DOCINFO(ctypes.Structure):
        _fields_ = [("tam", ctypes.c_int), ("nome", W.LPCWSTR), ("arquivo", W.LPCWSTR), ("tipo", W.LPCWSTR), ("flags", W.DWORD)]

    g = ctypes.WinDLL("gdi32", use_last_error=True)
    g.CreateDCW.restype = W.HDC
    g.CreateDCW.argtypes = [W.LPCWSTR, W.LPCWSTR, W.LPCWSTR, ctypes.c_void_p]
    g.CreateFontW.restype = W.HFONT
    g.CreateFontW.argtypes = [ctypes.c_int] * 5 + [W.DWORD] * 8 + [W.LPCWSTR]
    g.SelectObject.restype = W.HGDIOBJ
    g.SelectObject.argtypes = [W.HDC, W.HGDIOBJ]
    g.DeleteObject.argtypes = [W.HGDIOBJ]
    g.GetDeviceCaps.argtypes = [W.HDC, ctypes.c_int]
    g.TextOutW.argtypes = [W.HDC, ctypes.c_int, ctypes.c_int, W.LPCWSTR, ctypes.c_int]
    g.GetTextExtentPoint32W.argtypes = [W.HDC, W.LPCWSTR, ctypes.c_int, ctypes.POINTER(W.SIZE)]
    g.StartDocW.argtypes = [W.HDC, ctypes.POINTER(DOCINFO)]
    for fn in (g.StartPage, g.EndPage, g.EndDoc, g.AbortDoc, g.DeleteDC):
        fn.argtypes = [W.HDC]

    hdc = g.CreateDCW("WINSPOOL", nome, None, None)
    if not hdc:
        raise _falha("abrir a impressora")
    fontes = {}
    try:
        largura, altura = g.GetDeviceCaps(hdc, 8), g.GetDeviceCaps(hdc, 10)  # área imprimível em pontos
        dpi_x = g.GetDeviceCaps(hdc, 88) or 203
        # em folha larga (A4/PDF) imprime na largura de uma bobina de 72 mm
        util = min(largura, int(dpi_x * 72 / 25.4))

        def fonte(estilo):
            if estilo not in fontes:
                cols = colunas // 2 if estilo == "grande" else colunas
                alvo = util / cols
                tam = max(8, int(alvo * 2.0))
                while True:
                    hf = g.CreateFontW(-tam, 0, 0, 0, 700 if estilo else 400, 0, 0, 0, 1, 0, 0, 0, 49, "Consolas")
                    anterior = g.SelectObject(hdc, hf)
                    medida = W.SIZE()
                    g.GetTextExtentPoint32W(hdc, "0" * cols, cols, ctypes.byref(medida))
                    g.SelectObject(hdc, anterior)
                    if medida.cx <= util or tam <= 8:
                        break
                    g.DeleteObject(hf)
                    tam -= 1
                fontes[estilo] = (hf, int(medida.cy * 1.05) or tam)
            return fontes[estilo]

        doc = DOCINFO(ctypes.sizeof(DOCINFO), "Comanda Rei da Tilapia", saida, None, 0)
        if g.StartDocW(hdc, ctypes.byref(doc)) <= 0:
            raise _falha("iniciar o documento")
        try:
            for _via in range(vias):
                g.StartPage(hdc)
                y = 0
                for texto, estilo in linhas:
                    hf, passo = fonte(estilo)
                    if y + passo > altura:
                        g.EndPage(hdc)
                        g.StartPage(hdc)
                        y = 0
                    g.SelectObject(hdc, hf)
                    n = len(texto.encode("utf-16-le")) // 2
                    g.TextOutW(hdc, 0, y, texto, n)
                    y += passo
                if g.EndPage(hdc) <= 0:
                    raise _falha("imprimir a página")
        except Exception:
            g.AbortDoc(hdc)
            raise
        g.EndDoc(hdc)
    finally:
        g.DeleteDC(hdc)
        for hf, _ in fontes.values():
            g.DeleteObject(hf)


def imprimir(nome, linhas, modo="direto", colunas=48, vias=1, saida=None):
    """saida: grava em arquivo em vez de usar o papel (testes)."""
    if not DISPONIVEL:
        raise ErroImpressao("A impressão direta funciona somente no computador com Windows.")
    if not nome:
        raise ErroImpressao("Nenhuma impressora escolhida. Configure em Sistema e backup > Impressora de comandas.")
    if modo == "driver" or versao_driver(nome) >= 4:
        _imprimir_driver(nome, linhas, colunas, vias, saida)
    else:
        _imprimir_direto(nome, bytes_diretos(linhas, colunas, vias), saida)
