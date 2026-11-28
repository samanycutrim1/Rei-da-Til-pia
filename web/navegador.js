/* Rei da Tilápia · versão no navegador (GitHub Pages)
 *
 * O GitHub Pages só serve arquivos. Aqui o MESMO servidor.py do programa instalado roda dentro do
 * navegador (Pyodide) e as chamadas "/api/..." da tela são respondidas por ele. Os dados ficam
 * guardados no próprio navegador (IndexedDB): cada aparelho tem o seu banco.
 */
"use strict";
(() => {
  const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.28.3/full/";
  const PASTA = "/rei_da_tilapia_web";
  const BASE = new URL(".", location.href).href.replace(/\/$/, "");
  const fetchOriginal = window.fetch.bind(window);
  const midias = new Map(); // nome do arquivo -> blob:
  const TIPOS = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", webm: "video/webm", mov: "video/mp4" };
  let py = null;
  let motor = null;

  // ------------------------------------------------------------ avisos na tela
  function aviso(texto, erro) {
    let el = document.getElementById("rei-web-aviso");
    if (!texto) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement("div");
      el.id = "rei-web-aviso";
      el.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:99999;margin:auto;max-width:520px;padding:12px 16px;border-radius:12px;font:600 14px/1.4 system-ui,sans-serif;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.25)";
      document.body.appendChild(el);
    }
    el.style.background = erro ? "#8f1d14" : "#3b2112";
    el.style.color = "#fff";
    el.textContent = texto;
  }

  function faixaDemonstracao() {
    const f = document.createElement("div");
    f.style.cssText = "background:#ffe8a3;color:#3b2112;font:600 13px/1.4 system-ui,sans-serif;text-align:center;padding:10px 14px";
    f.textContent = "DEMONSTRAÇÃO: o que é feito aqui fica somente neste aparelho e NÃO chega ao caixa. ";
    if (!/cardapio/.test(location.pathname)) {
      const a = document.createElement("a");
      a.href = "index.html?trocar=1";
      a.textContent = "Conectar ao caixa";
      a.style.color = "#8f1d14";
      f.appendChild(a);
    }
    document.body.prepend(f);
  }

  // ------------------------------------------------------------- motor Python
  const sincronizar = (doNavegador) => new Promise((ok, falha) => py.FS.syncfs(doNavegador, (e) => (e ? falha(e) : ok())));

  let fila = Promise.resolve();
  function comTrava(fn) {
    // várias abas abertas usam o mesmo banco: uma operação por vez
    if (navigator.locks) return navigator.locks.request("rei-da-tilapia-dados", fn);
    const r = fila.then(fn);
    fila = r.catch(() => {});
    return r;
  }

  function carregarScript(src) {
    return new Promise((ok, falha) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = ok;
      s.onerror = () => falha(new Error("Não foi possível baixar o motor do sistema. Verifique a internet."));
      document.head.appendChild(s);
    });
  }

  async function iniciarMotor() {
    aviso("Preparando o sistema no navegador… (na primeira vez pode levar até 1 minuto)");
    await carregarScript(PYODIDE + "pyodide.js");
    py = await window.loadPyodide({ indexURL: PYODIDE });
    await py.loadPackage(["sqlite3", "hashlib", "tzdata"].filter((p) => p in (py.lockfile?.packages || { sqlite3: 1 })));
    py.FS.mkdirTree("/rei_app");
    for (const nome of ["servidor.py", "ia_cameras.py", "impressora.py", "motor_web.py"]) {
      const r = await fetchOriginal(`py/${nome}`, { cache: "no-cache" });
      if (!r.ok) throw new Error(`Arquivo do sistema não encontrado: ${nome}`);
      py.FS.writeFile(`/rei_app/${nome}`, await r.text());
    }
    py.FS.mkdirTree(PASTA);
    py.FS.mount(py.FS.filesystems.IDBFS, {}, PASTA);
    await comTrava(async () => {
      await sincronizar(true);
      py.runPython(`import os, sys\nos.environ["REI_DADOS"] = "${PASTA}/dados"\nsys.path.insert(0, "/rei_app")`);
      motor = py.pyimport("motor_web");
      motor.iniciar();
      await sincronizar(false);
    });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    aviso("");
  }

  const pronto = iniciarMotor().catch((e) => {
    console.error(e);
    aviso(`O sistema não conseguiu iniciar: ${e.message} Recarregue a página.`, true);
    throw e;
  });
  pronto.catch(() => {});

  function urlMidia(nome) {
    if (!midias.has(nome)) {
      try {
        const dados = py.FS.readFile(`${PASTA}/dados/midias/${nome}`);
        const tipo = TIPOS[nome.split(".").pop().toLowerCase()] || "application/octet-stream";
        midias.set(nome, URL.createObjectURL(new Blob([dados], { type: tipo })));
      } catch (e) {
        return `midia/${nome}`;
      }
    }
    return midias.get(nome);
  }

  async function chamar(metodo, caminho, cabecalhos, corpo) {
    await pronto;
    const bytes = corpo == null ? new Uint8Array(0) : new Uint8Array(await new Response(corpo).arrayBuffer());
    return comTrava(async () => {
      await sincronizar(true);
      const proxy = motor.atender(metodo, caminho, JSON.stringify(cabecalhos || {}), bytes);
      const [status, cab, conteudo] = proxy.toJs();
      proxy.destroy();
      if (metodo !== "GET") await sincronizar(false);
      const headers = JSON.parse(cab);
      let body = conteudo;
      if ((headers["content-type"] || "").startsWith("application/json")) {
        body = new TextDecoder().decode(conteudo).replace(/\/midia\/([A-Za-z0-9_-]+\.[a-z0-9]+)/g, (_, n) => urlMidia(n));
      }
      return { status, headers, body };
    });
  }

  window.fetch = async (entrada, opcoes = {}) => {
    if (typeof entrada !== "string" || !entrada.startsWith("/api/")) return fetchOriginal(entrada, opcoes);
    const r = await chamar(opcoes.method || "GET", entrada, opcoes.headers, opcoes.body);
    return new Response(r.body, { status: r.status, headers: r.headers });
  };

  // envio de fotos e vídeos (a tela usa XMLHttpRequest para mostrar o progresso)
  class XHR {
    constructor() { this.upload = {}; this.cab = {}; this.status = 0; this.responseText = ""; }
    open(metodo, url) { this.metodo = metodo; this.url = url; }
    setRequestHeader(k, v) { this.cab[k] = v; }
    send(corpo) {
      chamar(this.metodo, this.url, this.cab, corpo).then((r) => {
        this.status = r.status;
        this.responseText = typeof r.body === "string" ? r.body : "";
        if (this.upload.onprogress) this.upload.onprogress({ lengthComputable: true, loaded: 1, total: 1 });
        if (this.onload) this.onload();
      }, () => this.onerror && this.onerror());
    }
  }

  function salvarArquivo(nome, conteudo, tipo) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  async function baixar(caminho, token) {
    const r = await chamar("GET", caminho, { "X-Token": token });
    if (r.status !== 200) {
      let msg = "Não foi possível gerar o arquivo.";
      try { msg = JSON.parse(r.body).erro || msg; } catch (e) { /* */ }
      throw new Error(msg);
    }
    const nome = /filename="([^"]+)"/.exec(r.headers["content-disposition"] || "");
    salvarArquivo(nome ? nome[1] : "arquivo", r.body, r.headers["content-type"]);
  }

  async function restaurar(campo) {
    const arq = campo.files && campo.files[0];
    campo.value = "";
    if (!arq) return;
    if (!confirm(`Substituir TODOS os dados deste navegador pelos do arquivo "${arq.name}"?`)) return;
    try {
      await pronto;
      const bytes = new Uint8Array(await arq.arrayBuffer());
      await comTrava(async () => {
        await sincronizar(true);
        const erro = motor.restaurar(bytes);
        if (erro) throw new Error(erro);
        await sincronizar(false);
      });
      alert("Cópia restaurada. Entre novamente com um usuário dessa cópia.");
      location.reload();
    } catch (e) {
      alert(e.message);
    }
  }

  const htmlSistema = () => `
    <div class="card"><div class="card-cab"><h3>Versão no navegador (GitHub Pages)</h3></div><div class="card-corpo pilha" style="gap:8px">
      <div class="aviso">Os dados ficam <b>somente neste navegador, neste aparelho</b>. Celulares e outros computadores não compartilham as vendas. Limpar os dados do navegador apaga tudo: baixe a cópia de segurança com frequência.</div>
      <div class="small">Para usar vários aparelhos ao mesmo tempo, receber pedidos de clientes e usar as câmeras, instale o programa para Windows.</div>
    </div></div>
    <div class="card"><div class="card-cab"><h3>Backup dos dados</h3></div><div class="card-corpo pilha" style="gap:10px">
      <div><button class="btn btn-escuro" onclick="baixar('/api/backup')">Baixar cópia de segurança agora</button></div>
      <label class="campo">Restaurar uma cópia (arquivo .db, também serve o do programa instalado; fotos não vão junto)
        <input class="inp" type="file" accept=".db" onchange="REI_WEB.restaurar(this)"></label>
    </div></div>`;

  window.REI_WEB = { base: BASE, XHR, baixar, restaurar, htmlSistema };
  document.addEventListener("DOMContentLoaded", faixaDemonstracao);
})();
