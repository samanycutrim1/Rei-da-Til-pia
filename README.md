# Rei da Tilápia · Sistema de Gestão (v3.3)

**Mesas e contas**, pedidos, impressão de comandas (Bematech MP-4200 TH), **pedido incluído errado / descartes**, estoque, financeiro, cardápio digital com QR Code, pedidos online e auditoria por câmeras.

- **Funcionário:** faz pedidos, dá baixa, cancela com justificativa e mostra o cardápio. Não vê valores.
- **Administrador:** vê tudo, recebe pagamentos e fecha as mesas.

## Baixar o programa para Windows

**[Baixar ReiDaTilapia_Instalador_v3.3.exe](download/ReiDaTilapia_Instalador_v3.3.exe)** (na página que abrir, use o botão de download). Instale no computador do caixa. O projeto do app Android está na pasta `android/`.

| Versão | Onde roda | Dados | Vários aparelhos | Câmeras / pedidos pela internet |
|---|---|---|---|---|
| Programa para Windows | Computador do caixa | No computador | Sim (mesmo Wi-Fi) | Sim |
| GitHub Pages | Navegador | Só naquele navegador | **Não** | **Não** |

## Publicar no GitHub Pages (uma vez só)

1. Crie um repositório em <https://github.com/new> (no plano gratuito, o Pages exige repositório **público**).
2. Envie **o conteúdo desta pasta** para a branch `main`. Pelo GitHub Desktop, ou:

   ```
   git init -b main
   git add .
   git commit -m "Rei da Tilapia v3.3"
   git remote add origin https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
   git push -u origin main
   ```

   Se enviar arrastando os arquivos pelo site, confira se a pasta `.github` foi junto.
3. No repositório: **Settings > Pages > Source: GitHub Actions**.
4. Aba **Actions > "Publicar no GitHub Pages" > Run workflow**.
5. Endereço: `https://SEU-USUARIO.github.io/SEU-REPOSITORIO/` (cardápio em `/cardapio.html`).

Primeiro acesso: usuário `admin`, senha `admin123` (o sistema pede para trocar).

> **Atenção:** nunca envie a pasta `dados` nem arquivos `.db` (vendas, usuários). O `.gitignore` já bloqueia isso no envio por git, mas não no envio manual pelo site.

## QR Code para os clientes pedirem

No **programa instalado**: *Cardápio online* > *Imprimir QR das mesas* (ou *Imprimir cartaz com QR*). O cliente precisa estar no Wi-Fi do restaurante, ou ative o *Acesso pela internet* antes de imprimir. O QR Code da versão do GitHub Pages **não** envia pedidos ao caixa.

## Gerar o instalador do Windows no GitHub

Aba **Actions > "Gerar instalador do Windows" > Run workflow**; ao terminar, baixe em **Artifacts**.
Para gerar no próprio computador, veja `instalador/COMO_GERAR_O_INSTALADOR.txt`.

## Estrutura

- `app/` – servidor (Python) e telas; a mesma base serve o programa e o Pages.
- `web/` – o que faz o sistema rodar no navegador (Pyodide) e o script que monta o site.
- `instalador/` – instalador do Windows (NSIS).

Para testar o site no computador:

```
python web/montar_pages.py
python -m http.server 8000 --directory _site
```

Depois abra <http://localhost:8000>.
