// Rei da Tilápia - cardápio no ar mesmo com o computador do caixa desligado.
//
// O Worker fica na frente do site. Com o caixa ligado, tudo passa direto, como sempre. Se o túnel estiver
// fora do ar (erro 1033 / 530), em vez da página de erro ele mostra a CÓPIA do cardápio que o sistema
// enviou da última vez que esteve ligado. Passo a passo: COMO_FAZER.txt.
//
// Precisa de: um KV chamado ESPELHO (binding) e um segredo CHAVE (variável).

const ERROS_DE_ORIGEM = new Set([502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530]);
const MENSAGEM = "O sistema está desligado no momento. Tente novamente em alguns minutos.";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/__espelho/")) return administrar(request, env, url);

    let resp = null;
    try { resp = await fetch(request); } catch (e) { /* sem resposta = fora do ar */ }
    if (resp && !ERROS_DE_ORIGEM.has(resp.status)) return resp;
    return contingencia(request, env, url);
  },
};

const json = (dados, status = 200) =>
  new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

function paginaVoltamosJa() {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Voltamos já</title><style>body{font-family:system-ui,sans-serif;background:#3B2314;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center}
div{max-width:420px;padding:24px}h1{font-size:26px}p{opacity:.85;line-height:1.5}</style></head>
<body><div><h1>🐟 Voltamos já!</h1><p>Nosso cardápio online está fora do ar no momento. Tente de novo daqui a pouco.</p></div></body></html>`;
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "300" } });
}

async function arquivo(env, caminho) {
  const { value, metadata } = await env.ESPELHO.getWithMetadata("f:" + caminho, "arrayBuffer");
  if (!value) return null;
  return new Response(value, {
    headers: { "Content-Type": (metadata && metadata.tipo) || "application/octet-stream", "Cache-Control": "public, max-age=300" },
  });
}

async function contingencia(request, env, url) {
  const caminho = url.pathname;
  const leitura = request.method === "GET" || request.method === "HEAD";

  if (caminho.startsWith("/api/")) {
    if (leitura && caminho === "/api/publico/cardapio") {
      const cardapio = await env.ESPELHO.get("cardapio");
      if (cardapio) return new Response(cardapio, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    }
    return json({ erro: MENSAGEM }, 503);
  }
  if (!leitura) return json({ erro: MENSAGEM }, 503);

  if (caminho === "/cardapio" || caminho === "/cardapio/") {
    return (await arquivo(env, "/cardapio.html")) || paginaVoltamosJa();
  }
  if (caminho.startsWith("/midia/") || /^\/(cardapio\.(html|js|css|webmanifest)|logo\.jpg|favicon\.ico|icon-(64|192|512)\.png)$/.test(caminho)) {
    return (await arquivo(env, caminho)) || new Response("Nao encontrado", { status: 404 });
  }
  // qualquer outra página (a tela de login da equipe, por exemplo) leva ao cardápio
  if ((request.headers.get("Accept") || "").includes("text/html")) {
    return Response.redirect(url.origin + "/cardapio" + url.search, 302);
  }
  return paginaVoltamosJa();
}

// ---------------------------------------------------------- o sistema do caixa envia a cópia por aqui
function chaveConfere(request, env) {
  const enviada = request.headers.get("X-Chave") || "";
  const certa = env.CHAVE || "";
  if (!certa || enviada.length !== certa.length) return false;
  let dif = 0;
  for (let i = 0; i < certa.length; i++) dif |= enviada.charCodeAt(i) ^ certa.charCodeAt(i);
  return dif === 0;
}

async function administrar(request, env, url) {
  if (!chaveConfere(request, env)) return json({ erro: "Chave incorreta." }, 401);
  const rota = url.pathname.slice("/__espelho".length);

  if (request.method === "GET" && rota === "/estado") {
    const { metadata } = await env.ESPELHO.getWithMetadata("cardapio");
    return json({ ok: true, atualizado_em: (metadata && metadata.em) || null });
  }
  if (request.method === "POST" && rota === "/cardapio") {
    const texto = await request.text();
    try { JSON.parse(texto); } catch (e) { return json({ erro: "JSON inválido." }, 400); }
    await env.ESPELHO.put("cardapio", texto, { metadata: { em: new Date().toISOString() } });
    return json({ ok: true });
  }
  if (request.method === "POST" && rota === "/falta") {
    const { arquivos = {} } = await request.json();
    const faltam = [];
    for (const [caminho, sha] of Object.entries(arquivos)) {
      const { value, metadata } = await env.ESPELHO.getWithMetadata("f:" + caminho, "arrayBuffer");
      if (!value || !metadata || metadata.sha !== sha) faltam.push(caminho);
    }
    return json({ faltam });
  }
  if (request.method === "PUT" && rota.startsWith("/f/")) {
    const caminho = rota.slice(2); // "/cardapio.js", "/midia/abc.jpg"
    const corpo = await request.arrayBuffer();
    if (corpo.byteLength > 5 * 1024 * 1024) return json({ erro: "Arquivo grande demais." }, 413);
    await env.ESPELHO.put("f:" + caminho, corpo, {
      metadata: { sha: request.headers.get("X-Sha") || "", tipo: request.headers.get("Content-Type") || "application/octet-stream" },
    });
    return json({ ok: true });
  }
  return json({ erro: "Não encontrado." }, 404);
}
