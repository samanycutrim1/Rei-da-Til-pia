/* Rei da Tilápia · Cardápio digital e pedidos online (cliente) */
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const R = (c) => fmt.format((c || 0) / 100);
const semAcento = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function guardar(k, v) {
  try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); }
  catch (e) { return null; }
}
function avisar(msg, ruim = false) {
  const t = $("#aviso-toast");
  t.textContent = msg;
  t.className = "vis" + (ruim ? " ruim" : "");
  clearTimeout(avisar._t);
  avisar._t = setTimeout(() => (t.className = ""), ruim ? 4000 : 2200);
}
function parseReais(s) {
  s = String(s || "").replace(/[R$\s]/g, "");
  if (!s) return 0;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return isFinite(n) ? Math.round(n * 100) : NaN;
}
function linkWhats(numero, texto) {
  let d = String(numero || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.length <= 11) d = "55" + d;
  return `https://wa.me/${d}${texto ? "?text=" + encodeURIComponent(texto) : ""}`;
}

async function api(metodo, caminho, corpo) {
  const opt = { method: metodo, headers: {} };
  if (corpo !== undefined) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(corpo); }
  let r;
  try { r = await fetch(caminho, opt); }
  catch (e) { throw new Error("Sem conexão. Verifique sua internet e tente de novo."); }
  let d = {};
  try { d = await r.json(); } catch (e) { /* */ }
  if (!r.ok) { const err = new Error(d.erro || "Não foi possível concluir. Tente novamente."); err.status = r.status; throw err; }
  return d;
}

// ------------------------------------------------------------- estado ----
const params = new URLSearchParams(location.search);
const E = {
  dados: null,
  mesaUrl: (params.get("mesa") || "").replace(/[^0-9A-Za-z-]/g, "").slice(0, 10),
  sacola: guardar("rt_sacola") || [],
  busca: "",
  cliente: guardar("rt_cliente") || {},
  checkout: { tipo: null, pagamento: null },
  timerAcomp: null,
};
const salvarSacola = () => guardar("rt_sacola", E.sacola);
const itemPorId = (id) => E.dados && E.dados.itens.find((i) => i.id === id);
const loja = () => (E.dados ? E.dados.loja : {});
const aberta = () => loja().loja_aberta === "1";

function totalSacola() {
  let total = 0, qtd = 0;
  for (const s of E.sacola) {
    const it = itemPorId(s.id);
    if (it) { total += it.preco * s.qtd; qtd += s.qtd; }
  }
  return { total, qtd };
}
const qtdNaSacola = (id) => E.sacola.filter((s) => s.id === id).reduce((a, s) => a + s.qtd, 0);

// ------------------------------------------------------------- mídia -----
const ICONE_PLAY = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
function capa(item, classe = "") {
  const m = item.midias && item.midias[0];
  let dentro;
  if (!m) dentro = `<span class="sem"><img src="/logo.jpg" alt=""></span>`;
  else if (m.tipo === "foto") dentro = `<img src="${esc(m.url)}" alt="${esc(item.nome)}" loading="lazy" decoding="async">`;
  else dentro = `<video src="${esc(m.url)}#t=0.1" muted playsinline preload="metadata" aria-label="${esc(item.nome)}"></video>`;
  const temVideo = (item.midias || []).some((x) => x.tipo === "video");
  return `<span class="midia-capa ${classe}">${dentro}${temVideo ? `<span class="play">${ICONE_PLAY}Vídeo</span>` : ""}</span>`;
}

// ------------------------------------------------------------- folhas ----
let folhaHistorico = false;
function abrirFolha(html, opcoes = {}) {
  const raiz = $("#folha-raiz");
  const jaAberta = !!raiz.firstElementChild;
  raiz.innerHTML = `<div class="fundo" onclick="if(event.target===this)fecharFolha()"><div class="folha" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.classList.add("travado");
  if (!jaAberta && !folhaHistorico) { history.pushState({ folha: 1 }, ""); folhaHistorico = true; }
  if (opcoes.aoAbrir) opcoes.aoAbrir();
}
function fecharFolha(doHistorico) {
  $$("#folha-raiz video").forEach((v) => v.pause());
  $("#folha-raiz").innerHTML = "";
  document.body.classList.remove("travado");
  if (folhaHistorico && !doHistorico) { folhaHistorico = false; history.back(); }
  folhaHistorico = false;
  desenharBarra();
}
window.addEventListener("popstate", () => { if ($("#folha-raiz").firstElementChild) fecharFolha(true); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $("#folha-raiz").firstElementChild) fecharFolha(); });
const cab = (titulo, voltar) => `<div class="folha-cab">${voltar ? `<button class="voltar" onclick="${voltar}" aria-label="Voltar">‹</button>` : ""}<h3>${titulo}</h3><button class="fechar" onclick="fecharFolha()" aria-label="Fechar">×</button></div>`;

// ------------------------------------------------------------- cardápio --
async function carregar() {
  E.dados = await api("GET", "/api/publico/cardapio");
  // limpa itens que saíram do cardápio
  E.sacola = E.sacola.filter((s) => itemPorId(s.id));
  salvarSacola();
}

function renderCardapio() {
  clearInterval(E.timerAcomp);
  const d = E.dados, L = d.loja;
  document.title = `${L.nome.split(" - ")[0]} · Cardápio`;
  const ultimo = (guardar("rt_pedidos") || []).find((p) => Date.now() - p.t < 12 * 3600e3);
  const destaques = d.itens.filter((i) => i.destaque);
  const info = [
    `<span class="pilula ${aberta() ? "" : "fechado"}"><span class="bola"></span>${aberta() ? "Aberto para pedidos" : "Pedidos fechados"}</span>`,
    E.mesaUrl ? `<span class="pilula mesa">Mesa ${esc(E.mesaUrl)}</span>` : "",
    L.tempo_preparo ? `<span class="pilula">⏱ ${esc(L.tempo_preparo)}</span>` : "",
    L.aceita_delivery === "1" && !E.mesaUrl ? `<span class="pilula">🛵 Entrega ${Number(L.taxa_entrega) ? R(Number(L.taxa_entrega)) : "grátis"}</span>` : "",
  ].join("");
  $("#app").innerHTML = `
  <div class="pagina">
    <header class="hero">
      <img class="logo" src="/logo.jpg" alt="${esc(L.nome)}">
      <h1>${esc(L.nome)}</h1>
      <div class="info">${info}</div>
      ${L.horario ? `<div class="endereco">🕒 ${esc(L.horario)}</div>` : ""}
      ${L.endereco ? `<div class="endereco">📍 ${esc(L.endereco)}</div>` : ""}
    </header>
    ${!aberta() ? `<div class="aviso-fechado">No momento não estamos recebendo pedidos pelo cardápio. ${E.mesaUrl ? "Chame o garçom para fazer seu pedido." : "Você pode ver os pratos normalmente."}</div>` : ""}
    ${L.aviso ? `<div class="aviso-loja">${esc(L.aviso)}</div>` : ""}
    ${ultimo ? `<button class="acompanhar" onclick="irPedido('${esc(ultimo.codigo)}')"><div><b>Acompanhar meu pedido nº ${esc(ultimo.numero)}</b><span>Toque para ver a situação</span></div><span class="seta">›</span></button>` : ""}
    <div class="barra-cat">
      <div class="busca-wrap">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" placeholder="Buscar no cardápio" value="${esc(E.busca)}" oninput="E.busca=this.value;desenharLista()" aria-label="Buscar no cardápio">
      </div>
      <nav class="cats" id="cats"></nav>
    </div>
    <main id="lista"></main>
    <footer class="rodape-cardapio">
      ${L.whatsapp ? `<a href="${esc(linkWhats(L.whatsapp, "Olá! Vim pelo cardápio digital."))}" target="_blank" rel="noopener">Fale com a gente no WhatsApp</a><br><br>` : ""}
      Preços e disponibilidade podem mudar sem aviso.
    </footer>
  </div>
  <button class="barra-sacola oculto" id="barra-sacola" onclick="abrirSacola()"></button>`;
  E._destaques = destaques;
  desenharLista();
  desenharBarra();
}

function desenharLista() {
  const d = E.dados;
  const termo = semAcento(E.busca.trim());
  const filtrados = d.itens.filter((i) => !termo || semAcento(i.nome + " " + i.descricao).includes(termo));
  const cats = d.categorias.filter((c) => filtrados.some((i) => i.categoria === c));
  const mostrarDest = !termo && E._destaques.length;
  $("#cats").innerHTML = (mostrarDest ? [`<button onclick="rolarPara('sec-destaques', this)">⭐ Destaques</button>`] : [])
    .concat(cats.map((c, i) => `<button onclick="rolarPara('sec-${i}', this)">${esc(c)}</button>`)).join("");
  let html = "";
  if (mostrarDest) {
    html += `<section class="secao" id="sec-destaques"><h2>Destaques da casa</h2><div class="destaques">
      ${E._destaques.map((i) => `<button class="dest ${i.disponivel ? "" : "esgotado"}" onclick="abrirItem(${i.id})">
        ${capa(i)}<div class="txt"><div class="n">${esc(i.nome)}</div><div class="p">${i.disponivel ? R(i.preco) : "Esgotado"}</div></div></button>`).join("")}
    </div></section>`;
  }
  html += cats.map((c, idx) => `
    <section class="secao" id="sec-${idx}"><h2>${esc(c)}</h2><div class="lista">
      ${filtrados.filter((i) => i.categoria === c).map((i) => {
        const q = qtdNaSacola(i.id);
        return `<button class="item ${i.disponivel ? "" : "esgotado"}" onclick="abrirItem(${i.id})">
          ${q ? `<span class="qtd-sacola">${q}</span>` : ""}
          <span class="txt">
            <span class="n">${esc(i.nome)}</span>
            ${i.descricao ? `<span class="d">${esc(i.descricao)}</span>` : ""}
            ${i.disponivel ? "" : `<span class="selo esg">Esgotado</span>`}
            <span class="p">${R(i.preco)}</span>
          </span>
          ${capa(i)}
        </button>`;
      }).join("")}
    </div></section>`).join("");
  if (!cats.length) html = `<div class="vazio">${termo ? "Nenhum item encontrado para essa busca." : "O cardápio ainda está sendo preparado. Volte em breve!"}</div>`;
  $("#lista").innerHTML = html;
  observarSecoes();
}

function rolarPara(id, btn) {
  const el = document.getElementById(id);
  if (!el) return;
  window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - $(".barra-cat").offsetHeight + 2, behavior: "smooth" });
  marcarCat(btn);
}
function marcarCat(btn) {
  $$("#cats button").forEach((b) => b.classList.toggle("ativo", b === btn));
  if (btn) btn.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
}
let observador;
function observarSecoes() {
  if (observador) observador.disconnect();
  if (!("IntersectionObserver" in window)) return;
  const botoes = $$("#cats button");
  const secoes = $$(".secao");
  observador = new IntersectionObserver((ents) => {
    for (const e of ents) {
      if (e.isIntersecting) {
        const i = secoes.indexOf(e.target);
        if (botoes[i] && !botoes[i].classList.contains("ativo")) {
          botoes.forEach((b) => b.classList.remove("ativo"));
          botoes[i].classList.add("ativo");
          const cats = $("#cats");
          cats.scrollTo({ left: botoes[i].offsetLeft - 16, behavior: "smooth" });
        }
      }
    }
  }, { rootMargin: "-120px 0px -65% 0px" });
  secoes.forEach((s) => observador.observe(s));
}

function desenharBarra() {
  const b = $("#barra-sacola");
  if (!b) return;
  const { total, qtd } = totalSacola();
  const abertaFolha = !!$("#folha-raiz").firstElementChild;
  b.classList.toggle("oculto", !qtd || abertaFolha);
  b.innerHTML = `<span class="qt">${qtd}</span> Ver sacola <span class="v tnum">${R(total)}</span>`;
}

// ------------------------------------------------------------- item ------
function abrirItem(id) {
  const it = itemPorId(id);
  if (!it) return;
  const m = it.midias || [];
  const slides = m.map((x) => x.tipo === "foto"
    ? `<div class="slide"><img src="${esc(x.url)}" alt="${esc(it.nome)}"></div>`
    : `<div class="slide"><video src="${esc(x.url)}" controls playsinline preload="metadata"></video></div>`).join("");
  const galeria = m.length ? `
    <div class="galeria ${m.length > 1 ? "multi" : ""}">
      <div class="trilho" id="trilho">${slides}</div>
      ${m.length > 1 ? `<button class="nav-g esq" onclick="moverGaleria(-1)" aria-label="Anterior">‹</button><button class="nav-g dir" onclick="moverGaleria(1)" aria-label="Próxima">›</button>
      <div class="pontos">${m.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("")}</div>` : ""}
      <button class="fechar-g" onclick="fecharFolha()" aria-label="Fechar">×</button>
    </div>` : cab(esc(it.categoria));
  E._qtdItem = 1;
  const podePedir = aberta() && it.disponivel;
  abrirFolha(`
    <div class="folha-corpo">
      ${galeria}
      <div class="det">
        <h2>${esc(it.nome)}</h2>
        ${it.descricao ? `<p class="d">${esc(it.descricao)}</p>` : ""}
        <div class="p tnum">${R(it.preco)}</div>
        ${!it.disponivel ? `<div class="erro-msg">Este item está esgotado no momento.</div>` : ""}
      </div>
      ${podePedir ? `<div class="bloco">
        <label class="campo">Alguma observação? <span class="sub">Ex.: sem cebola, bem passado</span>
          <textarea class="inp" id="obs-item" maxlength="120" rows="2"></textarea></label>
      </div>` : ""}
    </div>
    <div class="folha-rod">
      ${podePedir ? `<div class="linha-add">
        <div class="passo"><button id="menos" onclick="passoItem(-1, ${it.id})" aria-label="Diminuir">−</button><span id="qtd-item">1</span><button id="mais" onclick="passoItem(1, ${it.id})" aria-label="Aumentar">+</button></div>
        <button class="btn btn-pri" id="btn-add" onclick="adicionar(${it.id})">Adicionar <span class="dir tnum">${R(it.preco)}</span></button>
      </div>` : `<button class="btn btn-sec btn-bloco" onclick="fecharFolha()">${aberta() ? "Voltar ao cardápio" : "Pedidos fechados no momento"}</button>`}
    </div>`, {
    aoAbrir() {
      if (podePedir) passoItem(0, it.id);
      const tr = $("#trilho");
      if (tr && m.length > 1) {
        tr.addEventListener("scroll", () => {
          const i = Math.round(tr.scrollLeft / tr.clientWidth);
          $$(".galeria .pontos i").forEach((p, k) => p.classList.toggle("on", k === i));
          $$("#trilho video").forEach((v, k) => { if (!v.paused) { const slideIdx = $$("#trilho .slide").indexOf(v.parentElement); if (slideIdx !== i) v.pause(); } });
        }, { passive: true });
      }
    },
  });
}
function moverGaleria(d) {
  const tr = $("#trilho");
  if (tr) tr.scrollBy({ left: d * tr.clientWidth, behavior: "smooth" });
}
function passoItem(delta, id) {
  const it = itemPorId(id);
  const limite = Math.max(0, it.max - qtdNaSacola(id));
  E._qtdItem = Math.max(1, Math.min(limite || 1, E._qtdItem + delta));
  if (delta > 0 && E._qtdItem >= limite && limite < 50) avisar(`Temos só ${it.max} disponível(is) agora.`);
  $("#qtd-item").textContent = E._qtdItem;
  $("#menos").disabled = E._qtdItem <= 1;
  $("#mais").disabled = E._qtdItem >= limite;
  $("#btn-add").disabled = limite <= 0;
  $("#btn-add").innerHTML = limite <= 0 ? "Limite na sacola" : `Adicionar <span class="dir tnum">${R(it.preco * E._qtdItem)}</span>`;
}
function adicionar(id) {
  const obs = ($("#obs-item")?.value || "").trim().slice(0, 120);
  const existente = E.sacola.find((s) => s.id === id && s.obs === obs);
  if (existente) existente.qtd += E._qtdItem; else E.sacola.push({ id, qtd: E._qtdItem, obs });
  salvarSacola();
  fecharFolha();
  desenharLista();
  avisar("Adicionado à sacola ✓");
}

// ------------------------------------------------------------- sacola ----
function abrirSacola() {
  const { total, qtd } = totalSacola();
  if (!qtd) { fecharFolha(); return; }
  const linhas = E.sacola.map((s, idx) => {
    const it = itemPorId(s.id);
    return `<div class="it-sacola">
      ${capa(it)}
      <div><div class="n">${esc(it.nome)}</div>${s.obs ? `<div class="o">Obs.: ${esc(s.obs)}</div>` : ""}<div class="v tnum">${R(it.preco * s.qtd)}</div></div>
      <div class="passo"><button onclick="mudarSacola(${idx},-1)" aria-label="Diminuir">${s.qtd === 1 ? "🗑" : "−"}</button><span>${s.qtd}</span><button onclick="mudarSacola(${idx},1)" aria-label="Aumentar">+</button></div>
    </div>`;
  }).join("");
  const minimo = Number(loja().pedido_minimo || 0);
  abrirFolha(`
    ${cab("Sua sacola")}
    <div class="folha-corpo">
      ${linhas}
      <div class="bloco">
        <button class="btn btn-sec btn-bloco" onclick="fecharFolha()">+ Adicionar mais itens</button>
        <div class="resumo"><div><span>Subtotal</span><b class="tnum">${R(total)}</b></div></div>
        ${minimo && total < minimo && !E.mesaUrl ? `<div class="muted">Pedido mínimo para entrega/retirada: ${R(minimo)}</div>` : ""}
      </div>
    </div>
    <div class="folha-rod">
      <button class="btn btn-pri btn-bloco" onclick="abrirCheckout()" ${aberta() ? "" : "disabled"}>${aberta() ? `Continuar <span class="dir tnum">${R(total)}</span>` : "Pedidos fechados no momento"}</button>
    </div>`);
}
function mudarSacola(idx, d) {
  const s = E.sacola[idx];
  if (!s) return;
  const it = itemPorId(s.id);
  if (d > 0 && qtdNaSacola(s.id) >= it.max) { avisar(`Temos só ${it.max} disponível(is) agora.`, true); return; }
  s.qtd += d;
  if (s.qtd <= 0) E.sacola.splice(idx, 1);
  salvarSacola();
  desenharLista();
  if (!E.sacola.length) { fecharFolha(); return; }
  const sc = $(".folha-corpo")?.scrollTop || 0;
  abrirSacola();
  $(".folha-corpo").scrollTop = sc;
}

// ------------------------------------------------------------- checkout --
function tiposDisponiveis() {
  const L = loja();
  const t = [];
  if (L.aceita_mesa === "1") t.push({ k: "mesa", ic: "🍽️", n: "Na mesa", s: "Estou no restaurante" });
  if (L.aceita_retirada === "1" && !E.mesaUrl) t.push({ k: "retirada", ic: "🛍️", n: "Retirar", s: "Busco no local" });
  if (L.aceita_delivery === "1" && !E.mesaUrl) t.push({ k: "delivery", ic: "🛵", n: "Entrega", s: Number(L.taxa_entrega) ? `Taxa ${R(Number(L.taxa_entrega))}` : "Grátis" });
  return t;
}

function abrirCheckout() {
  const tipos = tiposDisponiveis();
  if (!tipos.length) { avisar("No momento não estamos aceitando pedidos por aqui.", true); return; }
  const ck = E.checkout;
  if (!tipos.find((t) => t.k === ck.tipo)) ck.tipo = E.mesaUrl ? "mesa" : (tipos.length === 1 ? tipos[0].k : null);
  if (E.mesaUrl && !tipos.find((t) => t.k === "mesa")) ck.tipo = null;
  const c = E.cliente;
  const L = loja();
  const { total } = totalSacola();
  const taxa = ck.tipo === "delivery" ? Number(L.taxa_entrega || 0) : 0;
  const qtdMesas = Math.max(1, Number(L.qtd_mesas || 10));
  const pags = E.dados.pagamentos;
  const icPag = { "PIX": "⚡", "Dinheiro": "💵", "Cartão de Débito": "💳", "Cartão de Crédito": "💳" };
  const quando = ck.tipo === "delivery" ? "na entrega" : ck.tipo === "retirada" ? "na retirada" : "no caixa ou com o garçom";
  abrirFolha(`
    ${cab("Finalizar pedido", "abrirSacola()")}
    <div class="folha-corpo" id="ck-corpo">
      <div class="bloco">
        <h4>Como você quer receber?</h4>
        <div class="opcoes">${tipos.map((t) => `<button class="opcao ${ck.tipo === t.k ? "ativo" : ""}" onclick="E.checkout.tipo='${t.k}';manterCampos();abrirCheckout()"><span class="ic">${t.ic}</span>${t.n}<small>${t.s}</small></button>`).join("")}</div>
        ${E.mesaUrl && !tipos.find((t) => t.k === "mesa") ? `<div class="erro-msg">Pedidos pela mesa estão desativados agora. Chame o garçom.</div>` : ""}
      </div>
      ${ck.tipo ? `
      <div class="bloco">
        <h4>Seus dados</h4>
        <label class="campo">Nome<input class="inp" id="ck-nome" autocomplete="name" maxlength="60" value="${esc(c.nome || "")}" placeholder="Como podemos te chamar?"></label>
        ${ck.tipo === "mesa" ? (E.mesaUrl
          ? `<div class="muted">Pedido para a <b>Mesa ${esc(E.mesaUrl)}</b></div>`
          : `<label class="campo">Número da mesa<select class="inp" id="ck-mesa"><option value="">Selecione…</option>${Array.from({ length: qtdMesas }, (_, i) => `<option ${String(c.mesa) === String(i + 1) ? "selected" : ""}>${i + 1}</option>`).join("")}</select></label>`)
          : `<label class="campo">WhatsApp / telefone<input class="inp" id="ck-tel" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="${esc(c.telefone || "")}" placeholder="(00) 00000-0000"></label>`}
        ${ck.tipo === "delivery" ? `
          <label class="campo">Endereço de entrega<textarea class="inp" id="ck-end" rows="2" maxlength="200" autocomplete="street-address" placeholder="Rua, número, bairro e complemento">${esc(c.endereco || "")}</textarea></label>
          <label class="campo">Ponto de referência <span class="sub">(opcional)</span><input class="inp" id="ck-ref" maxlength="120" value="${esc(c.referencia || "")}"></label>` : ""}
        ${ck.tipo === "retirada" && L.endereco ? `<div class="muted">📍 Retirar em: ${esc(L.endereco)}</div>` : ""}
      </div>
      <div class="bloco">
        <h4>Pagamento <span class="sub">— você paga ${quando}</span></h4>
        <div class="opcoes pag">${pags.map((p) => `<button class="opcao ${ck.pagamento === p ? "ativo" : ""}" onclick="E.checkout.pagamento='${p}';manterCampos();abrirCheckout()"><span class="ic">${icPag[p] || "💰"}</span>${p}</button>`).join("")}</div>
        ${ck.pagamento === "Dinheiro" ? `<label class="campo">Precisa de troco para quanto? <span class="sub">(deixe vazio se não precisar)</span><input class="inp" id="ck-troco" inputmode="decimal" placeholder="Ex.: 100,00" value="${esc(ck.troco || "")}"></label>` : ""}
        ${ck.pagamento === "PIX" && L.pix ? `<div class="muted">A chave PIX aparece na próxima tela, depois de enviar o pedido.</div>` : ""}
      </div>
      <div class="bloco">
        <label class="campo">Observação geral <span class="sub">(opcional)</span><textarea class="inp" id="ck-obs" rows="2" maxlength="200" placeholder="Ex.: sem talheres, troco em notas pequenas">${esc(ck.obs || "")}</textarea></label>
      </div>
      <div class="bloco">
        <div class="resumo">
          <div><span>Subtotal</span><span class="tnum">${R(total)}</span></div>
          ${ck.tipo === "delivery" ? `<div><span>Taxa de entrega</span><span class="tnum">${taxa ? R(taxa) : "Grátis"}</span></div>` : ""}
          <div class="tot"><span>Total</span><span class="tnum">${R(total + taxa)}</span></div>
        </div>
        ${L.tempo_preparo ? `<div class="muted">Tempo estimado: ${esc(L.tempo_preparo)}</div>` : ""}
      </div>
      <div id="ck-erro" style="padding:0 16px 12px"></div>` : `<div class="vazio">Escolha uma opção acima para continuar.</div>`}
    </div>
    <div class="folha-rod">
      <button class="btn btn-pri btn-bloco" id="btn-enviar" onclick="enviarPedido()" ${ck.tipo ? "" : "disabled"}>Enviar pedido <span class="dir tnum">${R(total + taxa)}</span></button>
    </div>`);
  if (E._rolagemCk) { $("#ck-corpo").scrollTop = E._rolagemCk; E._rolagemCk = 0; }
}

function manterCampos() {
  const v = (id) => $(id) ? $(id).value : undefined;
  const c = E.cliente;
  if (v("#ck-nome") !== undefined) c.nome = v("#ck-nome");
  if (v("#ck-tel") !== undefined) c.telefone = v("#ck-tel");
  if (v("#ck-mesa") !== undefined) c.mesa = v("#ck-mesa");
  if (v("#ck-end") !== undefined) c.endereco = v("#ck-end");
  if (v("#ck-ref") !== undefined) c.referencia = v("#ck-ref");
  if (v("#ck-troco") !== undefined) E.checkout.troco = v("#ck-troco");
  if (v("#ck-obs") !== undefined) E.checkout.obs = v("#ck-obs");
  E._rolagemCk = $("#ck-corpo") ? $("#ck-corpo").scrollTop : 0;
}

function erroCheckout(msg, campo) {
  $("#ck-erro").innerHTML = `<div class="erro-msg">${esc(msg)}</div>`;
  $$(".erro-campo").forEach((x) => x.classList.remove("erro-campo"));
  const el = campo && $(campo);
  if (el) { el.classList.add("erro-campo"); el.focus({ preventScroll: true }); el.scrollIntoView({ block: "center", behavior: "smooth" }); }
  else $("#ck-erro").scrollIntoView({ block: "center", behavior: "smooth" });
}

async function enviarPedido() {
  manterCampos();
  const ck = E.checkout, c = E.cliente;
  const { total } = totalSacola();
  const nome = (c.nome || "").trim();
  if (!nome) return erroCheckout("Informe seu nome.", "#ck-nome");
  const corpo = { tipo: ck.tipo, nome, pagamento: ck.pagamento, observacao: (ck.obs || "").trim(),
    itens: E.sacola.map((s) => ({ produto_id: s.id, quantidade: s.qtd, observacao: s.obs })) };
  if (ck.tipo === "mesa") {
    corpo.mesa = E.mesaUrl || c.mesa;
    if (!corpo.mesa) return erroCheckout("Selecione o número da sua mesa.", "#ck-mesa");
  } else {
    const dig = String(c.telefone || "").replace(/\D/g, "");
    if (dig.length < 10) return erroCheckout("Informe seu WhatsApp com DDD.", "#ck-tel");
    corpo.telefone = c.telefone.trim();
  }
  if (ck.tipo === "delivery") {
    corpo.endereco = (c.endereco || "").trim();
    corpo.referencia = (c.referencia || "").trim();
    if (corpo.endereco.length < 8) return erroCheckout("Informe o endereço completo: rua, número e bairro.", "#ck-end");
  }
  if (!ck.pagamento) return erroCheckout("Escolha a forma de pagamento.");
  if (ck.pagamento === "Dinheiro" && ck.troco) {
    const t = parseReais(ck.troco);
    const taxa = ck.tipo === "delivery" ? Number(loja().taxa_entrega || 0) : 0;
    if (isNaN(t) || (t && t < total + taxa)) return erroCheckout("O valor para troco deve ser maior que o total.", "#ck-troco");
    corpo.troco_para = t;
  }
  const btn = $("#btn-enviar");
  btn.disabled = true;
  btn.textContent = "Enviando…";
  try {
    const r = await api("POST", "/api/publico/pedidos", corpo);
    guardar("rt_cliente", { nome: c.nome, telefone: c.telefone, endereco: c.endereco, referencia: c.referencia, mesa: c.mesa });
    const lista = (guardar("rt_pedidos") || []).filter((p) => Date.now() - p.t < 7 * 86400e3);
    lista.unshift({ codigo: r.codigo, numero: r.numero, t: Date.now() });
    guardar("rt_pedidos", lista.slice(0, 10));
    E.sacola = [];
    salvarSacola();
    E.checkout.obs = "";
    E.checkout.troco = "";
    fecharFolha(true);
    irPedido(r.codigo, true);
  } catch (e) {
    btn.disabled = false;
    btn.innerHTML = `Enviar pedido`;
    erroCheckout(e.message);
    if (e.status === 409) { try { await carregar(); desenharLista(); } catch (x) { /* */ } }
  }
}

// ------------------------------------------------------------- acompanhar
function irPedido(codigo, substituir) {
  const url = new URL(location.href);
  url.searchParams.set("pedido", codigo);
  history[substituir ? "replaceState" : "pushState"]({ pedido: codigo }, "", url);
  renderAcompanhar(codigo);
}
function voltarCardapio() {
  const url = new URL(location.href);
  url.searchParams.delete("pedido");
  history.pushState({}, "", url);
  iniciarCardapio();
}
window.addEventListener("popstate", () => {
  if ($("#folha-raiz").firstElementChild) return;
  const cod = new URLSearchParams(location.search).get("pedido");
  if (cod) renderAcompanhar(cod); else if (E.dados && !$("#lista")) iniciarCardapio();
});

const ETAPAS = {
  mesa: [["novo", "Pedido enviado"], ["aceito", "Confirmado pelo restaurante"], ["preparo", "Em preparo"], ["pronto", "Pronto, indo para a mesa"], ["entregue", "Servido"]],
  retirada: [["novo", "Pedido enviado"], ["aceito", "Confirmado pelo restaurante"], ["preparo", "Em preparo"], ["pronto", "Pronto para retirada"], ["entregue", "Retirado"]],
  delivery: [["novo", "Pedido enviado"], ["aceito", "Confirmado pelo restaurante"], ["preparo", "Em preparo"], ["saiu", "Saiu para entrega"], ["entregue", "Entregue"]],
};
const ORDEM = ["novo", "aceito", "preparo", "pronto", "saiu", "entregue"];

async function renderAcompanhar(codigo) {
  clearInterval(E.timerAcomp);
  let ultimoStatus = null;
  const desenhar = async () => {
    let p;
    try { p = await api("GET", `/api/publico/pedidos/${encodeURIComponent(codigo)}`); }
    catch (e) {
      if (e.status === 404) {
        clearInterval(E.timerAcomp);
        $("#app").innerHTML = `<div class="pagina"><div class="acomp-topo"><img src="/logo.jpg" alt=""><h1>Pedido não encontrado</h1></div>
          <div class="card-a"><button class="btn btn-pri btn-bloco" onclick="voltarCardapio()">Ver o cardápio</button></div></div>`;
      } else if (!$(".acomp-topo")) {
        $("#app").innerHTML = `<div class="pagina"><div class="acomp-topo"><img src="/logo.jpg" alt=""><h1>Sem conexão</h1><div class="quando">Tentando novamente…</div></div></div>`;
      }
      return;
    }
    if (ultimoStatus && ultimoStatus !== p.status && navigator.vibrate) navigator.vibrate(200);
    ultimoStatus = p.status;
    const etapas = ETAPAS[p.tipo] || ETAPAS.retirada;
    let idxAtual = etapas.findIndex(([s]) => s === p.status);
    if (idxAtual < 0) { // ex.: 'pronto' no delivery
      const o = ORDEM.indexOf(p.status);
      idxAtual = etapas.filter(([s]) => ORDEM.indexOf(s) <= o).length - 1;
    }
    const final = p.status === "entregue" || p.status === "cancelado";
    const hora = p.criado_em.slice(11, 16);
    const titulo = p.status === "pronto" && p.tipo === "delivery" ? "Pronto, aguardando entregador" : p.status_rotulo;
    const L = p.loja || {};
    const msgWhats = `Olá! Sobre meu pedido nº ${p.id} (${p.cliente_nome}).`;
    $("#app").innerHTML = `
    <div class="pagina" style="padding-bottom:calc(30px + env(safe-area-inset-bottom))">
      <div class="acomp-topo">
        <img src="/logo.jpg" alt="">
        <div class="num">Pedido nº ${p.id} · ${esc(p.tipo_rotulo)}${p.mesa ? " " + esc(p.mesa) : ""} · feito às ${hora}</div>
        <h1>${esc(titulo)}</h1>
        ${!final && L.tempo_preparo ? `<div class="quando">Tempo estimado: ${esc(L.tempo_preparo)}</div>` : ""}
        ${!final ? `<div class="quando" style="color:#d9c3ae">Esta página atualiza sozinha</div>` : ""}
      </div>
      <div class="etapas">
        ${p.status === "cancelado"
          ? `<div class="cancelado-box">Pedido cancelado${p.motivo ? `: ${esc(p.motivo)}` : ""}.</div>`
          : etapas.map(([s, t], i) => `<div class="etapa ${i < idxAtual || (i === idxAtual && p.status === "entregue") ? "feita" : i === idxAtual ? "atual" : ""}"><span class="b">${i < idxAtual || p.status === "entregue" ? "✓" : ""}</span><span class="t">${t}</span></div>`).join("")}
      </div>
      ${p.pix && p.pix.chave && p.status !== "entregue" ? `
      <div class="card-a"><div class="pix-box">
        <b>Pagamento via PIX · ${R(p.total)}</b>
        <div class="muted">Chave PIX${p.pix.nome ? ` (${esc(p.pix.nome)})` : ""}:</div>
        <code id="chave-pix">${esc(p.pix.chave)}</code>
        <button class="btn btn-sec" onclick="copiarPix()">Copiar chave PIX</button>
        <div class="muted">Depois de pagar, mostre o comprovante ${p.tipo === "delivery" ? "ao entregador ou envie pelo WhatsApp" : p.tipo === "retirada" ? "na retirada ou envie pelo WhatsApp" : "ao garçom"}.</div>
      </div></div>` : ""}
      <div class="card-a">
        <h3>Resumo do pedido</h3>
        ${p.itens.map((i) => `<div class="linha-it"><span class="q">${i.quantidade}×</span><span>${esc(i.nome)}${i.observacao ? `<br><span class="muted">Obs.: ${esc(i.observacao)}</span>` : ""}</span><span class="v tnum">${R(i.quantidade * i.preco_unit)}</span></div>`).join("")}
        <div class="resumo">
          ${p.taxa_entrega ? `<div><span>Taxa de entrega</span><span class="tnum">${R(p.taxa_entrega)}</span></div>` : ""}
          <div class="tot"><span>Total</span><span class="tnum">${R(p.total)}</span></div>
        </div>
        <div class="muted">Pagamento: ${esc(p.pagamento)}${p.troco_para ? ` · troco para ${R(p.troco_para)}` : ""}</div>
        ${p.endereco ? `<div class="muted">Entrega em: ${esc(p.endereco)}${p.referencia ? ` (${esc(p.referencia)})` : ""}</div>` : ""}
        ${p.tipo === "retirada" && L.endereco ? `<div class="muted">Retirada em: ${esc(L.endereco)}</div>` : ""}
        ${p.observacao ? `<div class="muted">Obs.: ${esc(p.observacao)}</div>` : ""}
      </div>
      <div class="card-a">
        ${L.whatsapp ? `<a class="btn btn-verde btn-bloco" style="text-decoration:none" href="${esc(linkWhats(L.whatsapp, msgWhats))}" target="_blank" rel="noopener">Falar com o restaurante no WhatsApp</a>` : ""}
        <button class="btn btn-sec btn-bloco" onclick="voltarCardapio()">${final ? "Fazer novo pedido" : "Voltar ao cardápio"}</button>
      </div>
    </div>`;
    if (final) clearInterval(E.timerAcomp);
  };
  $("#app").innerHTML = `<div class="carregando"><img src="/logo.jpg" alt=""><span>Carregando pedido…</span></div>`;
  window.scrollTo(0, 0);
  await desenhar();
  E.timerAcomp = setInterval(desenhar, 4000);
}

async function copiarPix() {
  const chave = $("#chave-pix").textContent;
  try { await navigator.clipboard.writeText(chave); avisar("Chave PIX copiada!"); }
  catch (e) {
    const r = document.createRange(); r.selectNodeContents($("#chave-pix"));
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    avisar("Selecione e copie a chave.");
  }
}

// ------------------------------------------------------------- início ----
async function iniciarCardapio() {
  try {
    await carregar();
    renderCardapio();
  } catch (e) {
    $("#app").innerHTML = `<div class="carregando"><img src="/logo.jpg" alt=""><span>${esc(e.message)}</span><button class="btn btn-pri" onclick="iniciarCardapio()">Tentar novamente</button></div>`;
  }
}

(function () {
  const cod = params.get("pedido");
  if (cod) renderAcompanhar(cod); else iniciarCardapio();
  // atualiza disponibilidade quando o cliente volta para a aba
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible" && $("#lista") && !$("#folha-raiz").firstElementChild) {
      try { await carregar(); renderCardapio(); } catch (e) { /* */ }
    }
  });
})();
