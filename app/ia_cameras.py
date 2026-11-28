# -*- coding: utf-8 -*-
"""
Rei da Tilápia - Auditoria por câmeras com IA
------------------------------------------------
Fluxo:
  1. Cada câmera (RTSP do DVR/NVR ou gravação exportada) é lida continuamente.
  2. IA LOCAL (OpenCV): detecta movimento só dentro da "área de saída" desenhada
     pelo administrador. Opcionalmente um detector YOLO (arquivo ONNX) descarta
     movimentos sem comida/bebida (ex.: só pessoas passando) para economizar.
  3. Cada movimento vira um "evento" com 3 quadros: ANTES, DURANTE e DEPOIS.
  4. IA NA NUVEM (Claude, da Anthropic): recebe os quadros + o cardápio e diz
     quais itens do cardápio apareceram saindo, com quantidade e confiança.
  5. As detecções são comparadas com as vendas registradas (relatório no admin).

Dependências opcionais: opencv-python-headless e numpy (Auditoria IA > Instalar agora).
O restante usa só a biblioteca padrão do Python.
"""
import base64
import hashlib
import importlib
import json
import os
import queue
import re
import secrets
import shutil
import struct
import sys
import threading
import time
import urllib.error
import urllib.request
import zipfile
from datetime import datetime, timedelta

API_URL = os.environ.get("REI_IA_API_URL", "https://api.anthropic.com/v1/messages")
API_VERSAO = "2023-06-01"

MODELOS = {
    # id: (rótulo, US$ por milhão de tokens de entrada, de saída)
    "claude-haiku-4-5-20251001": ("Claude Haiku 4.5 (mais barato, recomendado)", 1.0, 5.0),
    "claude-sonnet-5": ("Claude Sonnet 5 (mais preciso)", 2.0, 10.0),
    "claude-opus-5": ("Claude Opus 5 (máxima precisão, mais caro)", 5.0, 25.0),
}
MODELO_PADRAO = "claude-haiku-4-5-20251001"

# Classes COCO que indicam comida/bebida/louça (detector local YOLO)
COCO_COMIDA = {39: "garrafa", 40: "taça", 41: "copo", 45: "tigela", 46: "banana", 47: "maçã", 48: "sanduíche",
               49: "laranja", 50: "brócolis", 51: "cenoura", 52: "cachorro-quente", 53: "pizza", 54: "rosquinha", 55: "bolo"}
COCO_PESSOA = 0

LADO_MAX = 1024          # lado maior das imagens enviadas à IA
AMOSTRAS_POR_SEG = 4     # quadros analisados por segundo (movimento)
ATIVIDADE_MAX_SEG = 8    # evento é fechado se o movimento durar mais que isso
CALMA_SEG = 0.8          # tempo sem movimento para considerar que acabou


# ------------------------------------------------ componentes (download) ----
# No programa instalado, o OpenCV não vem no instalador (para ficar leve):
# ele é baixado do PyPI (repositório oficial do Python) quando o admin pede.
PACOTES_COMPONENTES = [
    ("numpy", "1.26.4", "cp311-cp311-win_amd64.whl"),
    ("opencv-python-headless", "4.10.0.84", "cp37-abi3-win_amd64.whl"),
]
PASTA_COMPONENTES = None
ESTADO_COMP = {"estado": "parado", "progresso": 0.0, "erro": "", "baixado_mb": 0.0, "total_mb": 0.0}


def configurar_componentes(pasta):
    global PASTA_COMPONENTES
    PASTA_COMPONENTES = pasta
    if os.path.isdir(pasta) and pasta not in sys.path:
        sys.path.insert(0, pasta)


def pode_baixar_componentes():
    return os.name == "nt" and PASTA_COMPONENTES is not None and struct.calcsize("P") == 8 \
        and sys.version_info[:2] == (3, 11)


def instalar_componentes():
    """Baixa e extrai numpy + OpenCV (roda em segundo plano)."""
    if ESTADO_COMP["estado"] == "baixando":
        return
    ESTADO_COMP.update(estado="baixando", progresso=0.0, erro="", baixado_mb=0.0, total_mb=0.0)

    def rodar():
        tmp_dir = PASTA_COMPONENTES + "_novo"
        try:
            arquivos = []
            for nome, versao, sufixo in PACOTES_COMPONENTES:
                with urllib.request.urlopen(f"https://pypi.org/pypi/{nome}/{versao}/json", timeout=30) as r:
                    info = json.loads(r.read().decode("utf-8"))
                url = next((u for u in info["urls"] if u["filename"].endswith(sufixo)), None)
                if not url:
                    raise RuntimeError(f"Arquivo para Windows não encontrado ({nome}).")
                arquivos.append(url)
            total = sum(u["size"] for u in arquivos)
            ESTADO_COMP["total_mb"] = round(total / 1048576, 1)
            shutil.rmtree(tmp_dir, ignore_errors=True)
            os.makedirs(tmp_dir, exist_ok=True)
            baixado = 0
            pasta_dl = PASTA_COMPONENTES + "_download"
            shutil.rmtree(pasta_dl, ignore_errors=True)
            os.makedirs(pasta_dl, exist_ok=True)
            for u in arquivos:
                destino = os.path.join(pasta_dl, u["filename"])
                h = hashlib.sha256()
                with urllib.request.urlopen(u["url"], timeout=60) as r, open(destino, "wb") as f:
                    while True:
                        bloco = r.read(256 * 1024)
                        if not bloco:
                            break
                        f.write(bloco)
                        h.update(bloco)
                        baixado += len(bloco)
                        ESTADO_COMP["progresso"] = round(baixado / total * 0.9, 3)
                        ESTADO_COMP["baixado_mb"] = round(baixado / 1048576, 1)
                if h.hexdigest() != u["digests"]["sha256"]:
                    raise RuntimeError("O arquivo baixado está corrompido. Tente novamente.")
                with zipfile.ZipFile(destino) as z:
                    membros = [m for m in z.namelist() if not m.endswith(".whl") and ".." not in m and not m.startswith("/")]
                    z.extractall(tmp_dir, members=membros)
                os.remove(destino)
            shutil.rmtree(pasta_dl, ignore_errors=True)
            ESTADO_COMP["progresso"] = 0.95
            if os.path.isdir(PASTA_COMPONENTES):
                shutil.rmtree(PASTA_COMPONENTES, ignore_errors=True)
            os.replace(tmp_dir, PASTA_COMPONENTES)
            configurar_componentes(PASTA_COMPONENTES)
            importlib.invalidate_caches()
            if not componentes_instalados():
                raise RuntimeError(f"Componentes baixados, mas não carregaram ({ULTIMO_ERRO_IMPORT}). Reinicie o programa.")
            ESTADO_COMP.update(estado="concluido", progresso=1.0)
        except Exception as e:
            import traceback
            traceback.print_exc()
            shutil.rmtree(tmp_dir, ignore_errors=True)
            ESTADO_COMP.update(estado="erro", erro=f"Falha ao baixar os componentes: {e or repr(e)}")
    threading.Thread(target=rodar, daemon=True).start()


ULTIMO_ERRO_IMPORT = ""


def cv():
    """Importa OpenCV/numpy sob demanda (componentes opcionais)."""
    global ULTIMO_ERRO_IMPORT
    try:
        import numpy  # noqa
        import cv2  # noqa
        return cv2, numpy
    except Exception as e:
        msg = f"{type(e).__name__}: {e}"
        if msg != ULTIMO_ERRO_IMPORT and PASTA_COMPONENTES and os.path.isdir(PASTA_COMPONENTES):
            print("Componentes de câmera não carregaram:", msg)
        ULTIMO_ERRO_IMPORT = msg
        return None, None


def componentes_instalados():
    c, n = cv()
    return bool(c and n)


def agora_str(dt=None):
    return (dt or datetime.now()).strftime("%Y-%m-%d %H:%M:%S")


def partes_url(url):
    """Separa rtsp://usuario:senha@host/caminho -> (inicio, usuario, senha, resto) ou None."""
    m = re.match(r"^([a-zA-Z]+://)([^/?#]*)(.*)$", url or "")
    if not m or "@" not in m.group(2):
        return None
    cred, host = m.group(2).rsplit("@", 1)
    if ":" not in cred:
        return None
    usuario, senha = cred.split(":", 1)
    return m.group(1), usuario, senha, "@" + host + m.group(3)


def mascarar_url(url):
    p = partes_url(url)
    return f"{p[0]}{p[1]}:***{p[3]}" if p else (url or "")


def trocar_senha_mascarada(url, url_atual):
    """Se a URL nova tem '***' no lugar da senha, usa a senha da URL já salva."""
    p, a = partes_url(url), partes_url(url_atual)
    if p and p[2] == "***":
        return f"{p[0]}{p[1]}:{a[2] if a else ''}{p[3]}"
    return url


def sensibilidade_para_limiar(sens):
    sens = max(0, min(100, int(sens)))
    return max(0.006, 0.08 - sens * 0.00072)


# Conexão RTSP por TCP e tempo-limite (câmera desligada não pode travar as outras)
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp|timeout;8000000|stimeout;8000000")


def abrir_video(origem, arquivo=False):
    cv2, _ = cv()
    params = []
    if not arquivo and hasattr(cv2, "CAP_PROP_OPEN_TIMEOUT_MSEC"):
        params = [cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 8000, cv2.CAP_PROP_READ_TIMEOUT_MSEC, 8000]
    try:
        cap = cv2.VideoCapture(origem, cv2.CAP_FFMPEG, params) if params else cv2.VideoCapture(origem, cv2.CAP_FFMPEG)
    except Exception:
        cap = cv2.VideoCapture(origem, cv2.CAP_FFMPEG)
    if not cap.isOpened() and arquivo:
        cap.release()
        cap = cv2.VideoCapture(origem)
    try:
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    except Exception:
        pass
    return cap


# ------------------------------------------------------------ detector local
class DetectorLocal:
    """YOLOv8 em ONNX via OpenCV DNN (opcional)."""

    def __init__(self, caminho):
        self.caminho = caminho
        self.net = None
        self.erro = ""
        self.lock = threading.Lock()
        cv2, _ = cv()
        if cv2 and os.path.isfile(caminho):
            try:
                self.net = cv2.dnn.readNetFromONNX(caminho)
            except Exception as e:
                self.erro = f"Modelo local inválido: {e}"

    @property
    def ativo(self):
        return self.net is not None

    def detectar(self, img, conf_min=0.3):
        """Retorna lista de (classe_id, confiança)."""
        cv2, np = cv()
        if not self.ativo:
            return []
        blob = cv2.dnn.blobFromImage(img, 1 / 255.0, (640, 640), swapRB=True, crop=False)
        with self.lock:
            self.net.setInput(blob)
            saida = self.net.forward()
        return interpretar_yolo(saida, conf_min)


def interpretar_yolo(saida, conf_min=0.3):
    """Saída YOLOv8: (1, 4+nclasses, N). Devolve [(classe, conf)] sem caixas duplicadas relevantes."""
    _, np = cv()
    arr = np.asarray(saida)
    if arr.ndim == 3:
        arr = arr[0]
    if arr.shape[0] < arr.shape[1]:
        arr = arr.T  # (N, 4+nc)
    pontuacoes = arr[:, 4:]
    classes = pontuacoes.argmax(axis=1)
    confs = pontuacoes.max(axis=1)
    sel = confs >= conf_min
    return [(int(c), float(p)) for c, p in zip(classes[sel], confs[sel])]


def tem_comida(deteccoes):
    return any(c in COCO_COMIDA for c, _ in deteccoes)


# ------------------------------------------------------------ imagem
def recortar_zona(frame, zona, margem=0.15):
    """zona = [x1, y1, x2, y2] normalizada (0..1). Recorta com margem e desenha o retângulo."""
    cv2, _ = cv()
    h, w = frame.shape[:2]
    img = frame.copy()
    if zona:
        x1, y1, x2, y2 = zona
        px1, py1, px2, py2 = int(x1 * w), int(y1 * h), int(x2 * w), int(y2 * h)
        cv2.rectangle(img, (px1, py1), (px2, py2), (40, 220, 60), max(2, w // 400))
        mx, my = int((x2 - x1) * w * margem), int((y2 - y1) * h * margem)
        img = img[max(0, py1 - my):min(h, py2 + my), max(0, px1 - mx):min(w, px2 + mx)]
    return img


def redimensionar(img, lado=LADO_MAX):
    cv2, _ = cv()
    h, w = img.shape[:2]
    f = lado / max(h, w)
    if f < 1:
        img = cv2.resize(img, (int(w * f), int(h * f)), interpolation=cv2.INTER_AREA)
    return img


def para_jpeg(img, qualidade=82):
    cv2, _ = cv()
    ok, buf = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), qualidade])
    return buf.tobytes() if ok else b""


def carimbar(img, texto):
    cv2, _ = cv()
    img = img.copy()
    esc = max(0.45, img.shape[1] / 1600)
    cv2.putText(img, texto, (8, int(24 * esc) + 4), cv2.FONT_HERSHEY_SIMPLEX, esc, (0, 0, 0), 4, cv2.LINE_AA)
    cv2.putText(img, texto, (8, int(24 * esc) + 4), cv2.FONT_HERSHEY_SIMPLEX, esc, (255, 255, 255), 1, cv2.LINE_AA)
    return img


# ------------------------------------------------------------ IA na nuvem
PROMPT_SISTEMA = """Você é um auditor visual de um restaurante (Rei da Tilápia - Bar e Gastronomia).
Você recebe quadros de uma câmera de segurança da {setor}. O retângulo VERDE marca a área por onde os pedidos saem para o salão.
Sua tarefa é contar os itens do cardápio que SAÍRAM (ficaram prontos e foram colocados/retirados na área de saída) neste evento.

Regras:
- Compare as imagens: 1=ANTES, 2=DURANTE, 3=DEPOIS.
- Conte apenas pratos, porções e bebidas PRONTOS PARA SERVIR que aparecem na imagem 2 ou 3 e que NÃO estavam na imagem 1.
- Um item que já estava na imagem ANTES não deve ser contado de novo (ele já foi contado em outro evento).
- Não conte: ingredientes, panelas, itens ainda em preparo, louça ou copos vazios, garrafas guardadas em geladeira/estoque, pessoas.
- Use SOMENTE os produtos da lista do cardápio abaixo. Se o item não se parece com nenhum, use produto_id null e descreva.
- Quantidade = número de unidades servidas (ex.: 3 latas de cerveja = 3).
- confianca de 0 a 1. Se a imagem estiver escura, borrada ou o item estiver parcialmente escondido, reduza a confiança.
- Se nada saiu, responda com a lista vazia.

CARDÁPIO ({setor}):
{cardapio}

Responda SOMENTE com JSON válido, sem texto extra, no formato:
{{"itens": [{{"produto_id": 12, "quantidade": 2, "confianca": 0.85, "descricao": "duas porções de tilápia frita em travessa"}}], "observacao": "texto curto opcional"}}"""


class ErroIA(Exception):
    pass


def chamar_claude(chave, modelo, sistema, imagens, texto, timeout=60):
    conteudo = []
    for rotulo, jpg in imagens:
        conteudo.append({"type": "text", "text": rotulo})
        conteudo.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                                     "data": base64.b64encode(jpg).decode()}})
    conteudo.append({"type": "text", "text": texto})
    corpo = json.dumps({
        "model": modelo,
        "max_tokens": 800,
        "system": sistema,
        "messages": [{"role": "user", "content": conteudo}],
    }).encode()
    ultimo = None
    for tentativa in range(3):
        req = urllib.request.Request(API_URL, data=corpo, method="POST", headers={
            "x-api-key": chave, "anthropic-version": API_VERSAO, "content-type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            detalhe = ""
            try:
                detalhe = json.loads(e.read().decode("utf-8")).get("error", {}).get("message", "")
            except Exception:
                pass
            if e.code in (401, 403):
                raise ErroIA("Chave da API inválida ou sem permissão.")
            if e.code == 400:
                raise ErroIA(f"Requisição recusada pela IA: {detalhe or 'verifique o modelo escolhido'}")
            ultimo = ErroIA(f"IA indisponível (HTTP {e.code}) {detalhe}".strip())
            time.sleep(3 * (tentativa + 1) if e.code != 429 else 15 * (tentativa + 1))
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            ultimo = ErroIA(f"Sem conexão com a IA: {e}")
            time.sleep(3 * (tentativa + 1))
    raise ultimo


def extrair_json(texto):
    texto = (texto or "").strip()
    m = re.search(r"\{.*\}", texto, re.S)
    if not m:
        raise ErroIA("A IA não devolveu JSON.")
    try:
        return json.loads(m.group(0))
    except json.JSONDecodeError:
        raise ErroIA("JSON inválido na resposta da IA.")


def normalizar_itens(dados, produtos_validos):
    itens = []
    for it in (dados.get("itens") or [])[:30]:
        try:
            qtd = int(it.get("quantidade") or 1)
        except (TypeError, ValueError):
            qtd = 1
        qtd = max(1, min(qtd, 50))
        try:
            conf = float(it.get("confianca", 0.5))
        except (TypeError, ValueError):
            conf = 0.5
        conf = max(0.0, min(conf, 1.0))
        pid = it.get("produto_id")
        try:
            pid = int(pid) if pid is not None else None
        except (TypeError, ValueError):
            pid = None
        if pid is not None and pid not in produtos_validos:
            pid = None
        desc = str(it.get("descricao") or "")[:200]
        nome = produtos_validos.get(pid, "") if pid else (desc[:60] or "Item não identificado")
        itens.append({"produto_id": pid, "nome": nome, "quantidade": qtd, "confianca": round(conf, 2), "descricao": desc})
    return itens


# ------------------------------------------------------------ monitor
class Evento:
    def __init__(self, camera_id, setor, ts, quadros, fonte, gravacao_id=None, evento_id=None):
        self.camera_id = camera_id
        self.setor = setor
        self.ts = ts                    # datetime
        self.quadros = quadros          # [(rotulo, jpeg_bytes)]
        self.fonte = fonte              # ao_vivo | gravacao | teste
        self.gravacao_id = gravacao_id
        self.evento_id = evento_id


class LeitorCamera(threading.Thread):
    """Lê uma câmera (ao vivo) ou uma gravação e gera eventos de movimento na zona."""

    def __init__(self, monitor, cam, fonte="ao_vivo", arquivo=None, inicio=None, gravacao_id=None):
        super().__init__(daemon=True)
        self.m = monitor
        self.cam = dict(cam)
        self.fonte = fonte
        self.arquivo = arquivo
        self.inicio = inicio
        self.gravacao_id = gravacao_id
        self.parar_ev = threading.Event()
        self.estado = "conectando"
        self.erro = ""
        self.ultimo_quadro = None      # (datetime, frame)
        self.eventos = 0
        self.progresso = 0.0
        self.cobertura_id = None

    # --- utilidades
    def parar(self):
        self.parar_ev.set()

    def status(self):
        return {
            "estado": self.estado, "erro": self.erro, "eventos": self.eventos,
            "ultimo_quadro": agora_str(self.ultimo_quadro[0]) if self.ultimo_quadro else None,
            "progresso": round(self.progresso, 3),
        }

    def _abrir(self):
        return abrir_video(self.arquivo or self.cam["url"], arquivo=bool(self.arquivo))

    def _cobertura(self, ts, fim=False):
        if self.cobertura_id is None and not fim:
            self.cobertura_id = self.m.db_exec(
                "INSERT INTO ia_cobertura (camera_id, setor, inicio, fim, fonte) VALUES (?,?,?,?,?)",
                (self.cam["id"], self.cam["setor"], agora_str(ts), agora_str(ts), self.fonte))
        elif self.cobertura_id is not None:
            self.m.db_exec("UPDATE ia_cobertura SET fim=? WHERE id=?", (agora_str(ts), self.cobertura_id))
            if fim:
                self.cobertura_id = None

    def run(self):
        cv2, np = cv()
        if not cv2:
            self.estado, self.erro = "erro", "Componente de câmeras não instalado (Auditoria IA › Instalar agora)."
            return
        espera = 10
        while not self.parar_ev.is_set():
            t0 = time.time()
            try:
                self._sessao(cv2, np)
            except Exception as e:  # nunca derruba o servidor
                self.estado, self.erro = "erro", f"Falha na leitura: {e}"
            if self.cobertura_id is not None:
                self._cobertura(self.ultimo_quadro[0] if self.ultimo_quadro else datetime.now(), fim=True)
            if self.fonte != "ao_vivo":
                return
            # reconexão com espera progressiva quando a câmera está fora do ar
            espera = 10 if time.time() - t0 > 120 else min(espera * 2, 180)
            self.parar_ev.wait(espera)

    def _sessao(self, cv2, np):
        self.estado, self.erro = "conectando", ""
        cap = self._abrir()
        if not cap.isOpened():
            self.estado = "erro"
            self.erro = "Não foi possível abrir o vídeo." if self.arquivo else "Câmera não respondeu. Confira IP, usuário, senha e canal."
            return
        fps = cap.get(cv2.CAP_PROP_FPS) or 0
        if not (1 <= fps <= 120):
            fps = 15.0
        total = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0
        passo = max(1, int(round(fps / AMOSTRAS_POR_SEG))) if self.fonte == "gravacao" else 1
        sub = cv2.createBackgroundSubtractorMOG2(history=200, varThreshold=32, detectShadows=False)
        kernel = np.ones((3, 3), np.uint8)
        limiar = sensibilidade_para_limiar(self.m.config().get("ia_sensibilidade", 50))
        intervalo = max(3, int(self.m.config().get("ia_intervalo", 10) or 10))
        zona = self.cam.get("zona")
        aquecimento = 12
        ativo = False
        antes = pico = None
        pico_ratio = 0.0
        inicio_ativ = calma_desde = None
        ultima_calma_frame = None
        ultimo_evento_ts = None
        ultimo_proc = 0.0
        ultima_cob = 0.0
        idx = 0
        falhas = 0
        self.estado = "online"
        while not self.parar_ev.is_set():
            if self.fonte == "gravacao":
                if idx % passo:
                    ok = cap.grab()
                    idx += 1
                    if not ok:
                        break
                    continue
                ok, frame = cap.read()
                idx += 1
                if not ok:
                    break
                ts = self.inicio + timedelta(milliseconds=cap.get(cv2.CAP_PROP_POS_MSEC) or (idx / fps * 1000))
                if total:
                    self.progresso = min(1.0, idx / total)
            else:
                ok = cap.grab()
                if not ok:
                    falhas += 1
                    if falhas > 20:
                        self.estado, self.erro = "erro", "A câmera parou de enviar imagens. Reconectando…"
                        break
                    time.sleep(0.1)
                    continue
                falhas = 0
                agora_t = time.time()
                if agora_t - ultimo_proc < 1.0 / AMOSTRAS_POR_SEG:
                    continue
                ultimo_proc = agora_t
                ok, frame = cap.retrieve()
                if not ok or frame is None:
                    continue
                ts = datetime.now()
            self.ultimo_quadro = (ts, frame)
            if self.cobertura_id is None or time.time() - ultima_cob > 60 or (self.fonte == "gravacao" and idx % 200 == 0):
                self._cobertura(ts)
                ultima_cob = time.time()

            area = recortar_zona(frame, zona, margem=0) if zona else frame
            peq = cv2.resize(area, (320, max(1, int(320 * area.shape[0] / max(1, area.shape[1])))))
            cinza = cv2.GaussianBlur(cv2.cvtColor(peq, cv2.COLOR_BGR2GRAY), (5, 5), 0)
            fg = sub.apply(cinza)
            if aquecimento > 0:
                aquecimento -= 1
                ultima_calma_frame = frame
                continue
            fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, kernel)
            ratio = float(np.count_nonzero(fg)) / fg.size

            if ratio >= limiar:
                calma_desde = None
                if not ativo:
                    ativo = True
                    inicio_ativ = ts
                    antes = (ultima_calma_frame if ultima_calma_frame is not None else frame, ts)
                    pico, pico_ratio = (frame, ts), ratio
                elif ratio > pico_ratio:
                    pico, pico_ratio = (frame, ts), ratio
                longo = (ts - inicio_ativ).total_seconds() > ATIVIDADE_MAX_SEG
                pode = ultimo_evento_ts is None or (ts - ultimo_evento_ts).total_seconds() >= intervalo
                if longo and pode:
                    self._emitir(antes, pico, (frame, ts))
                    ultimo_evento_ts = ts
                    antes, pico, pico_ratio, inicio_ativ = (frame, ts), (frame, ts), ratio, ts
            else:
                if ativo:
                    if calma_desde is None:
                        calma_desde = ts
                    elif (ts - calma_desde).total_seconds() >= CALMA_SEG:
                        pode = ultimo_evento_ts is None or (ts - ultimo_evento_ts).total_seconds() >= intervalo
                        if pode:
                            self._emitir(antes, pico, (frame, ts))
                            ultimo_evento_ts = ts
                            ativo = False
                            antes = pico = None
                            pico_ratio = 0.0
                ultima_calma_frame = frame if not ativo else ultima_calma_frame
        # fim da sessão / gravação: fecha atividade pendente
        if ativo and antes is not None and self.ultimo_quadro:
            self._emitir(antes, pico, (self.ultimo_quadro[1], self.ultimo_quadro[0]))
        cap.release()
        if self.fonte == "gravacao":
            self.estado = "concluido" if not self.parar_ev.is_set() else "cancelado"
            self.progresso = 1.0 if self.estado == "concluido" else self.progresso
        elif self.estado == "online":
            self.estado = "erro"
            self.erro = "Conexão com a câmera encerrada. Reconectando…"

    def _emitir(self, antes, pico, depois):
        zona = self.cam.get("zona")
        quadros = []
        for rotulo, (frame, ts) in (("IMAGEM 1 - ANTES", antes), ("IMAGEM 2 - DURANTE", pico), ("IMAGEM 3 - DEPOIS", depois)):
            img = redimensionar(recortar_zona(frame, zona))
            img = carimbar(img, f"{self.cam['nome']} {ts.strftime('%d/%m %H:%M:%S')}")
            quadros.append((rotulo, para_jpeg(img)))
        ev = Evento(self.cam["id"], self.cam["setor"], depois[1], quadros, self.fonte, self.gravacao_id)
        # filtro local (opcional): sem comida/bebida visível -> não gasta IA
        det = self.m.detector
        if det and det.ativo and self.m.config().get("ia_usar_local", "1") == "1":
            try:
                achados = det.detectar(recortar_zona(depois[0], zona, margem=0.1)) + det.detectar(recortar_zona(pico[0], zona, margem=0.1))
                if not tem_comida(achados):
                    self.m.registrar_evento(ev, status="ignorado_local", erro="Detector local: nenhum prato/bebida visível.")
                    self.eventos += 1
                    return
            except Exception as e:
                print("Aviso detector local:", e)
        self.eventos += 1
        self.m.enfileirar(ev)


class Monitor:
    def __init__(self, conectar, lock, dados_dir, cfg_fn):
        self.conectar = conectar
        self.lock = lock
        self.dir = os.path.join(dados_dir, "ia")
        self.fotos = os.path.join(self.dir, "fotos")
        self.gravacoes = os.path.join(self.dir, "gravacoes")
        self.modelos = os.path.join(self.dir, "modelos")
        for d in (self.dir, self.fotos, self.gravacoes, self.modelos):
            os.makedirs(d, exist_ok=True)
        self.cfg_fn = cfg_fn
        self.leitores = {}
        self.jobs = {}
        self.fila = queue.Queue(maxsize=200)
        self.descartados = 0
        self.detector = None
        self.analisador = None
        self.ultima_limpeza = None
        self.lock_mon = threading.Lock()
        self.ultimo_erro_ia = ""

    # --- banco
    def db_exec(self, sql, args=()):
        with self.lock:
            con = self.conectar()
            try:
                cur = con.execute(sql, args)
                con.commit()
                return cur.lastrowid
            finally:
                con.close()

    def db_query(self, sql, args=()):
        con = self.conectar()
        try:
            return [dict(r) for r in con.execute(sql, args)]
        finally:
            con.close()

    def config(self):
        con = self.conectar()
        try:
            return self.cfg_fn(con)
        finally:
            con.close()

    # --- ciclo de vida
    def carregar_detector(self):
        caminho = os.path.join(self.modelos, "yolov8n.onnx")
        self.detector = DetectorLocal(caminho) if os.path.isfile(caminho) else None

    def sincronizar(self):
        """Liga/desliga leitores conforme configuração e câmeras cadastradas."""
        with self.lock_mon:
            c = self.config()
            ligado = c.get("ia_ativo") == "1" and componentes_instalados()
            if ligado and self.detector is None:
                self.carregar_detector()
            if ligado and (self.analisador is None or not self.analisador.is_alive()):
                self.analisador = threading.Thread(target=self._analisar_loop, daemon=True)
                self.analisador.start()
            cams = {c_["id"]: c_ for c_ in self.db_query("SELECT * FROM ia_cameras WHERE ativa=1")} if ligado else {}
            for cid in list(self.leitores):
                l = self.leitores[cid]
                novo = cams.get(cid)
                mudou = novo is None or novo["url"] != l.cam["url"] or novo["zona"] != l.cam.get("zona_json") \
                    or novo["setor"] != l.cam["setor"] or novo["nome"] != l.cam["nome"]
                if mudou or not l.is_alive():
                    l.parar()
                    del self.leitores[cid]
            for cid, cam in cams.items():
                if cid not in self.leitores:
                    self.leitores[cid] = self._novo_leitor(cam)
                    self.leitores[cid].start()
            if ligado and self.analisador is None:
                pass

    def _novo_leitor(self, cam, **kw):
        d = dict(cam)
        d["zona_json"] = cam.get("zona")
        try:
            d["zona"] = json.loads(cam["zona"]) if cam.get("zona") else None
        except Exception:
            d["zona"] = None
        return LeitorCamera(self, d, **kw)

    def parar_tudo(self):
        for l in list(self.leitores.values()) + [j for j in self.jobs.values()]:
            l.parar()

    def status(self):
        cams = {}
        for cid, l in self.leitores.items():
            cams[cid] = l.status()
        jobs = {gid: j.status() for gid, j in self.jobs.items()}
        return {
            "componentes": componentes_instalados(),
            "detector_local": bool(self.detector and self.detector.ativo),
            "detector_erro": self.detector.erro if self.detector else "",
            "fila": self.fila.qsize(),
            "analisador": bool(self.analisador and self.analisador.is_alive()),
            "cameras": cams, "gravacoes": jobs, "ultimo_erro_ia": self.ultimo_erro_ia,
            "descartados": self.descartados,
        }

    # --- quadro para o desenho da zona
    def quadro_jpeg(self, cam):
        cv2, _ = cv()
        if not cv2:
            raise RuntimeError("Componente de câmeras não instalado (Auditoria IA › Instalar agora).")
        l = self.leitores.get(cam["id"])
        frame = None
        if l and l.ultimo_quadro and l.cam["url"] == cam["url"]:
            frame = l.ultimo_quadro[1]
        if frame is None:
            cap = abrir_video(cam["url"])
            t0 = time.time()
            while cap.isOpened() and time.time() - t0 < 12:
                ok, f = cap.read()
                if ok and f is not None:
                    frame = f
                    break
            cap.release()
        if frame is None:
            raise RuntimeError("Não foi possível obter imagem da câmera. Confira o endereço, usuário e senha.")
        return para_jpeg(redimensionar(frame, 1280), 80)

    # --- gravações
    def processar_gravacao(self, grav, cam):
        j = self._novo_leitor(cam, fonte="gravacao", arquivo=grav["caminho"],
                              inicio=datetime.strptime(grav["inicio"], "%Y-%m-%d %H:%M:%S"), gravacao_id=grav["id"])
        self.jobs[grav["id"]] = j

        def rodar():
            self.db_exec("UPDATE ia_gravacoes SET status='processando' WHERE id=?", (grav["id"],))
            j.run()
            st = j.estado if j.estado in ("concluido", "cancelado") else "erro"
            self.db_exec("UPDATE ia_gravacoes SET status=?, erro=?, eventos=? WHERE id=?", (st, j.erro, j.eventos, grav["id"]))
        threading.Thread(target=rodar, daemon=True).start()
        if self.analisador is None or not self.analisador.is_alive():
            self.analisador = threading.Thread(target=self._analisar_loop, daemon=True)
            self.analisador.start()

    # --- teste com foto
    def testar_foto(self, jpeg_bytes, setor, camera_id=None):
        ev = Evento(camera_id, setor, datetime.now(), [("IMAGEM ÚNICA (teste: conte todos os itens prontos visíveis)", jpeg_bytes)], "teste")
        ev.evento_id = self.registrar_evento(ev, status="pendente")
        self._garantir_analisador()
        self.fila.put(ev)
        return ev.evento_id

    def _garantir_analisador(self):
        if self.analisador is None or not self.analisador.is_alive():
            self.analisador = threading.Thread(target=self._analisar_loop, daemon=True)
            self.analisador.start()

    # --- eventos
    def _salvar_foto(self, jpg, sufixo):
        nome = f"{datetime.now().strftime('%Y%m%d')}_{secrets.token_hex(6)}_{sufixo}.jpg"
        with open(os.path.join(self.fotos, nome), "wb") as f:
            f.write(jpg)
        return nome

    def registrar_evento(self, ev, status, erro=""):
        nomes = [self._salvar_foto(jpg, str(i + 1)) for i, (_, jpg) in enumerate(ev.quadros)]
        return self.db_exec(
            """INSERT INTO ia_eventos (camera_id, data_hora, data, fonte, status, fotos, erro, gravacao_id)
               VALUES (?,?,?,?,?,?,?,?)""",
            (ev.camera_id, agora_str(ev.ts), ev.ts.strftime("%Y-%m-%d"), ev.fonte, status, json.dumps(nomes), erro, ev.gravacao_id))

    def enfileirar(self, ev):
        c = self.config()
        if not c.get("ia_chave_api"):
            self.registrar_evento(ev, status="sem_ia", erro="Chave da API não configurada: só o movimento foi registrado.")
            return
        ev.evento_id = self.registrar_evento(ev, status="pendente")
        try:
            self.fila.put_nowait(ev)
        except queue.Full:
            self.descartados += 1
            self.db_exec("UPDATE ia_eventos SET status='erro', erro=? WHERE id=?",
                         ("Fila cheia: muitos movimentos ao mesmo tempo. Aumente o intervalo entre análises.", ev.evento_id))

    def _analisar_loop(self):
        while True:
            ev = self.fila.get()
            try:
                self._analisar(ev)
            except Exception as e:
                self.ultimo_erro_ia = str(e)
                self.db_exec("UPDATE ia_eventos SET status='erro', erro=? WHERE id=?", (str(e)[:300], ev.evento_id))
            self.limpeza_periodica()

    def _analisar(self, ev):
        c = self.config()
        chave = c.get("ia_chave_api", "")
        if not chave:
            self.db_exec("UPDATE ia_eventos SET status='sem_ia', erro=? WHERE id=?", ("Chave da API não configurada.", ev.evento_id))
            return
        limite = int(c.get("ia_limite_dia") or 0)
        hoje = datetime.now().strftime("%Y-%m-%d")
        feitas = self.db_query("SELECT COUNT(*) n FROM ia_eventos WHERE substr(analisado_em,1,10)=? AND status IN ('analisado','sem_itens')", (hoje,))[0]["n"]
        if limite and feitas >= limite and ev.fonte != "teste":
            self.db_exec("UPDATE ia_eventos SET status='limite', erro=? WHERE id=?",
                         (f"Limite diário de {limite} análises atingido (evento guardado, sem análise).", ev.evento_id))
            return
        setor_nome = {"cozinha": "COZINHA", "bar": "BAR"}.get(ev.setor, "COZINHA E BAR")
        filtro = "" if ev.setor not in ("cozinha", "bar") else " AND setor=?"
        args = [] if not filtro else [ev.setor]
        prods = self.db_query(f"SELECT id, nome, categoria, descricao FROM produtos WHERE ativo=1 AND setor<>'nenhum'{filtro} ORDER BY categoria, nome", args)
        validos = {p["id"]: p["nome"] for p in prods}
        cardapio = "\n".join(f"- id {p['id']}: {p['nome']} ({p['categoria']}){' - ' + p['descricao'][:90] if p['descricao'] else ''}" for p in prods) or "(vazio)"
        modelo = c.get("ia_modelo") or MODELO_PADRAO
        if modelo not in MODELOS:
            modelo = MODELO_PADRAO
        sistema = PROMPT_SISTEMA.format(setor=setor_nome, cardapio=cardapio)
        instrucao = ("Esta é uma foto de TESTE: liste todos os itens do cardápio prontos para servir que aparecem na imagem."
                     if ev.fonte == "teste" else "Analise o evento e responda somente com o JSON.")
        resp = chamar_claude(chave, modelo, sistema, ev.quadros, instrucao)
        texto = "".join(b.get("text", "") for b in resp.get("content", []) if b.get("type") == "text")
        uso = resp.get("usage", {}) or {}
        tin, tout = int(uso.get("input_tokens") or 0), int(uso.get("output_tokens") or 0)
        _, p_in, p_out = MODELOS[modelo]
        custo = tin / 1e6 * p_in + tout / 1e6 * p_out
        try:
            dados = extrair_json(texto)
            itens = normalizar_itens(dados, validos)
            obs = str(dados.get("observacao") or "")[:300]
        except ErroIA as e:
            self.db_exec("""UPDATE ia_eventos SET status='erro', erro=?, resposta=?, tokens_in=?, tokens_out=?, custo_usd=?,
                            modelo=?, analisado_em=? WHERE id=?""",
                         (str(e), texto[:2000], tin, tout, custo, modelo, agora_str(), ev.evento_id))
            return
        self.ultimo_erro_ia = ""
        conf_min = float(c.get("ia_confianca_min") or 0.6)
        with self.lock:
            con = self.conectar()
            try:
                con.execute("""UPDATE ia_eventos SET status=?, resposta=?, observacao=?, tokens_in=?, tokens_out=?, custo_usd=?,
                               modelo=?, analisado_em=? WHERE id=?""",
                            ("analisado" if itens else "sem_itens", texto[:2000], obs, tin, tout, custo, modelo, agora_str(), ev.evento_id))
                for it in itens:
                    status = "pendente" if (it["confianca"] < conf_min or it["produto_id"] is None) else "auto"
                    con.execute(
                        """INSERT INTO ia_deteccoes (evento_id, camera_id, setor, data_hora, data, produto_id, nome, quantidade,
                           confianca, descricao, status, fonte) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
                        (ev.evento_id, ev.camera_id, ev.setor, agora_str(ev.ts), ev.ts.strftime("%Y-%m-%d"), it["produto_id"],
                         it["nome"], it["quantidade"], it["confianca"], it["descricao"], status, ev.fonte))
                con.commit()
            finally:
                con.close()

    # --- limpeza das fotos antigas (LGPD / espaço em disco)
    def limpeza_periodica(self, forcar=False):
        hoje = datetime.now().strftime("%Y-%m-%d")
        if self.ultima_limpeza == hoje and not forcar:
            return
        self.ultima_limpeza = hoje
        try:
            dias = int(self.config().get("ia_retencao_dias") or 30)
        except ValueError:
            dias = 30
        limite = (datetime.now() - timedelta(days=dias)).strftime("%Y%m%d")
        apagadas = 0
        for nome in os.listdir(self.fotos):
            if nome[:8].isdigit() and nome[:8] < limite:
                try:
                    os.remove(os.path.join(self.fotos, nome))
                    apagadas += 1
                except OSError:
                    pass
        for nome in os.listdir(self.gravacoes):
            caminho = os.path.join(self.gravacoes, nome)
            try:
                if time.time() - os.path.getmtime(caminho) > 7 * 86400:
                    os.remove(caminho)
            except OSError:
                pass
        if apagadas:
            self.db_exec("UPDATE ia_eventos SET fotos='[]' WHERE data < ?",
                         ((datetime.now() - timedelta(days=dias)).strftime("%Y-%m-%d"),))
        return apagadas
