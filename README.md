# Rei da Tilápia · Sistema de Gestão (v3.10)

**Mesas e contas**, pedidos, impressão de comandas (Bematech MP-4200 TH), **pedido incluído errado / descartes**, estoque, financeiro, cardápio digital com QR Code, pedidos online e auditoria por câmeras.

- **Atendente:** faz pedidos, põe o nome do cliente na mesa, troca de mesa, dá baixa, cancela com justificativa, imprime a conta, recebe (também antecipado) e fecha a mesa.
- **Só pedidos:** o atendimento sem ver valores e sem cobrar.
- **Só cobrança:** recebe e fecha comandas, sem lançar pedidos. Nenhum desses três vê o financeiro.
- **Administrador:** vê tudo, incluindo a calculadora de custos e preços.

Os pedidos de **cozinha** e de **bar** saem separados, cada um com a sua comanda e a sua baixa. Quando um pedido fica **pronto**, quem atendeu a mesa recebe um aviso com som. Dá para marcar **pronto** e **servido** item por item. Para um endereço próprio, veja `Como ligar o dominio.txt`.

## Baixar o programa para Windows

**[Baixar ReiDaTilapia_Instalador_v3.10.exe](download/ReiDaTilapia_Instalador_v3.10.exe)** (na página que abrir, use o botão de download). Instale no computador do caixa. Também há uma página de download no site (`baixar.html`), com o instalador sempre na versão mais recente. O projeto do app Android está na pasta `android/`.

| Versão | Onde roda | Dados | Vários aparelhos | Câmeras / pedidos pela internet |
|---|---|---|---|---|
| Programa para Windows | Computador do caixa | No computador | Sim (mesmo Wi-Fi) | Sim |
| Link do GitHub Pages | Celular, ligado ao caixa | No computador do caixa | Sim | Sim, com o acesso pela internet ligado |
| Demonstração (`demo.html`) | Navegador | Só naquele navegador | **Não** | **Não** |

## Cardápio no ar mesmo com o caixa desligado

Com o computador do caixa desligado, o domínio mostra a **cópia do cardápio** (sem poder pedir) em vez do erro 1033. A cópia é enviada pelo sistema a um Worker gratuito da Cloudflare. Veja `cloudflare/COMO_FAZER.txt`. O sistema da equipe continua precisando do caixa ligado.

## Publicar no GitHub Pages (uma vez só)

1. Crie um repositório em <https://github.com/new> (no plano gratuito, o Pages exige repositório **público**).
2. Envie **o conteúdo desta pasta** para a branch `main`. Pelo GitHub Desktop, ou:

   ```
   git init -b main
   git add .
   git commit -m "Rei da Tilapia v3.10"
   git remote add origin https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
   git push -u origin main
   ```

   Se enviar arrastando os arquivos pelo site, confira se a pasta `.github` foi junto.
3. No repositório: **Settings > Pages > Source: GitHub Actions**.
4. Aba **Actions > "Publicar no GitHub Pages" > Run workflow**.
5. Endereço: `https://SEU-USUARIO.github.io/SEU-REPOSITORIO/` (cardápio em `/cardapio.html`, que leva ao caixa).

Primeiro acesso: usuário `admin`, senha `admin123` (o sistema pede para trocar).

## Link do site em tempo real

O endereço do GitHub Pages **leva o celular até o programa do computador do caixa**. Pelo link ou pelo programa, os dados são os mesmos, e as telas se atualizam em cerca de 3 segundos.

1. No computador do caixa abra **Sistema e backup > Link do site para a equipe**.
2. Para usar fora do Wi-Fi, clique em **Ligar acesso pela internet** (use senhas fortes).
3. No celular, leia o QR Code e toque em **Conectar**.

O computador do caixa precisa estar ligado com o sistema aberto. Com o link rápido o endereço muda quando o sistema reinicia: leia o QR Code novamente. Se o caixa tiver endereço fixo, preencha `web/conexao.json` e envie ao GitHub: todos os aparelhos passam a abrir direto.

A demonstração que roda sozinha no navegador (sem ligação com o caixa) fica em `/demo.html`.

> **Atenção:** nunca envie a pasta `dados` nem arquivos `.db` (vendas, usuários). O `.gitignore` já bloqueia isso no envio por git, mas não no envio manual pelo site.

## QR Code para os clientes pedirem

No **programa instalado**: *Cardápio online* > *Imprimir QR das mesas* (ou *Imprimir cartaz com QR*). O cliente precisa estar no Wi-Fi do restaurante, ou ative o *Acesso pela internet* antes de imprimir. 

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
