/* Rei da Tilápia · Sistema de Gestão (front-end) */
"use strict";

// ------------------------------------------------------------ utilidades --
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const moedaFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const R = (c) => moedaFmt.format((c || 0) / 100);
const N = (n) => (n || 0).toLocaleString("pt-BR");
const centParaTexto = (c) => ((c || 0) / 100).toFixed(2).replace(".", ",");
function parseMoeda(s) {
  s = String(s ?? "").trim().replace(/[R$\s]/g, "");
  if (!s) return 0;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return isFinite(n) ? Math.round(n * 100) : NaN;
}
function dataISO(d = new Date()) {
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
const dataBR = (s) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "");
const horaBR = (s) => (s ? s.slice(11, 16) : "");
function store(k, v) {
  try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; }
}

function toast(msg, erro = false) {
  if (!msg) return;
  const t = $("#toast");
  t.textContent = msg;
  t.className = "vis" + (erro ? " erro-t" : "");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.className = ""), erro ? 4200 : 2600);
}

const ICONES = {
  calculadora: '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M8.5 6.5h7M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01M8.5 15h.01M12 15h.01M15.5 15v3M8.5 18h.01M12 18h.01"/>',
  painel: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  vender: '<path d="M6 6h15l-1.5 9h-12z"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M6 6 5 3H2"/>',
  vendas: '<path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/>',
  resumo: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  produtos: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  financeiro: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/>',
  usuarios: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.5 3.3-5.5 6.5-5.5s5.9 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .7 3.2 2.5 3.5 5.2"/>',
  sistema: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  pedidos: '<path d="M6 7h12l-1 13H7z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
  camera: '<path d="M3 7h13a2 2 0 0 1 2 2v1l3-2v8l-3-2v1a2 2 0 0 1-2 2H3z"/><circle cx="9" cy="12" r="2.5"/>',
  cardapio: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M9 8h6M9 12h6"/>',
  descarte: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
  mesas: '<path d="M3 9h18M5 9l-1 11M19 9l1 11M12 9v8M8 17h8M7 5h10"/>',
  mais: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
};
const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONES[n] || ""}</svg>`;

// ------------------------------------------------------------------- API --
const S = {
  token: store("rt_token"),
  usuario: null,
  config: { categorias: [], pagamentos: [] },
  tela: null,
  navegacao: 0, // muda a cada troca de tela
  produtos: [],
  carrinho: {}, // produto_id -> qtd
  pdvCat: "Todos",
  pdvBusca: "",
  pag: null,
  mesa: "",
  cliente: "", // nome do cliente na mesa
  destino: "", // número da mesa ou "balcao"
  pagarAgora: true,
  obs: "",
  obsBar: "",
  desconto: "",
  brinde: {}, // produto_id -> qtd que sai como brinde (0..qtd no carrinho)
  brindeMotivo: "",
  periodo: { de: dataISO(), ate: dataISO(), atalho: "hoje" },
  timer: null,
};

const SEMPRE_VALEM = ["/api/pedidos/resumo", "/api/eu", "/api/config"];
const telaTrocada = () => Object.assign(new Error(""), { telaTrocada: true });

async function api(metodo, caminho, corpo) {
  const navegacao = S.navegacao;
  const opt = { method: metodo, headers: {} };
  if (S.token) opt.headers["X-Token"] = S.token;
  if (corpo !== undefined) {
    opt.headers["Content-Type"] = "application/json";
    opt.body = JSON.stringify(corpo);
  }
  // só consultas têm tempo limite: interromper um envio poderia fazer o pedido ser lançado duas vezes
  let relogio = null;
  if (metodo === "GET" && !caminho.startsWith("/api/ia/") && window.AbortController) {
    const corte = new AbortController();
    opt.signal = corte.signal;
    relogio = setTimeout(() => corte.abort(), 20000);
  }
  let resp, dados = {};
  try {
    resp = await fetch(caminho, opt);
    try { dados = await resp.json(); } catch (e) { if (opt.signal?.aborted) throw e; /* vazio */ }
  } catch (e) {
    throw new Error("Sem conexão com o computador do caixa. Verifique o Wi-Fi e se o sistema está aberto.");
  } finally {
    clearTimeout(relogio);
  }
  if (metodo === "GET" && navegacao !== S.navegacao && !SEMPRE_VALEM.includes(caminho)) throw telaTrocada();
  if (resp.status === 401 && caminho !== "/api/login") {
    sair(true);
    throw new Error(dados.erro || "Sessão expirada.");
  }
  if (resp.status === 428) {
    S.usuario && (S.usuario.trocar_senha = true);
    render();
    throw new Error(dados.erro);
  }
  if (!resp.ok) throw new Error(dados.erro || "Erro inesperado.");
  return dados;
}

function baixar(caminho) {
  if (window.REI_WEB) return REI_WEB.baixar(caminho, S.token).catch((e) => toast(e.message, true));
  const sep = caminho.includes("?") ? "&" : "?";
  const a = document.createElement("a");
  a.href = `${caminho}${sep}token=${encodeURIComponent(S.token)}`;
  a.download = "";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const isAdmin = () => S.usuario && S.usuario.perfil === "admin";
const isCaixa = () => S.usuario && S.usuario.perfil === "caixa"; // só cobrança
const podePedir = () => !isCaixa();
// valores das comandas e cobrança: todos menos o perfil "só pedidos" (o financeiro é só do administrador)
const vePrecos = () => !!S.usuario && S.usuario.perfil !== "pedidos";
const PERFIS = { funcionario: "Atendente (pedidos e cobrança)", pedidos: "Só pedidos (sem valores)", caixa: "Só cobrança", admin: "Administrador" };
const nomePerfil = () => ({ admin: "Administrador", caixa: "Cobrança", pedidos: "Pedidos" }[S.usuario?.perfil] || "Atendente");

const SETORES = { cozinha: { nome: "Cozinha", icone: "🍳" }, bar: { nome: "Bar", icone: "🍺" } };
const tagSetor = (s) => (SETORES[s] ? `<span class="tag setor-${s}">${SETORES[s].icone} ${SETORES[s].nome}</span>` : "");
const tituloSetor = (s) => (SETORES[s] ? `<div class="grupo-setor setor-${s}">${SETORES[s].icone} ${SETORES[s].nome}</div>` : '<div class="grupo-setor">Outros</div>');

// ----------------------------------------------------------------- telas --
const TELAS = [
  { id: "painel", titulo: "Painel", icone: "painel", admin: true },
  { id: "mesas", titulo: "Mesas", icone: "mesas", caixa: true },
  { id: "pdv", titulo: "Novo pedido", curto: "Pedir", icone: "vender" },
  { id: "pedidos", titulo: "Pedidos", icone: "pedidos" },
  { id: "cardapio-ver", titulo: "Cardápio / QR Code", curto: "Cardápio", icone: "cardapio", func: true },
  { id: "vendas", titulo: "Vendas", icone: "vendas", admin: true },
  { id: "descartes", titulo: "Pedidos errados / descartes", curto: "Descartes", icone: "descarte", admin: true },
  { id: "produtos", titulo: "Produtos e estoque", curto: "Estoque", icone: "produtos", admin: true },
  { id: "cardapio-online", titulo: "Cardápio online", icone: "cardapio", admin: true },
  { id: "auditoria", titulo: "Auditoria IA (câmeras)", curto: "Auditoria", icone: "camera", admin: true },
  { id: "financeiro", titulo: "Financeiro", icone: "financeiro", admin: true },
  { id: "calculadora", titulo: "Calculadora de preços", curto: "Calculadora", icone: "calculadora", admin: true },
  { id: "usuarios", titulo: "Usuários", icone: "usuarios", admin: true },
  { id: "sistema", titulo: "Sistema e backup", icone: "sistema", admin: true },
];
const telasDoPerfil = () => TELAS.filter((t) => (isCaixa() ? t.caixa : isAdmin() ? !t.func : !t.admin))
  .filter((t) => !(window.REI_WEB && t.id === "auditoria")); // câmeras só no programa instalado
const telasBaixo = () => (isCaixa() ? ["mesas"] : isAdmin() ? ["painel", "mesas", "pdv", "pedidos"] : ["mesas", "pdv", "pedidos", "cardapio-ver"]);
const rotuloMesa = (m) => (/^\d+$/.test(m || "") ? `Mesa ${m}` : m || "");
const tempoTxt = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}min`);
const badge = (id) => (id === "pedidos" ? `<span class="badge-ped ${S.novos ? "" : "hidden"}">${S.novos || ""}</span>`
  : id === "descartes" ? `<span class="badge-ped badge-erro ${S.errosPend ? "" : "hidden"}">${S.errosPend || ""}</span>` : "");

function ir(id) {
  S.tela = id;
  store("rt_tela", id);
  fecharModal();
  render();
  window.scrollTo(0, 0);
}

function render() {
  clearInterval(S.timer);
  S.navegacao++;
  S.revVista = S.rev; // a tela que vai ser desenhada já vem com os dados atuais
  const app = $("#app");
  if (!S.usuario) return renderLogin(app);
  if (S.usuario.trocar_senha) return renderTrocaObrigatoria(app);
  const telas = telasDoPerfil();
  if (!telas.find((t) => t.id === S.tela)) S.tela = isAdmin() ? "painel" : "mesas";
  const tela = telas.find((t) => t.id === S.tela);
  const navLat = telas.map((t, i) => {
    const sep = isAdmin() && i === 1 ? '<div class="sep">Operação</div>' : isAdmin() && t.id === "cardapio-online" ? '<div class="sep">Administração</div>' : "";
    return `${sep}<button class="${t.id === S.tela ? "ativo" : ""}" onclick="ir('${t.id}')">${ic(t.icone)}${t.titulo}${badge(t.id)}</button>`;
  }).join("");
  const baixo = telasBaixo();
  const navBaixo = baixo.map((id) => {
    const t = TELAS.find((x) => x.id === id);
    return `<button class="${id === S.tela ? "ativo" : ""}" onclick="ir('${id}')"><span class="ic-wrap">${ic(t.icone)}${badge(id)}</span>${t.curto || t.titulo}</button>`;
  }).join("") + `<button class="${!baixo.includes(S.tela) ? "ativo" : ""}" onclick="menuMais()"><span class="ic-wrap">${ic("mais")}${badge("descartes")}</span>Mais</button>`;
  app.innerHTML = `
  <div class="shell">
    <aside class="lateral">
      <div class="marca"><img src="/logo.jpg" alt="Rei da Tilápia"></div>
      <nav class="nav">${navLat}</nav>
      <div class="rodape">
        <div class="quem">${esc(S.usuario.nome)}</div>
        <div class="perfil">${nomePerfil()}</div>
        <div class="acoes"><button onclick="modalSenha()">Minha senha</button><button onclick="sair()">Sair</button></div>
      </div>
    </aside>
    <div class="principal">
      <div class="topo-movel">
        <img src="/icon-64.png" alt="">
        <div class="t">Rei da Tilápia<span>${esc(S.usuario.nome)} · ${isAdmin() ? "Admin" : nomePerfil()}</span></div>
      </div>
      <div class="topo"><h2>${tela.titulo}</h2><div class="dir" id="topo-dir"></div></div>
      <main class="conteudo" id="conteudo"><div class="vazio">Carregando…</div></main>
    </div>
    <nav class="nav-baixo">${navBaixo}</nav>
  </div>`;
  iniciarAlertaPedidos();
  VIEWS[S.tela]().catch((e) => {
    if (!e.telaTrocada && $("#conteudo")) $("#conteudo").innerHTML = `<div class="erro">${esc(e.message)}</div><button class="btn btn-pri" onclick="render()">Tentar de novo</button>`;
  });
}

function menuMais() {
  const extras = telasDoPerfil().filter((t) => !telasBaixo().includes(t.id));
  abrirModal("Menu", `
    <div class="pilha" style="gap:8px">
      ${extras.map((t) => `<button class="btn btn-bloco" style="justify-content:flex-start" onclick="ir('${t.id}')">${ic(t.icone).replace("<svg", '<svg width="20" height="20"')} ${t.titulo}${badge(t.id)}</button>`).join("")}
      <button class="btn btn-bloco" style="justify-content:flex-start" onclick="modalSenha()">Trocar minha senha</button>
      <button class="btn btn-bloco btn-perigo" style="justify-content:flex-start" onclick="sair()">Sair (${esc(S.usuario.nome)})</button>
    </div>`, "");
}

// ----------------------------------------------------------------- modal --
function abrirModal(titulo, corpo, rodape, largo = false) {
  S.modal = null; // só as janelas de mesa se atualizam sozinhas (marcadas por quem as abre)
  $("#modal-raiz").innerHTML = `
  <div class="fundo-modal" onmousedown="if(event.target===this)fecharModal()">
    <div class="modal ${largo ? "largo" : ""}" role="dialog" aria-modal="true">
      <div class="modal-cab"><h3>${titulo}</h3><button class="x" onclick="fecharModal()" aria-label="Fechar">×</button></div>
      <div class="modal-corpo">${corpo}</div>
      ${rodape ? `<div class="modal-rod">${rodape}</div>` : ""}
    </div>
  </div>`;
  const f = $("#modal-raiz input:not([type=checkbox]), #modal-raiz select");
  if (f && window.innerWidth > 860) setTimeout(() => f.focus(), 30);
}
function fecharModal() { S.modal = null; $("#modal-raiz").innerHTML = ""; }
function erroModal(msg) {
  let e = $("#modal-raiz .erro");
  if (!e) {
    e = document.createElement("div");
    e.className = "erro";
    $("#modal-raiz .modal-corpo").prepend(e);
  }
  e.textContent = msg;
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fecharModal(); });

async function executar(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { if (!e.telaTrocada) $("#modal-raiz .modal") ? erroModal(e.message) : toast(e.message, true); }
  finally { if (btn) btn.disabled = false; }
}

// ----------------------------------------------------------------- login --
// quem abre o link no computador (Windows) ou no celular (Android) recebe o link de download certo;
// dentro do programa instalado ou do aplicativo Android não aparece
function linkBaixarPrograma() {
  const site = S.config && S.config.site;
  if (!site || window.AndroidApp || S.config.desktop || window.REI_WEB) return "";
  const ua = navigator.userAgent;
  const link = /Android/i.test(ua) ? `<a href="${esc(site)}app/ReiDaTilapia.apk">📲 Baixar o aplicativo para Android</a>`
    : /Windows/i.test(ua) ? `<a href="${esc(site)}baixar.html" target="_blank" rel="noopener">💻 Baixar o programa para Windows</a>` : "";
  return link ? `<div class="baixar-programa small">${link}</div>` : "";
}

function renderLogin(app) {
  app.innerHTML = `
  <div class="login">
    <div class="login-card">
      <img src="/logo.jpg" alt="Rei da Tilápia">
      <h1>Sistema de Gestão</h1>
      <div class="muted small">Entre com seu usuário e senha</div>
      <form id="f-login">
        <div id="login-erro"></div>
        <label class="campo">Usuário<input class="inp" name="login" autocomplete="username" autocapitalize="none" required></label>
        <label class="campo">Senha<input class="inp" name="senha" type="password" autocomplete="current-password" required></label>
        <button class="btn btn-pri btn-bloco" type="submit">Entrar</button>
        ${window.AndroidApp ? `<button class="btn btn-bloco" type="button" onclick="AndroidApp.alterarServidor()">Alterar endereço do computador</button>` : ""}
      </form>
      ${linkBaixarPrograma()}
    </div>
  </div>`;
  const f = $("#f-login");
  f.login.focus();
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const b = f.querySelector("button");
    b.disabled = true;
    try {
      const r = await api("POST", "/api/login", { login: f.login.value, senha: f.senha.value });
      S.token = r.token;
      store("rt_token", r.token);
      S.usuario = r.usuario;
      S.tela = store("rt_tela");
      S.carrinho = {}; S.brinde = {}; S.brindeMotivo = ""; S.destino = ""; S.mesa = "";
      render();
    } catch (e) {
      $("#login-erro").innerHTML = `<div class="erro">${esc(e.message)}</div>`;
      b.disabled = false;
    }
  };
}

function renderTrocaObrigatoria(app) {
  app.innerHTML = `
  <div class="login">
    <div class="login-card">
      <img src="/logo.jpg" alt="">
      <h1>Crie uma nova senha</h1>
      <div class="muted small">Olá, ${esc(S.usuario.nome)}! Por segurança, troque a senha provisória antes de continuar.</div>
      <form id="f-troca">
        <div id="troca-erro"></div>
        <label class="campo">Senha atual (provisória)<input class="inp" name="atual" type="password" required></label>
        <label class="campo">Nova senha (mín. 6 caracteres)<input class="inp" name="nova" type="password" minlength="6" required></label>
        <label class="campo">Repita a nova senha<input class="inp" name="rep" type="password" required></label>
        <button class="btn btn-pri btn-bloco" type="submit">Salvar e continuar</button>
        <button class="btn btn-bloco" type="button" onclick="sair()">Sair</button>
      </form>
    </div>
  </div>`;
  const f = $("#f-troca");
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      if (f.nova.value !== f.rep.value) throw new Error("As senhas novas não conferem.");
      await api("PUT", "/api/eu/senha", { atual: f.atual.value, nova: f.nova.value });
      S.usuario.trocar_senha = false;
      toast("Senha alterada com sucesso!");
      render();
    } catch (e) {
      $("#troca-erro").innerHTML = `<div class="erro">${esc(e.message)}</div>`;
    }
  };
}

function modalSenha() {
  abrirModal("Trocar minha senha", `
    <label class="campo">Senha atual<input class="inp" id="s-atual" type="password"></label>
    <label class="campo">Nova senha (mín. 6 caracteres)<input class="inp" id="s-nova" type="password"></label>
    <label class="campo">Repita a nova senha<input class="inp" id="s-rep" type="password"></label>`,
    `<button class="btn" onclick="fecharModal()">Cancelar</button><button class="btn btn-pri" onclick="salvarSenha(this)">Salvar</button>`);
}
function salvarSenha(btn) {
  executar(btn, async () => {
    if ($("#s-nova").value !== $("#s-rep").value) throw new Error("As senhas novas não conferem.");
    await api("PUT", "/api/eu/senha", { atual: $("#s-atual").value, nova: $("#s-nova").value });
    fecharModal();
    toast("Senha alterada!");
  });
}

async function sair(silencioso) {
  if (!silencioso && S.token) { try { await api("POST", "/api/logout"); } catch (e) { /* ignora */ } }
  S.token = null; S.usuario = null; S.carrinho = {}; S.brinde = {}; S.brindeMotivo = "";
  clearInterval(S.timerPedidos); S.timerPedidos = null; S.novos = 0; S.errosPend = undefined; S.rev = S.revVista = undefined; avisoConexao(false);
  S.prontosVistos = []; S.prontosAvisando = []; S.ultimoAvisoPronto = 0; conferirProntos([]); atualizarBadges();
  store("rt_token", null);
  fecharModal();
  render();
}

// ------------------------------------------------------------------- PDV --
const VIEWS = {};

VIEWS.pdv = async () => {
  S.produtos = await api("GET", "/api/produtos");
  S.mesas = await api("GET", "/api/mesas");
  // remove do carrinho produtos que sumiram
  for (const id of Object.keys(S.carrinho)) if (!S.produtos.find((p) => p.id == id)) delete S.carrinho[id];
  $("#topo-dir").innerHTML = `<span class="muted small">${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}</span>`;
  $("#conteudo").innerHTML = `
  <div class="pdv">
    <div>
      <input class="inp busca" id="pdv-busca" placeholder="Buscar produto…" value="${esc(S.pdvBusca)}" oninput="S.pdvBusca=this.value;desenharProdutos()">
      <div class="cats" id="pdv-cats"></div>
      <div class="produtos" id="pdv-produtos"></div>
    </div>
    <div class="carrinho-col"><div class="card carrinho" id="carrinho"></div></div>
  </div>
  <button class="barra-carrinho" id="barra-carrinho" onclick="abrirCarrinhoMovel()"></button>`;
  desenharProdutos();
  desenharCarrinho();
};

function desenharProdutos() {
  const cats = ["Todos", ...S.config.categorias.filter((c) => S.produtos.some((p) => p.categoria === c))];
  if (!cats.includes(S.pdvCat)) S.pdvCat = "Todos";
  $("#pdv-cats").innerHTML = cats.map((c) => `<button class="${c === S.pdvCat ? "ativo" : ""}" onclick="S.pdvCat='${c}';desenharProdutos()">${c}</button>`).join("");
  const termo = S.pdvBusca.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const lista = S.produtos.filter((p) =>
    (S.pdvCat === "Todos" || p.categoria === S.pdvCat) &&
    (!termo || p.nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(termo)));
  $("#pdv-produtos").innerHTML = lista.length ? lista.map((p) => {
    const noCar = S.carrinho[p.id] || 0;
    const resta = p.controla_estoque ? p.estoque - (p.reservado || 0) - noCar : null;
    const esgotado = p.controla_estoque && resta <= 0;
    const baixo = p.controla_estoque && resta > 0 && p.estoque <= p.estoque_minimo;
    const est = !p.controla_estoque ? "Sem controle de estoque" : esgotado ? (p.estoque <= 0 ? "ESGOTADO" : "Sem mais unidades") : `Restam ${N(resta)}`;
    return `<button class="prod ${esgotado ? "esgotado" : ""}" onclick="addCarrinho(${p.id})" ${esgotado ? 'aria-disabled="true"' : ""}>
      ${noCar ? `<span class="qtd-no-carrinho">${noCar}</span>` : ""}
      <span class="n">${esc(p.nome)}</span>
      <span class="e ${baixo ? "baixo" : ""}">${est}</span>
      ${isAdmin() ? `<span class="p">${R(p.preco)}</span>` : ""}
    </button>`;
  }).join("") : `<div class="vazio" style="grid-column:1/-1">Nenhum produto encontrado.</div>`;
}

function addCarrinho(id, delta = 1) {
  const p = S.produtos.find((x) => x.id === id);
  if (!p) return;
  const atual = S.carrinho[id] || 0;
  const novo = atual + delta;
  const disp = p.estoque - (p.reservado || 0);
  if (delta > 0 && p.controla_estoque && novo > disp) {
    toast(disp <= 0 ? `${p.nome} está esgotado${p.reservado ? " (unidades reservadas em pedidos online)" : ""}.` : `Só restam ${disp} de ${p.nome}.`, true);
    return;
  }
  if (novo <= 0) { delete S.carrinho[id]; delete S.brinde[id]; } else S.carrinho[id] = novo;
  if (S.brinde[id] > novo) S.brinde[id] = novo;
  desenharProdutos();
  desenharCarrinho();
  if ($("#modal-raiz .carrinho-movel")) abrirCarrinhoMovel();
}

function totalCarrinho() {
  let total = 0, qtd = 0, brindes = 0, valorBrinde = 0;
  for (const [id, q] of Object.entries(S.carrinho)) {
    const p = S.produtos.find((x) => x.id == id);
    if (p) {
      const b = Math.min(S.brinde[id] || 0, q);
      total += p.preco * (q - b); qtd += q; brindes += b; valorBrinde += p.preco * b;
    }
  }
  return { total, qtd, brindes, valorBrinde, tudoBrinde: qtd > 0 && brindes === qtd };
}
function mudarBrinde(id, delta) {
  const q = S.carrinho[id] || 0;
  S.brinde[id] = Math.max(0, Math.min(q, (S.brinde[id] || 0) + delta));
  if (!S.brinde[id]) delete S.brinde[id];
  redesenharCarrinhos();
}
function brindeItem(id) {
  const q = S.carrinho[id] || 0;
  if (S.brinde[id]) delete S.brinde[id]; else S.brinde[id] = q;
  redesenharCarrinhos();
}
function pedidoTodoBrinde() {
  const t = totalCarrinho();
  if (t.tudoBrinde) S.brinde = {};
  else for (const [id, q] of Object.entries(S.carrinho)) S.brinde[id] = q;
  redesenharCarrinhos();
}

// para onde vai o pedido e como será pago
const pagaNaHora = () => isAdmin() && S.destino === "balcao" && S.pagarAgora;
function escolherDestino(d) {
  if (d !== S.destino) S.cliente = "";
  S.destino = d;
  redesenharCarrinhos();
}
const setoresCarrinho = () => new Set(Object.keys(S.carrinho).map((id) => S.produtos.find((p) => p.id == id)?.setor_pedido).filter(Boolean));
const pedidoSeparado = () => !pagaNaHora() && setoresCarrinho().size > 1;
function htmlObservacao() {
  const campo = (rotulo, chave, exemplo) => `<label class="campo">${rotulo}<input class="inp" value="${esc(S[chave])}" oninput="S.${chave}=this.value" maxlength="200" placeholder="${exemplo}"></label>`;
  if (pedidoSeparado()) {
    return `<div class="aviso small">Este pedido sai <b>separado</b>: um para a cozinha e outro para o bar.</div>
      ${campo("🍳 Observação para a cozinha", "obs", "Ex.: sem cebola")}${campo("🍺 Observação para o bar", "obsBar", "Ex.: sem gelo")}`;
  }
  const setores = setoresCarrinho();
  const destino = setores.size > 1 ? "do pedido" : setores.has("bar") ? "para o bar" : "para a cozinha";
  return campo(`Observação ${destino}`, "obs", setores.has("bar") && setores.size === 1 ? "Ex.: sem gelo" : "Ex.: sem cebola");
}
function htmlDestino() {
  const mesas = (S.mesas?.mesas || []).filter((m) => /^\d+$/.test(m.mesa) && Number(m.mesa) <= S.mesas.qtd_mesas);
  const escolhida = mesas.find((m) => m.mesa === S.destino);
  return `<div><div class="rot-campo">Mesa do pedido</div>
    <div class="escolha-mesa">${mesas.map((m) => `<button class="${S.destino === m.mesa ? "ativo" : ""} ${m.ocupada ? "ocupada" : ""}" onclick="escolherDestino('${m.mesa}')" title="${m.ocupada ? "Ocupada" : "Livre"}${m.cliente ? " · " + esc(m.cliente) : ""}">${m.mesa}</button>`).join("")}
      <button class="largo ${S.destino === "balcao" ? "ativo" : ""}" onclick="escolherDestino('balcao')">Balcão / viagem</button></div></div>
    ${escolhida ? `<label class="campo">👤 Nome do cliente na mesa <span class="muted small">(${escolhida.cliente ? `já está: ${esc(escolhida.cliente)}` : "opcional"})</span><input class="inp" value="${esc(S.cliente)}" oninput="S.cliente=this.value" maxlength="30" placeholder="${escolhida.cliente ? "Preencha só para trocar o nome" : "Ex.: João"}"></label>` : ""}
    ${S.destino === "balcao" ? `<label class="campo">Nome do cliente${pagaNaHora() ? ' <span class="muted small">(opcional)</span>' : ""}<input class="inp" value="${esc(S.mesa)}" oninput="S.mesa=this.value" maxlength="22" placeholder="Ex.: João"></label>
      ${isAdmin() ? `<label class="check"><input type="checkbox" ${S.pagarAgora ? "checked" : ""} onchange="S.pagarAgora=this.checked;redesenharCarrinhos()"> Receber o pagamento agora</label>` : ""}` : ""}`;
}

function htmlCarrinho() {
  const itens = Object.entries(S.carrinho).map(([id, q]) => ({ p: S.produtos.find((x) => x.id == id), q })).filter((x) => x.p);
  const { total, brindes, valorBrinde, tudoBrinde } = totalCarrinho();
  const desc = isAdmin() && !tudoBrinde ? parseMoeda(S.desconto) || 0 : 0;
  const pags = S.config.pagamentos.map((pg) => `<button class="${S.pag === pg ? "ativo" : ""}" onclick="S.pag='${pg}';redesenharCarrinhos()">${pg}</button>`).join("");
  return `
    <div class="card-cab"><h3>Pedido</h3><div class="dir">${itens.length ? `${isAdmin() ? `<button class="btn btn-sm ${tudoBrinde ? "btn-pri" : ""}" onclick="pedidoTodoBrinde()">🎁 ${tudoBrinde ? "Cobrar pedido" : "Tudo brinde"}</button> ` : ""}<button class="btn btn-sm" onclick="limparCarrinho()">Limpar</button>` : ""}</div></div>
    <div class="itens">
      ${itens.length ? itens.map(({ p, q }) => { const b = Math.min(S.brinde[p.id] || 0, q); return `
        <div class="item-car">
          <div><div class="n">${esc(p.nome)}</div><div class="u">${tagSetor(p.setor_pedido)} ${isAdmin() ? `${R(p.preco)} cada` : ""}${b ? ` · <b>${b} de brinde</b>` : ""}</div></div>
          <div class="t">${!isAdmin() ? "" : b === q ? "Brinde" : R(p.preco * (q - b))}</div>
          <div class="qtd"><button onclick="addCarrinho(${p.id},-1)" aria-label="Menos">−</button><span>${q}</span><button onclick="addCarrinho(${p.id},1)" aria-label="Mais">+</button></div>
          <div style="text-align:right;display:flex;gap:6px;justify-content:flex-end;align-items:center;flex-wrap:wrap">
            ${!isAdmin() ? "" : b ? `<span class="qtd"><button onclick="mudarBrinde(${p.id},-1)" aria-label="Menos brinde">−</button><span>🎁 ${b}</span><button onclick="mudarBrinde(${p.id},1)" aria-label="Mais brinde">+</button></span>` : `<button class="btn btn-sm" onclick="brindeItem(${p.id})">🎁 Brinde</button>`}
            <button class="btn btn-sm btn-perigo" onclick="addCarrinho(${p.id},-${q})">Remover</button>
          </div>
        </div>`; }).join("") : `<div class="vazio">Toque nos produtos para adicionar ao pedido.</div>`}
    </div>
    <div class="card-corpo pilha" style="gap:12px">
      ${htmlDestino()}
      ${isAdmin() && !tudoBrinde ? `<label class="campo">Desconto (R$)<input class="inp" inputmode="decimal" value="${esc(S.desconto)}" oninput="S.desconto=this.value" onchange="redesenharCarrinhos()" placeholder="0,00"></label>` : ""}
      ${htmlObservacao()}
      ${brindes ? `<label class="campo">🎁 Brinde para quem / motivo <span class="muted small">(obrigatório)</span><input class="inp" value="${esc(S.brindeMotivo)}" oninput="S.brindeMotivo=this.value" maxlength="120" placeholder="Ex.: cortesia ao cliente João, aniversário, parceiro"></label>` : ""}
      ${tudoBrinde ? `<div class="muted small">Pedido todo de brinde: não tem cobrança nem forma de pagamento. O estoque baixa e o custo entra no financeiro como brinde.</div>` : pagaNaHora() ? `<div><div class="rot-campo">Forma de pagamento</div><div class="pags">${pags}</div></div>` : S.destino ? `<div class="muted small">O pedido entra na conta ${S.destino === "balcao" ? "do cliente" : `da <b>Mesa ${S.destino}</b>`}. O pagamento é feito no fechamento.</div>` : ""}
      ${isAdmin() && (desc || brindes) ? `<div class="total-linha small"><span>Subtotal</span><span class="tnum">${R(total)}</span></div>` : ""}
      ${isAdmin() && brindes ? `<div class="total-linha small"><span>🎁 Brindes (${R(valorBrinde)} em produtos)</span><span class="tnum">sem cobrança</span></div>` : ""}
      ${desc ? `<div class="total-linha small"><span>Desconto</span><span class="tnum neg">− ${R(desc)}</span></div>` : ""}
      ${isAdmin() ? `<div class="total-linha"><span style="font-weight:600">Total</span><span class="v">${R(total - desc)}</span></div>` : ""}
      <button class="btn btn-pri btn-bloco" style="min-height:50px;font-size:16px" onclick="finalizarVenda(this)" ${itens.length ? "" : "disabled"}>${tudoBrinde ? "Registrar brinde" : pagaNaHora() ? "Registrar venda" : S.destino && S.destino !== "balcao" ? `Enviar pedido · Mesa ${S.destino}` : "Enviar pedido"}</button>
    </div>`;
}

function desenharCarrinho() {
  const c = $("#carrinho");
  if (c) c.innerHTML = htmlCarrinho();
  const b = $("#barra-carrinho");
  if (b) {
    const { total, qtd } = totalCarrinho();
    b.style.display = qtd ? "" : "none";
    b.innerHTML = `<span class="badge">${qtd}</span> Ver pedido <span class="v">${isAdmin() ? R(total) : "›"}</span>`;
  }
}
function redesenharCarrinhos() {
  desenharCarrinho();
  if ($("#modal-raiz .carrinho-movel")) abrirCarrinhoMovel();
}
function abrirCarrinhoMovel() {
  if (!totalCarrinho().qtd) { fecharModal(); return; }
  const rolagem = $("#modal-raiz .modal-corpo")?.scrollTop || 0;
  abrirModal("Pedido", `<div class="carrinho-movel" style="margin:-18px">${htmlCarrinho().replace('<div class="card-cab"><h3>Pedido</h3>', '<div class="card-cab hidden"><h3></h3>')}</div>`, "");
  $("#modal-raiz .modal-corpo").scrollTop = rolagem;
}
function limparCarrinho() {
  S.carrinho = {}; S.brinde = {}; S.brindeMotivo = ""; S.mesa = ""; S.cliente = ""; S.destino = ""; S.pagarAgora = true; S.obs = ""; S.obsBar = ""; S.desconto = ""; S.pag = null;
  fecharModal();
  desenharProdutos();
  desenharCarrinho();
}

async function finalizarVenda(btn) {
  const tc = totalCarrinho();
  if (!S.destino) return toast("Escolha a mesa do pedido (ou Balcão / viagem).", true);
  const naHora = pagaNaHora();
  if (S.destino === "balcao" && !naHora && !S.mesa.trim()) return toast("Informe o nome do cliente.", true);
  if (naHora && !tc.tudoBrinde && !S.pag) return toast("Escolha a forma de pagamento.", true);
  if (tc.brindes && !S.brindeMotivo.trim()) return toast("Informe para quem é o brinde / o motivo.", true);
  const desconto = isAdmin() && !tc.tudoBrinde ? parseMoeda(S.desconto) : 0;
  if (isNaN(desconto)) return toast("Desconto inválido.", true);
  btn.disabled = true;
  try {
    const itens = Object.entries(S.carrinho).map(([id, q]) => ({ produto_id: Number(id), quantidade: q, brinde: Math.min(S.brinde[id] || 0, q) }));
    const snapshot = itens.map((i) => ({ ...i, p: S.produtos.find((x) => x.id === i.produto_id) }));
    const motivo = S.brindeMotivo.trim();
    const mesaNum = S.destino === "balcao" ? 0 : Number(S.destino);
    const r = await api("POST", "/api/vendas", { itens, pagamento: S.pag, mesa_num: mesaNum, mesa: mesaNum ? "" : S.mesa, cliente: mesaNum ? S.cliente : "", abrir_conta: !mesaNum && !naHora, observacao: S.obs, observacao_bar: pedidoSeparado() ? S.obsBar : "", desconto, brinde_motivo: motivo });
    if (r.pedido_id) S.ultimoPedido = Math.max(S.ultimoPedido || 0, r.pedido_id);
    const cliente = mesaNum ? S.cliente.trim() || S.mesas?.mesas.find((m) => m.mesa === String(mesaNum))?.cliente || "" : "";
    const mesa = rotuloMesa(r.mesa);
    // uma comanda por setor (cozinha e bar)
    S.partes = r.vendas.map((parte) => {
      const doSetor = snapshot.filter((i) => r.vendas.length === 1 || i.p.setor_pedido === parte.setor);
      const linhas = doSetor.flatMap((i) => i.brinde >= i.quantidade
        ? [{ nome: i.p.nome, quantidade: i.quantidade, preco_unit: 0, brinde: 1 }]
        : [{ nome: i.p.nome, quantidade: i.quantidade - i.brinde, preco_unit: i.p.preco }].concat(i.brinde ? [{ nome: i.p.nome, quantidade: i.brinde, preco_unit: 0, brinde: 1 }] : []));
      const bruto = linhas.reduce((s, i) => s + i.quantidade * (i.preco_unit || 0), 0);
      return { id: parte.id, setor: parte.setor, total: parte.total, mesa, cliente,
        pagamento: linhas.every((i) => i.brinde) ? "Brinde" : r.pagamento, desconto: isAdmin() ? Math.max(0, bruto - parte.total) : 0,
        brinde_motivo: linhas.some((i) => i.brinde) ? motivo : "", itens: linhas,
        data_hora: new Date().toLocaleString("pt-BR"), vendedor: S.usuario.nome };
    });
    limparCarrinho();
    avisoImpressao(r.impressao);
    S.produtos = await api("GET", "/api/produtos");
    S.mesas = await api("GET", "/api/mesas");
    desenharProdutos();
    desenharCarrinho();
    const varias = S.partes.length > 1;
    const botoes = (v, i, cls = "") => `<button class="btn btn-perigo ${cls}" onclick="modalErro(${v.id})">Incluí errado</button><button class="btn ${cls}" onclick="imprimirComanda(S.partes[${i}])">Imprimir comanda</button>`;
    abrirModal(tc.tudoBrinde ? "Brinde registrado ✓" : naHora ? "Venda registrada ✓" : varias ? "Pedidos enviados ✓" : "Pedido enviado ✓", `
      <div style="text-align:center">
        <div class="muted">${varias ? "Separado entre cozinha e bar" : `${tc.tudoBrinde ? "Brinde" : naHora ? "Venda" : "Pedido"} nº ${r.id} ${tagSetor(S.partes[0].setor)}`}</div>
        <div style="font-size:34px;font-weight:800" class="tnum">${tc.tudoBrinde ? "🎁 Brinde" : isAdmin() ? R(r.total) : esc(mesa)}</div>
        <div class="muted">${tc.tudoBrinde ? "" : esc(naHora ? S.partes[0].pagamento : "Pagamento no fechamento")}${mesa ? (tc.tudoBrinde ? "" : " · ") + esc(mesa) : ""}${cliente ? ` · 👤 ${esc(cliente)}` : ""}${tc.brindes ? `<br>🎁 ${esc(motivo)}` : ""}</div>
      </div>
      ${varias ? S.partes.map((v, i) => `<div class="parte-pedido">${tagSetor(v.setor)} <b>Pedido nº ${v.id}</b>
        <div class="small">${v.itens.map((x) => `${x.quantidade}× ${esc(x.nome)}`).join(" · ")}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${botoes(v, i, "btn-sm")}</div></div>`).join("") : ""}`,
      `${varias ? "" : botoes(S.partes[0], 0)}<button class="btn btn-pri" onclick="fecharModal()">Novo pedido</button>`);
  } catch (e) {
    toast(e.message, true);
    try { S.produtos = await api("GET", "/api/produtos"); desenharProdutos(); desenharCarrinho(); } catch (x) { /* */ }
  } finally {
    btn.disabled = false;
  }
}

// manda para a impressora ligada no computador do caixa (vale também para os celulares)
function imprimirNoCaixa(tipo, id) {
  api("POST", "/api/imprimir", { tipo, id }).then(() => toast("🖨️ Enviado para a impressora"), (e) => toast(e.message, true));
}
function avisoImpressao(r) {
  if (!r) return;
  if (r.ok) toast("🖨️ Comanda enviada para a impressora");
  else toast(r.erro, true);
}

const MSG_CUPOM = "Foi um prazer receber você! Volte sempre e conte com a gente. 🐟";
function cupomTopo(dataHora) {
  return `<img class="cp-logo" src="${location.origin}/logo.jpg" alt="">
    <div class="cp-nome">REI DA TILÁPIA</div><div class="cp-sub">Bar e Gastronomia</div>
    <div class="cp-data">${esc(dataHora || new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }))}</div>
    <div>--------------------------------</div>`;
}
function cupomFim() {
  return `<div>--------------------------------</div><div class="cp-fim">${MSG_CUPOM}<br>Não é documento fiscal</div>`;
}

function imprimirComanda(v) {
  if (S.config.impressora) return imprimirNoCaixa("venda", v.id);
  const comValores = isAdmin() || isCaixa() || (v.conta && vePrecos());
  let el = $("#impressao");
  if (!el) { el = document.createElement("div"); el.id = "impressao"; document.body.appendChild(el); }
  el.innerHTML = `
    ${cupomTopo(v.data_hora)}
    ${SETORES[v.setor] ? `<h4>*** ${SETORES[v.setor].nome.toUpperCase()} ***</h4>` : ""}
    ${v.mesa ? `<div>Mesa/Cliente: ${esc(v.mesa)}${v.cliente ? ` · ${esc(v.cliente)}` : ""}</div>` : ""}
    <div>Atendente: ${esc(v.vendedor || "")}</div>
    <div>--------------------------------</div>
    <table style="width:100%">${v.itens.map((i) => `<tr><td>${i.quantidade}x ${esc(i.nome)}</td><td style="text-align:right">${!comValores ? "" : i.brinde ? "BRINDE" : R(i.quantidade * i.preco_unit)}</td></tr>`).join("")}</table>
    ${v.brinde_motivo ? `<div>Brinde: ${esc(v.brinde_motivo)}</div>` : ""}
    <div>--------------------------------</div>
    ${v.desconto ? `<div>Desconto: ${R(v.desconto)}</div>` : ""}
    ${comValores ? `<div><b>TOTAL: ${R(v.total)}</b></div>` : ""}
    ${v.pagamento === "Brinde" ? "" : `<div>Pagamento: ${esc(v.pagamento)}</div>`}
    ${cupomFim()}`;
  if (window.AndroidApp && AndroidApp.imprimir) AndroidApp.imprimir(); else window.print();
}

// ---------------------------------------------------- vendas (listagens) --
function htmlVendas(vendas, podeCancelar) {
  if (!vendas.length) return `<div class="vazio">Nenhuma venda registrada neste período.</div>`;
  return vendas.map((v) => `
    <div class="venda ${v.status === "cancelada" ? "cancelada" : ""}">
      <div class="l1">
        <span class="num">Nº ${v.id}</span>
        <span class="muted small">${dataBR(v.data) !== dataBR(dataISO()) ? dataBR(v.data) + " " : ""}${horaBR(v.data_hora)}</span>
        ${v.mesa ? `<span class="tag">${esc(rotuloMesa(v.mesa))}</span>` : ""}
        <span class="tag">${esc(v.pagamento)}</span>
        ${tagSetor(v.setor)}
        ${v.status === "cancelada" ? `<span class="tag ruim">Cancelada</span>` : ""}
        <span class="tot">${R(v.total)}</span>
      </div>
      <div class="l2">${v.itens.map((i) => `${i.quantidade}× ${esc(i.nome)}${i.brinde ? " 🎁" : ""}`).join(" · ")}</div>
      ${v.brinde_motivo ? `<div class="l2">🎁 Brinde: ${esc(v.brinde_motivo)}</div>` : ""}
      <div class="l2">Atendente: ${esc(v.vendedor)}${v.desconto ? ` · Desconto ${R(v.desconto)}` : ""}${v.observacao ? ` · Obs.: ${esc(v.observacao)}` : ""}
        ${v.status === "cancelada" ? `<br><span class="neg">Cancelada por ${esc(v.cancelada_por_nome || "")} às ${horaBR(v.cancelada_em)} — ${esc(v.motivo_cancelamento || "")}</span>` : ""}
      </div>
      ${htmlErrosVenda(v)}
      <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">
        ${v.status === "ok" && !(v.erros || []).some((e) => e.status === "pendente") ? `<button class="btn btn-sm btn-perigo" onclick="modalErro(${v.id})">Pedido errado</button>` : ""}
        <button class="btn btn-sm" onclick='imprimirComanda(${JSON.stringify({ id: v.id, setor: v.setor, total: v.total, mesa: rotuloMesa(v.mesa), pagamento: v.pagamento, desconto: v.desconto, brinde_motivo: v.brinde_motivo, itens: v.itens, data_hora: dataBR(v.data) + " " + horaBR(v.data_hora), vendedor: v.vendedor }).replace(/'/g, "&#39;")})'>Imprimir</button>
        ${podeCancelar && v.status === "ok" ? `<button class="btn btn-sm btn-perigo" onclick="modalCancelar(${v.id})">Cancelar venda</button>` : ""}
      </div>
    </div>`).join("");
}

function htmlEstoqueDia(prods) {
  return `<div class="card"><div class="card-cab"><h3>Vendido hoje × quantidade restante</h3></div>
    <div class="tabela-wrap"><table>
      <thead><tr><th>Produto</th><th class="esc-movel">Categoria</th><th class="num">Vendido hoje</th><th class="num">Restante</th></tr></thead>
      <tbody>${prods.map((p) => `<tr>
        <td>${esc(p.nome)}</td><td class="esc-movel"><span class="tag">${esc(p.categoria)}</span></td>
        <td class="num"><b>${N(p.vendidos_hoje)}</b></td>
        <td class="num">${!p.controla_estoque ? '<span class="muted">—</span>' : p.estoque <= 0 ? '<span class="tag ruim">Esgotado</span>' : p.estoque <= p.estoque_minimo ? `<span class="tag alerta">${N(p.estoque)}</span>` : N(p.estoque)}</td>
      </tr>`).join("")}</tbody>
    </table></div></div>`;
}

function modalCancelar(id) {
  abrirModal(`Cancelar pedido nº ${id}`, `
    <div class="aviso">Os itens voltam para o estoque. Se algo já foi preparado e vai para o lixo, use <b>Pedido errado</b> em vez de cancelar.</div>
    <label class="campo">Justificativa (obrigatória)<input class="inp" id="c-motivo" maxlength="160" placeholder="Ex.: cliente desistiu antes do preparo"></label>`,
    `<button class="btn" onclick="fecharModal()">Voltar</button><button class="btn btn-escuro" onclick="confirmarCancelamento(this, ${id})">Confirmar cancelamento</button>`);
}
function confirmarCancelamento(btn, id) {
  executar(btn, async () => {
    await api("POST", `/api/vendas/${id}/cancelar`, { motivo: $("#c-motivo").value });
    fecharModal();
    toast("Pedido cancelado.");
    render();
  });
}

// ------------------------------------------------------------------ mesas --
function novoPedidoMesa(mesa) {
  S.destino = !mesa ? "" : /^\d+$/.test(mesa) ? mesa : "balcao";
  S.mesa = /^\d+$/.test(mesa) ? "" : mesa.replace(/^Balcão: /, "");
  S.cliente = "";
  S.pagarAgora = false;
  ir("pdv");
}

function htmlFalta(m) {
  if (!m.a_entregar) return " · tudo entregue";
  const partes = Object.entries(m.a_entregar_setor || {}).map(([s, n]) => (SETORES[s] ? `<span class="falta setor-${s}">${SETORES[s].icone} ${SETORES[s].nome} ${n}</span>` : `<span class="falta">${n} a entregar</span>`));
  return `</span><span class="faltas"><span class="small">Falta entregar:</span>${partes.join("")}`;
}

const SELO_PAGO = { pago: "💰 PAGO ANTECIPADO", devolver: "💰 PAGO ANTECIPADO", parcial: "💰 PAGO EM PARTE" };
const seloPago = (s) => (SELO_PAGO[s] ? `<span class="selo-pago ${s}">${SELO_PAGO[s]}</span>` : "");
const saldoTxt = (falta) => (falta > 0 ? `falta ${R(falta)}` : falta < 0 ? `devolver ${R(-falta)}` : "nada a receber");

// na cobrança os pedidos aparecem juntos: o mesmo item de pedidos diferentes vira uma linha só
function itensJuntos(c) {
  const juntos = {};
  for (const i of c.vendas.filter((v) => v.status === "ok").sort((a, b) => a.id - b.id).flatMap((v) => v.itens)) {
    const chave = `${i.nome}|${i.preco_unit}|${i.brinde ? 1 : 0}`;
    (juntos[chave] = juntos[chave] || { ...i, quantidade: 0 }).quantidade += i.quantidade;
  }
  return Object.values(juntos);
}
const htmlItensJuntos = (c) => `<div class="itens-conta">${itensJuntos(c).map((i) => `<div><span><b>${i.quantidade}×</b> ${esc(i.nome)}${i.brinde ? " 🎁" : ""}</span><span class="tnum">${i.brinde ? "Brinde" : R(i.quantidade * i.preco_unit)}</span></div>`).join("") || `<div class="muted">Sem itens.</div>`}</div>`;

const TIPO_PAGAMENTO = { antecipado: "Antecipado", fechamento: "No fechamento", devolucao: "Devolução" };
function htmlPagamentos(c) {
  if (!(c.pagamentos || []).length) return "";
  return `<div class="pagamentos-conta">${c.pagamentos.map((g) => `<div class="${g.estornado_em ? "estornado" : ""}">
    <span>${TIPO_PAGAMENTO[g.tipo]} · ${esc(g.forma)} · ${horaBR(g.data_hora)} (${esc(g.usuario)})${g.estornado_em ? `<br><span class="neg">Desfeito por ${esc(g.estornado_por_nome || "")}: ${esc(g.motivo_estorno || "")}</span>` : ""}</span>
    <b class="tnum">${R(g.valor)}</b>
    ${isAdmin() && !g.estornado_em && c.status === "aberta" ? `<button class="btn btn-sm btn-perigo" onclick="modalEstorno(${g.id})">Desfazer</button>` : ""}
  </div>`).join("")}</div>`;
}

function htmlCartaoMesa(m) {
  const cls = m.novos ? "novo" : m.ocupada ? (["pago", "devolver"].includes(m.pagamento_situacao) ? "ocupada paga" : "ocupada") : "livre";
  const acao = m.ocupada ? `modalConta(${m.conta_id})`
    : isCaixa() ? `toast('${m.novos ? "Há um pedido do cardápio aguardando confirmação." : "Mesa livre: não há conta para cobrar."}')`
      : m.novos ? "ir('pedidos')" : `novoPedidoMesa('${m.mesa}')`;
  return `<button class="mesa ${cls}" onclick="${esc(acao)}">
    <span class="nome">${esc(m.rotulo)}</span>
    ${m.cliente ? `<span class="cliente">👤 ${esc(m.cliente)}</span>` : ""}
    <span class="sit">${m.ocupada ? "Ocupada" : m.novos ? "Pedido novo" : "Livre"}</span>
    ${seloPago(m.pagamento_situacao)}
    ${m.ocupada ? `<span class="tempo">⏱ ${tempoTxt(m.minutos)}</span>
      <span class="small">${m.pedidos} pedido(s)${htmlFalta(m)}</span>` : ""}
    ${m.ocupada && vePrecos() ? `<span class="valor">${R(m.total)}</span>${m.pagamento_situacao ? `<span class="small"><b>${saldoTxt(m.falta)}</b></span>` : ""}` : ""}
    ${m.novos ? `<span class="small">🔔 ${m.novos} pelo cardápio aguardando</span>` : ""}
  </button>`;
}

function htmlHistoricoMesas(h) {
  return `<div class="card"><div class="card-cab"><h3>Uso das mesas no período</h3><div class="dir"><button class="btn btn-sm" onclick="baixar('/api/exportar/mesas.csv?${qPeriodo()}')">Exportar (CSV)</button></div></div>
    <div class="card-corpo">${filtroPeriodo(() => VIEWS.mesas())}</div>
    <div class="tabela-wrap"><table><thead><tr><th>Mesa</th><th class="num">Vezes ocupada</th><th class="num">Tempo médio</th><th class="num">Total gasto</th></tr></thead>
      <tbody>${h.por_mesa.map((m) => `<tr><td><b>${esc(m.rotulo)}</b></td><td class="num">${N(m.vezes)}</td><td class="num">${tempoTxt(m.media_minutos)}</td><td class="num">${R(m.total)}</td></tr>`).join("") || `<tr><td colspan="4" class="vazio">Nenhuma mesa fechada no período.</td></tr>`}</tbody></table></div></div>
    ${h.contas.length ? `<div class="card"><div class="card-cab"><h3>Contas fechadas</h3></div>
    <div class="tabela-wrap"><table><thead><tr><th>Mesa</th><th>Aberta</th><th>Fechada</th><th class="num">Tempo</th><th class="num">Valor</th><th class="esc-movel">Pagamento</th><th></th></tr></thead>
      <tbody>${h.contas.map((c) => `<tr><td><b>${esc(c.rotulo)}</b>${c.cliente ? `<div class="muted small">👤 ${esc(c.cliente)}</div>` : ""}</td><td class="small">${dataBR(c.aberta_em)} ${horaBR(c.aberta_em)}</td><td class="small">${horaBR(c.fechada_em)}</td>
        <td class="num">${tempoTxt(c.minutos)}</td><td class="num">${R(c.total)}</td><td class="esc-movel">${esc(c.pagamento || "")}</td>
        <td style="text-align:right"><button class="btn btn-sm" onclick="modalConta(${c.id})">Ver</button></td></tr>`).join("")}</tbody></table></div></div>` : ""}`;
}

VIEWS.mesas = async () => {
  const carregar = async () => {
    const [d, h, res] = await Promise.all([api("GET", "/api/mesas"), isAdmin() ? api("GET", `/api/mesas/historico?${qPeriodo()}`) : null, api("GET", "/api/pedidos/resumo")]);
    if (!$("#conteudo") || S.tela !== "mesas") return;
    const ocupadas = d.mesas.filter((m) => m.ocupada);
    const media = ocupadas.length ? Math.round(ocupadas.reduce((s, m) => s + m.minutos, 0) / ocupadas.length) : 0;
    const salao = d.mesas.filter((m) => /^\d+$/.test(m.mesa));
    const balcao = d.mesas.filter((m) => !/^\d+$/.test(m.mesa));
    $("#topo-dir").innerHTML = podePedir() ? `<button class="btn btn-pri" onclick="novoPedidoMesa('')">+ Novo pedido</button>` : "";
    $("#conteudo").innerHTML = `
    <div class="pilha">
      ${htmlChaveCardapio(res.loja_aberta)}
      <div class="kpis">
        <div class="card kpi"><div class="rot">Mesas ocupadas</div><div class="val">${N(salao.filter((m) => m.ocupada).length)} de ${N(d.qtd_mesas)}</div></div>
        <div class="card kpi"><div class="rot">Tempo médio agora</div><div class="val">${ocupadas.length ? tempoTxt(media) : "—"}</div></div>
        ${isAdmin() ? `<div class="card kpi destaque"><div class="rot">Em aberto (a receber)</div><div class="val">${R(d.total)}</div></div>` : ""}
      </div>
      <div class="grade-mesas">${salao.map(htmlCartaoMesa).join("")}</div>
      ${balcao.length ? `<h3 style="margin:4px 0 -6px">Balcão / viagem em aberto</h3><div class="grade-mesas">${balcao.map(htmlCartaoMesa).join("")}</div>` : ""}
      ${h ? htmlHistoricoMesas(h) : ""}
    </div>`;
  };
  await carregar();
  clearInterval(S.timer);
  S.timer = setInterval(() => { if (!$("#modal-raiz .modal") && document.activeElement?.type !== "date") carregar().catch(() => {}); }, 15000);
};

// o que já saiu de um pedido ainda não entregue por inteiro
function htmlAndamento(itens) {
  const lista = (n) => itens.filter((i) => n(i) > 0).map((i) => `${n(i)}× ${esc(i.nome)}`).join(", ");
  return [["✓✓ Já servido", (i) => i.servida], ["✓ Pronto para servir", (i) => i.pronta - i.servida], ["⏳ Falta sair", (i) => i.quantidade - i.pronta]]
    .map(([t, n]) => (lista(n) ? `<div class="l2"><b>${t}:</b> ${lista(n)}</div>` : "")).join("");
}

function htmlPedidoConta(v) {
  const cancelado = v.status !== "ok";
  return `<div class="venda ${cancelado ? "cancelada" : ""}">
    <div class="l1"><span class="num">Pedido nº ${v.id}</span>${tagSetor(v.setor)}<span class="muted small">${horaBR(v.data_hora)} · ${esc(v.vendedor)}</span>
      ${cancelado ? '<span class="tag ruim">Cancelado</span>' : v.entregue_em ? `<span class="tag ok">Entregue ${horaBR(v.entregue_em)}</span>` : '<span class="tag alerta">A entregar</span>'}
      ${vePrecos() ? `<span class="tot">${R(v.total)}</span>` : ""}</div>
    <div style="margin-top:4px">${v.itens.map((i) => `<div><b>${i.quantidade}×</b> ${esc(i.nome)}${i.brinde ? " 🎁" : ""}${vePrecos() && !i.brinde ? ` <span class="muted small">${R(i.quantidade * i.preco_unit)}</span>` : ""}</div>`).join("")}</div>
    ${(v.obs_itens || []).length ? `<div class="l2">↳ ${v.obs_itens.map(esc).join(" · ")}</div>` : ""}
    ${v.observacao ? `<div class="l2">Obs.: ${esc(v.observacao)}</div>` : ""}
    ${cancelado ? "" : htmlAndamento(v.andamento || [])}
    ${cancelado ? `<div class="l2 neg">Cancelado por ${esc(v.cancelada_por_nome || "")} às ${horaBR(v.cancelada_em)} — ${esc(v.motivo_cancelamento || "")}</div>` : ""}
    ${htmlErrosVenda(v)}
    ${cancelado || !podePedir() ? "" : `<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">
      ${v.entregue_em ? "" : `<button class="btn btn-sm btn-pri ${SETORES[v.setor] ? "btn-" + v.setor : ""}" onclick="darBaixa(this, ${v.id}, ${v.conta_id})">${SETORES[v.setor] ? `✓ Entregar ${SETORES[v.setor].nome.toUpperCase()}` : "✓ Dar baixa (entregue)"}</button>`}
      ${isAdmin() || !v.entregue_em ? `<button class="btn btn-sm btn-perigo" onclick="modalCancelar(${v.id})">Cancelar</button>` : ""}
      ${(v.erros || []).some((e) => e.status === "pendente") ? "" : `<button class="btn btn-sm btn-perigo" onclick="modalErro(${v.id})">Pedido errado</button>`}
      <button class="btn btn-sm" onclick="reimprimirPedido(${v.id})">Imprimir pedido</button></div>`}
  </div>`;
}

async function modalConta(id) {
  let c;
  try { c = await api("GET", `/api/contas/${id}`); } catch (e) { return toast(e.message, true); }
  window._conta = c;
  const aberta = c.status === "aberta";
  const porNumero = [...c.vendas].sort((a, b) => b.id - a.id);
  const grupos = ["cozinha", "bar", ""].map((s) => [s, porNumero.filter((v) => (v.setor || "") === s)]).filter(([, vs]) => vs.length);
  const semSetor = grupos.length === 1 && grupos[0][0] === "";
  abrirModal(`${esc(c.rotulo)}${c.cliente ? ` · ${esc(c.cliente)}` : ""} · ${aberta ? "conta aberta" : "conta fechada"}`, `
    <div class="muted">Aberta às <b>${horaBR(c.aberta_em)}</b> · ocupada há <b>${tempoTxt(c.minutos)}</b>${c.pagamento ? ` · pago em ${esc(c.pagamento)}` : ""}</div>
    ${(c.trocas || []).map((x) => `<div class="small muted">🔁 ${esc(rotuloMesa(x.de))} → ${esc(rotuloMesa(x.para))} às ${horaBR(x.data_hora)} (${esc(x.usuario)})</div>`).join("")}
    ${vePrecos() ? `<div style="font-size:30px;font-weight:800" class="tnum">${R(c.total)}</div>` : ""}
    ${aberta && c.pagamento_situacao ? `<div class="faixa-pago ${c.pagamento_situacao}">${seloPago(c.pagamento_situacao)} A mesa continua aberta.${vePrecos() ? ` Já pago <b>${R(c.pago)}</b> · <b>${saldoTxt(c.falta)}</b>` : c.pagamento_situacao === "parcial" ? " Ainda há saldo a cobrar." : ""}</div>` : ""}
    ${vePrecos() ? htmlPagamentos(c) : ""}
    ${aberta && podePedir() ? `<div style="display:flex;gap:8px;flex-wrap:wrap">
      ${/^\d+$/.test(c.mesa) ? `<button class="btn btn-sm" onclick="modalCliente()">✏️ ${c.cliente ? "Mudar nome do cliente" : "Colocar nome do cliente"}</button>` : ""}
      <button class="btn btn-sm" onclick="modalTroca()">🔁 Trocar de mesa</button></div>` : ""}
    ${isCaixa() ? htmlItensJuntos(c) : `<div>${grupos.map(([s, vs]) => `${semSetor ? "" : tituloSetor(s)}${vs.map(htmlPedidoConta).join("")}`).join("")}</div>`}`,
    `${vePrecos() ? `<button class="btn" onclick="imprimirConta(${c.conta_id})">🖨️ Imprimir conta</button>` : ""}
     ${aberta && podePedir() ? `<button class="btn" onclick="novoPedidoMesa(window._conta.mesa)">+ Pedido</button>` : ""}
     ${aberta && vePrecos() && c.falta > 0 ? `<button class="btn btn-escuro" onclick="modalAntecipado()">💰 Pagamento antecipado</button>` : ""}
     ${aberta && vePrecos() ? `<button class="btn btn-pri" onclick="modalFecharConta()">Fechar mesa</button>` : ""}`, true);
  S.modal = { tipo: "conta", id: c.conta_id };
}

// volta para a conta e atualiza o painel de mesas atrás dela
async function reabrirConta(id) {
  await modalConta(id);
  if (S.tela === "mesas") await VIEWS.mesas();
}

function modalCliente() {
  const c = window._conta;
  abrirModal(`Cliente da ${esc(c.rotulo)}`, `
    <label class="campo">Nome do cliente <span class="muted small">(aparece no painel de mesas)</span><input class="inp" id="m-cliente" value="${esc(c.cliente)}" maxlength="30" placeholder="Ex.: João"></label>`,
    `<button class="btn" onclick="modalConta(${c.conta_id})">Voltar</button><button class="btn btn-pri" onclick="salvarCliente(this, ${c.conta_id})">Salvar</button>`);
}
function salvarCliente(btn, id) {
  executar(btn, async () => {
    await api("PUT", `/api/contas/${id}/cliente`, { cliente: $("#m-cliente").value });
    toast("Nome salvo ✓");
    await reabrirConta(id);
  });
}

async function modalTroca() {
  const c = window._conta;
  let d;
  try { d = await api("GET", "/api/mesas"); } catch (e) { return toast(e.message, true); }
  const livres = d.mesas.filter((m) => /^\d+$/.test(m.mesa) && Number(m.mesa) <= d.qtd_mesas && !m.ocupada && !m.novos && m.mesa !== c.mesa);
  S.mesaNova = "";
  abrirModal(`Trocar de mesa · ${esc(c.rotulo)}${c.cliente ? ` · ${esc(c.cliente)}` : ""}`, `
    <div class="muted small">A conta inteira vai junto: pedidos, nome do cliente e tempo de mesa. Só aparecem as mesas livres.</div>
    ${livres.length ? `<div class="escolha-mesa" id="troca-mesas">${livres.map((m) => `<button data-mesa="${m.mesa}" onclick="escolherMesaNova('${m.mesa}')">${m.mesa}</button>`).join("")}</div>` : `<div class="aviso">Não há mesa livre no momento.</div>`}`,
    `<button class="btn" onclick="modalConta(${c.conta_id})">Voltar</button><button class="btn btn-pri" id="btn-trocar" onclick="trocarMesa(this, ${c.conta_id})" disabled>Escolha a nova mesa</button>`);
}
function escolherMesaNova(mesa) {
  S.mesaNova = mesa;
  document.querySelectorAll("#troca-mesas button").forEach((b) => b.classList.toggle("ativo", b.dataset.mesa === mesa));
  const btn = $("#btn-trocar");
  btn.disabled = false;
  btn.textContent = `Mudar para a Mesa ${mesa}`;
}
function trocarMesa(btn, id) {
  executar(btn, async () => {
    const r = await api("POST", `/api/contas/${id}/transferir`, { mesa_num: Number(S.mesaNova) });
    toast(`Cliente mudou para a Mesa ${r.mesa} ✓`);
    if (r.impressao && !r.impressao.ok) toast(r.impressao.erro, true);
    await reabrirConta(id);
  });
}

function darBaixa(btn, vendaId, contaId) {
  executar(btn, async () => {
    const setor = window._conta?.vendas.find((v) => v.id === vendaId)?.setor;
    await api("POST", `/api/vendas/${vendaId}/entregar`);
    toast(SETORES[setor] ? `Pedido ${SETORES[setor].nome.toUpperCase()} entregue ✓` : "Pedido entregue ✓");
    await modalConta(contaId);
    if (S.tela === "mesas") VIEWS.mesas();
  });
}

function reimprimirPedido(id) {
  const v = window._conta.vendas.find((x) => x.id === id);
  imprimirComanda({ id: v.id, setor: v.setor, cliente: window._conta.cliente, total: v.total, mesa: rotuloMesa(v.mesa), pagamento: v.pagamento, desconto: v.desconto, brinde_motivo: v.brinde_motivo, itens: v.itens, data_hora: dataBR(v.data) + " " + horaBR(v.data_hora), vendedor: v.vendedor });
}

function imprimirConta(id) {
  if (S.config.impressora) return imprimirNoCaixa("conta", id);
  const c = window._conta;
  const itens = itensJuntos(c);
  const antes = c.status === "aberta" && c.pago ? `Pago antecipado ${R(c.pago)} · ${saldoTxt(c.falta)}` : "";
  imprimirComanda({ conta: true, id: c.conta_id, total: c.total, mesa: c.rotulo, cliente: c.cliente, pagamento: c.pagamento || antes || "A pagar", itens, data_hora: new Date().toLocaleString("pt-BR") });
}

function botoesPagamento() {
  const alvo = $("#fc-pags");
  if (alvo) alvo.innerHTML = S.config.pagamentos.map((p) => `<button class="${S.pagConta === p ? "ativo" : ""}" onclick="S.pagConta='${p}';botoesPagamento()">${p}</button>`).join("");
}

function modalFecharConta(manterPagamento) {
  const c = window._conta;
  if (!manterPagamento) S.pagConta = S.config.pagamentos.includes(c.pagamento_sugerido) ? c.pagamento_sugerido : "";
  const falta = c.vendas.filter((v) => v.status === "ok" && !v.entregue_em);
  const quitada = c.pago && !c.falta;
  abrirModal(`Fechar ${esc(c.rotulo)}${c.cliente ? ` · ${esc(c.cliente)}` : ""}`, `
    ${falta.length ? `<div class="aviso"><b>Atenção, ainda não entregue:</b> ${falta.flatMap((v) => v.itens).map((i) => `${i.quantidade}× ${esc(i.nome)}`).join(", ")}<br>Ao fechar a mesa, fica marcado como entregue.</div>` : ""}
    ${htmlItensJuntos(c)}
    ${c.pago ? `<div><div class="total-linha small"><span>Total da conta</span><span class="tnum">${R(c.total)}</span></div><div class="total-linha small"><span>💰 Já pago antecipado</span><span class="tnum">− ${R(c.pago)}</span></div></div>` : ""}
    <div style="text-align:center"><div class="muted">${quitada ? "Tudo já foi pago antecipado" : c.falta < 0 ? "Devolver ao cliente" : c.pago ? "Falta receber" : "Total a receber"} · ${tempoTxt(c.minutos)} de mesa</div><div style="font-size:36px;font-weight:800" class="tnum">${R(Math.abs(c.falta))}</div></div>
    ${quitada ? "" : `<div><div class="rot-campo">${c.falta < 0 ? "Como o valor foi devolvido?" : "Como o cliente pagou?"}</div><div class="pags" id="fc-pags"></div></div>`}`,
    `<button class="btn" onclick="modalConta(${c.conta_id})">Voltar</button><button class="btn" onclick="imprimirConta(${c.conta_id})">🖨️ Imprimir conta</button><button class="btn btn-pri" onclick="fecharConta(this, ${c.conta_id})">${quitada ? "Liberar mesa" : c.falta < 0 ? "Devolver e liberar mesa" : "Receber e liberar mesa"}</button>`);
  S.modal = { tipo: "fechar", id: c.conta_id };
  botoesPagamento();
}
function fecharConta(btn, id) {
  executar(btn, async () => {
    const c = window._conta;
    if (!(c.pago && !c.falta) && !S.pagConta) throw new Error("Escolha a forma de pagamento.");
    await api("POST", `/api/contas/${id}/fechar`, { pagamento: S.pagConta, total_conferido: c.total, pago_conferido: c.pago });
    fecharModal();
    toast("Conta encerrada. Mesa liberada ✓");
    render();
  });
}

// ---- pagamento antecipado: recebe sem liberar a mesa
function modalAntecipado() {
  const c = window._conta;
  S.pagConta = "";
  abrirModal(`Pagamento antecipado · ${esc(c.rotulo)}${c.cliente ? ` · ${esc(c.cliente)}` : ""}`, `
    <div class="aviso">A mesa <b>continua aberta</b> e fica marcada como paga. Pedidos feitos depois entram como saldo a cobrar.</div>
    ${htmlItensJuntos(c)}
    <div style="text-align:center"><div class="muted">${c.pago ? `Total ${R(c.total)} · já pago ${R(c.pago)} · falta` : "Total até agora"}</div><div style="font-size:32px;font-weight:800" class="tnum">${R(c.falta)}</div></div>
    <label class="campo">Quanto o cliente está pagando agora (R$)<input class="inp" id="pa-valor" inputmode="decimal" value="${centParaTexto(c.falta)}"></label>
    <div><div class="rot-campo">Como o cliente pagou?</div><div class="pags" id="fc-pags"></div></div>`,
    `<button class="btn" onclick="modalConta(${c.conta_id})">Voltar</button><button class="btn btn-pri" onclick="registrarAntecipado(this, ${c.conta_id})">Registrar pagamento</button>`);
  botoesPagamento();
}
function registrarAntecipado(btn, id) {
  executar(btn, async () => {
    const valor = parseMoeda($("#pa-valor").value);
    if (!valor) throw new Error("Informe o valor pago. Use o formato 50,00.");
    if (!S.pagConta) throw new Error("Escolha a forma de pagamento.");
    await api("POST", `/api/contas/${id}/pagamentos`, { valor, pagamento: S.pagConta, pago_conferido: window._conta.pago });
    toast("Pagamento registrado. A mesa continua aberta ✓");
    await reabrirConta(id);
  });
}
function modalEstorno(pid) {
  const c = window._conta;
  const g = c.pagamentos.find((x) => x.id === pid);
  abrirModal("Desfazer pagamento", `
    <div class="aviso">${esc(g.forma)} de <b>${R(g.valor)}</b>, lançado por ${esc(g.usuario)} às ${horaBR(g.data_hora)}. O valor volta a ficar em aberto.</div>
    <label class="campo">Motivo<input class="inp" id="es-motivo" maxlength="160" placeholder="Ex.: valor digitado errado"></label>`,
    `<button class="btn" onclick="modalConta(${c.conta_id})">Voltar</button><button class="btn btn-escuro" onclick="estornar(this, ${c.conta_id}, ${pid})">Desfazer</button>`);
}
function estornar(btn, id, pid) {
  executar(btn, async () => {
    await api("POST", `/api/contas/${id}/pagamentos/${pid}/estornar`, { motivo: $("#es-motivo").value });
    toast("Pagamento desfeito.");
    const aindaAberta = (await api("GET", `/api/contas/${id}`)).status === "aberta";
    if (aindaAberta) await reabrirConta(id); else { fecharModal(); render(); }
  });
}

// ------------------------------------------------- funcionário: cardápio --
VIEWS["cardapio-ver"] = async () => {
  const d = await api("GET", "/api/cardapio-link");
  const link = window.REI_WEB ? `${REI_WEB.base}/cardapio-demo.html` : d.url;
  $("#conteudo").innerHTML = `
  <div class="pilha" style="max-width:520px">
    <div class="card"><div class="card-corpo pilha" style="gap:12px;align-items:center;text-align:center">
      <b>Mostre ao cliente: aponte a câmera para o QR Code</b>
      <div class="qr-box">${gerarQR(link, 240)}</div>
      <div class="link-grande">${esc(link)}</div>
      <a class="btn btn-pri" href="${esc(link)}" target="_blank" rel="noopener">Abrir o cardápio</a>
      <div class="muted small">${d.publico ? "Funciona de qualquer lugar." : "O celular precisa estar no Wi-Fi do restaurante."}</div>
    </div></div>
  </div>`;
};

// ------------------------------------------ pedido incluído errado / descartes
const DESTINO_ROT = { descartar: "🗑️ Descartar", estoque: "📦 Volta ao estoque" };
const ERRO_CLS = { pendente: "alerta", confirmado: "ok", recusado: "ruim" };
const MOTIVOS_ERRO = ["Produto lançado errado", "Quantidade errada", "Mesa errada", "Pedido repetido", "Preparo errado", "Cliente não pediu"];

async function modalErro(vendaId) {
  let v;
  try { v = await api("GET", `/api/vendas/${vendaId}`); } catch (e) { return toast(e.message, true); }
  if (v.status !== "ok") return toast("Esta venda já foi cancelada.", true);
  if ((v.erros || []).some((e) => e.status === "pendente")) return toast("Esta venda já tem um aviso aguardando o administrador.", true);
  S.erro = { venda: v, itens: Object.fromEntries(v.itens.map((i) => [i.id, { qtd: 0, destino: "descartar" }])) };
  abrirModal(`Pedido incluído errado · venda nº ${v.id}`, `
    <div class="muted small">Marque <b>quanto de cada item foi incluído errado</b> e o que acontece com ele.
      ${isAdmin() ? "Ao confirmar, a venda e o estoque são corrigidos na hora." : "O administrador recebe o aviso e confirma a correção."}</div>
    <div><button class="btn btn-sm" onclick="erroTudo()">Pedido inteiro errado</button></div>
    <div id="erro-itens"></div>
    <label class="campo">O que aconteceu (motivo)<input class="inp" id="e-motivo" maxlength="160" placeholder="Ex.: era moqueca, lançaram porção"></label>
    <div class="atalhos" style="flex-wrap:wrap">${MOTIVOS_ERRO.map((m) => `<button onclick="$('#e-motivo').value='${m}'">${m}</button>`).join("")}</div>
    <div id="erro-resumo"></div>`,
    `<button class="btn" onclick="fecharModal()">Voltar</button><button class="btn btn-pri" onclick="enviarErro(this)">${isAdmin() ? "Confirmar correção" : "Enviar ao administrador"}</button>`);
  desenharErro();
}

function desenharErro() {
  const { venda, itens } = S.erro;
  $("#erro-itens").innerHTML = venda.itens.map((i) => {
    const x = itens[i.id];
    return `<div class="item-erro ${x.qtd ? "marcado" : ""}">
      <div class="item-erro-l1">
        <div><b>${esc(i.nome)}</b>${i.brinde ? " 🎁" : ""}<div class="muted small">${i.quantidade} nesta venda</div></div>
        <div class="qtd" title="Quantidade errada"><button onclick="erroQtd(${i.id},-1)" aria-label="Menos">−</button><span>${x.qtd}</span><button onclick="erroQtd(${i.id},1)" aria-label="Mais">+</button></div>
      </div>
      ${x.qtd ? `<div class="atalhos">${Object.entries(DESTINO_ROT).map(([k, t]) => `<button class="${x.destino === k ? "ativo" : ""}" onclick="erroDestino(${i.id},'${k}')">${t}</button>`).join("")}</div>` : ""}
    </div>`;
  }).join("");
  const marcados = venda.itens.filter((i) => itens[i.id].qtd);
  const lista = (destino) => marcados.filter((i) => itens[i.id].destino === destino).map((i) => `${itens[i.id].qtd}× ${esc(i.nome)}`).join(", ");
  const d = lista("descartar"), e = lista("estoque");
  $("#erro-resumo").innerHTML = marcados.length ? `<div class="aviso small">${d ? `<b>Será descartado:</b> ${d}` : "Nada será descartado."}${e ? `<br><b>Volta ao estoque:</b> ${e}` : ""}</div>` : "";
}
function erroQtd(id, delta) {
  const i = S.erro.venda.itens.find((x) => x.id === id);
  const x = S.erro.itens[id];
  x.qtd = Math.max(0, Math.min(i.quantidade, x.qtd + delta));
  desenharErro();
}
function erroDestino(id, destino) { S.erro.itens[id].destino = destino; desenharErro(); }
function erroTudo() {
  for (const i of S.erro.venda.itens) S.erro.itens[i.id].qtd = i.quantidade;
  desenharErro();
}

function enviarErro(btn) {
  executar(btn, async () => {
    const itens = Object.entries(S.erro.itens).filter(([, x]) => x.qtd).map(([id, x]) => ({ item_id: Number(id), quantidade: x.qtd, destino: x.destino }));
    if (!itens.length) throw new Error("Marque pelo menos um item incluído errado (botão +).");
    const r = await api("POST", `/api/vendas/${S.erro.venda.id}/erro`, { itens, motivo: $("#e-motivo").value });
    fecharModal();
    toast(r.status === "confirmado" ? "Pedido corrigido ✓" : "Aviso enviado ao administrador ✓");
    await verificarPedidos();
    render();
  });
}

function htmlErrosVenda(v) {
  return (v.erros || []).filter((e) => e.status !== "recusado").map((e) => `<div class="l2 ${e.status === "pendente" ? "" : "muted"}">
    <span class="tag ${ERRO_CLS[e.status]}">Pedido errado · ${esc(e.status_rotulo)}</span>
    ${e.itens.map((i) => `${i.quantidade}× ${esc(i.nome)} (${i.destino === "descartar" ? (e.status === "pendente" ? "descartar" : "descartado") : "estoque"})`).join(" · ")} — ${esc(e.motivo)}
  </div>`).join("");
}

function htmlAvisoErro(e) {
  const custo = e.itens.reduce((s, i) => s + (i.destino === "descartar" ? i.quantidade * (i.custo_unit || 0) : 0), 0);
  const pend = e.status === "pendente";
  return `<div class="venda">
    <div class="l1">
      <span class="num">Venda nº ${e.venda_id}</span>
      <span class="muted small">${dataBR(e.data_hora) !== dataBR(dataISO()) ? dataBR(e.data_hora) + " " : ""}${horaBR(e.data_hora)}</span>
      ${e.mesa ? `<span class="tag">${esc(rotuloMesa(e.mesa))}</span>` : ""}
      <span class="tag ${ERRO_CLS[e.status]}">${esc(e.status_rotulo)}</span>
      ${isAdmin() && custo ? `<span class="tot neg" title="Custo da perda">${R(custo)}</span>` : ""}
    </div>
    <div style="margin-top:6px">${e.itens.map((i) => `<div class="linha-descarte"><span><b>${i.quantidade}×</b> ${esc(i.nome)}</span>
      ${pend && isAdmin() ? `<select class="inp" data-erro="${e.id}" data-item="${i.id}">${Object.entries(DESTINO_ROT).map(([k, t]) => `<option value="${k}" ${i.destino === k ? "selected" : ""}>${t}</option>`).join("")}</select>`
    : `<span class="tag ${i.destino === "descartar" ? "ruim" : "ok"}">${DESTINO_ROT[i.destino]}</span>`}</div>`).join("")}</div>
    <div class="l2">Motivo: ${esc(e.motivo)} · informado por ${esc(e.usuario)}
      ${e.resolvido_por_nome ? `<br>${e.status === "recusado" ? "Recusado" : "Confirmado"} por ${esc(e.resolvido_por_nome)} às ${horaBR(e.resolvido_em)}${e.resposta ? ` — ${esc(e.resposta)}` : ""}${e.status === "confirmado" && e.valor_retirado ? ` · ${R(e.valor_retirado)} retirados da venda` : ""}` : ""}</div>
    <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">
      ${pend && isAdmin() ? `<button class="btn btn-sm btn-pri" onclick="confirmarErro(this, ${e.id})">Confirmar correção</button><button class="btn btn-sm btn-perigo" onclick="modalRecusarErro(${e.id})">Recusar</button>` : ""}
      ${e.status !== "recusado" ? `<button class="btn btn-sm" onclick="imprimirDescarte(${e.id})">Imprimir aviso</button>` : ""}
    </div>
  </div>`;
}

function confirmarErro(btn, id) {
  const destinos = {};
  document.querySelectorAll(`select[data-erro="${id}"]`).forEach((s) => (destinos[s.dataset.item] = s.value));
  executar(btn, async () => {
    await api("POST", `/api/erros/${id}/resolver`, { acao: "confirmar", destinos });
    toast("Venda corrigida ✓");
    await verificarPedidos();
    await VIEWS.descartes();
  });
}
function modalRecusarErro(id) {
  abrirModal("Recusar aviso", `
    <div class="aviso">A venda continua como está: nada é retirado nem descartado no sistema.</div>
    <label class="campo">Motivo da recusa<input class="inp" id="er-motivo" maxlength="160"></label>`,
    `<button class="btn" onclick="fecharModal()">Voltar</button><button class="btn btn-escuro" onclick="recusarErro(this, ${id})">Recusar</button>`);
}
function recusarErro(btn, id) {
  executar(btn, async () => {
    await api("POST", `/api/erros/${id}/resolver`, { acao: "recusar", resposta: $("#er-motivo").value });
    fecharModal();
    toast("Aviso recusado.");
    await verificarPedidos();
    await VIEWS.descartes();
  });
}

function imprimirDescarte(id) {
  if (S.config.impressora) return imprimirNoCaixa("erro", id);
  const e = (window._erros || []).find((x) => x.id === id);
  if (!e) return;
  let el = $("#impressao");
  if (!el) { el = document.createElement("div"); el.id = "impressao"; document.body.appendChild(el); }
  const bloco = (destino, titulo) => {
    const its = e.itens.filter((i) => i.destino === destino);
    return its.length ? `<div><b>${titulo}</b></div>${its.map((i) => `<div>${i.quantidade}x ${esc(i.nome)}</div>`).join("")}<div>--------------------------------</div>` : "";
  };
  el.innerHTML = `
    <h4>REI DA TILÁPIA</h4><div style="text-align:center"><b>PEDIDO INCLUÍDO ERRADO</b></div>
    <div>--------------------------------</div>
    <div>Venda nº ${e.venda_id}${e.mesa ? " · " + esc(rotuloMesa(e.mesa)) : ""}</div>
    <div>${dataBR(e.data_hora)} ${horaBR(e.data_hora)} · ${esc(e.usuario)}</div>
    <div>Motivo: ${esc(e.motivo)}</div>
    <div>Situação: ${esc(e.status_rotulo)}</div>
    <div>--------------------------------</div>
    ${bloco("descartar", "DESCARTAR:")}${bloco("estoque", "VOLTA AO ESTOQUE:")}`;
  if (window.AndroidApp && AndroidApp.imprimir) AndroidApp.imprimir(); else window.print();
}

VIEWS.descartes = async () => {
  const carregar = async () => {
    const erros = await api("GET", `/api/erros?${qPeriodo()}`);
    if (!$("#conteudo") || S.tela !== "descartes") return;
    window._erros = erros;
    const { de, ate } = isAdmin() ? S.periodo : { de: dataISO(), ate: dataISO() };
    const noPeriodo = (e) => e.data >= de && e.data <= ate;
    const pendentes = erros.filter((e) => e.status === "pendente");
    const confirmados = erros.filter((e) => e.status === "confirmado" && noPeriodo(e));
    const outros = erros.filter((e) => e.status !== "pendente" && noPeriodo(e));
    // resumo por produto: o que ainda vai ser descartado e o que já foi
    const prod = {};
    const somar = (lista, campo) => lista.forEach((e) => e.itens.filter((i) => i.destino === "descartar").forEach((i) => {
      const p = (prod[i.produto_id] = prod[i.produto_id] || { nome: i.nome, pend: 0, feito: 0, custo: 0 });
      p[campo] += i.quantidade;
      p.custo += i.quantidade * (i.custo_unit || 0);
    }));
    somar(pendentes, "pend");
    somar(confirmados, "feito");
    const linhasP = Object.values(prod).sort((a, b) => b.pend - a.pend || b.feito - a.feito);
    const tot = (c) => linhasP.reduce((s, p) => s + p[c], 0);
    $("#topo-dir").innerHTML = isAdmin() ? `<button class="btn" onclick="baixar('/api/exportar/descartes.csv?${qPeriodo()}')">Exportar (CSV)</button>` : "";
    $("#conteudo").innerHTML = `
    <div class="pilha">
      ${isAdmin() ? `<div class="card"><div class="card-corpo">${filtroPeriodo(carregar)}</div></div>` : ""}
      <div class="kpis">
        <div class="card kpi ${pendentes.length ? "destaque" : ""}"><div class="rot">A descartar (aguardando)</div><div class="val ${tot("pend") ? "neg" : ""}">${N(tot("pend"))}</div><div class="sub">${pendentes.length} aviso(s) pendente(s)</div></div>
        <div class="card kpi"><div class="rot">Descartado ${isAdmin() ? "no período" : "hoje"}</div><div class="val">${N(tot("feito"))}</div><div class="sub">unidade(s) confirmada(s)</div></div>
        ${isAdmin() ? `<div class="card kpi"><div class="rot">Custo das perdas</div><div class="val">${R(confirmados.reduce((s, e) => s + e.itens.reduce((t, i) => t + (i.destino === "descartar" ? i.quantidade * i.custo_unit : 0), 0), 0))}</div><div class="sub">já descontado do resultado</div></div>` : ""}
      </div>
      <div class="card"><div class="card-cab"><h3>O que será descartado</h3></div>
        <div class="tabela-wrap"><table>
          <thead><tr><th>Produto</th><th class="num">Aguardando</th><th class="num">Já descartado</th>${isAdmin() ? '<th class="num">Custo</th>' : ""}</tr></thead>
          <tbody>${linhasP.map((p) => `<tr><td><b>${esc(p.nome)}</b></td><td class="num">${p.pend ? `<span class="tag alerta">${N(p.pend)}</span>` : "0"}</td><td class="num">${N(p.feito)}</td>${isAdmin() ? `<td class="num">${R(p.custo)}</td>` : ""}</tr>`).join("") || `<tr><td colspan="4" class="vazio">Nada para descartar.</td></tr>`}</tbody>
        </table></div></div>
      ${pendentes.length ? `<div class="card"><div class="card-cab"><h3>Aguardando ${isAdmin() ? "sua confirmação" : "o administrador"}</h3></div>${pendentes.map(htmlAvisoErro).join("")}</div>` : ""}
      <div class="card"><div class="card-cab"><h3>Histórico ${isAdmin() ? "do período" : "de hoje"}</h3></div>${outros.map(htmlAvisoErro).join("") || `<div class="vazio">Nenhum pedido errado resolvido ${isAdmin() ? "neste período" : "hoje"}.</div>`}</div>
      <div class="muted small">Para informar um erro, abra a mesa em <b>Mesas</b> ou a venda em <b>Vendas</b> (ou o pedido online) e toque em <b>Pedido errado</b>.</div>
    </div>`;
  };
  await carregar();
};

// ---------------------------------------------------------- período ------
function filtroPeriodo(aoMudar) {
  const at = [["hoje", "Hoje"], ["ontem", "Ontem"], ["7d", "7 dias"], ["mes", "Este mês"], ["mesant", "Mês passado"]];
  window._aoMudarPeriodo = aoMudar;
  return `<div class="filtros">
    <div class="atalhos">${at.map(([k, t]) => `<button class="${S.periodo.atalho === k ? "ativo" : ""}" onclick="atalhoPeriodo('${k}')">${t}</button>`).join("")}</div>
    <input type="date" class="inp" value="${S.periodo.de}" onchange="S.periodo.de=this.value;S.periodo.atalho='';_aoMudarPeriodo()" aria-label="De">
    <span class="muted small">até</span>
    <input type="date" class="inp" value="${S.periodo.ate}" onchange="S.periodo.ate=this.value;S.periodo.atalho='';_aoMudarPeriodo()" aria-label="Até">
  </div>`;
}
function atalhoPeriodo(k) {
  const d = new Date();
  let de = new Date(d), ate = new Date(d);
  if (k === "ontem") { de.setDate(d.getDate() - 1); ate = new Date(de); }
  if (k === "7d") de.setDate(d.getDate() - 6);
  if (k === "mes") de = new Date(d.getFullYear(), d.getMonth(), 1);
  if (k === "mesant") { de = new Date(d.getFullYear(), d.getMonth() - 1, 1); ate = new Date(d.getFullYear(), d.getMonth(), 0); }
  S.periodo = { de: dataISO(de), ate: dataISO(ate), atalho: k };
  window._aoMudarPeriodo();
}
const qPeriodo = () => `de=${S.periodo.de}&ate=${S.periodo.ate}`;

// ----------------------------------------------------------- admin: painel
VIEWS.painel = async () => {
  const hojeISO = dataISO();
  const d7 = new Date(); d7.setDate(d7.getDate() - 13);
  const mesas = await api("GET", "/api/mesas");
  const [r, r14, prods] = await Promise.all([
    api("GET", `/api/financeiro?de=${hojeISO}&ate=${hojeISO}`),
    api("GET", `/api/financeiro?de=${dataISO(d7)}&ate=${hojeISO}`),
    api("GET", "/api/produtos"),
  ]);
  $("#topo-dir").innerHTML = `<button class="btn btn-pri" onclick="ir('pdv')">+ Nova venda</button>`;
  // série de 14 dias
  const serie = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const iso = dataISO(d);
    const x = r14.por_dia.find((p) => p.data === iso);
    serie.push({ iso, valor: x ? x.valor : 0 });
  }
  const maxS = Math.max(1, ...serie.map((s) => s.valor));
  $("#conteudo").innerHTML = `
  <div class="pilha">
    <div id="aviso-atualizacao"></div>
    ${r.erros_pendentes ? `<div class="aviso"><b>Pedido incluído errado:</b> ${r.erros_pendentes} aviso(s) aguardando sua confirmação. <a href="#" onclick="ir('descartes');return false">Ver o que será descartado</a></div>` : ""}
    ${r.estoque_baixo.length ? `<div class="aviso"><b>Atenção ao estoque:</b> ${r.estoque_baixo.map((p) => `${esc(p.nome)} (${p.estoque <= 0 ? "esgotado" : "restam " + p.estoque})`).join(", ")}. <a href="#" onclick="ir('produtos');return false">Repor estoque</a></div>` : ""}
    <div class="kpis">
      <div class="card kpi" style="cursor:pointer" onclick="ir('mesas')"><div class="rot">Mesas ocupadas agora</div><div class="val">${N(mesas.ocupadas)}</div><div class="sub">${R(mesas.total)} a receber · ver mesas ›</div></div>
      <div class="card kpi destaque"><div class="rot">Faturamento de hoje</div><div class="val">${R(r.receita)}</div><div class="sub">${N(r.vendas)} venda(s) · ticket médio ${R(r.ticket_medio)}</div></div>
      <div class="card kpi"><div class="rot">Lucro bruto hoje</div><div class="val ${r.lucro_bruto >= 0 ? "pos" : "neg"}">${R(r.lucro_bruto)}</div><div class="sub">Custo dos produtos ${R(r.cmv)}</div></div>
      <div class="card kpi"><div class="rot">Resultado hoje</div><div class="val ${r.resultado >= 0 ? "pos" : "neg"}">${R(r.resultado)}</div><div class="sub">após despesas de ${R(r.despesas)}${r.perdas ? ` e perdas de ${R(r.perdas)}` : ""}</div></div>
      <div class="card kpi"><div class="rot">Itens vendidos hoje</div><div class="val">${N(r.itens_vendidos)}</div><div class="sub">${r.canceladas} cancelamento(s)</div></div>
    </div>
    <div class="duas-col">
      <div class="card"><div class="card-cab"><h3>Faturamento · últimos 14 dias</h3><div class="dir"><span class="muted small tnum">Total ${R(r14.receita)}</span></div></div>
        <div class="card-corpo"><div class="grafico-dias">${serie.map((s, i) => `<div class="col ${i % 2 ? "" : "impar"}" title="${dataBR(s.iso)}: ${R(s.valor)}"><div class="b" style="height:${(s.valor / maxS) * 100}%"></div><div class="d">${s.iso.slice(8)}/${s.iso.slice(5, 7)}</div></div>`).join("")}</div></div>
      </div>
      <div class="card"><div class="card-cab"><h3>Vendido hoje por categoria</h3></div>
        <div class="card-corpo">${htmlBarras(r.por_categoria.map((c) => ({ rot: c.categoria, v: c.quantidade, dir: `${N(c.quantidade)} un · ${R(c.valor)}` })))}</div>
      </div>
    </div>
    ${htmlEstoqueDia(prods)}
  </div>`;
  desenharAtualizacao();
  conferirAtualizacao().catch(() => {}); // não atrasa o Painel se a internet estiver lenta
  clearInterval(S.timer); // só um atualizador por vez
  S.timer = setInterval(() => { if (S.tela === "painel" && !$("#modal-raiz .modal")) VIEWS.painel().catch(() => {}); }, 60000);
};

function htmlBarras(lista) {
  if (!lista.length) return `<div class="vazio">Sem vendas no período.</div>`;
  const max = Math.max(1, ...lista.map((x) => x.v));
  return `<div class="barras">${lista.map((x) => `
    <div class="barra-linha"><span>${esc(x.rot)}</span><div class="barra-trilho"><div class="barra-cheia" style="width:${(x.v / max) * 100}%"></div></div><span class="tnum small">${x.dir}</span></div>`).join("")}</div>`;
}

// ----------------------------------------------------------- admin: vendas
VIEWS.vendas = async () => {
  const carregar = async () => {
    const vendas = await api("GET", `/api/vendas?${qPeriodo()}`);
    const ok = vendas.filter((v) => v.status === "ok");
    const total = ok.reduce((s, v) => s + v.total, 0);
    $("#conteudo").innerHTML = `
      <div class="pilha">
        <div class="card"><div class="card-corpo">${filtroPeriodo(carregar)}</div></div>
        <div class="kpis">
          <div class="card kpi destaque"><div class="rot">Total vendido</div><div class="val">${R(total)}</div><div class="sub">${N(ok.length)} venda(s)</div></div>
          <div class="card kpi"><div class="rot">Canceladas</div><div class="val">${N(vendas.length - ok.length)}</div></div>
        </div>
        <div class="card"><div class="card-cab"><h3>Vendas do período</h3><div class="dir"><button class="btn btn-sm" onclick="baixar('/api/exportar/vendas.csv?${qPeriodo()}')">Exportar Excel (CSV)</button></div></div>
        ${htmlVendas(vendas, true)}</div>
      </div>`;
  };
  await carregar();
};

// --------------------------------------------------------- admin: produtos
VIEWS.produtos = async () => {
  const prods = await api("GET", "/api/produtos?todos=1");
  $("#topo-dir").innerHTML = `<button class="btn btn-escuro" onclick="modalSetores()">🍳🍺 Cozinha ou bar</button><button class="btn" onclick="modalOleo()">🛢️ Óleo</button><button class="btn" onclick="modalMovimentos()">Histórico do estoque</button><button class="btn btn-pri" onclick="modalProduto()">+ Novo produto</button>`;
  window._prods = prods;
  const ativos = prods.filter((p) => p.ativo);
  const valorEstoque = ativos.filter((p) => p.controla_estoque && p.estoque > 0).reduce((s, p) => s + p.estoque * p.custo, 0);
  const baixos = ativos.filter((p) => p.controla_estoque && p.estoque <= p.estoque_minimo).length;
  const semFoto = ativos.filter((p) => p.no_cardapio && !p.midias.length).length;
  $("#conteudo").innerHTML = `
  <div class="pilha">
    <div class="kpis">
      <div class="card kpi"><div class="rot">Produtos ativos</div><div class="val">${N(ativos.length)}</div><div class="sub">${N(ativos.filter((p) => p.no_cardapio).length)} no cardápio online</div></div>
      <div class="card kpi"><div class="rot">Estoque baixo / esgotado</div><div class="val ${baixos ? "neg" : ""}">${N(baixos)}</div></div>
      <div class="card kpi"><div class="rot">Valor em estoque (custo)</div><div class="val">${R(valorEstoque)}</div></div>
      <div class="card kpi"><div class="rot">No cardápio sem foto</div><div class="val ${semFoto ? "neg" : ""}">${N(semFoto)}</div><div class="sub">Clique em Editar para adicionar</div></div>
    </div>
    <input class="inp" id="busca-prod" type="search" placeholder="🔍 Buscar item no estoque (nome ou categoria)" oninput="filtrarProdutos(this.value)" value="${esc(S.buscaProd || "")}">
    <div class="card"><div class="tabela-wrap"><table>
      <thead><tr><th></th><th>Produto</th><th class="esc-movel">Categoria</th><th class="num">Preço</th><th class="num esc-movel">Custo</th><th class="num esc-movel">Margem</th><th class="num esc-movel">Vendido hoje</th><th class="num">Estoque</th><th></th></tr></thead>
      <tbody>${prods.map((p) => {
        const custoTot = p.custo + (p.custo_oleo || 0);
        const margem = p.preco ? Math.round(((p.preco - custoTot) / p.preco) * 100) : 0;
        const est = !p.controla_estoque ? '<span class="muted">não controla</span>' : p.estoque <= 0 ? `<span class="tag ruim">${N(p.estoque)}</span>` : p.estoque <= p.estoque_minimo ? `<span class="tag alerta">${N(p.estoque)}</span>` : `<b>${N(p.estoque)}</b>`;
        return `<tr class="${p.ativo ? "" : "inativo"}" data-busca="${esc(semAcento(p.nome + " " + p.categoria))}" ${buscaOculta(p) ? 'style="display:none"' : ""}>
          <td style="width:56px">${miniatura(p)}</td>
          <td><b>${esc(p.nome)}</b>${p.ativo ? "" : ' <span class="tag">inativo</span>'}${p.destaque ? ' <span class="tag alerta">destaque</span>' : ""}
            <div class="muted small">${tagSetor(p.setor_pedido)} ${p.no_cardapio ? `No cardápio · ${p.midias.length} foto(s)/vídeo(s)` : "Fora do cardápio online"}${p.controla_estoque ? ` · mínimo ${N(p.estoque_minimo)}` : ""}${p.reservado ? ` · <b>${p.reservado} reservado(s) em pedidos</b>` : ""}</div></td>
          <td class="esc-movel"><span class="tag">${esc(p.categoria)}</span></td>
          <td class="num">${R(p.preco)}</td><td class="num esc-movel">${R(custoTot)}${p.custo_oleo ? `<div class="muted small">com óleo ${R(p.custo_oleo)}</div>` : ""}</td>
          <td class="num esc-movel ${margem < 0 ? "neg" : ""}">${margem}%</td>
          <td class="num esc-movel">${N(p.vendidos_hoje)}</td>
          <td class="num">${est}</td>
          <td style="white-space:nowrap;text-align:right">
            ${p.controla_estoque && p.ativo ? `<button class="btn btn-sm btn-pri" onclick="modalEstoque(${p.id})">Estoque</button>` : ""}
            <button class="btn btn-sm" onclick="modalProduto(${p.id})">Editar</button>
          </td></tr>`;
      }).join("") || `<tr><td colspan="9" class="vazio">Nenhum produto cadastrado.</td></tr>`}</tbody>
    </table></div></div>
  </div>`;
};

const buscaOculta = (p) => !!S.buscaProd && !semAcento(p.nome + " " + p.categoria).includes(semAcento(S.buscaProd));
function filtrarProdutos(q) {
  S.buscaProd = q;
  const t = semAcento(q);
  document.querySelectorAll("tr[data-busca]").forEach((tr) => { tr.style.display = !t || tr.dataset.busca.includes(t) ? "" : "none"; });
}
async function modalOleo() {
  const o = await api("GET", "/api/oleo");
  abrirModal("Óleo de fritura", `
    <div class="aviso">Informe a compra do óleo. O sistema calcula o preço do litro e, para cada produto com "óleo gasto (ml)" preenchido, soma o óleo ao custo de cada venda.</div>
    <div class="grid2">
      <label class="campo">Preço pago (R$)<input class="inp" id="o-preco" inputmode="decimal" value="${centParaTexto(o.preco)}" oninput="calcLitroOleo()"></label>
      <label class="campo">Litros da compra<input class="inp" id="o-litros" inputmode="decimal" value="${esc(o.litros)}" oninput="calcLitroOleo()"></label>
    </div>
    <div id="o-resumo" class="small"></div>`,
    `<button class="btn" onclick="fecharModal()">Cancelar</button><button class="btn btn-pri" onclick="salvarOleo(this)">Salvar</button>`);
  calcLitroOleo();
}
function calcLitroOleo() {
  const preco = parseMoeda($("#o-preco").value), l = parseFloat(String($("#o-litros").value).replace(",", "."));
  $("#o-resumo").innerHTML = preco >= 0 && l > 0 ? `Litro do óleo: <b>${R(Math.round(preco / l))}</b> · 100 ml custam <b>${R(Math.round(preco / l / 10))}</b>` : "";
}
function salvarOleo(btn) {
  executar(btn, async () => {
    const preco = parseMoeda($("#o-preco").value);
    if (isNaN(preco) || preco < 0) throw new Error("Preço inválido. Use o formato 157,90.");
    await api("PUT", "/api/oleo", { preco, litros: $("#o-litros").value });
    fecharModal();
    toast("Óleo salvo!");
    render();
  });
}

function miniatura(p) {
  const m = p.midias && p.midias[0];
  if (!m) return `<div class="mini vazia" title="Sem foto">${ic("cardapio")}</div>`;
  return m.tipo === "foto"
    ? `<img class="mini" src="${esc(m.url)}" alt="" loading="lazy">`
    : `<video class="mini" src="${esc(m.url)}#t=0.1" muted preload="metadata"></video>`;
}

function modalProduto(id) {
  const p = id ? window._prods.find((x) => x.id === id) : { nome: "", categoria: "Porções", preco: 0, custo: 0, estoque: 0, estoque_minimo: 0, controla_estoque: 1, ativo: 1, descricao: "", no_cardapio: 1, destaque: 0, midias: [] };
  abrirModal(id ? "Editar produto" : "Novo produto", `
    <label class="campo">Nome<input class="inp" id="p-nome" value="${esc(p.nome)}" maxlength="80"></label>
    <div class="grid2">
      <label class="campo">Categoria<select class="inp" id="p-cat" ${id ? "" : `onchange="$('#p-setor').value=this.value==='Bebidas'?'bar':'cozinha'"`}>${S.config.categorias.map((c) => `<option ${c === p.categoria ? "selected" : ""}>${c}</option>`).join("")}</select></label>
      <label class="campo">Preço de venda (R$)<input class="inp" id="p-preco" inputmode="decimal" value="${centParaTexto(p.preco)}"></label>
    </div>
    <label class="campo">Descrição para o cliente <span class="muted" style="font-weight:400">(aparece no cardápio)</span>
      <textarea class="inp" id="p-desc" rows="2" maxlength="500" placeholder="Ex.: Filé de tilápia empanado, acompanha arroz, fritas e salada. Serve 2 pessoas.">${esc(p.descricao)}</textarea></label>
    <div class="grid2">
      <label class="campo">Custo unitário (R$)<input class="inp" id="p-custo" inputmode="decimal" value="${centParaTexto(p.custo)}"></label>
      <label class="campo">Estoque mínimo (alerta)<input class="inp" id="p-min" type="number" min="0" value="${p.estoque_minimo}"></label>
    </div>
    ${id ? "" : `<label class="campo">Estoque inicial (quantidade)<input class="inp" id="p-est" type="number" min="0" value="0"></label>`}
    <label class="campo">O pedido vai para<select class="inp" id="p-setor">
      ${[["cozinha", "🍳 Cozinha"], ["bar", "🍺 Bar"], ["nenhum", "Pela categoria, sem conferência por câmera"]].map(([k, t]) => `<option value="${k}" ${(p.setor || (p.categoria === "Bebidas" ? "bar" : "cozinha")) === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <label class="check"><input type="checkbox" id="p-controla" ${p.controla_estoque ? "checked" : ""}> Controlar estoque deste produto</label>
    <div class="muted small" style="margin-top:-6px">Desmarque para itens feitos na hora sem contagem (ex.: pratos do dia).</div>
    <label class="campo">Óleo gasto por unidade (ml) <span class="muted" style="font-weight:400">— deixe 0 se não é frito; o custo é somado sozinho</span>
      <input class="inp" id="p-oleo" type="number" min="0" max="5000" value="${p.oleo_ml || 0}"></label>
    <label class="check"><input type="checkbox" id="p-cardapio" ${p.no_cardapio ? "checked" : ""}> Mostrar no cardápio online dos clientes</label>
    <label class="check"><input type="checkbox" id="p-destaque" ${p.destaque ? "checked" : ""}> Destaque da casa (aparece no topo do cardápio)</label>
    ${id ? `<label class="check"><input type="checkbox" id="p-ativo" ${p.ativo ? "checked" : ""}> Produto ativo (desmarque para esconder de todas as telas)</label>` : ""}
    <div class="caixa-midias">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <b>Fotos e vídeos</b><span class="muted small">A primeira é a capa. Fotos até 10 MB, vídeos até 80 MB (MP4).</span>
      </div>
      ${id ? `<div class="grade-midias" id="grade-midias">${htmlMidias(p)}</div>
        <label class="btn btn-escuro" style="justify-self:start">
          <input type="file" id="p-arquivos" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" multiple hidden onchange="enviarMidias(${id}, this)">
          + Adicionar fotos/vídeos</label>
        <div id="progresso-midia"></div>`
      : `<div class="muted small">Salve o produto primeiro. Em seguida a tela para adicionar fotos e vídeos abre automaticamente.</div>`}
    </div>`,
    `${id ? `<button class="btn btn-perigo" style="margin-right:auto" onclick="excluirProduto(this, ${id})">Excluir</button>` : ""}
     <button class="btn" onclick="fecharModal()">${id ? "Fechar" : "Cancelar"}</button><button class="btn btn-pri" onclick="salvarProduto(this, ${id || 0})">${id ? "Salvar" : "Salvar e adicionar fotos"}</button>`, true);
}

// ---- conferência de cozinha x bar
const semAcento = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const NOME_COMIDA = /\b(porcao|file|frango|tilapia|batata|calabresa|arroz|camarao|merluza|isca|pudim|salada|moqueca|carne|peixe)\b/;
const NOME_BEBIDA = /\b(cerveja|chopp?|heineken|skol|brahma|original|beats|balde|caipirinha|caipiroska|drink|vodka|smirnoff|sminorff|absolut|gin|dose|shot|whisky|black|gold|ballantines|buchanans?|bucannas|jack daniels|balena|licor|vinho|energetico|enegertico|monster|redbull|red bull|refrigerante|coca|guarana|fanta|sprite|soda|suco|agua|h2o|ice|tea|tonica|gelo)\b/;
const pareceBebida = (nome) => NOME_BEBIDA.test(semAcento(nome)) && !NOME_COMIDA.test(semAcento(nome));
const sugestoesBar = () => S.listaSetores.filter((p) => S.setores[p.id] === "cozinha" && pareceBebida(p.nome));

function modalSetores() {
  S.listaSetores = window._prods.filter((p) => p.ativo).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  S.setores = Object.fromEntries(S.listaSetores.map((p) => [p.id, p.setor_pedido]));
  S.suspeitos = new Set(sugestoesBar().map((p) => p.id));
  abrirModal("Cozinha ou bar: para onde vai cada pedido", `
    <div id="setores-aviso"></div>
    <input class="inp" id="setores-busca" placeholder="Buscar produto…" oninput="desenharSetores()">
    <div id="setores-lista"></div>`,
    `<button class="btn" onclick="fecharModal()">Cancelar</button><button class="btn btn-pri" onclick="salvarSetores(this)">Salvar</button>`, true);
  desenharSetores();
}
function desenharSetores() {
  const n = sugestoesBar().length;
  $("#setores-aviso").innerHTML = n ? `<div class="aviso"><b>${n} produto(s) com nome de bebida estão indo para a cozinha</b> (marcados em amarelo). Confira e ajuste.
    <div style="margin-top:6px"><button class="btn btn-sm btn-escuro" onclick="aplicarSugestoes()">Passar os ${n} para o bar</button></div></div>` : "";
  const termo = semAcento($("#setores-busca").value.trim());
  const lista = S.listaSetores.filter((p) => !termo || semAcento(p.nome).includes(termo))
    .sort((a, b) => S.suspeitos.has(b.id) - S.suspeitos.has(a.id));
  $("#setores-lista").innerHTML = lista.map((p) => `<div class="linha-setor ${S.suspeitos.has(p.id) && S.setores[p.id] === "cozinha" ? "suspeito" : ""}">
    <div><b>${esc(p.nome)}</b><div class="muted small">${esc(p.categoria)} · ${R(p.preco)}</div></div>
    <div class="atalhos">${Object.entries(SETORES).map(([k, s]) => `<button class="${S.setores[p.id] === k ? "ativo" : ""}" onclick="marcarSetor(${p.id},'${k}')">${s.icone} ${s.nome}</button>`).join("")}</div>
  </div>`).join("") || `<div class="vazio">Nenhum produto encontrado.</div>`;
}
function marcarSetor(id, setor) { S.setores[id] = setor; desenharSetores(); }
function aplicarSugestoes() {
  for (const p of sugestoesBar()) S.setores[p.id] = "bar";
  desenharSetores();
  toast("Confira a lista e toque em Salvar.");
}
function salvarSetores(btn) {
  executar(btn, async () => {
    const mudou = Object.fromEntries(S.listaSetores.filter((p) => S.setores[p.id] !== p.setor_pedido).map((p) => [p.id, S.setores[p.id]]));
    if (Object.keys(mudou).length) await api("PUT", "/api/produtos/setores", { setores: mudou });
    fecharModal();
    toast(Object.keys(mudou).length ? `${Object.keys(mudou).length} produto(s) atualizados ✓` : "Nada foi alterado.");
    render();
  });
}

function htmlMidias(p) {
  if (!p.midias.length) return `<div class="muted small" style="grid-column:1/-1">Nenhuma foto ou vídeo ainda. Produtos com foto vendem mais!</div>`;
  return p.midias.map((m, i) => `
    <div class="midia-item">
      ${m.tipo === "foto" ? `<img src="${esc(m.url)}" alt="">` : `<video src="${esc(m.url)}#t=0.1" muted preload="metadata" controls playsinline></video>`}
      ${i === 0 ? `<span class="tag ok capa">Capa</span>` : ""}
      <div class="acoes-midia">
        ${i === 0 ? "" : `<button class="btn btn-sm" onclick="capaMidia(${p.id}, ${m.id})">Usar como capa</button>`}
        <button class="btn btn-sm btn-perigo" onclick="excluirMidia(${p.id}, ${m.id})" aria-label="Excluir">Excluir</button>
      </div>
    </div>`).join("");
}

async function recarregarMidias(pid) {
  window._prods = await api("GET", "/api/produtos?todos=1");
  const p = window._prods.find((x) => x.id === pid);
  const g = $("#grade-midias");
  if (g && p) g.innerHTML = htmlMidias(p);
}

function enviarUm(pid, arquivo, aoProgresso) {
  return new Promise((ok, falha) => {
    const xhr = window.REI_WEB ? new REI_WEB.XHR() : new XMLHttpRequest();
    xhr.open("POST", `/api/produtos/${pid}/midias`);
    xhr.setRequestHeader("X-Token", S.token);
    xhr.setRequestHeader("Content-Type", arquivo.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) aoProgresso(e.loaded / e.total); };
    xhr.onload = () => {
      let d = {};
      try { d = JSON.parse(xhr.responseText); } catch (e) { /* */ }
      if (xhr.status >= 200 && xhr.status < 300) ok(d); else falha(new Error(d.erro || `Falha ao enviar ${arquivo.name}.`));
    };
    xhr.onerror = () => falha(new Error(`Falha ao enviar ${arquivo.name}. Verifique a conexão.`));
    xhr.send(arquivo);
  });
}

async function enviarMidias(pid, input) {
  const arquivos = Array.from(input.files || []);
  input.value = "";
  if (!arquivos.length) return;
  const prog = $("#progresso-midia");
  let enviados = 0;
  for (const [i, arq] of arquivos.entries()) {
    const nomeCurto = esc(arq.name.length > 36 ? arq.name.slice(0, 33) + "…" : arq.name);
    try {
      if (arq.type === "image/heic" || /\.heic$/i.test(arq.name)) throw new Error(`${arq.name}: formato HEIC (iPhone) não é aceito. No iPhone, ative Ajustes > Câmera > Formatos > "Mais compatível".`);
      await enviarUm(pid, arq, (f) => {
        if (prog) prog.innerHTML = `<div class="small">Enviando ${i + 1} de ${arquivos.length}: ${nomeCurto} — ${Math.round(f * 100)}%</div><div class="barra-trilho"><div class="barra-cheia" style="width:${f * 100}%"></div></div>`;
      });
      enviados++;
    } catch (e) {
      toast(e.message, true);
    }
  }
  if (prog) prog.innerHTML = enviados ? `<div class="small pos">${enviados} arquivo(s) enviado(s) ✓</div>` : "";
  await recarregarMidias(pid);
}

async function excluirMidia(pid, mid) {
  if (!confirm("Excluir esta foto/vídeo?")) return;
  try { await api("DELETE", `/api/midias/${mid}`); await recarregarMidias(pid); } catch (e) { toast(e.message, true); }
}
async function capaMidia(pid, mid) {
  try { await api("POST", `/api/midias/${mid}/capa`); await recarregarMidias(pid); toast("Capa alterada!"); } catch (e) { toast(e.message, true); }
}

function salvarProduto(btn, id) {
  executar(btn, async () => {
    const preco = parseMoeda($("#p-preco").value), custo = parseMoeda($("#p-custo").value);
    if (isNaN(preco) || isNaN(custo)) throw new Error("Preço ou custo inválido. Use o formato 12,50.");
    const dados = {
      nome: $("#p-nome").value, categoria: $("#p-cat").value, preco, custo, descricao: $("#p-desc").value,
      estoque_minimo: Number($("#p-min").value || 0), controla_estoque: $("#p-controla").checked,
      no_cardapio: $("#p-cardapio").checked, destaque: $("#p-destaque").checked, oleo_ml: Number($("#p-oleo").value || 0), setor: $("#p-setor").value,
    };
    if (id) {
      dados.ativo = $("#p-ativo").checked;
      await api("PUT", `/api/produtos/${id}`, dados);
      fecharModal();
      toast("Produto salvo!");
      render();
    } else {
      dados.estoque = Number($("#p-est").value || 0);
      const r = await api("POST", "/api/produtos", dados);
      toast("Produto criado! Agora adicione fotos e vídeos.");
      window._prods = await api("GET", "/api/produtos?todos=1");
      modalProduto(r.id);
      VIEWS.produtos().then(() => { if (!$("#modal-raiz .modal")) return; }).catch(() => {});
    }
  });
}
function excluirProduto(btn, id) {
  if (!confirm("Excluir este produto? Se ele já tiver vendas, será apenas desativado.")) return;
  executar(btn, async () => {
    const r = await api("DELETE", `/api/produtos/${id}`);
    fecharModal();
    toast(r.msg);
    render();
  });
}

function modalEstoque(id) {
  const p = window._prods.find((x) => x.id === id);
  abrirModal(`Estoque · ${esc(p.nome)}`, `
    <div class="kpis" style="grid-template-columns:1fr 1fr"><div class="card kpi"><div class="rot">Estoque atual</div><div class="val">${N(p.estoque)}</div></div><div class="card kpi"><div class="rot">Vendido hoje</div><div class="val">${N(p.vendidos_hoje)}</div></div></div>
    <div class="atalhos" id="e-tipo">
      <button class="ativo" data-t="entrada" onclick="tipoEstoque(this)">Entrada (compra/reposição)</button>
      <button data-t="ajuste" onclick="tipoEstoque(this)">Ajuste / contagem</button>
    </div>
    <div id="e-entrada" class="grid2">
      <label class="campo">Quantidade que entrou<input class="inp" id="e-qtd" type="number" min="1"></label>
      <label class="campo">Custo unitário (R$)<input class="inp" id="e-custo" inputmode="decimal" value="${centParaTexto(p.custo)}"></label>
    </div>
    <div id="e-ajuste" class="hidden">
      <label class="campo">Quantidade correta em estoque<input class="inp" id="e-novo" type="number" min="0" value="${p.estoque}"></label>
    </div>
    <label class="campo">Observação <span id="e-obs-rot" class="muted">(opcional)</span><input class="inp" id="e-obs" placeholder="Ex.: Nota fiscal 123 / Perda / Contagem semanal"></label>`,
    `<button class="btn" onclick="fecharModal()">Cancelar</button><button class="btn btn-pri" onclick="salvarEstoque(this, ${id})">Salvar</button>`);
}
function tipoEstoque(b) {
  document.querySelectorAll("#e-tipo button").forEach((x) => x.classList.toggle("ativo", x === b));
  const aj = b.dataset.t === "ajuste";
  $("#e-entrada").classList.toggle("hidden", aj);
  $("#e-ajuste").classList.toggle("hidden", !aj);
  $("#e-obs-rot").textContent = aj ? "(obrigatório: motivo)" : "(opcional)";
}
function salvarEstoque(btn, id) {
  executar(btn, async () => {
    const tipo = $("#e-tipo .ativo").dataset.t;
    const corpo = { produto_id: id, tipo, observacao: $("#e-obs").value };
    if (tipo === "entrada") {
      corpo.quantidade = Number($("#e-qtd").value);
      corpo.custo_unit = parseMoeda($("#e-custo").value);
      if (isNaN(corpo.custo_unit)) throw new Error("Custo inválido.");
    } else corpo.quantidade = Number($("#e-novo").value);
    await api("POST", "/api/estoque", corpo);
    fecharModal();
    toast("Estoque atualizado!");
    render();
  });
}

async function modalMovimentos() {
  const carregar = async () => {
    const movs = await api("GET", `/api/estoque/movimentos?${qPeriodo()}`);
    const nomes = { entrada: ["Entrada", "ok"], ajuste: ["Ajuste", "alerta"], venda: ["Venda", ""], cancelamento: ["Cancelamento", "alerta"], estorno: ["Estorno (pedido errado)", "alerta"], descarte: ["Descarte", "ruim"] };
    abrirModal("Histórico do estoque", `
      ${filtroPeriodo(carregar)}
      <div class="tabela-wrap"><table>
        <thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th class="num">Qtd</th><th>Obs.</th><th>Usuário</th></tr></thead>
        <tbody>${movs.map((m) => `<tr><td class="small">${dataBR(m.data_hora)} ${horaBR(m.data_hora)}</td><td>${esc(m.produto)}</td>
          <td><span class="tag ${nomes[m.tipo]?.[1] || ""}">${nomes[m.tipo]?.[0] || m.tipo}</span></td>
          <td class="num ${m.quantidade < 0 ? "neg" : "pos"}">${m.quantidade > 0 ? "+" : ""}${m.quantidade}</td>
          <td class="small">${esc(m.observacao || "")}</td><td class="small">${esc(m.usuario || "")}</td></tr>`).join("") || `<tr><td colspan="6" class="vazio">Sem movimentos no período.</td></tr>`}</tbody>
      </table></div>`, "", true);
  };
  try { await carregar(); } catch (e) { toast(e.message, true); }
}

// ------------------------------------------------------- admin: financeiro
const CATS_DESPESA = ["Fornecedores / Mercadorias", "Salários e diárias", "Aluguel", "Água / Luz / Gás", "Internet / Telefone", "Impostos e taxas", "Manutenção", "Marketing", "Taxas de cartão / delivery", "Outros"];

VIEWS.financeiro = async () => {
  const carregar = async () => {
    const [r, desp] = await Promise.all([api("GET", `/api/financeiro?${qPeriodo()}`), api("GET", `/api/despesas?${qPeriodo()}`)]);
    const periodoTxt = r.de === r.ate ? dataBR(r.de) : `${dataBR(r.de)} a ${dataBR(r.ate)}`;
    $("#topo-dir").innerHTML = `<button class="btn" onclick="baixar('/api/exportar/financeiro.csv?${qPeriodo()}')">Exportar apuração</button><button class="btn btn-pri" onclick="modalDespesa()">+ Lançar despesa</button>`;
    $("#conteudo").innerHTML = `
    <div class="pilha">
      <div class="card"><div class="card-corpo">${filtroPeriodo(carregar)}</div></div>
      <div class="kpis">
        <div class="card kpi"><div class="rot">Faturamento</div><div class="val">${R(r.receita)}</div><div class="sub">${N(r.vendas)} vendas · ticket ${R(r.ticket_medio)}</div></div>
        <div class="card kpi"><div class="rot">(−) Custo dos produtos</div><div class="val">${R(r.cmv)}</div><div class="sub">Lucro bruto ${R(r.lucro_bruto)}</div></div>
        <div class="card kpi"><div class="rot">(−) Despesas</div><div class="val">${R(r.despesas)}</div><div class="sub">${desp.length} lançamento(s)</div></div>
        <div class="card kpi destaque"><div class="rot">(=) Resultado</div><div class="val ${r.resultado >= 0 ? "pos" : "neg"}">${R(r.resultado)}</div><div class="sub">Margem ${String(r.margem).replace(".", ",")}%</div></div>
      </div>
      <div class="card"><div class="card-cab"><h3>Apuração · ${periodoTxt}</h3></div>
        <div class="tabela-wrap"><table><tbody>
          <tr><td>Faturamento bruto (antes de descontos)</td><td class="num">${R(r.receita + r.descontos)}</td></tr>
          <tr><td>(−) Descontos concedidos</td><td class="num">${R(r.descontos)}</td></tr>
          <tr><td><b>Receita de vendas</b></td><td class="num"><b>${R(r.receita)}</b></td></tr>
          <tr><td>(−) Custo das mercadorias vendidas (CMV)</td><td class="num">${R(r.cmv)}</td></tr>
          <tr><td><b>Lucro bruto</b></td><td class="num"><b>${R(r.lucro_bruto)}</b></td></tr>
          <tr><td>(−) Perdas com descarte (pedidos errados) · ${N(r.descartes.quantidade)} un. <a href="#" onclick="ir('descartes');return false">ver</a></td><td class="num">${R(r.perdas)}</td></tr>
          <tr><td>(−) Despesas do período</td><td class="num">${R(r.despesas)}</td></tr>
          <tr style="background:#fbf6ef"><td><b>RESULTADO DO PERÍODO</b></td><td class="num ${r.resultado >= 0 ? "pos" : "neg"}" style="font-size:17px"><b>${R(r.resultado)}</b></td></tr>
          ${r.brindes && r.brindes.quantidade ? `<tr><td class="muted">🎁 Brindes: ${N(r.brindes.quantidade)} un. em ${N(r.brindes.vendas)} pedido(s) · valor de tabela ${R(r.brindes.valor_tabela)} (o custo ${R(r.brindes.custo)} já está no CMV)</td><td class="num muted">${R(r.brindes.custo)}</td></tr>` : ""}
          ${r.a_receber ? `<tr><td class="muted">Incluído no faturamento: ainda a receber (mesas não fechadas)</td><td class="num muted">${R(r.a_receber)}</td></tr>` : ""}
          <tr><td class="muted">Vendas canceladas (não entram no resultado)</td><td class="num muted">${r.canceladas} · ${R(r.valor_cancelado)}</td></tr>
        </tbody></table></div>
      </div>
      <div class="duas-col">
        <div class="card"><div class="card-cab"><h3>Por forma de pagamento</h3></div><div class="card-corpo">
          ${htmlBarras(r.por_pagamento.map((x) => ({ rot: x.pagamento, v: x.valor, dir: `${R(x.valor)} (${x.n})` })))}</div></div>
        <div class="card"><div class="card-cab"><h3>Por categoria</h3></div><div class="card-corpo">
          ${htmlBarras(r.por_categoria.map((x) => ({ rot: x.categoria, v: x.valor, dir: `${N(x.quantidade)} un · ${R(x.valor)}` })))}</div></div>
      </div>
      ${r.brindes_lista && r.brindes_lista.length ? `<div class="card"><div class="card-cab"><h3>🎁 Brindes do período</h3></div>
        <div class="tabela-wrap"><table>
          <thead><tr><th>Nº</th><th>Data/hora</th><th>Para quem / motivo</th><th>Lançado por</th><th class="num">Qtd</th><th class="num">Custo</th></tr></thead>
          <tbody>${r.brindes_lista.map((b) => `<tr><td>${b.id}</td><td>${dataBR(b.data_hora.slice(0, 10))} ${horaBR(b.data_hora)}</td><td>${esc(b.motivo || "—")}</td><td>${esc(b.vendedor)}</td><td class="num">${N(b.quantidade)}</td><td class="num">${R(b.custo)}</td></tr>`).join("")}</tbody>
        </table></div></div>` : ""}
      <div class="card"><div class="card-cab"><h3>Itens vendidos no período</h3></div>
        <div class="tabela-wrap"><table>
          <thead><tr><th>Produto</th><th>Categoria</th><th class="num">Qtd vendida</th><th class="num">Faturado</th><th class="num">Custo</th><th class="num">Lucro</th><th class="num">Restante</th></tr></thead>
          <tbody>${r.por_produto.map((x) => `<tr><td>${esc(x.nome)}</td><td><span class="tag">${esc(x.categoria)}</span></td>
            <td class="num"><b>${N(x.quantidade)}</b></td><td class="num">${R(x.valor)}</td><td class="num">${R(x.custo)}</td>
            <td class="num ${x.valor - x.custo >= 0 ? "pos" : "neg"}">${R(x.valor - x.custo)}</td>
            <td class="num">${x.controla_estoque ? N(x.estoque) : "—"}</td></tr>`).join("") || `<tr><td colspan="7" class="vazio">Sem vendas no período.</td></tr>`}</tbody>
        </table></div></div>
      <div class="duas-col">
        <div class="card"><div class="card-cab"><h3>Vendas por funcionário</h3></div><div class="card-corpo">
          ${htmlBarras(r.por_vendedor.map((x) => ({ rot: x.nome, v: x.valor, dir: `${R(x.valor)} (${x.n})` })))}</div></div>
        <div class="card"><div class="card-cab"><h3>Despesas lançadas</h3></div>
          <div class="tabela-wrap"><table>
            <tbody>${desp.map((d) => `<tr><td class="small">${dataBR(d.data)}</td><td>${esc(d.descricao)}<div class="muted small">${esc(d.categoria)}</div></td>
              <td class="num">${R(d.valor)}</td><td style="text-align:right"><button class="btn btn-sm btn-perigo" onclick="excluirDespesa(this, ${d.id})">Excluir</button></td></tr>`).join("") || `<tr><td class="vazio">Nenhuma despesa no período.</td></tr>`}</tbody>
          </table></div></div>
      </div>
    </div>`;
  };
  await carregar();
  window._recarregarFin = carregar;
};

function modalDespesa() {
  abrirModal("Lançar despesa", `
    <div class="grid2">
      <label class="campo">Data<input class="inp" id="d-data" type="date" value="${dataISO()}"></label>
      <label class="campo">Valor (R$)<input class="inp" id="d-valor" inputmode="decimal" placeholder="0,00"></label>
    </div>
    <label class="campo">Descrição<input class="inp" id="d-desc" placeholder="Ex.: Compra de tilápia - Fornecedor X"></label>
    <label class="campo">Categoria<select class="inp" id="d-cat">${CATS_DESPESA.map((c) => `<option>${c}</option>`).join("")}</select></label>`,
    `<button class="btn" onclick="fecharModal()">Cancelar</button><button class="btn btn-pri" onclick="salvarDespesa(this)">Salvar</button>`);
}
function salvarDespesa(btn) {
  executar(btn, async () => {
    const valor = parseMoeda($("#d-valor").value);
    if (!valor || isNaN(valor)) throw new Error("Informe um valor válido.");
    await api("POST", "/api/despesas", { data: $("#d-data").value, valor, descricao: $("#d-desc").value, categoria: $("#d-cat").value });
    fecharModal();
    toast("Despesa lançada!");
    window._recarregarFin();
  });
}
function excluirDespesa(btn, id) {
  if (!confirm("Excluir esta despesa?")) return;
  executar(btn, async () => { await api("DELETE", `/api/despesas/${id}`); toast("Despesa excluída."); window._recarregarFin(); });
}

// ------------------------------------------- admin: calculadora de preços
const UNIDADES = ["kg", "g", "L", "ml", "un"];
const FATOR = { kg: ["peso", 1000], g: ["peso", 1], L: ["volume", 1000], ml: ["volume", 1], un: ["un", 1] };
const ROTULOS_CALC = {
  perdas: ["Perdas e desperdício", "aparas, quebra, o que estraga"],
  fixas: ["Despesas fixas", "aluguel, salários, luz, água, gás…"],
  impostos: ["Impostos", "sobre a venda"],
  cartao: ["Taxa de cartão / app", "média das maquininhas e aplicativos"],
  margem: ["Lucro desejado", "quanto quer que sobre de cada venda"],
};
const lerNumero = (s) => {
  const n = Number(String(s ?? "").trim().replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return isFinite(n) && n >= 0 ? n : 0;
};
const numTexto = (n) => (n ? String(n).replace(".", ",") : "");
const itemVazio = () => ({ nome: "", qtd: 0, unidade: "kg", preco: 0, uso: 0, uso_unidade: "g" });
const precoPsicologico = (c) => (c > 0 ? Math.ceil((c - 90) / 100) * 100 + 90 : 0); // próximo valor terminado em ,90

/* Todas as contas ficam aqui. Valores em centavos, percentuais de 0 a 99. */
function calcularPreco(f) {
  const itens = f.itens.map((i) => {
    const [tipo, fator] = FATOR[i.unidade], [tipoUso, fatorUso] = FATOR[i.uso_unidade];
    const erro = i.uso && tipo !== tipoUso ? "unidades diferentes" : i.uso && i.preco && !i.qtd ? "falta a quantidade comprada" : "";
    return { erro, custo: !erro && i.qtd ? (i.preco * i.uso * fatorUso) / (i.qtd * fator) : 0 };
  });
  const insumos = itens.reduce((s, i) => s + i.custo, 0) / (f.rendimento || 1);
  const perdas = (insumos * f.perdas) / 100;
  const custo = Math.round(insumos + perdas + f.extras);
  const taxas = f.fixas + f.impostos + f.cartao;
  const dividir = (pct) => (pct < 100 ? Math.ceil(custo / (1 - pct / 100) - 1e-6) : 0);
  const ideal = dividir(taxas + f.margem);
  return { itens, insumos, perdas, custo, taxas, minimo: dividir(taxas), ideal, sugerido: precoPsicologico(ideal),
    erro: itens.some((i) => i.erro) ? "Confira os itens marcados em vermelho." : taxas + f.margem >= 100 ? "Despesas, impostos, cartão e lucro somam 100% ou mais. Reduza algum percentual." : "" };
}
// quanto sobra vendendo por um preço qualquer
function resultadoDoPreco(preco, custo, taxas) {
  const lucro = Math.round(preco - custo - (preco * taxas) / 100);
  return { lucro, margem: preco ? (lucro / preco) * 100 : 0 };
}
const pct = (n) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

S.calc = { aba: "item", produto: "", ficha: null, busca: "", teste: "" };

function fichaDoProduto(id) {
  const d = S.calc.dados, salva = d.fichas[id];
  if (salva) return JSON.parse(JSON.stringify(salva));
  const p = d.produtos.find((x) => x.id === Number(id));
  // sem ficha: começa pelo custo que já está no cadastro, se houver
  return { itens: p?.custo ? [{ nome: "Custo já cadastrado", qtd: 1, unidade: "un", preco: p.custo, uso: 1, uso_unidade: "un" }] : [itemVazio()], rendimento: 1, extras: 0, ...d.padrao };
}

VIEWS.calculadora = async () => {
  S.calc.dados = await api("GET", "/api/calculadora");
  if (S.calc.produto && !S.calc.dados.produtos.some((p) => p.id === Number(S.calc.produto))) { S.calc.produto = ""; S.calc.ficha = null; }
  if (!S.calc.ficha) S.calc.ficha = fichaDoProduto(S.calc.produto);
  desenharCalculadora();
};

function desenharCalculadora() {
  const abas = [["item", "Calcular um item"], ["lista", "Preços de todos os itens"]];
  $("#conteudo").innerHTML = `
  <div class="pilha" style="max-width:960px">
    <div class="atalhos">${abas.map(([k, t]) => `<button class="${S.calc.aba === k ? "ativo" : ""}" onclick="S.calc.aba='${k}';desenharCalculadora()">${t}</button>`).join("")}</div>
    <div id="calc-corpo" class="pilha"></div>
  </div>`;
  if (S.calc.aba === "lista") desenharListaPrecos(); else desenharFicha();
}

function desenharFicha() {
  const { dados: d, ficha: f, produto } = S.calc;
  const insumos = [...new Set(Object.values(d.fichas).flatMap((x) => x.itens.map((i) => i.nome)).filter(Boolean))].sort();
  const selUn = (i, campo) => `<select class="inp" onchange="calcItem(${i},'${campo}',this.value)">${UNIDADES.map((u) => `<option ${f.itens[i][campo] === u ? "selected" : ""}>${u}</option>`).join("")}</select>`;
  const campoPct = (k) => `<label class="campo">${ROTULOS_CALC[k][0]} (%)<input class="inp" inputmode="decimal" value="${numTexto(f[k])}" placeholder="0" oninput="S.calc.ficha.${k}=lerNumero(this.value);calcResultado()"><span class="muted small">${ROTULOS_CALC[k][1]}</span></label>`;
  const u = d.ultimos_30_dias;
  $("#calc-corpo").innerHTML = `
    <div class="card"><div class="card-corpo pilha" style="gap:10px">
      <label class="campo">Qual item?<select class="inp" onchange="calcProduto(this.value)">
        <option value="">Item novo / só calcular (não salva)</option>
        ${d.produtos.map((p) => `<option value="${p.id}" ${Number(produto) === p.id ? "selected" : ""}>${esc(p.nome)} · ${esc(p.categoria)}${d.fichas[p.id] ? " ✓" : ""}</option>`).join("")}</select></label>
    </div></div>
    <div class="card"><div class="card-cab"><h3>1. O que vai no item</h3></div><div class="card-corpo pilha" style="gap:10px">
      <div class="muted small">Diga quanto você comprou, quanto pagou e quanto usa. Ex.: comprou <b>5 kg</b> de filé por <b>R$ 160,00</b> e usa <b>600 g</b> na porção. Para revender (lata, garrafa): comprou 12 un, usa 1 un.</div>
      <datalist id="calc-insumos">${insumos.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
      ${f.itens.map((it, i) => `<div class="insumo" id="insumo-${i}">
        <label class="campo nome">Ingrediente<input class="inp" list="calc-insumos" value="${esc(it.nome)}" maxlength="60" placeholder="Ex.: filé de tilápia" oninput="S.calc.ficha.itens[${i}].nome=this.value" onchange="calcLembrar(${i})"></label>
        <label class="campo">Comprei<span class="qtd-un"><input class="inp" inputmode="decimal" value="${numTexto(it.qtd)}" placeholder="5" oninput="calcItem(${i},'qtd',this.value)">${selUn(i, "unidade")}</span></label>
        <label class="campo">Paguei (R$)<input class="inp" inputmode="decimal" value="${it.preco ? centParaTexto(it.preco) : ""}" placeholder="0,00" oninput="calcItem(${i},'preco',this.value)"></label>
        <label class="campo">Uso no item<span class="qtd-un"><input class="inp" inputmode="decimal" value="${numTexto(it.uso)}" placeholder="600" oninput="calcItem(${i},'uso',this.value)">${selUn(i, "uso_unidade")}</span></label>
        <div class="custo-insumo"><b class="tnum" id="custo-${i}"></b><button class="btn btn-sm btn-perigo" onclick="calcRemover(${i})" aria-label="Remover ingrediente">Remover</button></div>
      </div>`).join("")}
      <div><button class="btn" onclick="calcAdicionar()">+ Ingrediente</button></div>
      <div class="grid2">
        <label class="campo">Esta receita rende quantas unidades?<input class="inp" inputmode="decimal" value="${numTexto(f.rendimento)}" oninput="S.calc.ficha.rendimento=lerNumero(this.value)||1;calcResultado()"></label>
        <label class="campo">Outros custos por unidade (R$)<input class="inp" inputmode="decimal" value="${f.extras ? centParaTexto(f.extras) : ""}" placeholder="Embalagem, canudo, gelo…" oninput="S.calc.ficha.extras=parseMoeda(this.value)||0;calcResultado()"></label>
      </div>
    </div></div>
    <div class="card"><div class="card-cab"><h3>2. Percentuais do restaurante</h3><div class="dir"><button class="btn btn-sm" onclick="calcSalvarPadrao(this)">Usar como padrão</button></div></div><div class="card-corpo pilha" style="gap:10px">
      <div class="grid-pct">${Object.keys(ROTULOS_CALC).map(campoPct).join("")}</div>
      <div class="muted small">Os valores iniciais são só um ponto de partida: troque pelos do seu restaurante (seu contador informa os impostos).${u.receita && u.despesas ? ` Nos últimos 30 dias, as despesas lançadas foram <b>${pct((u.despesas / u.receita) * 100)}</b> das vendas (${R(u.despesas)} de ${R(u.receita)}); com poucos dias ou despesas não lançadas, esse número engana.` : ""}</div>
    </div></div>
    <div class="card"><div class="card-cab"><h3>3. Quanto cobrar</h3></div><div class="card-corpo pilha" style="gap:12px" id="calc-resultado"></div></div>`;
  calcResultado();
}

function calcResultado() {
  const f = S.calc.ficha, r = calcularPreco(f);
  r.itens.forEach((i, n) => {
    const el = $(`#custo-${n}`);
    if (el) el.textContent = i.erro || R(i.custo);
    $(`#insumo-${n}`)?.classList.toggle("com-erro", !!i.erro);
  });
  const alvo = $("#calc-resultado");
  if (!alvo) return;
  if (r.erro) { alvo.innerHTML = `<div class="erro">${r.erro}</div>`; return; }
  if (!r.custo) { alvo.innerHTML = `<div class="vazio">Preencha os ingredientes para ver o preço.</div>`; return; }
  const p = S.calc.dados.produtos.find((x) => x.id === Number(S.calc.produto));
  const linha = (rot, v, cls = "") => `<div class="total-linha small ${cls}"><span>${rot}</span><span class="tnum">${v}</span></div>`;
  const sug = resultadoDoPreco(r.sugerido, r.custo, r.taxas);
  const doAtual = p?.preco ? resultadoDoPreco(p.preco, r.custo, r.taxas) : null;
  alvo.innerHTML = `
    <div class="kpis">
      <div class="card kpi"><div class="rot">Custo de cada unidade</div><div class="val">${R(r.custo)}</div><div class="sub">ingredientes ${R(r.insumos)}${r.perdas ? ` + perdas ${R(r.perdas)}` : ""}${f.extras ? ` + outros ${R(f.extras)}` : ""}</div></div>
      <div class="card kpi"><div class="rot">Preço mínimo (sem lucro)</div><div class="val">${R(r.minimo)}</div><div class="sub">abaixo disso, dá prejuízo</div></div>
      <div class="card kpi destaque"><div class="rot">Preço sugerido</div><div class="val">${R(r.sugerido)}</div><div class="sub">exato: ${R(r.ideal)} · sobram ${R(sug.lucro)} (${pct(sug.margem)})</div></div>
    </div>
    <div>${linha("Custo do item", R(r.custo))}${linha(`Despesas fixas (${pct(f.fixas)})`, R((r.sugerido * f.fixas) / 100))}${linha(`Impostos (${pct(f.impostos)})`, R((r.sugerido * f.impostos) / 100))}${linha(`Cartão / app (${pct(f.cartao)})`, R((r.sugerido * f.cartao) / 100))}${linha("Lucro", R(sug.lucro))}<div class="total-linha"><span style="font-weight:600">Preço sugerido</span><span class="v">${R(r.sugerido)}</span></div></div>
    ${doAtual ? `<div class="aviso">Preço de hoje no sistema: <b>${R(p.preco)}</b> → ${doAtual.lucro >= 0 ? `sobram <b>${R(doAtual.lucro)}</b> (${pct(doAtual.margem)})` : `<b class="neg">prejuízo de ${R(-doAtual.lucro)}</b>`} por unidade.</div>` : ""}
    <label class="campo">E se eu cobrar (R$)<input class="inp" inputmode="decimal" value="${esc(S.calc.teste)}" placeholder="Digite um preço para testar" oninput="S.calc.teste=this.value;calcTestar()"></label>
    <div id="calc-teste"></div>
    ${p ? `<div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn" onclick="calcSalvar(this, false)">Salvar a ficha</button>
      <button class="btn btn-escuro" onclick="calcSalvar(this, true)">Salvar e atualizar o custo (${R(r.custo)})</button>
      <button class="btn btn-pri" onclick="calcNovoPreco()">Salvar custo e mudar o preço</button></div>
      <div class="muted small">O preço do cardápio só muda se você tocar no botão laranja e confirmar.</div>`
    : `<div class="muted small">Para guardar a ficha, escolha um produto cadastrado no topo da tela.</div>`}`;
  calcTestar();
}

function calcTestar() {
  const r = calcularPreco(S.calc.ficha), v = parseMoeda(S.calc.teste), el = $("#calc-teste");
  if (!el) return;
  if (!v) { el.innerHTML = ""; return; }
  const x = resultadoDoPreco(v, r.custo, r.taxas);
  el.innerHTML = `<div class="aviso">Cobrando <b>${R(v)}</b>: ${x.lucro >= 0 ? `sobram <b>${R(x.lucro)}</b> (${pct(x.margem)})` : `<b class="neg">prejuízo de ${R(-x.lucro)}</b>`} por unidade.</div>`;
}
function calcItem(i, campo, valor) {
  const it = S.calc.ficha.itens[i];
  it[campo] = campo === "preco" ? parseMoeda(valor) || 0 : campo === "qtd" || campo === "uso" ? lerNumero(valor) : valor;
  calcResultado();
}
// ingrediente já usado em outra ficha: traz a última compra
function calcLembrar(i) {
  const it = S.calc.ficha.itens[i];
  if (it.preco || it.qtd) return;
  const antigo = Object.values(S.calc.dados.fichas).flatMap((f) => f.itens).find((x) => x.nome.trim().toLowerCase() === it.nome.trim().toLowerCase());
  if (!antigo) return;
  Object.assign(it, { qtd: antigo.qtd, unidade: antigo.unidade, preco: antigo.preco, uso_unidade: antigo.uso_unidade });
  desenharFicha();
}
function calcAdicionar() { S.calc.ficha.itens.push(itemVazio()); desenharFicha(); }
function calcRemover(i) {
  S.calc.ficha.itens.splice(i, 1);
  if (!S.calc.ficha.itens.length) S.calc.ficha.itens.push(itemVazio());
  desenharFicha();
}
function calcProduto(id) {
  S.calc.produto = id;
  S.calc.ficha = fichaDoProduto(id);
  S.calc.teste = "";
  desenharFicha();
}
function calcSalvarPadrao(btn) {
  executar(btn, async () => {
    const p = Object.fromEntries(Object.keys(ROTULOS_CALC).map((k) => [k, S.calc.ficha[k]]));
    await api("PUT", "/api/calculadora/padrao", p);
    S.calc.dados.padrao = p;
    toast("Percentuais salvos como padrão ✓");
  });
}
function calcSalvar(btn, comCusto, preco = null) {
  const id = Number(S.calc.produto);
  const r = calcularPreco(S.calc.ficha);
  executar(btn, async () => {
    await api("PUT", `/api/calculadora/ficha/${id}`, { ficha: S.calc.ficha, custo: comCusto ? r.custo : null, preco });
    fecharModal();
    toast(preco !== null ? "Ficha, custo e preço salvos ✓" : comCusto ? "Ficha e custo salvos ✓" : "Ficha salva ✓");
    S.calc.dados = await api("GET", "/api/calculadora");
    desenharFicha();
  });
}
// mudar o preço do cardápio sempre pede confirmação
function calcNovoPreco() {
  const p = S.calc.dados.produtos.find((x) => x.id === Number(S.calc.produto));
  const r = calcularPreco(S.calc.ficha);
  abrirModal(`Mudar o preço · ${esc(p.nome)}`, `
    <div class="muted">Preço de hoje: <b>${R(p.preco)}</b>. O novo preço vale para os próximos pedidos e para o cardápio.</div>
    <label class="campo">Novo preço (R$)<input class="inp" id="calc-preco-novo" inputmode="decimal" value="${centParaTexto(parseMoeda(S.calc.teste) || r.sugerido)}"></label>`,
    `<button class="btn" onclick="fecharModal()">Cancelar</button><button class="btn btn-pri" onclick="calcConfirmarPreco(this)">Salvar custo e preço</button>`);
}
function calcConfirmarPreco(btn) {
  const preco = parseMoeda($("#calc-preco-novo").value);
  if (!preco) return erroModal("Preço inválido. Use o formato 45,90.");
  calcSalvar(btn, true, preco);
}

function desenharListaPrecos() {
  const d = S.calc.dados;
  const termo = semAcento(S.calc.busca.trim());
  const todos = d.produtos.map((p) => {
    const f = d.fichas[p.id];
    // com ficha: usa a ficha; sem ficha: usa o custo do cadastro e os percentuais padrão
    const base = f || { itens: [], rendimento: 1, extras: p.custo, ...d.padrao };
    const r = calcularPreco(base);
    const custo = f ? r.custo : p.custo;
    const taxas = base.fixas + base.impostos + base.cartao;
    const sugerido = custo && !r.erro ? (f ? r.sugerido : precoPsicologico(Math.ceil(custo / (1 - (taxas + base.margem) / 100) - 1e-6))) : 0;
    return { ...p, custoCalc: custo, sugerido: taxas + base.margem < 100 ? sugerido : 0, atual: custo ? resultadoDoPreco(p.preco, custo, taxas) : null, ficha: !!f };
  });
  const semCusto = todos.filter((p) => !p.custoCalc).length;
  const prejuizo = todos.filter((p) => p.atual && p.atual.lucro < 0).length;
  const abaixo = todos.filter((p) => p.sugerido && p.atual.lucro >= 0 && p.preco < p.sugerido).length;
  const lista = todos.filter((p) => !termo || semAcento(p.nome).includes(termo));
  if (!$("#calc-lista")) {
    $("#calc-corpo").innerHTML = `
      <div id="calc-kpis" class="kpis"></div>
      <div class="card"><div class="card-corpo"><input class="inp" placeholder="Buscar produto…" value="${esc(S.calc.busca)}" oninput="S.calc.busca=this.value;desenharListaPrecos()"></div><div class="tabela-wrap" id="calc-lista"></div></div>
      <div class="muted small">Itens sem ficha usam o custo do cadastro e os percentuais padrão. O lucro considera despesas fixas, impostos e cartão.</div>`;
  }
  $("#calc-kpis").innerHTML = `
    <div class="card kpi"><div class="rot">Sem custo informado</div><div class="val ${semCusto ? "neg" : ""}">${N(semCusto)}</div><div class="sub">toque em Calcular para preencher</div></div>
    <div class="card kpi"><div class="rot">Dando prejuízo</div><div class="val ${prejuizo ? "neg" : ""}">${N(prejuizo)}</div></div>
    <div class="card kpi"><div class="rot">Abaixo do preço sugerido</div><div class="val">${N(abaixo)}</div></div>`;
  $("#calc-lista").innerHTML = `<table><thead><tr><th>Produto</th><th class="num">Custo</th><th class="num">Preço hoje</th><th class="num">Lucro hoje</th><th class="num">Sugerido</th><th></th></tr></thead>
    <tbody>${lista.map((p) => `<tr><td><b>${esc(p.nome)}</b><div class="muted small">${esc(p.categoria)}${p.ficha ? " · com ficha" : ""}</div></td>
      <td class="num">${p.custoCalc ? R(p.custoCalc) : '<span class="tag alerta">informar</span>'}</td>
      <td class="num">${R(p.preco)}</td>
      <td class="num ${p.atual && p.atual.lucro < 0 ? "neg" : ""}">${p.atual ? `${R(p.atual.lucro)}<div class="small">${pct(p.atual.margem)}</div>` : "—"}</td>
      <td class="num"><b>${p.sugerido ? R(p.sugerido) : "—"}</b></td>
      <td style="text-align:right"><button class="btn btn-sm btn-pri" onclick="S.calc.aba='item';calcAbrir(${p.id})">Calcular</button></td></tr>`).join("") || `<tr><td colspan="6" class="vazio">Nenhum produto encontrado.</td></tr>`}</tbody></table>`;
}
function calcAbrir(id) {
  S.calc.produto = String(id);
  S.calc.ficha = fichaDoProduto(id);
  S.calc.teste = "";
  desenharCalculadora();
  window.scrollTo(0, 0);
}

// -------------------------------------------------------- admin: usuários
VIEWS.usuarios = async () => {
  const us = await api("GET", "/api/usuarios");
  window._usuarios = us;
  $("#topo-dir").innerHTML = `<button class="btn btn-pri" onclick="modalUsuario()">+ Novo usuário</button>`;
  $("#conteudo").innerHTML = `
  <div class="pilha">
    <div class="aviso"><b>Atendente</b>: faz pedidos, coloca o nome do cliente, troca de mesa, dá baixa, cancela com justificativa antes da entrega, vê o valor das comandas, recebe (também antecipado) e fecha a mesa.<br><b>Só pedidos</b>: o mesmo atendimento, sem ver valores e sem cobrar.<br><b>Só cobrança</b>: vê as comandas, recebe e fecha a mesa; não faz pedidos.<br>Nenhum deles vê o financeiro. <b>Administradores</b> acessam tudo.</div>
    <div class="card"><div class="tabela-wrap"><table>
      <thead><tr><th>Nome</th><th>Usuário (login)</th><th>Perfil</th><th>Contato / pagamento</th><th>Situação</th><th></th></tr></thead>
      <tbody>${us.map((u) => `<tr class="${u.ativo ? "" : "inativo"}">
        <td><b>${esc(u.nome)}</b>${u.id === S.usuario.id ? ' <span class="muted small">(você)</span>' : ""}</td>
        <td>${esc(u.login)}</td>
        <td><span class="tag ${u.perfil === "admin" ? "admin" : u.perfil === "caixa" ? "alerta" : ""}">${PERFIS[u.perfil]}</span></td>
        <td class="small">${[u.telefone && "📞 " + esc(u.telefone), u.pix && "Pix: " + esc(u.pix), u.conta_bancaria && "Conta: " + esc(u.conta_bancaria), u.endereco && esc(u.endereco)].filter(Boolean).join("<br>") || '<span class="muted">—</span>'}</td>
        <td>${u.ativo ? '<span class="tag ok">Ativo</span>' : '<span class="tag ruim">Desativado</span>'}${u.trocar_senha && u.ativo ? ' <span class="tag alerta">senha provisória</span>' : ""}</td>
        <td style="text-align:right"><button class="btn btn-sm" onclick="modalUsuario(${u.id})">Editar</button></td>
      </tr>`).join("")}</tbody>
    </table></div></div>
  </div>`;
};

function modalUsuario(id) {
  const u = id ? window._usuarios.find((x) => x.id === id) : { nome: "", login: "", perfil: "funcionario", ativo: true };
  abrirModal(id ? "Editar usuário" : "Novo usuário", `
    <label class="campo">Nome completo<input class="inp" id="u-nome" value="${esc(u.nome)}"></label>
    <div class="grid2">
      <label class="campo">Usuário (login)<input class="inp" id="u-login" value="${esc(u.login)}" ${id ? "disabled" : ""} autocapitalize="none" placeholder="ex.: maria"></label>
      <label class="campo">Perfil<select class="inp" id="u-perfil">
        ${Object.keys(PERFIS).map((k) => `<option value="${k}" ${u.perfil === k ? "selected" : ""}>${PERFIS[k]}</option>`).join("")}</select></label>
    </div>
    <label class="campo">${id ? "Redefinir senha (deixe em branco para manter)" : "Senha provisória (mín. 6 caracteres)"}<input class="inp" id="u-senha" type="text" autocomplete="off"></label>
    <div class="muted small" style="margin-top:-6px">A pessoa deverá criar a própria senha no primeiro acesso.</div>
    <div class="grid2">
      <label class="campo">Telefone<input class="inp" id="u-tel" inputmode="tel" maxlength="30" value="${esc(u.telefone || "")}" placeholder="(00) 00000-0000"></label>
      <label class="campo">Pix (chave)<input class="inp" id="u-pix" maxlength="100" value="${esc(u.pix || "")}" placeholder="CPF, telefone, e-mail ou chave aleatória"></label>
    </div>
    <label class="campo">Conta bancária<input class="inp" id="u-conta" maxlength="200" value="${esc(u.conta_bancaria || "")}" placeholder="Banco, agência e conta"></label>
    <label class="campo">Endereço<input class="inp" id="u-end" maxlength="200" value="${esc(u.endereco || "")}" placeholder="Rua, número, bairro, cidade"></label>
    ${id ? `<label class="check"><input type="checkbox" id="u-ativo" ${u.ativo ? "checked" : ""}> Usuário ativo (desmarque para bloquear o acesso)</label>` : ""}`,
    `<button class="btn" onclick="fecharModal()">Cancelar</button><button class="btn btn-pri" onclick="salvarUsuario(this, ${id || 0})">Salvar</button>`);
}
function salvarUsuario(btn, id) {
  executar(btn, async () => {
    const dados = { nome: $("#u-nome").value, perfil: $("#u-perfil").value, telefone: $("#u-tel").value, pix: $("#u-pix").value,
      conta_bancaria: $("#u-conta").value, endereco: $("#u-end").value };
    if (id) {
      dados.ativo = $("#u-ativo").checked;
      if ($("#u-senha").value) dados.nova_senha = $("#u-senha").value;
      await api("PUT", `/api/usuarios/${id}`, dados);
    } else {
      dados.login = $("#u-login").value;
      dados.senha = $("#u-senha").value;
      await api("POST", "/api/usuarios", dados);
    }
    fecharModal();
    toast("Usuário salvo!");
    render();
  });
}

// ------------------------------------------------- admin: atualização
async function conferirAtualizacao(forcar) {
  if (window.REI_WEB || !isAdmin()) return;
  S.atualizacao = await api("GET", `/api/atualizacao${forcar ? "?forcar=1" : ""}`);
  desenharAtualizacao();
}
function desenharAtualizacao() {
  const a = S.atualizacao;
  const aviso = $("#aviso-atualizacao"); // faixa no Painel
  if (aviso) aviso.innerHTML = a?.nova ? `<div class="aviso"><b>Nova versão ${esc(a.nova)} disponível.</b> <a href="#" onclick="ir('sistema');return false">Atualizar o sistema</a></div>` : "";
  const el = $("#atualizacao");
  if (!el || !a) return;
  const andando = ["baixando", "instalando"].includes(a.estado);
  el.innerHTML = `
    <div>Versão em uso: <b>${esc(a.atual)}</b>${a.nova ? ` · disponível: <b>${esc(a.nova)}</b>` : a.erro ? "" : " · o sistema está atualizado ✓"}</div>
    ${a.notas ? `<div class="muted small">${esc(a.notas)}</div>` : ""}
    ${a.erro && !andando ? `<div class="erro">${esc(a.erro)}</div>` : ""}
    ${a.estado === "baixando" ? `<div class="small">Baixando… ${a.progresso}%</div><div class="barra-trilho"><div class="barra-cheia" style="width:${a.progresso}%"></div></div>` : ""}
    ${a.estado === "instalando" ? `<div class="aviso"><b>Responda SIM na janela do Windows.</b> O sistema fecha, instala e abre sozinho.</div>` : ""}
    ${andando ? "" : `<div style="display:flex;gap:8px;flex-wrap:wrap">
      ${a.nova && a.pode_instalar ? `<button class="btn btn-pri" onclick="instalarAtualizacao(this)">Atualizar agora</button>` : ""}
      <button class="btn" onclick="executar(this, () => conferirAtualizacao(true))">Procurar atualização</button></div>`}
    ${a.nova && !a.pode_instalar ? `<div class="muted small">Para atualizar, abra esta tela no programa do computador do caixa.</div>` : ""}`;
}
function instalarAtualizacao(btn) {
  if (!confirm("Atualizar o sistema agora?\n\nEle fecha e abre sozinho em cerca de 1 minuto, e os celulares ficam sem acesso nesse tempo. Faça fora do horário de movimento.\n\nSe o link for temporário, o endereço dos celulares muda.")) return;
  executar(btn, async () => {
    await api("POST", "/api/atualizacao/instalar");
    const acompanhar = async () => {
      if (S.tela !== "sistema") return;
      try { await conferirAtualizacao(); } catch (e) { return; /* o programa fechou para instalar */ }
      if (["baixando", "instalando"].includes(S.atualizacao.estado)) setTimeout(acompanhar, 1000);
    };
    await acompanhar();
  });
}

// --------------------------------------------------------- admin: sistema
function htmlImpressora(d) {
  const opc = (v, t, atual) => `<option value="${esc(v)}" ${String(v) === String(atual) ? "selected" : ""}>${esc(t)}</option>`;
  const nomes = d.nome && d.nome !== "-" && !d.impressoras.includes(d.nome) ? [d.nome, ...d.impressoras] : d.impressoras;
  return `<div class="card"><div class="card-cab"><h3>🖨️ Impressora de comandas</h3><div class="dir"><span class="tag ${d.em_uso ? "ok" : "alerta"}">${d.em_uso ? esc(d.em_uso) : "Nenhuma impressora em uso"}</span></div></div>
    <div class="card-corpo pilha" style="gap:12px">
      ${!d.disponivel ? `<div class="aviso">A impressão direta funciona somente com o programa no Windows.</div>` : ""}
      <label class="campo">Impressora (no computador do caixa)<select class="inp" id="i-nome">
        ${opc("", d.detectada ? `Automática (${d.detectada})` : "Automática (procura a Bematech)", d.nome)}
        ${nomes.map((n) => opc(n, n, d.nome)).join("")}
        ${opc("-", "Não usar (abrir a janela de impressão)", d.nome)}</select></label>
      <div class="grid2">
        <label class="campo">Modo<select class="inp" id="i-modo">${opc("direto", "Direto (recomendado, sem acentos)", d.modo)}${opc("driver", "Pelo driver do Windows (com acentos)", d.modo)}</select></label>
        <label class="campo">Largura do papel<select class="inp" id="i-colunas">${opc(48, "80 mm · 48 colunas", d.colunas)}${opc(42, "80 mm · 42 colunas (letra maior)", d.colunas)}${opc(32, "58 mm · 32 colunas", d.colunas)}</select></label>
      </div>
      <div class="grid2">
        <label class="campo">Vias por comanda<select class="inp" id="i-vias">${opc(1, "1 via", d.vias)}${opc(2, "2 vias (cozinha e cliente)", d.vias)}${opc(3, "3 vias", d.vias)}</select></label>
        <label class="check" style="align-self:end"><input type="checkbox" id="i-auto" ${d.auto ? "checked" : ""}> Imprimir sozinho ao registrar venda ou confirmar pedido</label>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-pri" onclick="salvarImpressora(this, false)">Salvar</button>
        <button class="btn btn-escuro" onclick="salvarImpressora(this, true)">Salvar e imprimir teste</button>
      </div>
      <div class="muted small">Instale o driver da Bematech MP-4200 TH no computador do caixa e ligue a impressora antes. Se a impressora não aparecer na lista, ela ainda não está instalada no Windows. Se o teste sair em branco ou com símbolos estranhos, troque o modo.</div>
    </div></div>`;
}
// cópia do cardápio para quando o computador do caixa estiver desligado (Cloudflare Worker)
function htmlEspelho(d) {
  const tag = d.estado === "ok" ? `<span class="tag ok">Cópia enviada${d.ultimo_envio ? " · " + esc(d.ultimo_envio.slice(11, 16)) : ""}</span>`
    : d.estado === "erro" ? `<span class="tag ruim">${esc(d.erro)}</span>` : `<span class="tag alerta">Desligada</span>`;
  return `<div class="card"><div class="card-cab"><h3>🌐 Cardápio no ar com o caixa desligado</h3><div class="dir">${tag}</div></div>
    <div class="card-corpo pilha" style="gap:10px">
      <div class="muted small">Guarda uma cópia do cardápio na Cloudflare. Se este computador estiver desligado, os clientes veem o cardápio (sem poder pedir) em vez de uma página de erro. A equipe continua precisando do caixa ligado. Passo a passo em <b>cloudflare/COMO_FAZER.txt</b>.</div>
      <div class="grid2">
        <label class="campo">Endereço do site<input class="inp" id="e-url" value="${esc(d.url)}" placeholder="https://reidatilapia.com.br"></label>
        <label class="campo">Chave do Worker<input class="inp" id="e-chave" type="password" placeholder="${d.tem_chave ? "•••••• (já salva)" : "cole a chave"}"></label>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-pri" onclick="salvarEspelho(this, false)">Salvar e enviar agora</button>
        ${d.url ? `<button class="btn btn-escuro" onclick="salvarEspelho(this, true)">Desligar</button>` : ""}
      </div>
    </div></div>`;
}
function salvarEspelho(btn, desligar) {
  executar(btn, async () => {
    await api("PUT", "/api/espelho", { url: $("#e-url").value, chave: $("#e-chave").value, desligar });
    if (!desligar && $("#e-url").value) {
      try { await api("POST", "/api/espelho/enviar"); toast("Cópia do cardápio enviada ✓"); } catch (e) { toast(e.message, true); }
    } else toast("Salvo ✓");
    await VIEWS.sistema();
  });
}
function salvarImpressora(btn, testar) {
  executar(btn, async () => {
    await api("PUT", "/api/impressora", { nome: $("#i-nome").value, modo: $("#i-modo").value, colunas: $("#i-colunas").value, vias: $("#i-vias").value, auto: $("#i-auto").checked });
    S.config = await api("GET", "/api/config");
    if (testar) {
      const r = await api("POST", "/api/impressora/teste");
      toast(`Teste enviado para ${r.impressora}`);
    } else toast("Impressora salva ✓");
    await VIEWS.sistema();
  });
}

function htmlLinkSite(d) {
  const c = d.config;
  const internet = d.tunel.estado === "ativo" && d.tunel.url ? d.tunel.url : c.tunel_modo === "fixo" && c.url_publica ? c.url_publica : "";
  const equipe = c.acesso_remoto_equipe === "1";
  const peloMundo = internet && equipe;
  const servidor = peloMundo ? internet : `http://${d.ip_local}:${d.porta}`;
  const dominio = peloMundo && c.tunel_modo === "fixo"; // com endereço fixo, o celular abre direto
  const link = dominio ? internet : `${c.site_url}?servidor=${encodeURIComponent(servidor)}`;
  const ligando = ["conectando", "baixando"].includes(d.tunel.estado);
  return `<div class="card"><div class="card-cab"><h3>🔗 Link do site para a equipe (tempo real)</h3><div class="dir"><span class="tag ${peloMundo ? "ok" : "alerta"}">${peloMundo ? "Funciona pela internet" : ligando ? "Ligando…" : "Só no Wi-Fi do restaurante"}</span></div></div>
    <div class="card-corpo pilha" style="gap:12px">
      <div>O link abre <b>este mesmo sistema</b>: o que for feito no celular aparece no computador, e vice-versa. No celular do funcionário, aponte a câmera para o QR Code${dominio ? "" : " e toque em <b>Conectar</b>"}.</div>
      <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center"><div class="qr-box">${gerarQR(link, 170)}</div>
        <div class="pilha" style="gap:8px;flex:1;min-width:220px"><div class="link-grande" style="font-size:14px;word-break:break-all">${esc(link)}</div>
          <div class="muted small">Computador do caixa: <b>${esc(servidor)}</b></div>
          <div class="muted small">📲 App para Android: <a href="${esc(c.site_url)}app/ReiDaTilapia.apk" target="_blank" rel="noopener">baixar o APK</a>. No app, informe o endereço acima.</div>
          <div class="muted small">💻 Programa para Windows: <a href="${esc(c.site_url)}baixar.html" target="_blank" rel="noopener">página de download</a> (instala um sistema novo; os dados ficam neste computador).</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-sm" onclick="copiarTexto('${esc(link)}')">Copiar link</button>
          ${peloMundo ? "" : `<button class="btn btn-sm btn-pri" onclick="ligarInternetEquipe(this)" ${ligando ? "disabled" : ""}>Ligar acesso pela internet</button>`}</div></div></div>
      <label class="campo">Endereço do site (domínio no GitHub)<span style="display:flex;gap:8px;flex-wrap:wrap"><input class="inp" id="site-url" value="${esc(c.site_url)}" placeholder="https://reidatilapia.com.br" style="flex:1;min-width:220px" autocapitalize="none"><button type="button" class="btn btn-sm" onclick="salvarSite(this)">Usar este endereço</button></span></label>
      ${d.tunel.erro ? `<div class="erro">${esc(d.tunel.erro)}</div>` : ""}
      <div class="muted small">O computador do caixa precisa estar ligado, com o sistema aberto. ${c.tunel_modo === "temporario" ? "<b>Com o link rápido, o endereço muda quando o sistema é reiniciado: os celulares precisam ler o QR Code novamente.</b> " : ""}Para um endereço que nunca muda, veja Cardápio online &gt; Endereço fixo.</div>
    </div></div>`;
}
// só troca o endereço do QR Code se ele já abrir o site (evita QR Code quebrado)
function salvarSite(btn) {
  executar(btn, async () => {
    let url = $("#site-url").value.trim();
    if (!url) throw new Error("Informe o endereço do site.");
    if (!url.includes("://")) url = "https://" + url;
    url = url.replace(/\/+$/, "") + "/";
    try {
      const r = await fetch(`${url}conexao.json`, { cache: "no-store" });
      if (!r.ok || !("servidor" in (await r.json()))) throw new Error();
    } catch (e) {
      throw new Error("Esse endereço ainda não abre o site do restaurante. Confira o domínio no GitHub e no registro.br e tente mais tarde.");
    }
    await api("PUT", "/api/loja", { site_url: url });
    toast("Endereço do site salvo ✓");
    await VIEWS.sistema();
  });
}
function ligarInternetEquipe(btn) {
  if (!confirm("Ligar o acesso pela internet?\n\nQuem tiver o link verá a tela de login: use senhas fortes para todos os usuários. Na primeira vez o sistema baixa o conector da Cloudflare (cerca de 40 MB).")) return;
  executar(btn, async () => {
    await api("PUT", "/api/loja", { acesso_remoto_equipe: true });
    const d = await api("GET", "/api/loja");
    if (d.config.tunel_modo === "off") await api("POST", "/api/tunel", { modo: "temporario" });
    toast("Ligando o acesso pela internet…");
    await VIEWS.sistema();
  });
}

VIEWS.sistema = async () => {
  const imp = window.REI_WEB ? null : await api("GET", "/api/impressora");
  const esp = window.REI_WEB ? null : await api("GET", "/api/espelho");
  const loja = window.REI_WEB ? null : await api("GET", "/api/loja");
  clearInterval(S.timer);
  if (loja && ["conectando", "baixando"].includes(loja.tunel.estado)) {
    S.timer = setInterval(() => { if (S.tela === "sistema" && !$("#modal-raiz .modal")) VIEWS.sistema().catch(() => {}); }, 4000);
  }
  $("#conteudo").innerHTML = `
  <div class="pilha" style="max-width:760px">
    ${window.REI_WEB ? "" : `<div class="card"><div class="card-cab"><h3>⬆️ Atualização do sistema</h3></div><div class="card-corpo pilha" style="gap:10px" id="atualizacao"><div class="muted">Procurando atualização…</div></div></div>`}
    ${loja ? htmlLinkSite(loja) : ""}
    ${esp ? htmlEspelho(esp) : ""}
    ${imp ? htmlImpressora(imp) : ""}
    ${window.REI_WEB ? REI_WEB.htmlSistema() : `<div class="card"><div class="card-cab"><h3>Acessar pelo celular</h3></div><div class="card-corpo pilha" style="gap:8px">
      <div>No celular (conectado ao <b>mesmo Wi-Fi</b>), abra o app <b>Rei da Tilápia</b> e informe o endereço:</div>
      <div style="font-size:24px;font-weight:800" class="tnum">${esc(S.config.rede || location.host)}</div>
      <div class="muted small">Também dá para abrir <b>http://${esc(S.config.rede || location.host)}</b> no navegador do celular. ${S.config.desktop ? "O endereço também aparece no ícone do Rei da Tilápia ao lado do relógio do Windows." : ""}</div>
    </div></div>
    <div class="card"><div class="card-cab"><h3>Backup dos dados</h3></div><div class="card-corpo pilha" style="gap:10px">
      <div>O sistema guarda <b>automaticamente</b> uma cópia por dia (últimos 30 dias) na pasta de backups${S.config.desktop ? " (ícone do Rei da Tilápia ao lado do relógio › <b>Abrir pasta de dados e backups</b>)" : " <code>dados\\backups</code>"}. Recomendamos também baixar uma cópia e guardar em um pendrive ou no Google Drive toda semana.</div>
      <div><button class="btn btn-escuro" onclick="baixar('/api/backup')">Baixar cópia de segurança agora</button></div>
      <div class="muted small">Para restaurar: encerre o sistema (ícone ao lado do relógio › Sair), renomeie o arquivo baixado para <code>rei_da_tilapia.db</code> e coloque-o na pasta de dados, substituindo o atual.</div>
    </div></div>`}
    <div class="card"><div class="card-cab"><h3>Exportações</h3></div><div class="card-corpo pilha" style="gap:10px">
      ${filtroPeriodo(() => VIEWS.sistema())}
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" onclick="baixar('/api/exportar/vendas.csv?${qPeriodo()}')">Vendas detalhadas (CSV)</button>
        <button class="btn" onclick="baixar('/api/exportar/financeiro.csv?${qPeriodo()}')">Apuração financeira (CSV)</button>
      </div>
      <div class="muted small">Os arquivos CSV abrem no Excel.</div>
    </div></div>
  </div>`;
  desenharAtualizacao();
  conferirAtualizacao().catch(() => {});
};

// ------------------------------------------------------- pedidos online ---
S.novos = 0;
S.ultimoPedido = null;
S.somMudo = store("rt_mudo") === "1";
let audioCtx = null;
function liberarAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    return audioCtx.state === "suspended" ? audioCtx.resume().catch(() => {}) : Promise.resolve();
  } catch (e) { return Promise.resolve(); /* sem áudio */ }
}
document.addEventListener("click", liberarAudio, { passive: true });
// no aplicativo Android o som pode tocar sem esperar um toque na tela
if (window.AndroidApp) liberarAudio();

function tocarAlerta() {
  if (S.somMudo || !audioCtx) return;
  try {
    const t0 = audioCtx.currentTime;
    [0, 0.22, 0.44].forEach((d, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = "sine";
      o.frequency.value = i === 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.2);
      o.connect(g).connect(audioCtx.destination);
      o.start(t0 + d);
      o.stop(t0 + d + 0.22);
    });
  } catch (e) { /* */ }
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
}

// ---------------------------------------------- aviso de pedido pronto ---
// Cada aparelho avisa quem atendeu (o servidor manda só os pedidos da pessoa logada). O aviso fica
// na tela até tocar em "Ok" ou até alguém dar baixa; enquanto isso o som repete.
const REPETIR_PRONTO = 20000;
S.prontos = [];

const chaveProntos = () => `rt_prontos_${S.usuario.id}`;
function prontosVistos() {
  try {
    const v = JSON.parse(store(chaveProntos()) || "[]");
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}

// o que esta pessoa já viu (ou marcou como pronto neste aparelho) não avisa de novo
// a chave muda quando mais unidades do item ficam prontas, e aí avisa de novo
const chaveItemPronto = (i) => `${i.id}:${i.pronta}`;
function marcarProntoVisto(...chaves) {
  const vistos = [...prontosVistos().filter((x) => !chaves.includes(x)), ...chaves];
  store(chaveProntos(), JSON.stringify(vistos.slice(-600)));
  S.prontosVistos = vistos; // vale mesmo se o navegador não guardar nada
}

// melodia diferente e mais longa que a de pedido novo
function tocarPronto() {
  if (S.somMudo) return;
  if (audioCtx && audioCtx.state === "running") {
    try {
      const t0 = audioCtx.currentTime;
      [660, 880, 1100, 1320, 0, 660, 880, 1100, 1320].forEach((f, i) => {
        if (!f) return;
        const o = audioCtx.createOscillator(), g = audioCtx.createGain(), d = i * 0.14;
        o.type = "triangle";
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + d);
        g.gain.exponentialRampToValueAtTime(0.6, t0 + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.13);
        o.connect(g).connect(audioCtx.destination);
        o.start(t0 + d);
        o.stop(t0 + d + 0.14);
      });
    } catch (e) { /* */ }
  }
  if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 400]);
}

function conferirProntos(lista) {
  S.prontos = lista || [];
  if (!S.usuario) { S.prontos = []; S.prontosAvisando = []; S.prontosPendentes = []; desenharProntos([]); return; }
  const vistos = new Set([...prontosVistos(), ...(S.prontosVistos || [])]);
  const pendentes = S.prontos.map((p) => ({ ...p, itens: p.itens.filter((i) => !vistos.has(chaveItemPronto(i))) }))
    .filter((p) => p.itens.length);
  const chaves = pendentes.flatMap((p) => p.itens.map(chaveItemPronto));
  const chegou = chaves.some((k) => !(S.prontosAvisando || []).includes(k));
  S.prontosAvisando = chaves;
  S.prontosPendentes = pendentes;
  desenharProntos(pendentes);
  if (pendentes.length && (chegou || Date.now() - (S.ultimoAvisoPronto || 0) >= REPETIR_PRONTO)) {
    S.ultimoAvisoPronto = Date.now();
    tocarPronto();
  }
}

function desenharProntos(pendentes) {
  let el = $("#avisos-prontos");
  if (!pendentes.length) { if (el) el.remove(); return; }
  const semSom = S.somMudo ? "mudo" : !audioCtx || audioCtx.state !== "running" ? "toque" : "";
  const marca = JSON.stringify([pendentes, semSom]);
  if (el && el.dataset.marca === marca) return; // não redesenha à toa (o botão piscaria)
  if (!el) {
    el = document.createElement("div");
    el.id = "avisos-prontos";
    el.setAttribute("role", "alert");
    document.body.appendChild(el);
  }
  el.dataset.marca = marca;
  el.innerHTML = `
    <div class="prontos-caixa">
      <div class="prontos-tit">✅ ${pendentes.length > 1 ? `${pendentes.length} pedidos prontos!` : "Pedido pronto!"}</div>
      ${semSom === "mudo" ? `<button class="btn btn-sm" onclick="ligarSomProntos()">🔕 Som desligado neste aparelho: ligar</button>`
        : semSom === "toque" ? `<button class="btn btn-sm" onclick="ligarSomProntos()">🔈 Toque aqui para ativar o som</button>` : ""}
      ${pendentes.map((p) => `<div class="pronto-item">
        <div class="pronto-onde">${esc(p.titulo)}${p.cliente ? ` · ${esc(p.cliente)}` : ""} ${tagSetor(p.setor)}</div>
        <div class="pronto-itens">${p.itens.map((i) => esc(i.texto)).join("<br>")}</div>
        ${p.falta.length ? `<div class="muted small">Ainda falta sair: ${p.falta.map(esc).join(", ")}</div>` : ""}
        <button class="btn btn-pri btn-bloco" onclick="okPronto(${Number(p.id)})">Ok, vou buscar</button>
      </div>`).join("")}
    </div>`;
}

function okPronto(id) {
  const p = (S.prontosPendentes || []).find((x) => x.id === id);
  if (p) marcarProntoVisto(...p.itens.map(chaveItemPronto));
  conferirProntos(S.prontos);
  atualizarBadges();
}

function ligarSomProntos() {
  S.somMudo = false;
  store("rt_mudo", "0");
  S.ultimoAvisoPronto = 0;
  // o próprio toque libera o áudio; espera ele ligar antes de tocar
  liberarAudio().then(() => conferirProntos(S.prontos));
}

function atualizarBadges() {
  document.querySelectorAll(".badge-erro").forEach((b) => {
    b.textContent = S.errosPend || "";
    b.classList.toggle("hidden", !S.errosPend);
  });
  document.querySelectorAll(".badge-ped:not(.badge-erro)").forEach((b) => {
    b.textContent = S.novos || "";
    b.classList.toggle("hidden", !S.novos);
  });
  const prontos = (S.prontosPendentes || []).length;
  document.title = prontos ? `(${prontos}) Pedido PRONTO · Rei da Tilápia`
    : S.novos ? `(${S.novos}) Novo pedido · Rei da Tilápia` : "Rei da Tilápia · Gestão";
}

// ------------------------------------------------------------ tempo real --
const TELAS_AO_VIVO = ["mesas", "painel", "pedidos", "descartes", "vendas", "produtos", "financeiro", "pdv"];

function avisoConexao(caiu) {
  let el = $("#sem-conexao");
  if (!caiu) { if (el) el.remove(); return; }
  if (el) return;
  el = document.createElement("div");
  el.id = "sem-conexao";
  el.textContent = "⚠️ Sem conexão com o computador do caixa. As telas não estão atualizando; tentando de novo…";
  document.body.appendChild(el);
}

// redesenha o que está na tela quando alguém, em qualquer aparelho, altera alguma coisa
async function atualizarAoVivo() {
  if (S.atualizando || S.rev === S.revVista || !S.usuario) return;
  S.atualizando = true;
  const rev = S.rev;
  try {
    if ($("#modal-raiz .modal")) {
      const m = S.modal;
      if (!m || S.revModal === rev) return; // janela de formulário aberta: atualiza depois que fechar
      let c;
      try { c = await api("GET", `/api/contas/${m.id}`); } catch (e) { if (!e.telaTrocada) { fecharModal(); toast(e.message, true); } return; }
      if (S.modal !== m) return;
      if (m.tipo === "conta") {
        const rolagem = $("#modal-raiz .modal-corpo").scrollTop;
        await modalConta(m.id);
        if ($("#modal-raiz .modal-corpo")) $("#modal-raiz .modal-corpo").scrollTop = rolagem;
      } else if (c.status !== "aberta") {
        fecharModal();
        toast("Esta mesa já foi fechada em outro aparelho.");
      } else if (c.total !== window._conta.total || c.pago !== window._conta.pago) {
        window._conta = c;
        modalFecharConta(true);
        toast("A conta mudou: confira o novo total.");
      }
      S.revModal = rev;
      return;
    }
    if (!TELAS_AO_VIVO.includes(S.tela) || !$("#conteudo")) { S.revVista = rev; return; }
    const foco = document.activeElement;
    if (S.tela === "pdv") { // atualiza estoque e mesas sem apagar o que está sendo digitado
      const [produtos, mesas] = await Promise.all([api("GET", "/api/produtos"), api("GET", "/api/mesas")]);
      if (S.tela !== "pdv" || !$("#pdv-produtos")) return;
      S.produtos = produtos;
      S.mesas = mesas;
      desenharProdutos();
      if (!(foco && foco.matches("input, textarea, select") && foco.closest("#carrinho"))) desenharCarrinho();
      else for (const b of document.querySelectorAll(".escolha-mesa button:not(.largo)")) {
        b.classList.toggle("ocupada", !!mesas.mesas.find((m) => m.mesa === b.textContent)?.ocupada);
      }
    } else {
      if (foco && foco.matches("input, textarea, select") && foco.closest("#conteudo")) return;
      const escolhas = [...document.querySelectorAll("select[data-erro]")].map((s) => [s.dataset.erro, s.dataset.item, s.value]);
      const rolagem = window.scrollY;
      clearInterval(S.timer);
      await VIEWS[S.tela](true);
      for (const [erro, item, valor] of escolhas) {
        const s = $(`select[data-erro="${erro}"][data-item="${item}"]`);
        if (s) s.value = valor;
      }
      window.scrollTo(0, rolagem);
    }
    S.revVista = rev;
  } catch (e) {
    /* tenta de novo na próxima consulta */
  } finally {
    S.atualizando = false;
  }
}

async function verificarPedidos() {
  if (!S.usuario || S.usuario.trocar_senha) return;
  let r;
  try { r = await api("GET", "/api/pedidos/resumo"); } catch (e) {
    S.falhas = (S.falhas || 0) + 1;
    if (S.falhas >= 2 && S.usuario) avisoConexao(true);
    return;
  }
  S.falhas = 0;
  avisoConexao(false);
  if (S.revVista === undefined) S.revVista = r.rev;
  S.rev = r.rev;
  const chegouNovo = podePedir() && S.ultimoPedido !== null && r.ultimo > S.ultimoPedido;
  S.ultimoPedido = r.ultimo;
  S.novos = podePedir() ? r.novos : 0; // a cobrança não recebe o alarme de pedidos
  const antes = S.errosPend;
  S.errosPend = isAdmin() ? r.erros_pendentes || 0 : 0;
  conferirProntos(r.prontos);
  atualizarBadges();
  if (isAdmin() && antes !== undefined && S.errosPend > antes) {
    tocarAlerta();
    toast("⚠️ Pedido incluído errado aguardando sua confirmação");
  }
  if (chegouNovo) {
    tocarAlerta();
    toast("🔔 Novo pedido chegou!");
    S.ultimoAlerta = Date.now();
  } else if (S.novos > 0 && Date.now() - (S.ultimoAlerta || 0) > 30000) {
    tocarAlerta(); // lembra a cada 30s enquanto houver pedido aguardando
    S.ultimoAlerta = Date.now();
  }
  await atualizarAoVivo();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.timerPedidos) verificarPedidos(); });

function iniciarAlertaPedidos() {
  if (S.timerPedidos) { atualizarBadges(); return; }
  verificarPedidos();
  S.timerPedidos = setInterval(verificarPedidos, 3000);
}

const PROXIMOS = {
  novo: [["aceito", "Confirmar pedido", "btn-pri"]],
  aceito: [["preparo", "Iniciar preparo", "btn-pri"], ["pronto", "Já está pronto", ""]],
  preparo: [["pronto", "Marcar como pronto", "btn-pri"]],
  pronto: [["saiu", "Saiu para entrega", "btn-pri"], ["entregue", "Concluir", ""]],
  saiu: [["entregue", "Entregue", "btn-pri"]],
};
const ROTULO_FIM = { mesa: "Servido", retirada: "Retirado", delivery: "Entregue" };
S.filtroPedidos = "abertos";
S.setorPed = store("rt_setor") || ""; // cada aparelho lembra se é da cozinha ou do bar
const temSetor = (p, s) => (p.setor ? p.setor === s : p.itens.some((i) => i.setor === s));
function escolherSetor(s) { S.setorPed = s; store("rt_setor", s || null); VIEWS.pedidos(); }
const setoresDoPedido = (p) => Object.keys(SETORES).filter((s) => temSetor(p, s));
const emPreparo = (p) => ["aceito", "preparo", "pronto"].includes(p.status);
// pedido com mais de uma unidade: dá para soltar e servir o que ficou pronto primeiro
const porItem = (p) => emPreparo(p) && p.itens.reduce((n, i) => n + i.quantidade, 0) > 1;
const parteServida = (p) => emPreparo(p) && p.itens.some((i) => i.servida);
const partePronta = (p) => ["aceito", "preparo"].includes(p.status) && p.itens.some((i) => i.pronta);

function htmlSituacaoItem(p, i) {
  const q = i.quantidade;
  const fim = ROTULO_FIM[p.tipo].toLowerCase();
  const plural = (n, palavra) => `${n < q ? `${n} de ${q} ` : ""}${palavra}${n > 1 && n < q ? "s" : ""}`;
  const marca = [];
  if (i.servida) marca.push(`<span class="tag ok">✓✓ ${plural(i.servida, fim)}</span>`);
  if (i.pronta > i.servida) marca.push(`<span class="tag alerta">✓ ${plural(i.pronta - i.servida, "pronto")}</span>`);
  const botao = (acao, ate, texto, cls = "") => `<button class="btn btn-sm ${cls}" onclick="marcarItem(this, ${p.id}, ${i.id}, '${acao}', ${ate})">${texto}</button>`;
  const botoes = [];
  const falta = q - i.pronta;
  if (falta === 1) botoes.push(botao("pronto", q, q > 1 ? "1 pronto" : "Pronto"));
  else if (falta > 1) botoes.push(botao("pronto", i.pronta + 1, "1 pronto"), botao("pronto", q, `${falta} prontos`));
  const aServir = p.tipo === "delivery" ? 0 : i.pronta - i.servida;
  if (aServir === 1) botoes.push(botao("servido", i.pronta, q > 1 ? `1 ${fim}` : ROTULO_FIM[p.tipo], "btn-pri"));
  else if (aServir > 1) botoes.push(botao("servido", i.servida + 1, `1 ${fim}`), botao("servido", i.pronta, `${aServir} ${fim}s`, "btn-pri"));
  return `<div class="item-acoes">${marca.join("")}${botoes.join("")}</div>`;
}

function marcarItem(btn, pedido, item, acao, ate) {
  executar(btn, async () => {
    const tipo = (window._pedidos || []).find((x) => x.id === pedido)?.tipo;
    if (acao === "pronto") marcarProntoVisto(chaveItemPronto({ id: item, pronta: ate })); // quem marcou já sabe
    await api("POST", `/api/pedidos/${pedido}/itens/${item}`, { acao, ate });
    toast(acao === "pronto" ? "Item marcado como pronto ✓" : `Item ${(ROTULO_FIM[tipo] || "Servido").toLowerCase()} ✓`);
    await verificarPedidos();
    await VIEWS.pedidos();
  });
}

function htmlItensPedido(p) {
  const item = (i) => `<div class="${porItem(p) ? "item-ped" : ""}"><b>${i.quantidade}×</b> ${esc(i.nome)}${i.observacao ? `<div class="obs">↳ ${esc(i.observacao)}</div>` : ""}${porItem(p) ? htmlSituacaoItem(p, i) : ""}</div>`;
  const setores = setoresDoPedido(p);
  if (setores.length < 2) return p.itens.map(item).join("");
  return setores.map((s) => `${tituloSetor(s)}${p.itens.filter((i) => i.setor === s).map(item).join("")}`).join("");
}

function minutosDesde(ts) {
  const d = new Date(ts.replace(" ", "T"));
  return Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
}

function htmlPedido(p) {
  const botoes = (PROXIMOS[p.status] || [])
    .filter(([s]) => !(s === "saiu" && p.tipo !== "delivery"))
    .map(([s, t, cls]) => {
      const setor = SETORES[p.setor] ? ` · ${SETORES[p.setor].nome.toUpperCase()}` : "";
      let texto = s === "entregue" ? ROTULO_FIM[p.tipo] + setor : t;
      if (s === "pronto" && (partePronta(p) || parteServida(p))) texto = "Marcar o restante como pronto";
      if (s === "entregue" && parteServida(p)) texto = `${ROTULO_FIM[p.tipo]}: todo o restante${setor}`;
      let classe = s === "entregue" && p.tipo !== "delivery" && p.status === "pronto" ? "btn-pri" : cls;
      if (s === "entregue" && SETORES[p.setor]) classe = `btn-pri btn-${p.setor}`;
      return `<button class="btn ${classe}" onclick="mudarPedido(this, ${p.id}, '${s}')">${texto}</button>`;
    }).join("");
  const podeCancelar = true; // o funcionário cancela com justificativa; o servidor confere
  const min = minutosDesde(p.criado_em);
  const atrasado = !["entregue", "cancelado"].includes(p.status) && min >= 30;
  const tel = (p.telefone || "").replace(/\D/g, "");
  const wa = tel ? `https://wa.me/${tel.length <= 11 ? "55" + tel : tel}` : "";
  const cls = { novo: "alerta", aceito: "", preparo: "", pronto: "ok", saiu: "ok", entregue: "ok", cancelado: "ruim" }[p.status];
  return `
  <div class="card pedido ${p.status === "novo" ? "pedido-novo" : ""}">
    <div class="faixa-setor ${setoresDoPedido(p).length === 1 ? "setor-" + setoresDoPedido(p)[0] : ""}">${setoresDoPedido(p).map((s) => `${SETORES[s].icone} ${SETORES[s].nome.toUpperCase()}`).join(" + ")}</div>
    <div class="ped-cab">
      <b>#${p.id}</b>
      <span class="tag ${p.tipo === "delivery" ? "admin" : ""}">${esc(p.tipo_rotulo)}${p.mesa ? " " + esc(p.mesa) : ""}</span>
      <span class="tag ${cls}">${esc(p.status_rotulo)}</span>${parteServida(p) ? `<span class="tag alerta">Parte já servida</span>` : partePronta(p) ? `<span class="tag alerta">Parte pronta</span>` : ""}
      <span class="muted small ${atrasado ? "neg" : ""}" style="margin-left:auto">${horaBR(p.criado_em)} · há ${min} min</span>
    </div>
    <div class="ped-corpo">
      ${p.veio_de && !["entregue", "cancelado"].includes(p.status) ? `<div><span class="tag alerta">🔁 Mudou de mesa: estava em ${esc(p.veio_de)}</span></div>` : ""}
      <div><span class="tag">${p.origem === "equipe" ? "Equipe" : "Cardápio"}</span> <b>${esc(p.cliente_nome || p.cliente_mesa)}</b>${p.telefone ? ` · <a href="${wa}" target="_blank" rel="noopener">${esc(p.telefone)}</a>` : ""}</div>
      ${p.endereco ? `<div class="ped-end">📍 ${esc(p.endereco)}${p.referencia ? ` <span class="muted">(${esc(p.referencia)})</span>` : ""}</div>` : ""}
      <div class="ped-itens">${htmlItensPedido(p)}</div>
      ${p.observacao ? `<div class="obs-geral">Obs.: ${esc(p.observacao)}</div>` : ""}
      <div class="ped-total ${isAdmin() ? "" : "hidden"}">
        <span>${esc(p.pagamento)}${p.troco_para ? ` · troco p/ ${R(p.troco_para)} (devolver ${R(p.troco_para - p.total)})` : ""}${p.taxa_entrega ? ` · taxa ${R(p.taxa_entrega)}` : ""}</span>
        <b class="tnum">${R(p.total)}</b>
      </div>
      ${p.motivo ? `<div class="small neg">Motivo: ${esc(p.motivo)}</div>` : ""}
      ${p.atendente ? `<div class="muted small">Atendido por ${esc(p.atendente)}${p.venda_id ? ` · venda nº ${p.venda_id}` : ""}</div>` : ""}
    </div>
    <div class="ped-acoes">
      ${botoes}
      <button class="btn btn-sm" onclick='imprimirPedido(${p.id})'>Imprimir</button>
      ${p.venda_id && p.status !== "cancelado" ? `<button class="btn btn-sm btn-perigo" onclick="modalErro(${p.venda_id})">Pedido errado</button>` : ""}
      ${!["entregue", "cancelado"].includes(p.status) && podeCancelar ? `<button class="btn btn-sm btn-perigo" onclick="modalRecusar(${p.id}, '${p.status}')">${p.status === "novo" ? "Recusar" : "Cancelar"}</button>` : ""}
    </div>
  </div>`;
}

VIEWS.pedidos = async (silencioso) => {
  const todos = await api("GET", `/api/pedidos?filtro=${S.filtroPedidos}`);
  window._pedidos = todos;
  const lista = S.setorPed ? todos.filter((p) => temSetor(p, S.setorPed)) : todos;
  const res = await api("GET", "/api/pedidos/resumo");
  if (!$("#conteudo")) return;
  $("#topo-dir").innerHTML = `
    <div class="atalhos">
      <button class="${S.filtroPedidos === "abertos" ? "ativo" : ""}" onclick="S.filtroPedidos='abertos';VIEWS.pedidos()">Em aberto</button>
      <button class="${S.filtroPedidos === "finalizados" ? "ativo" : ""}" onclick="S.filtroPedidos='finalizados';VIEWS.pedidos()">Finalizados hoje</button>
    </div>
    <button class="btn btn-sm" onclick="S.somMudo=!S.somMudo;store('rt_mudo', S.somMudo?'1':'0');VIEWS.pedidos(true)">${S.somMudo ? "🔕 Som desligado" : "🔔 Som ligado"}</button>`;
  const abas = [["", "Todos"], ...Object.entries(SETORES).map(([k, s]) => [k, `${s.icone} ${s.nome}`])];
  const seletor = `<div class="abas-setor">${abas.map(([k, t]) => `<button class="${S.setorPed === k ? "ativo" : ""} ${k ? "setor-" + k : ""}" onclick="escolherSetor('${k}')">${t} <span class="tag">${todos.filter((p) => !k || temSetor(p, k)).length}</span></button>`).join("")}</div>`;
  let corpo;
  if (S.filtroPedidos === "abertos") {
    const col = (titulo, sts) => {
      const ps = lista.filter((p) => sts.includes(p.status)).sort((a, b) => a.id - b.id);
      return `<div class="coluna-ped"><div class="coluna-tit">${titulo} <span class="tag">${ps.length}</span></div>${ps.map(htmlPedido).join("") || `<div class="vazio small">Nenhum</div>`}</div>`;
    };
    corpo = `
      ${S.somMudo ? "" : `<div class="muted small">Deixe o sistema aberto: um alarme toca quando chegar pedido. Quando a cozinha ou o bar tocar em <b>pronto</b>, quem atendeu é avisado no próprio aparelho. (Toque uma vez na tela para liberar o som.)</div>`}
      <div class="colunas-ped">
        ${col("🆕 Novos (aguardando)", ["novo"])}
        ${col("👨‍🍳 Confirmados / em preparo", ["aceito", "preparo"])}
        ${col("✅ Prontos / saiu para entrega", ["pronto", "saiu"])}
      </div>`;
  } else {
    corpo = lista.length ? `<div class="grade-ped">${lista.map(htmlPedido).join("")}</div>` : `<div class="card vazio">Nenhum pedido finalizado hoje.</div>`;
  }
  const aviso = !res.loja_aberta && !isAdmin() ? `<div class="aviso"><b>Pedidos pelo cardápio desligados:</b> os clientes pedem com a equipe.</div>` : "";
  $("#conteudo").innerHTML = `<div class="pilha">${htmlChaveCardapio(res.loja_aberta)}${aviso}${seletor}${corpo}</div>`;
};

function mudarPedido(btn, id, status) {
  executar(btn, async () => {
    const r = await api("POST", `/api/pedidos/${id}/status`, { status });
    if (status === "pronto") { // quem marcou não precisa ser avisado
      const p = (window._pedidos || []).find((x) => x.id === id);
      if (p) marcarProntoVisto(...p.itens.map((i) => chaveItemPronto({ id: i.id, pronta: i.quantidade })));
    }
    toast(status === "aceito" ? "Pedido confirmado e registrado nas vendas ✓" : "Pedido atualizado ✓");
    if (r.impressao && !r.impressao.ok) toast(r.impressao.erro, true);
    await verificarPedidos();
    await VIEWS.pedidos();
  });
}

function modalRecusar(id, status) {
  const sugestoes = ["Item esgotado", "Fora da área de entrega", "Restaurante fechando", "Pedido duplicado", "Cliente desistiu"];
  abrirModal(status === "novo" ? `Recusar pedido #${id}` : `Cancelar pedido #${id}`, `
    ${status !== "novo" ? `<div class="aviso">O pedido já foi confirmado: a venda será cancelada e os itens voltarão ao estoque. Se algo já foi preparado e vai para o lixo, use <b>Pedido errado</b>.</div>` : ""}
    <label class="campo">Motivo (o cliente verá esta mensagem)<input class="inp" id="r-motivo" maxlength="120"></label>
    <div class="atalhos">${sugestoes.map((s) => `<button onclick="$('#r-motivo').value='${s}'">${s}</button>`).join("")}</div>`,
    `<button class="btn" onclick="fecharModal()">Voltar</button><button class="btn btn-escuro" onclick="confirmarRecusa(this, ${id})">Confirmar</button>`);
}
function confirmarRecusa(btn, id) {
  executar(btn, async () => {
    await api("POST", `/api/pedidos/${id}/status`, { status: "cancelado", motivo: $("#r-motivo").value });
    fecharModal();
    toast("Pedido cancelado.");
    await verificarPedidos();
    await VIEWS.pedidos();
  });
}

// chave geral dos pedidos feitos pelo cliente (para dias de muito movimento)
const htmlChaveCardapio = (ligado) => (!isAdmin() ? "" : `<div class="chave-cardapio ${ligado ? "ligado" : "desligado"}">
  <div><b>📱 Pedidos pelo cardápio: ${ligado ? "LIGADOS" : "DESLIGADOS"}</b>
    <div class="small">${ligado ? "Os clientes conseguem enviar pedidos pelo QR Code e pelo link." : "Os clientes veem o cardápio, mas não conseguem enviar pedidos."}</div></div>
  <button class="btn ${ligado ? "btn-escuro" : "btn-pri"}" onclick="alternarLoja(${ligado ? 0 : 1})">${ligado ? "Desligar pedidos" : "Ligar pedidos"}</button>
</div>`);
async function alternarLoja(abrir) {
  if (!abrir && !confirm("Desligar os pedidos pelo cardápio?\n\nOs clientes continuam vendo o cardápio, mas só a equipe lança pedidos até você ligar de novo.")) return;
  try {
    await api("PUT", "/api/loja", { loja_aberta: !!abrir });
    toast(abrir ? "Pedidos pelo cardápio ligados ✓" : "Pedidos pelo cardápio desligados.");
    if (S.tela === "pedidos") VIEWS.pedidos(); else render();
  } catch (e) { toast(e.message, true); }
}

function imprimirPedido(id) {
  if (S.config.impressora) return imprimirNoCaixa("pedido", id);
  const p = (window._pedidos || []).find((x) => x.id === id);
  if (!p) return;
  let el = $("#impressao");
  if (!el) { el = document.createElement("div"); el.id = "impressao"; document.body.appendChild(el); }
  el.innerHTML = `
    <h4>REI DA TILÁPIA</h4><div style="text-align:center">PEDIDO ONLINE #${p.id}</div>
    <div>--------------------------------</div>
    ${SETORES[p.setor] ? `<h4>*** ${SETORES[p.setor].nome.toUpperCase()} ***</h4>` : ""}
    <div><b>${esc(p.tipo_rotulo.toUpperCase())}${p.mesa ? " " + esc(p.mesa) : ""}</b> · ${dataBR(p.criado_em)} ${horaBR(p.criado_em)}</div>
    <div>Cliente: ${esc(p.cliente_nome || p.cliente_mesa)}</div>
    ${p.telefone ? `<div>Tel: ${esc(p.telefone)}</div>` : ""}
    ${p.endereco ? `<div>End: ${esc(p.endereco)}</div>` : ""}
    ${p.referencia ? `<div>Ref: ${esc(p.referencia)}</div>` : ""}
    <div>--------------------------------</div>
    <table style="width:100%">${p.itens.map((i) => `<tr><td>${i.quantidade}x ${esc(i.nome)}${i.observacao ? `<br>&nbsp;&nbsp;* ${esc(i.observacao)}` : ""}</td><td style="text-align:right;vertical-align:top">${isAdmin() ? R(i.quantidade * i.preco_unit) : ""}</td></tr>`).join("")}</table>
    <div>--------------------------------</div>
    ${p.observacao ? `<div>OBS: ${esc(p.observacao)}</div>` : ""}
    ${p.taxa_entrega ? `<div>Taxa de entrega: ${R(p.taxa_entrega)}</div>` : ""}
    ${isAdmin() ? `<div><b>TOTAL: ${R(p.total)}</b></div>` : ""}
    <div>Pagamento: ${esc(p.pagamento)}</div>
    ${isAdmin() && p.troco_para ? `<div>Troco para ${R(p.troco_para)} (devolver ${R(p.troco_para - p.total)})</div>` : ""}`;
  if (window.AndroidApp && AndroidApp.imprimir) AndroidApp.imprimir(); else window.print();
}

// ------------------------------------------------------ admin: cardápio ---
function gerarQR(texto, px) {
  if (typeof qrcode !== "function") return "";
  const q = qrcode(0, "M");
  q.addData(texto);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }).replace("<svg ", `<svg style="width:${px}px;height:${px}px;display:block" `);
}

function baseCardapio(d) {
  if (window.REI_WEB) return { url: REI_WEB.base, publico: false };
  const t = d.tunel;
  if (t.estado === "ativo" && t.url) return { url: t.url, publico: true };
  if (d.config.tunel_modo === "fixo" && d.config.url_publica) return { url: d.config.url_publica, publico: true, pendente: t.estado !== "ativo" };
  const host = ["localhost", "127.0.0.1"].includes(location.hostname) ? `${d.ip_local}:${d.porta}` : location.host;
  return { url: `http://${host}`, publico: false };
}

const ROTULO_TUNEL = {
  desligado: ["Desligado", ""], baixando: ["Baixando o conector (1ª vez)…", "alerta"], conectando: ["Conectando…", "alerta"],
  ativo: ["No ar", "ok"], erro: ["Com problema", "ruim"],
};

VIEWS["cardapio-online"] = async () => {
  const d = await api("GET", "/api/loja");
  window._loja = d;
  const c = d.config;
  const base = baseCardapio(d);
  const link = `${base.url}/cardapio`;
  const [rotT, clsT] = ROTULO_TUNEL[d.tunel.estado] || [d.tunel.estado, ""];
  const chk = (k, t) => `<label class="check"><input type="checkbox" id="l-${k}" ${c[k] === "1" ? "checked" : ""}> ${t}</label>`;
  $("#topo-dir").innerHTML = `<a class="btn" href="/cardapio" target="_blank" rel="noopener">Ver cardápio</a>`;
  $("#conteudo").innerHTML = `
  <div class="pilha" style="max-width:1100px">
    <div class="card"><div class="card-corpo cardapio-status">
      <div class="qr-box">${gerarQR(link, 150)}</div>
      <div class="pilha" style="gap:10px">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="tag ${c.loja_aberta === "1" ? "ok" : "ruim"}" style="font-size:14px">${c.loja_aberta === "1" ? "● Recebendo pedidos" : "● Pedidos pausados"}</span>
          <button class="btn btn-sm ${c.loja_aberta === "1" ? "" : "btn-pri"}" onclick="alternarLoja(${c.loja_aberta === "1" ? 0 : 1})">${c.loja_aberta === "1" ? "Pausar pedidos" : "Abrir para pedidos"}</button>
        </div>
        <div><div class="muted small">Link do cardápio ${base.publico ? "(funciona em qualquer lugar)" : window.REI_WEB ? "(versão no navegador: pedidos ficam só neste aparelho)" : "(só funciona no Wi-Fi do restaurante)"}</div>
          <div class="link-grande">${esc(link)}</div></div>
        ${!base.publico && !window.REI_WEB ? `<div class="aviso">Para clientes <b>fora do restaurante</b> pedirem, ative o <b>acesso pela internet</b> logo abaixo.</div>` : ""}
        ${base.pendente ? `<div class="aviso">O endereço fixo ainda não está conectado (${esc(rotT)}).</div>` : ""}
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-sm" onclick="copiarTexto('${esc(link)}')">Copiar link</button>
          <a class="btn btn-sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent("Veja nosso cardápio e faça seu pedido: " + link)}">Enviar pelo WhatsApp</a>
          <button class="btn btn-sm" onclick="imprimirCartaz()">Imprimir cartaz com QR</button>
          <button class="btn btn-sm btn-escuro" onclick="imprimirQRMesas()">Imprimir QR das mesas</button>
        </div>
      </div>
    </div></div>

    <div class="duas-col">
      <div class="card"><div class="card-cab"><h3>Pedidos pelo cardápio</h3></div><div class="card-corpo pilha" style="gap:12px">
        ${chk("aceita_mesa", "Pedido na mesa (cliente no restaurante, sem garçom)")}
        ${chk("aceita_retirada", "Retirada no local")}
        ${chk("aceita_delivery", "Delivery (entrega)")}
        <div class="grid2">
          <label class="campo">Taxa de entrega (R$)<input class="inp" id="l-taxa_entrega" inputmode="decimal" value="${centParaTexto(Number(c.taxa_entrega))}"></label>
          <label class="campo">Pedido mínimo (R$)<input class="inp" id="l-pedido_minimo" inputmode="decimal" value="${centParaTexto(Number(c.pedido_minimo))}"></label>
        </div>
        <div class="grid2">
          <label class="campo">Tempo estimado<input class="inp" id="l-tempo_preparo" maxlength="40" value="${esc(c.tempo_preparo)}" placeholder="30 a 45 min"></label>
          <label class="campo">Quantidade de mesas<input class="inp" id="l-qtd_mesas" type="number" min="1" max="300" value="${esc(c.qtd_mesas)}"></label>
        </div>
        <div class="muted small">O pedido mínimo vale para retirada e delivery. O pagamento é feito na entrega, na retirada ou no caixa (PIX, dinheiro ou cartão).</div>
      </div></div>

      <div class="card"><div class="card-cab"><h3>Informações do restaurante</h3></div><div class="card-corpo pilha" style="gap:12px">
        <label class="campo">Nome<input class="inp" id="l-nome" maxlength="80" value="${esc(c.nome)}"></label>
        <div class="grid2">
          <label class="campo">WhatsApp (com DDD)<input class="inp" id="l-whatsapp" maxlength="20" value="${esc(c.whatsapp)}" placeholder="(11) 99999-9999"></label>
          <label class="campo">Horário<input class="inp" id="l-horario" maxlength="200" value="${esc(c.horario)}" placeholder="Ter a Dom, 11h às 23h"></label>
        </div>
        <label class="campo">Endereço<input class="inp" id="l-endereco" maxlength="200" value="${esc(c.endereco)}" placeholder="Rua, número, bairro, cidade"></label>
        <div class="grid2">
          <label class="campo">Chave PIX<input class="inp" id="l-pix_chave" maxlength="80" value="${esc(c.pix_chave)}" placeholder="CNPJ, telefone, e-mail ou aleatória"></label>
          <label class="campo">Nome do recebedor PIX<input class="inp" id="l-pix_nome" maxlength="60" value="${esc(c.pix_nome)}"></label>
        </div>
        <label class="campo">Aviso no topo do cardápio <span class="muted" style="font-weight:400">(opcional)</span><input class="inp" id="l-aviso" maxlength="200" value="${esc(c.aviso)}" placeholder="Ex.: Hoje tem música ao vivo a partir das 20h!"></label>
      </div></div>
    </div>
    <div><button class="btn btn-pri" onclick="salvarLoja(this)">Salvar configurações</button></div>

    <div class="card ${window.REI_WEB ? "hidden" : ""}"><div class="card-cab"><h3>Acesso pela internet (clientes fora do restaurante)</h3><div class="dir"><span class="tag ${clsT}" id="tunel-status">${esc(rotT)}</span></div></div>
      <div class="card-corpo pilha" style="gap:12px">
        <div class="small">Para quem está em casa conseguir abrir o cardápio e pedir, o sistema usa a <b>Cloudflare</b> (gratuita) para criar um endereço seguro (https) que aponta para este computador. O computador precisa estar ligado, com o sistema aberto e com internet.</div>
        <div class="opcoes-tunel">
          <label class="opc-t"><input type="radio" name="tmodo" value="off" ${c.tunel_modo === "off" ? "checked" : ""} onchange="mostrarModo()"><div><b>Desligado</b><div class="muted small">Cardápio só no Wi-Fi do restaurante.</div></div></label>
          <label class="opc-t"><input type="radio" name="tmodo" value="temporario" ${c.tunel_modo === "temporario" ? "checked" : ""} onchange="mostrarModo()"><div><b>Link rápido (grátis, sem cadastro)</b><div class="muted small">Ativa na hora, mas o endereço <b>muda sempre que o sistema é reiniciado</b>. Bom para testar.</div></div></label>
          <label class="opc-t"><input type="radio" name="tmodo" value="fixo" ${c.tunel_modo === "fixo" ? "checked" : ""} onchange="mostrarModo()"><div><b>Endereço fixo (recomendado)</b><div class="muted small">Seu próprio domínio (ex.: pedidos.reidatilapia.com.br). O link e os QR codes nunca mudam.</div></div></label>
        </div>
        <div id="modo-fixo" class="pilha ${c.tunel_modo === "fixo" ? "" : "hidden"}" style="gap:10px">
          <div class="aviso small">Passo a passo: 1) Crie uma conta grátis em <b>cloudflare.com</b> e cadastre seu domínio. 2) Em <b>Zero Trust › Networks › Tunnels</b>, crie um túnel (Cloudflared), copie o <b>token</b>. 3) Em "Public Hostname", aponte seu endereço para <b>http://localhost:${d.porta}</b>. 4) Cole abaixo e ative.</div>
          <div class="grid2">
            <label class="campo">Endereço público<input class="inp" id="l-url_publica" value="${esc(c.url_publica)}" placeholder="https://pedidos.seudominio.com.br"></label>
            <label class="campo">Token do túnel<input class="inp" id="l-token" value="${esc(c.tunel_token)}" placeholder="eyJhIjoi…" autocomplete="off"></label>
          </div>
        </div>
        ${d.tunel.erro ? `<div class="erro">${esc(d.tunel.erro)}</div>` : ""}
        ${d.tunel.url ? `<div class="small">Endereço atual: <b>${esc(d.tunel.url)}/cardapio</b></div>` : ""}
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn btn-pri" onclick="aplicarTunel(this)">Aplicar</button>
          ${!d.cloudflared_instalado ? `<span class="muted small">Na primeira ativação o sistema baixa o conector da Cloudflare (≈ 40 MB).</span>` : ""}
        </div>
        <hr style="border:0;border-top:1px solid var(--borda);width:100%">
        <label class="check"><input type="checkbox" id="l-acesso_remoto_equipe" ${c.acesso_remoto_equipe === "1" ? "checked" : ""} onchange="salvarAcessoRemoto(this)"> Permitir que a equipe entre no sistema pela internet</label>
        <div class="muted small" style="margin-top:-6px">Desligado (recomendado): pela internet só o cardápio e os pedidos ficam acessíveis; a área da equipe funciona apenas no Wi-Fi do restaurante. Ligue só se precisar acompanhar de fora, e use senhas fortes.</div>
      </div>
    </div>
  </div>`;
  clearInterval(S.timer);
  if (["conectando", "baixando"].includes(d.tunel.estado)) {
    S.timer = setInterval(async () => {
      try {
        const t = await api("GET", "/api/tunel");
        if (!["conectando", "baixando"].includes(t.estado) && S.tela === "cardapio-online" && !$("#modal-raiz .modal")) { clearInterval(S.timer); VIEWS["cardapio-online"](); }
      } catch (e) { /* */ }
    }, 3000);
  }
};

function mostrarModo() {
  const m = document.querySelector("input[name=tmodo]:checked").value;
  $("#modo-fixo").classList.toggle("hidden", m !== "fixo");
}

function copiarTexto(t) {
  const ok = () => toast("Link copiado!");
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(ok, () => prompt("Copie o link:", t));
  else prompt("Copie o link:", t);
}

function salvarLoja(btn) {
  executar(btn, async () => {
    const v = (k) => $(`#l-${k}`).value;
    const taxa = parseMoeda(v("taxa_entrega")), minimo = parseMoeda(v("pedido_minimo"));
    if (isNaN(taxa) || isNaN(minimo)) throw new Error("Valor de taxa ou pedido mínimo inválido.");
    await api("PUT", "/api/loja", {
      aceita_mesa: $("#l-aceita_mesa").checked, aceita_retirada: $("#l-aceita_retirada").checked, aceita_delivery: $("#l-aceita_delivery").checked,
      taxa_entrega: taxa, pedido_minimo: minimo, tempo_preparo: v("tempo_preparo"), qtd_mesas: v("qtd_mesas"),
      nome: v("nome"), whatsapp: v("whatsapp"), horario: v("horario"), endereco: v("endereco"),
      pix_chave: v("pix_chave"), pix_nome: v("pix_nome"), aviso: v("aviso"),
    });
    toast("Configurações salvas!");
    VIEWS["cardapio-online"]();
  });
}

function salvarAcessoRemoto(el) {
  if (el.checked && !confirm("Liberar o acesso da equipe pela internet? Qualquer pessoa com o link verá a tela de login. Use senhas fortes.")) { el.checked = false; return; }
  api("PUT", "/api/loja", { acesso_remoto_equipe: el.checked }).then(() => toast("Salvo!"), (e) => toast(e.message, true));
}

function aplicarTunel(btn) {
  executar(btn, async () => {
    const modo = document.querySelector("input[name=tmodo]:checked").value;
    if (modo === "fixo") await api("PUT", "/api/loja", { url_publica: $("#l-url_publica").value });
    await api("POST", "/api/tunel", { modo, token: modo === "fixo" ? $("#l-token").value : "" });
    toast(modo === "off" ? "Acesso pela internet desligado." : "Ativando… aguarde alguns segundos.");
    setTimeout(() => VIEWS["cardapio-online"](), 800);
  });
}

function imprimirHTML(html) {
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  const doc = f.contentWindow.document;
  doc.open();
  doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Rei da Tilápia</title><style>
    body{font-family:Segoe UI,Arial,sans-serif;margin:0;color:#2a180c}
    .folha{display:grid;grid-template-columns:repeat(2,1fr);gap:10mm;padding:8mm}
    .cartao{border:2px solid #3b2314;border-radius:6mm;padding:6mm;text-align:center;break-inside:avoid;page-break-inside:avoid}
    .cartao img{width:26mm}.cartao h2{margin:2mm 0;font-size:22pt}.cartao p{margin:1mm 0;font-size:10.5pt}
    .cartao svg{margin:2mm auto}
    .cartaz{text-align:center;padding:20mm 10mm}.cartaz img{width:70mm}.cartaz h1{font-size:30pt;margin:6mm 0 2mm}
    .cartaz p{font-size:15pt;margin:2mm}.cartaz svg{margin:8mm auto}.url{font-size:11pt;color:#555;word-break:break-all}
    @page{size:A4;margin:8mm}
  </style></head><body>${html}</body></html>`);
  doc.close();
  const imgs = Array.from(doc.images);
  Promise.all(imgs.map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; })))).then(() => {
    f.contentWindow.focus();
    f.contentWindow.print();
    setTimeout(() => f.remove(), 60000);
  });
}

function imprimirCartaz() {
  const d = window._loja, base = baseCardapio(d);
  if (!base.publico && !confirm("O link atual só funciona no Wi-Fi do restaurante. Imprimir mesmo assim?")) return;
  const link = `${base.url}/cardapio`;
  imprimirHTML(`<div class="cartaz"><img src="${location.origin}/logo.jpg"><h1>Cardápio digital</h1>
    <p>Aponte a câmera do celular, veja os pratos com fotos e faça seu pedido</p>
    ${gerarQR(link, 300)}<div class="url">${esc(link)}</div></div>`);
}

function imprimirQRMesas() {
  const d = window._loja, base = baseCardapio(d);
  const n = Math.max(1, Math.min(300, Number(d.config.qtd_mesas) || 10));
  if (!base.publico && !confirm("Os QR codes vão usar o endereço do Wi-Fi do restaurante: só funcionarão para clientes conectados ao seu Wi-Fi (e mudam se o IP do computador mudar). Para funcionar com o 4G/5G do cliente, ative o endereço fixo na internet. Imprimir mesmo assim?")) return;
  let html = '<div class="folha">';
  for (let i = 1; i <= n; i++) {
    const link = `${base.url}/cardapio?mesa=${i}`;
    html += `<div class="cartao"><img src="${location.origin}/logo.jpg"><h2>Mesa ${i}</h2><p>Aponte a câmera e faça seu pedido sem esperar o garçom</p>${gerarQR(link, 170)}<p style="font-size:8pt;color:#777">${esc(link)}</p></div>`;
  }
  imprimirHTML(html + "</div>");
}

// ------------------------------------------------------- admin: auditoria IA
S.aud = { aba: "conferencia", setor: "", status: "pendente", produto: "" };
const SIT = {
  alerta: ["Saiu mais do que vendeu", "ruim"], revisar: ["Revisar", "alerta"],
  nao_visto: ["Câmera viu menos", ""], ok: ["Confere", "ok"],
};
const ST_EVENTO = {
  pendente: ["Na fila da IA", "alerta"], analisado: ["Analisado", "ok"], sem_itens: ["Nada saiu", ""],
  erro: ["Erro", "ruim"], ignorado_local: ["Descartado pela IA local", ""], sem_ia: ["Sem IA (sem chave)", "alerta"], limite: ["Limite diário", "alerta"],
};
const ST_DET = { pendente: ["A revisar", "alerta"], auto: ["Automático", ""], confirmada: ["Confirmado", "ok"], descartada: ["Descartado", "ruim"] };
const fotoIA = (nome) => `/api/ia/foto/${encodeURIComponent(nome)}?token=${encodeURIComponent(S.token)}`;
const usd = (v) => `US$ ${(v || 0).toFixed(v && v < 1 ? 3 : 2).replace(".", ",")}`;

VIEWS.auditoria = async () => {
  const st = await api("GET", "/api/ia/status");
  window._ia = st;
  const abas = [["conferencia", "Conferência"], ["revisar", `Revisar${st.revisar ? ` (${st.revisar})` : ""}`], ["cameras", "Câmeras e gravações"], ["config", "Configurações"]];
  $("#topo-dir").innerHTML = `<div class="atalhos">${abas.map(([k, t]) => `<button class="${S.aud.aba === k ? "ativo" : ""}" onclick="S.aud.aba='${k}';VIEWS.auditoria()">${t}</button>`).join("")}</div>`;
  const avisos = [];
  if (!st.monitor.componentes) avisos.push(`Falta instalar o <b>componente de câmeras</b> (download único de cerca de 55 MB).
    <button class="btn btn-sm btn-escuro" style="margin-left:6px" onclick="instalarComponentesIA(this)">Instalar agora</button><div id="comp-prog"></div>`);
  if (!st.chave_configurada) avisos.push(`Falta a <b>chave da API da Anthropic</b> (aba Configurações). Sem ela o sistema só registra os movimentos, sem identificar os pratos.`);
  if (st.config.ia_ativo !== "1") avisos.push(`A auditoria está <b>desligada</b>. Ligue em Configurações quando as câmeras estiverem cadastradas.`);
  if (!st.cameras.filter((c) => c.ativa).length) avisos.push(`Nenhuma câmera cadastrada. Vá em <b>Câmeras e gravações</b>.`);
  const topo = avisos.length ? `<div class="aviso">${avisos.join("<br>")}</div>` : "";
  const corpo = await ({ conferencia: audConferencia, revisar: audRevisar, cameras: audCameras, config: audConfig }[S.aud.aba])(st);
  if (S.tela !== "auditoria") return;
  $("#conteudo").innerHTML = `<div class="pilha">${topo}${corpo}</div>`;
  clearInterval(S.timer);
  if (S.aud.aba === "cameras") {
    S.timer = setInterval(async () => {
      if ($("#modal-raiz .modal") || S.tela !== "auditoria" || S.aud.aba !== "cameras") return;
      try { const s2 = await api("GET", "/api/ia/status"); window._ia = s2; const el = $("#lista-cams"); if (el) el.innerHTML = htmlCams(s2); const g = $("#lista-grav"); if (g) g.innerHTML = htmlGravacoes(await api("GET", "/api/ia/gravacoes")); } catch (e) { /* */ }
    }, 5000);
  }
};

async function instalarComponentesIA(btn) {
  btn.disabled = true;
  const prog = $("#comp-prog");
  try {
    const c0 = await api("GET", "/api/ia/componentes");
    if (!c0.pode_baixar) throw new Error("Neste computador, instale com: pip install opencv-python-headless numpy");
    await api("POST", "/api/ia/componentes");
    for (;;) {
      await new Promise((r) => setTimeout(r, 1500));
      const c = await api("GET", "/api/ia/componentes");
      if (prog) prog.innerHTML = `<div class="small" style="margin-top:6px">Baixando… ${String(c.baixado_mb).replace(".", ",")} de ${String(c.total_mb || 55).replace(".", ",")} MB</div><div class="barra-trilho"><div class="barra-cheia" style="width:${Math.round(c.progresso * 100)}%"></div></div>`;
      if (c.estado === "erro") throw new Error(c.erro);
      if (c.estado === "concluido" || c.instalados) break;
    }
    const st = await api("GET", "/api/ia/status");
    await api("PUT", "/api/ia/config", { ia_ativo: st.config.ia_ativo === "1" });
    toast("Componente de câmeras instalado ✓");
    VIEWS.auditoria();
  } catch (e) {
    btn.disabled = false;
    if (prog) prog.innerHTML = `<div class="erro small" style="margin-top:6px">${esc(e.message)}</div>`;
  }
}

async function audConferencia(st) {
  const q = `${qPeriodo()}${S.aud.setor ? "&setor=" + S.aud.setor : ""}`;
  const r = await api("GET", `/api/ia/conferencia?${q}`);
  const rs = r.resumo;
  const recarregar = () => VIEWS.auditoria();
  window._aoMudarPeriodo = recarregar;
  const cot = r.cotacao;
  const horas = Object.entries(rs.horas_monitoradas).map(([k, v]) => `${esc((st.setores[k] || (k === "ambos" ? "Cozinha e bar" : k)))}: ${String(v).replace(".", ",")} h`).join(" · ") || "nenhuma";
  const maxH = Math.max(1, ...r.por_hora.map((h) => Math.max(h.registrado, h.detectado)));
  const alertas = [];
  if (rs.itens_sem_cobertura) alertas.push(`${N(rs.itens_sem_cobertura)} item(ns) vendido(s) em horários em que nenhuma câmera estava ligada.`);
  if (rs.erros) alertas.push(`${rs.erros} análise(s) com erro no período (veja em Revisar › eventos).`);
  if (rs.limite) alertas.push(`${rs.limite} movimento(s) não analisado(s) porque o limite diário foi atingido.`);
  if (rs.sem_ia) alertas.push(`${rs.sem_ia} movimento(s) sem análise (chave da API não configurada).`);
  if (r.lacunas.length) alertas.push(`Câmeras fora do ar: ${r.lacunas.slice(0, 5).map((l) => `${dataBR(l.de)} ${horaBR(l.de)}–${horaBR(l.ate)}`).join(", ")}${r.lacunas.length > 5 ? "…" : ""}`);
  return `
    <div class="card"><div class="card-corpo filtros">
      ${filtroPeriodo(recarregar)}
      <select class="inp" onchange="S.aud.setor=this.value;VIEWS.auditoria()">
        <option value="">Cozinha e bar</option><option value="cozinha" ${S.aud.setor === "cozinha" ? "selected" : ""}>Só cozinha</option><option value="bar" ${S.aud.setor === "bar" ? "selected" : ""}>Só bar</option>
      </select>
      <button class="btn btn-sm" onclick="baixar('/api/ia/conferencia.csv?${q}')">Exportar (CSV)</button>
    </div></div>
    <div class="kpis">
      <div class="card kpi"><div class="rot">Registrado nas vendas</div><div class="val">${N(rs.registrado)}</div><div class="sub">itens (sem cancelados)</div></div>
      <div class="card kpi"><div class="rot">Visto saindo pelas câmeras</div><div class="val">${N(rs.detectado)}</div><div class="sub">${N(rs.a_revisar)} aguardando revisão</div></div>
      <div class="card kpi ${rs.alertas ? "destaque" : ""}"><div class="rot">Divergências</div><div class="val ${rs.alertas ? "neg" : "pos"}">${N(rs.alertas)}</div><div class="sub">${rs.valor_alerta ? `≈ ${R(rs.valor_alerta)} saiu sem registro` : "nenhum produto saiu a mais"}</div></div>
      <div class="card kpi"><div class="rot">Custo da IA no período</div><div class="val">${R(Math.round(rs.custo_usd * cot * 100))}</div><div class="sub">${usd(rs.custo_usd)} · ${N(rs.eventos)} movimentos</div></div>
    </div>
    ${alertas.length ? `<div class="aviso small">${alertas.map(esc).join("<br>")}</div>` : ""}
    <div class="card"><div class="card-cab"><h3>Registrado × visto pela câmera</h3><div class="dir"><span class="muted small">Tolerância ${r.tolerancia}% · monitorado: ${horas}</span></div></div>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Produto</th><th class="esc-movel">Setor</th><th class="num">Vendido</th><th class="num">Câmera viu</th><th class="num esc-movel">A revisar</th><th class="num">Diferença</th><th class="num esc-movel">Cancelados</th><th>Situação</th><th></th></tr></thead>
        <tbody>${r.produtos.map((x) => {
          const [rot, cls] = SIT[x.situacao];
          return `<tr>
            <td><b>${esc(x.nome)}</b></td>
            <td class="esc-movel">${esc(st.setores[x.setor] || "—")}</td>
            <td class="num">${N(x.registrado)}${x.descartado ? `<div class="small muted">+ ${N(x.descartado)} descartado(s)</div>` : ""}</td><td class="num">${N(x.detectado)}</td>
            <td class="num esc-movel">${x.a_revisar ? `<span class="tag alerta">${N(x.a_revisar)}</span>` : "0"}</td>
            <td class="num ${x.diferenca > 0 ? "neg" : ""}"><b>${x.diferenca > 0 ? "+" : ""}${N(x.diferenca)}</b>${x.valor_diferenca && x.situacao === "alerta" ? `<div class="small neg">${R(x.valor_diferenca)}</div>` : ""}</td>
            <td class="num esc-movel">${x.cancelado ? `<span class="tag alerta">${N(x.cancelado)}</span>` : "0"}</td>
            <td><span class="tag ${cls}">${rot}</span></td>
            <td style="text-align:right"><button class="btn btn-sm" onclick="S.aud.aba='revisar';S.aud.status='';S.aud.produto='${x.produto_id ?? ""}';VIEWS.auditoria()">Ver fotos</button></td>
          </tr>`;
        }).join("") || `<tr><td colspan="9" class="vazio">Sem vendas nem detecções no período.</td></tr>`}</tbody>
      </table></div>
      <div class="card-corpo muted small">
        <b>Como ler:</b> "Saiu mais do que vendeu" = a câmera viu mais unidades saindo do que foi lançado nas vendas (possível item sem registro, cortesia não lançada ou erro da IA — confira as fotos).
        "Câmera viu menos" costuma ser item que a câmera não enxergou (fora do ângulo, escondido) e raramente é problema.
        Lembre que a venda costuma ser lançada no fechamento da conta, horas depois de o prato sair: compare pelo dia ou turno inteiro.
      </div>
    </div>
    ${r.cancelamentos_suspeitos.length ? `<div class="card"><div class="card-cab"><h3>⚠️ Vendas canceladas com saída vista pela câmera</h3></div>
      <div class="tabela-wrap"><table><thead><tr><th>Venda</th><th>Produto</th><th>Lançada</th><th>Cancelada</th><th>Câmera viu sair</th></tr></thead>
      <tbody>${r.cancelamentos_suspeitos.map((c) => `<tr><td>nº ${c.venda_id}</td><td>${N(c.quantidade)}× ${esc(c.produto)}</td><td class="small">${dataBR(c.vendido_em)} ${horaBR(c.vendido_em)}</td><td class="small">${horaBR(c.cancelado_em)}</td>
        <td>${c.vistos.map((v) => `<button class="btn btn-sm" onclick="abrirEventoIA(${v.evento_id})">${horaBR(v.hora)} · ${v.quantidade} un</button>`).join(" ")}</td></tr>`).join("")}</tbody></table></div>
      <div class="card-corpo muted small">O item foi cancelado, mas a câmera viu um item igual saindo perto desse horário. Pode ser normal (outro pedido), mas vale conferir as fotos.</div></div>` : ""}
    ${r.por_hora.length ? `<div class="card"><div class="card-cab"><h3>Por hora</h3><div class="dir"><span class="leg"><i style="background:var(--madeira-3)"></i>Vendido</span><span class="leg"><i style="background:var(--laranja)"></i>Câmera viu</span></div></div>
      <div class="card-corpo"><div class="grafico-duplo">${r.por_hora.map((h) => `
        <div class="gcol" title="${dataBR(h.hora)} ${h.hora.slice(11)}h: vendido ${h.registrado}, câmera ${h.detectado}">
          <div class="gbarras"><div class="gb reg" style="height:${(h.registrado / maxH) * 100}%"></div><div class="gb det" style="height:${(h.detectado / maxH) * 100}%"></div></div>
          <div class="d">${r.de !== r.ate ? h.hora.slice(8, 10) + "/" : ""}${h.hora.slice(11)}h</div>
        </div>`).join("")}</div></div></div>` : ""}`;
}

async function audRevisar(st) {
  const q = `${qPeriodo()}${S.aud.status ? "&status=" + S.aud.status : ""}${S.aud.setor ? "&setor=" + S.aud.setor : ""}${S.aud.produto ? "&produto=" + S.aud.produto : ""}`;
  const [dets, evs] = await Promise.all([api("GET", `/api/ia/deteccoes?${q}`), api("GET", `/api/ia/eventos?${qPeriodo()}`)]);
  window._dets = dets;
  window._aoMudarPeriodo = () => VIEWS.auditoria();
  const prods = window._prodsIA || (window._prodsIA = await api("GET", "/api/produtos?todos=1"));
  const nomeProd = S.aud.produto ? (prods.find((p) => String(p.id) === String(S.aud.produto)) || {}).nome : "";
  const semItens = evs.filter((e) => ["erro", "sem_itens", "ignorado_local", "sem_ia", "limite"].includes(e.status));
  return `
    <div class="card"><div class="card-corpo filtros">
      ${filtroPeriodo(() => VIEWS.auditoria())}
      <select class="inp" onchange="S.aud.status=this.value;VIEWS.auditoria()">
        ${[["pendente", "A revisar"], ["", "Todas"], ["auto", "Automáticas"], ["confirmada", "Confirmadas"], ["descartada", "Descartadas"]].map(([k, t]) => `<option value="${k}" ${S.aud.status === k ? "selected" : ""}>${t}</option>`).join("")}
      </select>
      ${nomeProd ? `<span class="tag">${esc(nomeProd)} <a href="#" onclick="S.aud.produto='';VIEWS.auditoria();return false">✕</a></span>` : ""}
    </div></div>
    <div class="muted small">Confira as fotos: <b>Confirmar</b> conta o item na conferência, <b>Descartar</b> tira da conta (erro da IA). Itens com confiança baixa ou não identificados ficam "A revisar" e não entram na conta até você decidir.</div>
    <div class="grade-det">${dets.map((d) => {
      const foto = d.fotos[2] || d.fotos[d.fotos.length - 1];
      const [rot, cls] = ST_DET[d.status] || [d.status, ""];
      return `<div class="card det-card">
        <button class="det-foto" onclick="abrirEventoIA(${d.evento_id})">${foto ? `<img src="${fotoIA(foto)}" loading="lazy" alt="">` : `<span class="muted small">foto apagada</span>`}</button>
        <div class="card-corpo" style="display:grid;gap:6px;padding:10px 12px">
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><b>${N(d.quantidade)}× ${esc(d.nome)}</b><span class="tag ${cls}" style="margin-left:auto">${rot}</span></div>
          <div class="muted small">${dataBR(d.data_hora)} ${d.data_hora.slice(11, 19)} · ${esc(d.camera || (d.fonte === "teste" ? "teste" : "—"))} · confiança ${Math.round(d.confianca * 100)}%</div>
          ${d.descricao ? `<div class="small">"${esc(d.descricao)}"</div>` : ""}
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${d.status !== "confirmada" ? `<button class="btn btn-sm btn-pri" onclick="revisarDet(${d.id}, 'confirmada')">Confirmar</button>` : ""}
            ${d.status !== "descartada" ? `<button class="btn btn-sm btn-perigo" onclick="revisarDet(${d.id}, 'descartada')">Descartar</button>` : ""}
            <button class="btn btn-sm" onclick="corrigirDet(${d.id})">Corrigir</button>
          </div>
        </div>
      </div>`;
    }).join("") || `<div class="card vazio" style="grid-column:1/-1">${S.aud.status === "pendente" ? "Nada para revisar neste período. 👍" : "Nenhuma detecção encontrada."}</div>`}</div>
    <div class="card"><div class="card-cab"><h3>Movimentos sem item identificado / com problema</h3><div class="dir"><span class="muted small">${semItens.length}</span></div></div>
      <div class="tabela-wrap"><table><tbody>${semItens.slice(0, 80).map((e) => {
        const [rot, cls] = ST_EVENTO[e.status] || [e.status, ""];
        return `<tr><td class="small">${dataBR(e.data_hora)} ${e.data_hora.slice(11, 19)}</td><td>${esc(e.camera || e.fonte)}</td><td><span class="tag ${cls}">${rot}</span></td>
          <td class="small muted">${esc(e.erro || e.observacao || "")}</td><td style="text-align:right">${e.fotos.length ? `<button class="btn btn-sm" onclick="abrirEventoIA(${e.id})">Ver fotos</button>` : ""}</td></tr>`;
      }).join("") || `<tr><td class="vazio">Nenhum.</td></tr>`}</tbody></table></div></div>`;
}

async function revisarDet(id, status, extra = {}) {
  try {
    await api("PUT", `/api/ia/deteccoes/${id}`, { status, ...extra });
    toast(status === "confirmada" ? "Confirmado ✓" : status === "descartada" ? "Descartado" : "Salvo");
    fecharModal();
    VIEWS.auditoria();
  } catch (e) { toast(e.message, true); }
}

function opcoesProdutos(sel) {
  const prods = (window._prodsIA || []).filter((p) => p.ativo || p.id === sel);
  return `<option value="">Selecione…</option>` + S.config.categorias.map((c) => {
    const ps = prods.filter((p) => p.categoria === c);
    return ps.length ? `<optgroup label="${c}">${ps.map((p) => `<option value="${p.id}" ${p.id === sel ? "selected" : ""}>${esc(p.nome)}</option>`).join("")}</optgroup>` : "";
  }).join("");
}

function corrigirDet(id) {
  const d = window._dets.find((x) => x.id === id);
  abrirModal("Corrigir detecção", `
    <div class="muted small">A IA disse: ${N(d.quantidade)}× ${esc(d.nome)} ${d.descricao ? `— "${esc(d.descricao)}"` : ""}</div>
    <div class="grid2">
      <label class="campo">Produto correto<select class="inp" id="cd-prod">${opcoesProdutos(d.produto_id)}</select></label>
      <label class="campo">Quantidade<input class="inp" id="cd-qtd" type="number" min="1" max="50" value="${d.quantidade}"></label>
    </div>`,
    `<button class="btn" onclick="fecharModal()">Voltar</button><button class="btn btn-pri" onclick="executar(this, () => salvarCorrecao(${id}))">Salvar e confirmar</button>`);
}
async function salvarCorrecao(id) {
  const pid = $("#cd-prod").value;
  if (!pid) throw new Error("Escolha o produto.");
  await api("PUT", `/api/ia/deteccoes/${id}`, { status: "confirmada", produto_id: Number(pid), quantidade: Number($("#cd-qtd").value) });
  fecharModal();
  toast("Corrigido ✓");
  VIEWS.auditoria();
}

async function abrirEventoIA(id) {
  try {
    const e = await api("GET", `/api/ia/eventos/${id}`);
    if (!window._prodsIA) window._prodsIA = await api("GET", "/api/produtos?todos=1");
    window._evIA = e;
    const rotulos = e.fotos.length === 3 ? ["1 · Antes", "2 · Durante", "3 · Depois"] : ["Foto"];
    const [rot, cls] = ST_EVENTO[e.status] || [e.status, ""];
    abrirModal(`Movimento ${dataBR(e.data_hora)} ${e.data_hora.slice(11, 19)}`, `
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><span class="tag ${cls}">${rot}</span><span class="muted small">${esc(e.camera || e.fonte)}${e.modelo ? ` · ${esc(e.modelo)}` : ""}${e.custo_usd ? ` · ${usd(e.custo_usd)}` : ""}</span></div>
      <div class="fotos-ev">${e.fotos.map((f, i) => `<figure><a href="${fotoIA(f)}" target="_blank" rel="noopener"><img src="${fotoIA(f)}" alt=""></a><figcaption>${rotulos[i] || ""}</figcaption></figure>`).join("") || `<div class="muted">As fotos deste movimento já foram apagadas (retenção).</div>`}</div>
      ${e.observacao ? `<div class="small">IA: "${esc(e.observacao)}"</div>` : ""}
      ${e.erro ? `<div class="erro small">${esc(e.erro)}</div>` : ""}
      <div><b>Itens</b></div>
      <div class="pilha" style="gap:6px">${e.itens.map((d) => {
        const [r2, c2] = ST_DET[d.status] || [d.status, ""];
        return `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>${N(d.quantidade)}× ${esc(d.nome)}</b><span class="muted small">${Math.round(d.confianca * 100)}%</span><span class="tag ${c2}">${r2}</span>
          <span style="margin-left:auto;display:flex;gap:4px">${d.status !== "confirmada" && d.produto_id ? `<button class="btn btn-sm btn-pri" onclick="revisarDet(${d.id}, 'confirmada')">Confirmar</button>` : ""}${d.status !== "descartada" ? `<button class="btn btn-sm btn-perigo" onclick="revisarDet(${d.id}, 'descartada')">Descartar</button>` : ""}</span></div>`;
      }).join("") || `<div class="muted small">Nenhum item identificado.</div>`}</div>
      <details><summary class="small">A IA deixou passar algum item? Adicione aqui</summary>
        <div class="grid2" style="margin-top:8px">
          <select class="inp" id="ae-prod">${opcoesProdutos(null)}</select>
          <div style="display:flex;gap:6px"><input class="inp" id="ae-qtd" type="number" min="1" value="1" style="width:80px"><button class="btn btn-pri" onclick="adicionarItemEvento(this, ${e.id})">Adicionar</button></div>
        </div>
      </details>`, `<button class="btn" onclick="fecharModal()">Fechar</button>`, true);
  } catch (err) { toast(err.message, true); }
}
function adicionarItemEvento(btn, id) {
  executar(btn, async () => {
    const pid = $("#ae-prod").value;
    if (!pid) throw new Error("Escolha o produto.");
    await api("POST", `/api/ia/eventos/${id}/adicionar`, { produto_id: Number(pid), quantidade: Number($("#ae-qtd").value || 1) });
    toast("Item adicionado ✓");
    abrirEventoIA(id);
  });
}

// --- câmeras
const EST_CAM = { online: ["Online", "ok"], conectando: ["Conectando…", "alerta"], erro: ["Com problema", "ruim"], concluido: ["Concluído", "ok"], cancelado: ["Cancelado", ""] };
function htmlCams(st) {
  if (!st.cameras.length) return `<div class="vazio">Nenhuma câmera cadastrada.</div>`;
  const ligado = st.config.ia_ativo === "1";
  return `<div class="tabela-wrap"><table>
    <thead><tr><th>Câmera</th><th>Setor</th><th>Situação</th><th class="num esc-movel">Movimentos</th><th class="esc-movel">Última imagem</th><th></th></tr></thead>
    <tbody>${st.cameras.map((c) => {
      const m = (st.monitor.cameras || {})[c.id] || (st.monitor.cameras || {})[String(c.id)];
      let est = !c.ativa ? ["Desativada", ""] : !ligado ? ["Auditoria desligada", ""] : m ? (EST_CAM[m.estado] || [m.estado, ""]) : ["Iniciando…", "alerta"];
      return `<tr class="${c.ativa ? "" : "inativo"}">
        <td><b>${esc(c.nome)}</b><div class="muted small" style="word-break:break-all">${esc(c.url)}</div>${c.zona ? "" : `<div class="small neg">Sem área de saída desenhada</div>`}</td>
        <td>${esc({ cozinha: "Cozinha", bar: "Bar", ambos: "Cozinha e bar" }[c.setor])}</td>
        <td><span class="tag ${est[1]}">${est[0]}</span>${m && m.erro ? `<div class="small neg">${esc(m.erro)}</div>` : ""}</td>
        <td class="num esc-movel">${m ? N(m.eventos) : "—"}</td>
        <td class="small esc-movel">${m && m.ultimo_quadro ? horaBR(m.ultimo_quadro) + m.ultimo_quadro.slice(16) : "—"}</td>
        <td style="text-align:right"><button class="btn btn-sm" onclick="modalCamera(${c.id})">Editar</button></td>
      </tr>`;
    }).join("")}</tbody></table></div>`;
}
function htmlGravacoes(gs) {
  if (!gs.length) return `<div class="vazio small">Nenhuma gravação enviada.</div>`;
  const nomes = { na_fila: ["Na fila", "alerta"], processando: ["Processando", "alerta"], concluido: ["Concluída", "ok"], erro: ["Erro", "ruim"], cancelado: ["Cancelada", ""] };
  return `<div class="tabela-wrap"><table><tbody>${gs.map((g) => {
    const [rot, cls] = nomes[g.status] || [g.status, ""];
    const pr = g.andamento && g.status === "processando" ? Math.round(g.andamento.progresso * 100) : null;
    return `<tr><td><b>${esc(g.nome_original || "gravação")}</b><div class="muted small">${esc(g.camera || "")} · início ${dataBR(g.inicio)} ${horaBR(g.inicio)}</div></td>
      <td><span class="tag ${cls}">${rot}${pr !== null ? ` ${pr}%` : ""}</span>${g.erro ? `<div class="small neg">${esc(g.erro)}</div>` : ""}</td>
      <td class="num">${N(g.andamento ? g.andamento.eventos : g.eventos)} movimentos</td>
      <td style="text-align:right">${["na_fila", "processando"].includes(g.status) ? `<button class="btn btn-sm btn-perigo" onclick="cancelarGravacao(${g.id})">Cancelar</button>` : ""}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}

async function audCameras(st) {
  const gs = await api("GET", "/api/ia/gravacoes");
  const cams = st.cameras.filter((c) => c.ativa);
  return `
    <div class="card"><div class="card-cab"><h3>Câmeras ao vivo</h3><div class="dir"><button class="btn btn-sm btn-pri" onclick="modalCamera()">+ Adicionar câmera</button></div></div>
      <div id="lista-cams">${htmlCams(st)}</div>
      <div class="card-corpo muted small">Dica: para contar bem, a câmera deve enxergar de cima o passa-pratos e o balcão do bar, com boa luz. Desenhe a <b>área de saída</b> só em volta desse ponto, assim o movimento do resto da cozinha é ignorado.</div>
    </div>
    <div class="card"><div class="card-cab"><h3>Analisar uma gravação do DVR</h3></div>
      <div class="card-corpo pilha" style="gap:10px">
        <div class="small">Exporte um trecho no DVR/NVR (em <b>MP4 ou AVI</b>), escolha a câmera correspondente e informe a data e hora em que a gravação começa. O sistema analisa o vídeo e soma na conferência daquele dia.</div>
        <div class="grid3">
          <label class="campo">Câmera<select class="inp" id="gv-cam">${cams.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join("") || `<option value="">Cadastre uma câmera antes</option>`}</select></label>
          <label class="campo">Início da gravação<input class="inp" id="gv-ini" type="datetime-local" value="${dataISO()}T18:00"></label>
          <label class="campo">Arquivo de vídeo<input class="inp" id="gv-arq" type="file" accept="video/*,.dav,.avi,.mkv,.asf"></label>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn btn-escuro" onclick="enviarGravacao(this)">Enviar e analisar</button><div id="gv-prog" style="flex:1;min-width:200px"></div></div>
        <div id="lista-grav">${htmlGravacoes(gs)}</div>
      </div>
    </div>`;
}

function cancelarGravacao(id) {
  api("DELETE", `/api/ia/gravacoes/${id}`).then(() => { toast("Cancelada."); VIEWS.auditoria(); }, (e) => toast(e.message, true));
}

function enviarGravacao(btn) {
  const arq = $("#gv-arq").files[0], cam = $("#gv-cam").value, ini = $("#gv-ini").value;
  if (!cam) return toast("Cadastre e escolha a câmera.", true);
  if (!arq) return toast("Escolha o arquivo de vídeo.", true);
  if (!ini) return toast("Informe o início da gravação.", true);
  btn.disabled = true;
  const xhr = new XMLHttpRequest();
  xhr.open("POST", `/api/ia/gravacoes?camera=${cam}&inicio=${encodeURIComponent(ini)}&nome=${encodeURIComponent(arq.name)}`);
  xhr.setRequestHeader("X-Token", S.token);
  xhr.setRequestHeader("Content-Type", arq.type || "application/octet-stream");
  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) $("#gv-prog").innerHTML = `<div class="small">Enviando… ${Math.round((e.loaded / e.total) * 100)}%</div><div class="barra-trilho"><div class="barra-cheia" style="width:${(e.loaded / e.total) * 100}%"></div></div>`;
  };
  xhr.onload = () => {
    btn.disabled = false;
    let d = {};
    try { d = JSON.parse(xhr.responseText); } catch (e) { /* */ }
    if (xhr.status === 200) { toast("Gravação recebida. A análise roda em segundo plano."); VIEWS.auditoria(); }
    else { $("#gv-prog").innerHTML = ""; toast(d.erro || "Falha ao enviar.", true); }
  };
  xhr.onerror = () => { btn.disabled = false; toast("Falha ao enviar a gravação.", true); };
  xhr.send(arq);
}

const MARCAS = {
  intelbras: { nome: "Intelbras / Dahua", porta: 554, modelo: (u, p, ip, pt, ch, sub) => `rtsp://${u}:${p}@${ip}:${pt}/cam/realmonitor?channel=${ch}&subtype=${sub}` },
  hikvision: { nome: "Hikvision / HiLook", porta: 554, modelo: (u, p, ip, pt, ch, sub) => `rtsp://${u}:${p}@${ip}:${pt}/Streaming/Channels/${ch}0${Number(sub) + 1}` },
  outro: { nome: "Outra marca (colar endereço)" },
};

function modalCamera(id) {
  const c = id ? window._ia.cameras.find((x) => x.id === id) : { nome: "", setor: "cozinha", url: "", zona: null, ativa: 1 };
  window._camEdit = { id, zona: c.zona };
  const marca = /Streaming\/Channels/.test(c.url) ? "hikvision" : /realmonitor/.test(c.url) ? "intelbras" : (id ? "outro" : "intelbras");
  const m = c.url.match(/:\/\/([^:@/]+)(?::[^@]*)?@([^:/]+)(?::(\d+))?/) || [];
  const ch = (c.url.match(/channel=(\d+)/) || c.url.match(/Channels\/(\d+)0\d/) || [])[1] || 1;
  abrirModal(id ? "Editar câmera" : "Adicionar câmera", `
    <div class="grid2">
      <label class="campo">Nome<input class="inp" id="cm-nome" maxlength="40" value="${esc(c.nome)}" placeholder="Ex.: Passa-pratos"></label>
      <label class="campo">O que ela vigia<select class="inp" id="cm-setor">
        ${[["cozinha", "Saída da cozinha"], ["bar", "Saída do bar"], ["ambos", "Cozinha e bar"]].map(([k, t]) => `<option value="${k}" ${c.setor === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    </div>
    <label class="campo">Marca do DVR/NVR<select class="inp" id="cm-marca" onchange="camMarca()">${Object.entries(MARCAS).map(([k, v]) => `<option value="${k}" ${k === marca ? "selected" : ""}>${v.nome}</option>`).join("")}</select></label>
    <div id="cm-guiado" class="pilha" style="gap:10px">
      <div class="grid3">
        <label class="campo">IP do DVR/NVR<input class="inp" id="cm-ip" value="${esc(m[2] || "")}" placeholder="192.168.0.100" oninput="camMontar()"></label>
        <label class="campo">Porta RTSP<input class="inp" id="cm-porta" type="number" value="${esc(m[3] || 554)}" oninput="camMontar()"></label>
        <label class="campo">Canal (nº da câmera)<input class="inp" id="cm-canal" type="number" min="1" value="${ch}" oninput="camMontar()"></label>
      </div>
      <div class="grid3">
        <label class="campo">Usuário<input class="inp" id="cm-user" value="${esc(m[1] || "admin")}" autocomplete="off" oninput="camMontar()"></label>
        <label class="campo">Senha<input class="inp" id="cm-senha" type="password" autocomplete="new-password" placeholder="${id ? "(manter a atual)" : ""}" oninput="camMontar()"></label>
        <label class="campo">Qualidade<select class="inp" id="cm-sub" onchange="camMontar()"><option value="0">Principal (melhor para reconhecer)</option><option value="1" ${/subtype=1|Channels\/\d+02/.test(c.url) ? "selected" : ""}>Extra (mais leve)</option></select></label>
      </div>
    </div>
    <label class="campo">Endereço RTSP<input class="inp" id="cm-url" value="${esc(c.url)}" placeholder="rtsp://usuario:senha@ip:554/..."></label>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <button class="btn btn-escuro" onclick="testarCamera(this)">Testar conexão e desenhar área</button>
      <span class="muted small" id="cm-msg">${c.zona ? "Área de saída já definida. Teste a conexão para ver ou redesenhar." : "Depois do teste, arraste o mouse (ou o dedo) sobre a imagem para marcar a área por onde os pratos saem."}</span>
    </div>
    <div id="cm-quadro"></div>
    ${id ? `<label class="check"><input type="checkbox" id="cm-ativa" ${c.ativa ? "checked" : ""}> Câmera ativa</label>` : ""}`,
    `${id ? `<button class="btn btn-perigo" style="margin-right:auto" onclick="excluirCamera(this, ${id})">Excluir</button>` : ""}
     <button class="btn" onclick="fecharModal()">Cancelar</button><button class="btn btn-pri" onclick="salvarCamera(this)">Salvar</button>`, true);
  camMarca(true);
}
function camMarca(inicial) {
  const k = $("#cm-marca").value;
  $("#cm-guiado").classList.toggle("hidden", k === "outro");
  $("#cm-url").readOnly = k !== "outro";
  if (!inicial) camMontar();
}
function camMontar() {
  const k = $("#cm-marca").value;
  if (k === "outro") return;
  const senhaDigitada = $("#cm-senha").value;
  const senha = senhaDigitada ? encodeURIComponent(senhaDigitada) : (window._camEdit.id ? "***" : "");
  const ip = $("#cm-ip").value.trim();
  if (!ip) { $("#cm-url").value = ""; return; }
  $("#cm-url").value = MARCAS[k].modelo(encodeURIComponent($("#cm-user").value.trim()), senha, ip, $("#cm-porta").value || 554, $("#cm-canal").value || 1, $("#cm-sub").value);
}
async function testarCamera(btn) {
  const url = $("#cm-url").value.trim();
  if (!url) return toast("Preencha os dados da câmera.", true);
  btn.disabled = true;
  $("#cm-msg").textContent = "Conectando à câmera (até 15 segundos)…";
  try {
    const r = await api("POST", "/api/ia/cameras/testar", { url, id: window._camEdit.id || null });
    $("#cm-msg").innerHTML = `<span class="pos">Conectou ✓</span> Arraste sobre a imagem para marcar a <b>área de saída</b> (retângulo verde).`;
    $("#cm-quadro").innerHTML = `<div class="zona-wrap" id="zona-wrap"><img src="${r.imagem}" alt="" draggable="false"><div class="zona-ret" id="zona-ret"></div></div>
      <div style="display:flex;gap:8px;margin-top:6px"><button class="btn btn-sm" onclick="window._camEdit.zona=null;desenharZona()">Limpar área (usar a imagem toda)</button></div>`;
    ativarDesenhoZona();
  } catch (e) {
    $("#cm-msg").innerHTML = `<span class="neg">${esc(e.message)}</span>`;
  } finally { btn.disabled = false; }
}
function desenharZona() {
  const r = $("#zona-ret"), z = window._camEdit.zona;
  if (!r) return;
  if (!z) { r.style.display = "none"; return; }
  r.style.display = "block";
  r.style.left = z[0] * 100 + "%"; r.style.top = z[1] * 100 + "%";
  r.style.width = (z[2] - z[0]) * 100 + "%"; r.style.height = (z[3] - z[1]) * 100 + "%";
}
function ativarDesenhoZona() {
  const w = $("#zona-wrap");
  let ini = null;
  const pos = (e) => {
    const b = w.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), Math.min(1, Math.max(0, (e.clientY - b.top) / b.height))];
  };
  w.addEventListener("pointerdown", (e) => { e.preventDefault(); w.setPointerCapture(e.pointerId); ini = pos(e); window._camEdit.zona = [ini[0], ini[1], ini[0], ini[1]]; desenharZona(); });
  w.addEventListener("pointermove", (e) => {
    if (!ini) return;
    const p = pos(e);
    window._camEdit.zona = [Math.min(ini[0], p[0]), Math.min(ini[1], p[1]), Math.max(ini[0], p[0]), Math.max(ini[1], p[1])];
    desenharZona();
  });
  const fim = () => {
    if (!ini) return;
    ini = null;
    const z = window._camEdit.zona;
    if (z && (z[2] - z[0] < 0.03 || z[3] - z[1] < 0.03)) { window._camEdit.zona = null; toast("Área muito pequena. Arraste um retângulo maior.", true); }
    desenharZona();
  };
  w.addEventListener("pointerup", fim);
  w.addEventListener("pointercancel", fim);
  desenharZona();
}
function salvarCamera(btn) {
  executar(btn, async () => {
    const dados = { nome: $("#cm-nome").value, setor: $("#cm-setor").value, url: $("#cm-url").value.trim(), zona: window._camEdit.zona };
    if (!dados.url) throw new Error("Preencha os dados da câmera.");
    if (!dados.zona && !confirm("Salvar sem área de saída? A câmera vai considerar movimento na imagem toda (menos preciso e mais caro).")) return;
    const id = window._camEdit.id;
    if (id) { dados.ativa = $("#cm-ativa").checked; await api("PUT", `/api/ia/cameras/${id}`, dados); }
    else await api("POST", "/api/ia/cameras", dados);
    fecharModal();
    toast("Câmera salva!");
    VIEWS.auditoria();
  });
}
function excluirCamera(btn, id) {
  if (!confirm("Excluir esta câmera?")) return;
  executar(btn, async () => { const r = await api("DELETE", `/api/ia/cameras/${id}`); fecharModal(); toast(r.msg); VIEWS.auditoria(); });
}

// --- configurações
async function audConfig(st) {
  const c = st.config;
  const mod = st.modelos.find((m) => m.id === c.ia_modelo) || st.modelos[0];
  const cot = Number(c.ia_cotacao || 5.5);
  // estimativa: ~3 imagens de ~780 tokens + ~1.000 de texto por movimento, ~150 de resposta
  const custoEv = (3400 / 1e6) * mod.entrada + (150 / 1e6) * mod.saida;
  const mesLimite = custoEv * Number(c.ia_limite_dia || 0) * 30;
  const m = st.monitor;
  return `
    <div class="duas-col">
      <div class="card"><div class="card-cab"><h3>Ligar e conectar a IA</h3></div><div class="card-corpo pilha" style="gap:12px">
        <label class="check"><input type="checkbox" id="ia-ativo" ${c.ia_ativo === "1" ? "checked" : ""}> <b>Auditoria por câmeras ligada</b></label>
        <label class="campo">Chave da API da Anthropic ${st.chave_configurada ? `<span class="tag ok">configurada (…${esc(st.chave_final)})</span>` : ""}
          <input class="inp" id="ia-chave" type="password" autocomplete="off" placeholder="${st.chave_configurada ? "Deixe em branco para manter" : "sk-ant-…"}"></label>
        <div class="muted small">Crie em <b>console.anthropic.com</b> › API Keys, e adicione créditos em Billing. A chave fica só neste computador.
          ${st.chave_configurada ? ` <a href="#" onclick="removerChaveIA();return false">Remover chave</a>` : ""}</div>
        <label class="campo">Modelo de IA<select class="inp" id="ia-modelo">${st.modelos.map((x) => `<option value="${x.id}" ${x.id === c.ia_modelo ? "selected" : ""}>${esc(x.rotulo)} — US$ ${x.entrada}/${x.saida} por milhão de tokens</option>`).join("")}</select></label>
        <div class="grid2">
          <label class="campo">Limite de análises por dia<input class="inp" id="ia-limite" type="number" min="0" value="${esc(c.ia_limite_dia)}"></label>
          <label class="campo">Cotação do dólar (R$)<input class="inp" id="ia-cotacao" inputmode="decimal" value="${esc(String(c.ia_cotacao).replace(".", ","))}"></label>
        </div>
        <div class="aviso small">Estimativa com ${esc(mod.rotulo.split(" (")[0])}: cerca de <b>${usd(custoEv * 100)}</b> a cada 100 movimentos analisados (≈ ${R(Math.round(custoEv * 100 * cot * 100))}).
          Com o limite atual, o gasto máximo fica em torno de <b>${R(Math.round(mesLimite * cot * 100))}/mês</b>. Hoje: ${usd(st.hoje.custo_usd)} · mês: ${usd(st.custo_mes_usd)}.</div>
      </div></div>

      <div class="card"><div class="card-cab"><h3>Ajustes da detecção</h3></div><div class="card-corpo pilha" style="gap:12px">
        <label class="campo">Sensibilidade ao movimento: <b id="ia-sens-v">${esc(c.ia_sensibilidade)}</b>
          <input type="range" id="ia-sens" min="0" max="100" value="${esc(c.ia_sensibilidade)}" oninput="$('#ia-sens-v').textContent=this.value"></label>
        <div class="grid2">
          <label class="campo">Intervalo mínimo entre análises (s)<input class="inp" id="ia-intervalo" type="number" min="3" max="600" value="${esc(c.ia_intervalo)}"></label>
          <label class="campo">Confiança mínima (0 a 1)<input class="inp" id="ia-conf" inputmode="decimal" value="${esc(String(c.ia_confianca_min).replace(".", ","))}"></label>
        </div>
        <div class="grid2">
          <label class="campo">Tolerância da conferência (%)<input class="inp" id="ia-tol" type="number" min="0" max="100" value="${esc(c.ia_tolerancia)}"></label>
          <label class="campo">Guardar fotos por (dias)<input class="inp" id="ia-ret" type="number" min="1" max="365" value="${esc(c.ia_retencao_dias)}"></label>
        </div>
        <label class="check"><input type="checkbox" id="ia-local" ${c.ia_usar_local === "1" ? "checked" : ""}> Usar IA local para descartar movimentos sem comida/bebida</label>
        <div class="muted small">IA local (detector de objetos): ${m.detector_local ? `<span class="pos">ativa ✓</span>` : `não instalada — opcional (veja o manual). ${esc(m.detector_erro || "")}`}<br>
          Componentes de visão: ${m.componentes ? `<span class="pos">instalados ✓</span>` : `<span class="neg">não instalados</span>`}</div>
      </div></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-pri" onclick="salvarConfigIA(this)">Salvar configurações</button><button class="btn" onclick="limparFotosIA(this)">Apagar fotos antigas agora</button></div>

    <div class="card"><div class="card-cab"><h3>Testar a IA com uma foto</h3></div><div class="card-corpo pilha" style="gap:10px">
      <div class="small">Tire uma foto de pratos prontos no passa-pratos (ou um print da câmera) e veja o que a IA reconhece do seu cardápio. Ajuda a conferir nomes e descrições dos produtos.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <select class="inp" id="tf-setor" style="width:auto"><option value="">Cozinha e bar</option><option value="cozinha">Cozinha</option><option value="bar">Bar</option></select>
        <input class="inp" id="tf-arq" type="file" accept="image/jpeg,image/png,image/webp" style="width:auto">
        <button class="btn btn-escuro" onclick="testarFotoIA(this)">Analisar foto</button>
      </div>
      <div id="tf-res"></div>
    </div></div>

    <div class="card"><div class="card-corpo muted small">
      <b>Privacidade (LGPD):</b> as imagens mostram funcionários. Informe a equipe por escrito que as câmeras são usadas para conferência de produção, mantenha avisos visíveis e guarde as fotos só pelo tempo necessário (configurado acima). As imagens enviadas à IA são usadas apenas para a análise.
    </div></div>`;
}
function removerChaveIA() {
  if (!confirm("Remover a chave da API? A análise dos pratos para até você cadastrar outra.")) return;
  api("PUT", "/api/ia/config", { remover_chave: true }).then(() => { toast("Chave removida."); VIEWS.auditoria(); }, (e) => toast(e.message, true));
}
function salvarConfigIA(btn) {
  executar(btn, async () => {
    const dados = {
      ia_ativo: $("#ia-ativo").checked, ia_modelo: $("#ia-modelo").value, ia_limite_dia: $("#ia-limite").value,
      ia_cotacao: $("#ia-cotacao").value, ia_sensibilidade: $("#ia-sens").value, ia_intervalo: $("#ia-intervalo").value,
      ia_confianca_min: $("#ia-conf").value, ia_tolerancia: $("#ia-tol").value, ia_retencao_dias: $("#ia-ret").value,
      ia_usar_local: $("#ia-local").checked,
    };
    const chave = $("#ia-chave").value.trim();
    if (chave) dados.ia_chave_api = chave;
    await api("PUT", "/api/ia/config", dados);
    toast("Configurações salvas!");
    setTimeout(() => VIEWS.auditoria(), 600);
  });
}
function limparFotosIA(btn) {
  executar(btn, async () => { const r = await api("POST", "/api/ia/limpar"); toast(`${r.apagadas} foto(s) antiga(s) apagada(s).`); });
}
function testarFotoIA(btn) {
  const arq = $("#tf-arq").files[0];
  if (!arq) return toast("Escolha uma foto.", true);
  btn.disabled = true;
  $("#tf-res").innerHTML = `<div class="muted small">Enviando e analisando…</div>`;
  const xhr = new XMLHttpRequest();
  xhr.open("POST", `/api/ia/testar?setor=${$("#tf-setor").value}`);
  xhr.setRequestHeader("X-Token", S.token);
  xhr.setRequestHeader("Content-Type", arq.type || "image/jpeg");
  xhr.onload = async () => {
    let d = {};
    try { d = JSON.parse(xhr.responseText); } catch (e) { /* */ }
    if (xhr.status !== 200) { btn.disabled = false; $("#tf-res").innerHTML = `<div class="erro">${esc(d.erro || "Falha no envio.")}</div>`; return; }
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      let e;
      try { e = await api("GET", `/api/ia/eventos/${d.evento_id}`); } catch (x) { continue; }
      if (e.status === "pendente") continue;
      btn.disabled = false;
      $("#tf-res").innerHTML = `<div class="fotos-ev"><figure><img src="${fotoIA(e.fotos[0])}" alt=""></figure></div>
        ${e.erro ? `<div class="erro">${esc(e.erro)}</div>` : ""}
        <div class="pilha" style="gap:4px;margin-top:8px">${e.itens.map((it) => `<div><b>${N(it.quantidade)}× ${esc(it.nome)}</b> <span class="muted small">confiança ${Math.round(it.confianca * 100)}%</span></div>`).join("") || (e.erro ? "" : `<div class="muted">A IA não reconheceu itens do cardápio nesta foto.</div>`)}
        ${e.observacao ? `<div class="muted small">IA: "${esc(e.observacao)}"</div>` : ""}${e.custo_usd ? `<div class="muted small">Custo desta análise: ${usd(e.custo_usd)}</div>` : ""}</div>`;
      return;
    }
    btn.disabled = false;
    $("#tf-res").innerHTML = `<div class="aviso">A análise está demorando. Veja o resultado depois em Revisar.</div>`;
  };
  xhr.onerror = () => { btn.disabled = false; toast("Falha no envio.", true); };
  xhr.send(arq);
}

// ------------------------------------------------------------------ início --
(async function iniciar() {
  try { S.config = await api("GET", "/api/config"); } catch (e) { /* offline */ }
  if (S.token) {
    try {
      S.usuario = await api("GET", "/api/eu");
      S.tela = store("rt_tela");
    } catch (e) { /* sessão inválida ou sem conexão: mostra o login */ }
  }
  render();
})();
