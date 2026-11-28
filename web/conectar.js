/* Porta de entrada do GitHub Pages: leva o aparelho até o sistema que roda no computador do caixa.
 * Assim o que é feito pelo link e no programa fica no mesmo banco de dados, em tempo real.
 *
 * De onde vem o endereço do caixa:
 *   1. ?servidor=...  (QR Code de Sistema e backup > Link do site)  -> pede confirmação
 *   2. o último endereço confirmado neste aparelho
 *   3. conexao.json   (endereço fixo, definido no repositório)
 */
"use strict";
(() => {
  const CHAVE = "rei_da_tilapia_servidor";
  const cardapio = document.body.dataset.pagina === "cardapio";
  const params = new URLSearchParams(location.search);
  const caixa = document.getElementById("conteudo");

  const guardado = () => { try { return localStorage.getItem(CHAVE) || ""; } catch (e) { return ""; } };
  const guardar = (v) => { try { localStorage.setItem(CHAVE, v); } catch (e) { /* navegação privada */ } };

  // endereço da rede local (Wi-Fi): só nele aceitamos http sem cadeado
  function redeLocal(host) {
    if (host === "localhost") return true;
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (!m || m.slice(1).some((n) => Number(n) > 255)) return false;
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
  }

  function normalizar(texto) {
    let s = String(texto || "").trim();
    if (!s) return "";
    try {
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
        const host = s.split(/[/:?#]/)[0];
        s = (redeLocal(host) ? "http://" : "https://") + s;
      }
      const u = new URL(s);
      if (u.username || u.password || !["http:", "https:"].includes(u.protocol)) return "";
      if (u.protocol === "http:" && !redeLocal(u.hostname)) return "";
      if (u.hostname === location.hostname && !redeLocal(u.hostname)) return "";
      if (!u.hostname.includes(".") && u.hostname !== "localhost") return "";
      return u.origin;
    } catch (e) {
      return "";
    }
  }

  function destino(servidor) {
    if (!cardapio) return `${servidor}/`;
    const q = new URLSearchParams();
    for (const k of ["mesa", "pedido"]) if (params.get(k)) q.set(k, params.get(k));
    return `${servidor}/cardapio${q.toString() ? "?" + q : ""}`;
  }

  // monta a tela sem interpretar texto como HTML
  function tela(...partes) {
    caixa.replaceChildren(...partes.filter(Boolean));
  }
  function el(tipo, texto, atributos = {}) {
    const e = document.createElement(tipo);
    if (texto) e.textContent = texto;
    Object.assign(e, atributos);
    return e;
  }

  const abrir = (servidor) => location.assign(destino(servidor));

  function confirmar(servidor) {
    const host = el("p", new URL(servidor).host, { className: "host" });
    tela(
      el("h1", "Conectar ao restaurante?"),
      el("p", "Este aparelho vai abrir o sistema do computador neste endereço:"),
      host,
      el("p", "Confirme somente se você leu o QR Code na tela do caixa ou recebeu o link do administrador."),
      el("button", "Conectar", { className: "principal", onclick: () => { guardar(servidor); abrir(servidor); } }),
      el("button", "Cancelar", { onclick: () => location.assign(location.pathname) }),
    );
  }

  function abrindo(servidor) {
    let restam = 3;
    const aviso = el("p", `Abrindo em ${restam}…`);
    const relogio = setInterval(() => {
      restam -= 1;
      aviso.textContent = restam > 0 ? `Abrindo em ${restam}…` : "Abrindo…";
      if (restam <= 0) { clearInterval(relogio); abrir(servidor); }
    }, 1000);
    const local = redeLocal(new URL(servidor).hostname);
    tela(
      el("h1", cardapio ? "Abrindo o cardápio" : "Abrindo o sistema do restaurante"),
      el("p", new URL(servidor).host, { className: "host" }),
      aviso,
      el("button", "Abrir agora", { className: "principal", onclick: () => { clearInterval(relogio); abrir(servidor); } }),
      cardapio ? null : el("button", "Trocar o endereço", { onclick: () => { clearInterval(relogio); formulario(); } }),
      el("small", local ? "Conecte o celular ao Wi-Fi do restaurante." : "Se não abrir, confira se o computador do caixa está ligado e leia o QR Code de novo."),
    );
  }

  function formulario() {
    if (cardapio) {
      tela(el("h1", "Cardápio indisponível por este link"), el("p", "Peça o QR Code da mesa ao garçom."));
      return;
    }
    const campo = el("input", "", { placeholder: "Endereço do caixa, ex.: 192.168.0.10:8080", autocapitalize: "none" });
    const erro = el("p", "", { className: "erro" });
    const demo = el("a", "Ver demonstração (dados só neste aparelho, não chega ao caixa)", { href: "demo.html" });
    const rodape = el("p");
    rodape.append(demo);
    tela(
      el("h1", "Conectar ao computador do caixa"),
      el("p", "No computador do caixa abra Sistema e backup > Link do site e leia o QR Code com a câmera deste celular. Ou digite o endereço:"),
      campo,
      erro,
      el("button", "Conectar", {
        className: "principal",
        onclick: () => {
          const s = normalizar(campo.value);
          if (!s) { erro.textContent = "Endereço inválido. Fora do Wi-Fi do restaurante o endereço precisa começar com https://"; return; }
          confirmar(s);
        },
      }),
      rodape,
    );
  }

  async function iniciar() {
    let fixo = "";
    try {
      const r = await fetch("conexao.json", { cache: "no-store" });
      if (r.ok) fixo = normalizar((await r.json()).servidor);
    } catch (e) { /* sem endereço fixo */ }
    const pedido = params.get("servidor");
    if (pedido !== null) {
      const s = normalizar(pedido);
      if (!s) return formulario();
      if (s === guardado() || s === fixo) { guardar(s); return abrir(s); }
      return confirmar(s);
    }
    if (params.has("trocar")) return formulario();
    const atual = normalizar(guardado()) || fixo;
    return atual ? abrindo(atual) : formulario();
  }

  // voltar do navegador não deve reaproveitar uma contagem antiga
  window.addEventListener("pageshow", (e) => { if (e.persisted) formulario(); });
  iniciar();
})();
