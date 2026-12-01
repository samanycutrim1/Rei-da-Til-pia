# -*- coding: utf-8 -*-
"""
Rei da Tilápia - programa para Windows.

Abre o sistema numa janela própria (sem navegador e sem janela preta) e deixa
um ícone ao lado do relógio. Fechar a janela só a esconde: o sistema continua
atendendo os celulares, os pedidos online e as câmeras. "Sair" no ícone encerra.

Opções de linha de comando:
  --oculto     inicia só no ícone da bandeja (usado ao ligar o Windows)
  --servidor   sem janela e sem ícone (uso técnico / testes)

Modo nuvem: se existir %LOCALAPPDATA%\\ReiDaTilapia\\nuvem.json ({"url": "https://...", "chave": "..."}), o sistema
roda num servidor na nuvem, sempre ligado. Este computador só abre o site numa janela e imprime as comandas
(agente_impressao.py). Nada de servidor nem túnel aqui. Veja nuvem/COMO_COLOCAR_NA_NUVEM.txt.
"""
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
import traceback
import urllib.request
import webbrowser

APP_NOME = "Rei da Tilápia"
APP_ID = "ReiDaTilapia"
CONGELADO = getattr(sys, "frozen", False)
NO_WINDOWS = os.name == "nt"


# ---------------------------------------------------------------- pastas ----
def pasta_usuario():
    base = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), ".local", "share")
    d = os.path.join(base, APP_ID)
    os.makedirs(d, exist_ok=True)
    return d


PASTA = pasta_usuario()
os.environ.setdefault("REI_DADOS", os.path.join(PASTA, "dados"))
PASTA_LOGS = os.path.join(PASTA, "logs")
os.makedirs(PASTA_LOGS, exist_ok=True)
ARQ_LOG = os.path.join(PASTA_LOGS, "sistema.log")


def preparar_log():
    """No programa sem console, grava as mensagens num arquivo."""
    try:
        if os.path.exists(ARQ_LOG) and os.path.getsize(ARQ_LOG) > 5 * 1024 * 1024:
            shutil.move(ARQ_LOG, ARQ_LOG + ".1")
    except OSError:
        pass
    if CONGELADO or sys.stdout is None:
        f = open(ARQ_LOG, "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stderr = f
    print(f"\n===== {time.strftime('%Y-%m-%d %H:%M:%S')} iniciando =====")


preparar_log()

import servidor as SV  # noqa: E402  (precisa do REI_DADOS definido antes)
import agente_impressao as AG  # noqa: E402

NUVEM = AG.ler_config(PASTA)  # None = programa com servidor próprio, como sempre
URL = NUVEM["url"] if NUVEM else f"http://127.0.0.1:{SV.PORTA}"
PORTA_UNICA = 47831  # no modo nuvem: impede abrir o programa (e a impressão) duas vezes


# ------------------------------------------------------------- utilidades --
def mensagem(texto, titulo=APP_NOME, tipo="info", pergunta=False):
    """Caixa de mensagem nativa do Windows. Retorna True para Sim/OK."""
    print(f"[mensagem] {titulo}: {texto}")
    if not NO_WINDOWS:
        return True
    import ctypes
    icone = {"info": 0x40, "aviso": 0x30, "erro": 0x10}.get(tipo, 0x40)
    botoes = 0x4 if pergunta else 0x0
    r = ctypes.windll.user32.MessageBoxW(None, texto, titulo, icone | botoes | 0x10000)  # MB_SETFOREGROUND
    return r in (1, 6)


def escolher_pasta(titulo):
    """Janela do Windows para escolher uma pasta (sem dependências extras)."""
    if not NO_WINDOWS:
        return ""
    script = (
        "Add-Type -AssemblyName System.Windows.Forms;"
        "$f = New-Object System.Windows.Forms.FolderBrowserDialog;"
        f"$f.Description = '{titulo}';"
        "$f.ShowNewFolderButton = $false;"
        "$w = New-Object System.Windows.Forms.Form; $w.TopMost = $true;"
        "if ($f.ShowDialog($w) -eq 'OK') { [Console]::Out.Write($f.SelectedPath) }"
    )
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-STA", "-Command", script], capture_output=True, text=True,
                           creationflags=0x08000000, timeout=600)
        return r.stdout.strip()
    except Exception as e:
        print("escolher_pasta:", e)
        return ""


def ja_esta_aberto():
    if NUVEM:
        import socket
        try:
            with socket.create_connection(("127.0.0.1", PORTA_UNICA), timeout=1):
                return True
        except OSError:
            return False
    try:
        with urllib.request.urlopen(URL + "/api/config", timeout=2) as r:
            return "versao" in json.loads(r.read().decode("utf-8"))
    except Exception:
        return False


def pedir_para_mostrar():
    if NUVEM:
        import socket
        try:
            with socket.create_connection(("127.0.0.1", PORTA_UNICA), timeout=1) as c:
                c.sendall(b"mostrar")
        except OSError:
            pass
        return
    try:
        req = urllib.request.Request(URL + "/api/app/mostrar", data=b"{}", method="POST",
                                     headers={"Content-Type": "application/json"})
        urllib.request.urlopen(req, timeout=3).read()
    except Exception:
        pass


def manter_computador_acordado():
    """Impede o Windows de suspender enquanto o sistema atende os celulares (a tela ainda pode apagar)."""
    if NO_WINDOWS:
        import ctypes
        ctypes.windll.kernel32.SetThreadExecutionState(0x80000000 | 0x00000001)  # CONTINUOUS | SYSTEM_REQUIRED


# ------------------------------------------------ iniciar com o Windows ----
CHAVE_RUN = r"Software\Microsoft\Windows\CurrentVersion\Run"


def comando_programa(*extra):
    if CONGELADO:
        return f'"{sys.executable}" ' + " ".join(extra)
    return f'"{sys.executable}" "{os.path.abspath(__file__)}" ' + " ".join(extra)


def inicia_com_windows():
    if not NO_WINDOWS:
        return False
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, CHAVE_RUN) as k:
            winreg.QueryValueEx(k, APP_ID)
            return True
    except OSError:
        return False


def definir_inicio_windows(ligar):
    if not NO_WINDOWS:
        return
    import winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, CHAVE_RUN, 0, winreg.KEY_SET_VALUE) as k:
        if ligar:
            winreg.SetValueEx(k, APP_ID, 0, winreg.REG_SZ, comando_programa("--oculto").strip())
        else:
            try:
                winreg.DeleteValue(k, APP_ID)
            except OSError:
                pass


# ------------------------------------------------ importar versão antiga ----
def localizar_banco(pasta):
    for c in (os.path.join(pasta, "app", "dados"), os.path.join(pasta, "dados"), pasta):
        if os.path.isfile(os.path.join(c, "rei_da_tilapia.db")):
            return c
    return ""


def importar_dados(pasta_escolhida):
    origem = localizar_banco(pasta_escolhida)
    if not origem:
        mensagem("Não encontrei os dados nessa pasta.\n\nEscolha a pasta onde a versão anterior foi descompactada "
                 "(a que tem a pasta \"app\" e o arquivo INICIAR_SISTEMA.bat).", tipo="aviso")
        return False
    if os.path.abspath(origem) == os.path.abspath(SV.DADOS):
        mensagem("Essa já é a pasta de dados atual.", tipo="aviso")
        return False
    if not mensagem(f"Importar os dados de:\n{origem}\n\nOs dados atuais deste programa serão SUBSTITUÍDOS "
                    "(uma cópia de segurança é feita antes). Feche a versão anterior antes de continuar.\n\nContinuar?",
                    pergunta=True, tipo="aviso"):
        return False
    # cópia de segurança do que existe hoje
    stamp = time.strftime("%Y%m%d_%H%M%S")
    seguranca = os.path.join(SV.BACKUPS, f"antes_da_importacao_{stamp}.db")
    with SV.LOCK:
        atual = SV.conectar()
        try:
            dst = sqlite3.connect(seguranca)
            atual.backup(dst)
            dst.close()
            antigo = sqlite3.connect(os.path.join(origem, "rei_da_tilapia.db"))
            antigo.backup(atual)
            antigo.close()
        finally:
            atual.close()
        SV.iniciar_banco()  # aplica as atualizações de estrutura no banco importado
    for sub in ("midias", os.path.join("ia", "fotos"), os.path.join("ia", "modelos"), "ferramentas"):
        a = os.path.join(origem, sub)
        if os.path.isdir(a):
            b = os.path.join(SV.DADOS, sub)
            os.makedirs(b, exist_ok=True)
            for nome in os.listdir(a):
                src = os.path.join(a, nome)
                if os.path.isfile(src) and not os.path.exists(os.path.join(b, nome)):
                    shutil.copy2(src, b)
    if SV.MONITOR:
        threading.Thread(target=SV.MONITOR.sincronizar, daemon=True).start()
    mensagem("Dados importados com sucesso!\n\nEntre novamente com o seu usuário e senha da versão anterior.")
    return True


# ------------------------------------------------------------------ app ----
class Aplicativo:
    def __init__(self, oculto=False):
        self.oculto_inicial = oculto
        self.saindo = False
        self.janela = None
        self.icone = None
        self.info = {}
        self.srv = None
        self.modo_edge = None
        self.avisou_bandeja = False
        self.parar = threading.Event()

    # --- janela
    def mostrar(self):
        if self.janela is not None:
            try:
                self.janela.show()
                self.janela.restore()
                self.janela.on_top = True
                self.janela.on_top = False
                return
            except Exception as e:
                print("mostrar:", e)
        self.abrir_edge()

    def abrir_edge(self):
        """Plano B quando o WebView2 não existe: Edge em modo aplicativo."""
        candidatos = [
            os.path.join(os.environ.get("ProgramFiles(x86)", ""), "Microsoft", "Edge", "Application", "msedge.exe"),
            os.path.join(os.environ.get("ProgramFiles", ""), "Microsoft", "Edge", "Application", "msedge.exe"),
        ]
        edge = next((c for c in candidatos if c and os.path.isfile(c)), None)
        perfil = os.path.join(PASTA, "janela_edge")
        if edge:
            subprocess.Popen([edge, f"--app={URL}", f"--user-data-dir={perfil}", "--window-size=1280,820",
                              "--no-first-run", "--disable-features=Translate"])
        else:
            webbrowser.open(URL)

    def ao_fechar(self):
        if self.saindo:
            return True
        try:
            self.janela.hide()
        except Exception:
            return True
        if not self.avisou_bandeja and self.icone:
            self.avisou_bandeja = True
            try:
                self.icone.notify("O sistema continua funcionando para os celulares, pedidos e câmeras. "
                                  "Clique no ícone para abrir ou em Sair para encerrar.", APP_NOME)
            except Exception:
                pass
        return False  # cancela o fechamento

    # --- bandeja
    def criar_icone(self):
        import pystray
        from PIL import Image
        caminho = os.path.join(SV.STATIC, "icon-192.png")
        imagem = Image.open(caminho).convert("RGBA").resize((64, 64), Image.LANCZOS)
        M = pystray.MenuItem
        menu = pystray.Menu(
            M("Abrir o sistema", lambda *_: self.mostrar(), default=True),
            M("Abrir o cardápio dos clientes", lambda *_: webbrowser.open(URL + "/cardapio")),
            M("Endereço do sistema (nuvem)" if NUVEM else
              (lambda _: f"Celulares (Wi-Fi): {self.info.get('ip')}:{self.info.get('porta')}"), self.mostrar_enderecos),
            pystray.Menu.SEPARATOR,
            M("Iniciar junto com o Windows", self.alternar_inicio, checked=lambda _: inicia_com_windows()),
            M("Abrir pasta de dados e backups", lambda *_: self.abrir_pasta(SV.DADOS)),
            M("Importar dados da versão anterior…", self.importar),
            M("Ver registro de erros", lambda *_: self.abrir_pasta(ARQ_LOG)),
            pystray.Menu.SEPARATOR,
            M("Sair (encerrar o sistema)", self.sair),
        )
        self.icone = pystray.Icon(APP_ID, imagem, f"{APP_NOME} - impressão do caixa ligada" if NUVEM
                                  else f"{APP_NOME} - sistema ligado", menu)
        return self.icone

    def mostrar_enderecos(self, *_):
        if NUVEM:
            mensagem(f"O sistema está na nuvem:\n\n• Equipe e cardápio: {URL}\n• Cardápio: {URL}/cardapio\n\n"
                     "Este computador só imprime as comandas. Deixe o programa aberto durante o expediente.")
            return
        i = self.info
        mensagem("Endereços do sistema:\n\n"
                 f"• App Android (equipe): {i['ip']}:{i['porta']}\n"
                 f"• Navegador do celular (equipe): {i['rede']}\n"
                 f"• Cardápio (Wi-Fi do restaurante): {i['rede']}/cardapio\n\n"
                 "Os celulares precisam estar no mesmo Wi-Fi deste computador.\n"
                 "Para clientes fora do restaurante, use Cardápio online > Acesso pela internet.")

    def alternar_inicio(self, *_):
        try:
            definir_inicio_windows(not inicia_com_windows())
        except Exception as e:
            mensagem(f"Não foi possível alterar: {e}", tipo="erro")
        if self.icone:
            self.icone.update_menu()

    def abrir_pasta(self, caminho):
        if NO_WINDOWS:
            os.startfile(caminho)  # noqa
        else:
            print("abrir:", caminho)

    def importar(self, *_):
        def rodar():
            pasta = escolher_pasta("Escolha a pasta da versão anterior do Rei da Tilápia")
            if pasta and importar_dados(pasta):
                self.recarregar()
        threading.Thread(target=rodar, daemon=True).start()

    def recarregar(self):
        if self.janela is not None:
            try:
                self.janela.evaluate_js("localStorage.removeItem('rt_token'); location.reload();")
                self.mostrar()
            except Exception:
                pass

    def sair(self, *_):
        aviso = ("Encerrar o programa do caixa?\n\nO sistema na nuvem continua funcionando, mas as comandas "
                 "deixam de imprimir até você abrir o programa de novo." if NUVEM else
                 "Encerrar o sistema?\n\nOs celulares da equipe, os pedidos online e as câmeras "
                 "param de funcionar até você abrir o programa de novo.")
        if not mensagem(aviso, pergunta=True, tipo="aviso"):
            return
        self.encerrar()

    def encerrar(self):
        self.saindo = True
        self.parar.set()
        try:
            if self.icone:
                self.icone.stop()
        except Exception:
            pass
        try:
            if self.janela is not None:
                self.janela.destroy()
        except Exception:
            pass
        if self.srv is not None:
            SV.encerrar_servidor(self.srv)
        # garante o fim do processo mesmo se alguma biblioteca segurar
        threading.Timer(3, lambda: os._exit(0)).start()

    # --- primeira execução
    def primeira_execucao(self):
        marca = os.path.join(PASTA, "primeira_execucao.ok")
        if os.path.exists(marca):
            return
        with open(marca, "w") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S"))
        try:
            definir_inicio_windows(True)
        except Exception:
            pass
        time.sleep(2.5)
        if mensagem("Bem-vindo ao sistema Rei da Tilápia!\n\n"
                    "Você já usava a versão anterior (a que abria pelo INICIAR_SISTEMA.bat)?\n\n"
                    "Clique em SIM para trazer seus produtos, vendas e usuários.\n"
                    "Clique em NÃO para começar do zero (usuário: admin, senha: admin123).",
                    pergunta=True):
            pasta = escolher_pasta("Escolha a pasta da versão anterior do Rei da Tilápia")
            if pasta and importar_dados(pasta):
                self.recarregar()

    # --- execução
    def iniciar_modo_nuvem(self):
        """Sem servidor aqui: só a impressão das comandas (e a janela do site)."""
        import socket
        trava = socket.socket()
        try:
            trava.bind(("127.0.0.1", PORTA_UNICA))
        except OSError:
            return False
        trava.listen(2)
        self.trava = trava

        def ouvir():
            while True:
                try:
                    conn, _ = trava.accept()
                    conn.close()
                    self.mostrar()
                except OSError:
                    return
        threading.Thread(target=ouvir, daemon=True).start()
        self.agente = AG.Agente(NUVEM["url"], NUVEM["chave"], NUVEM.get("impressora", ""))
        self.agente.iniciar_em_segundo_plano()
        return True

    def executar(self, sem_interface=False):
        if NUVEM:
            if not self.iniciar_modo_nuvem():
                return 0
            manter_computador_acordado()
            print("modo nuvem:", URL)
        else:
            try:
                self.srv, self.info = SV.iniciar_servidor()
            except OSError as e:
                print("porta ocupada:", e)
                mensagem(f"A porta {SV.PORTA} está sendo usada por outro programa.\n\n"
                         "Feche a versão anterior do sistema (janela preta) e abra de novo.", tipo="erro")
                return 1
            SV.APP["desktop"] = True
            manter_computador_acordado()
            SV.APP["mostrar"] = self.mostrar
            if not sem_interface:
                SV.APP["encerrar"] = self.encerrar  # usado pela atualização
            print("servidor ligado:", self.info)
        if sem_interface:
            try:
                while not self.parar.wait(3600):
                    pass
            except KeyboardInterrupt:
                pass
            if self.srv is not None:
                SV.encerrar_servidor(self.srv)
            return 0

        icone = self.criar_icone()
        icone.run_detached()
        if NO_WINDOWS and not NUVEM:
            threading.Thread(target=self.primeira_execucao, daemon=True).start()

        try:
            import webview
            try:
                webview.settings["ALLOW_DOWNLOADS"] = True
                webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
            except Exception:
                pass
            self.janela = webview.create_window(
                f"{APP_NOME} · Sistema de Gestão", URL, width=1320, height=860, min_size=(900, 600),
                hidden=self.oculto_inicial, background_color="#3B2314", text_select=True)
            self.janela.events.closing += self.ao_fechar
            webview.start(gui="edgechromium" if NO_WINDOWS else None, private_mode=False,
                          storage_path=os.path.join(PASTA, "janela"),
                          icon=os.path.join(SV.STATIC, "favicon.ico" if NO_WINDOWS else "icon-192.png"))  # Windows exige .ico
            # webview.start só volta quando a janela é destruída
            if not self.saindo:
                self.janela = None
                raise RuntimeError("janela encerrada")
        except Exception as e:
            if self.saindo:
                return 0
            print("Janela nativa indisponível, usando Edge:", repr(e))
            traceback.print_exc()
            self.janela = None
            self.modo_edge = True
            if not self.oculto_inicial:
                self.abrir_edge()
            while not self.parar.wait(1):
                pass
        return 0


def principal():
    args = sys.argv[1:]
    if ja_esta_aberto():
        if "--oculto" not in args:
            pedir_para_mostrar()
        return 0
    app = Aplicativo(oculto="--oculto" in args)
    try:
        return app.executar(sem_interface="--servidor" in args)
    except Exception:
        traceback.print_exc()
        mensagem(f"Erro inesperado. Detalhes em:\n{ARQ_LOG}", tipo="erro")
        return 1
    finally:
        os._exit(0)


if __name__ == "__main__":
    sys.exit(principal())
