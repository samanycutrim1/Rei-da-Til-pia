package br.com.reidatilapia.gestao;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;

/**
 * App Rei da Tilápia: abre o sistema que roda no computador do caixa, pelo Wi-Fi do restaurante
 * (ex.: 192.168.0.10:8080) ou pelo link da internet (ex.: https://sistema.reidatilapia.com.br).
 */
public class MainActivity extends AppCompatActivity {

    private static final String PREFS = "rei_da_tilapia";
    private static final String CHAVE_SERVIDOR = "servidor";

    private WebView web;
    private ProgressBar carregando;
    private boolean mostrandoErro = false;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout raiz = new FrameLayout(this);
        web = new WebView(this);
        raiz.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        carregando = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        carregando.setIndeterminate(true);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(4));
        raiz.addView(carregando, lp);
        setContentView(raiz);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        // o aviso de pedido pronto precisa tocar mesmo sem ninguém ter tocado na tela
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        web.addJavascriptInterface(new Ponte(), "AndroidApp");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new Cliente());
        web.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) ->
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))));

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else if (servidor().isEmpty()) {
            pedirServidor(true);
        } else {
            abrir();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private String servidor() {
        // normaliza também o que foi salvo pela versão anterior do app (sem http://)
        return normalizar(getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(CHAVE_SERVIDOR, ""));
    }

    /** Endereço da rede local: só nele o app usa conexão sem cadeado (http). */
    private static boolean redeLocal(String host) {
        return host.equals("localhost")
                || host.matches("(10|127)(\\.\\d{1,3}){3}")
                || host.matches("192\\.168(\\.\\d{1,3}){2}")
                || host.matches("172\\.(1[6-9]|2\\d|3[01])(\\.\\d{1,3}){2}");
    }

    /** Devolve "http://ip:8080" no Wi-Fi ou "https://dominio" pela internet; vazio se inválido. */
    private static String normalizar(String valor) {
        String v = valor.trim();
        if (v.isEmpty()) return "";
        // link do QR Code de "Link do site para a equipe": o endereço vem em ?servidor=
        String interno = Uri.parse(v).isHierarchical() ? Uri.parse(v).getQueryParameter("servidor") : null;
        if (interno != null && !interno.trim().isEmpty()) v = interno.trim();
        if (!v.contains("://")) v = "//" + v;
        Uri u = Uri.parse(v);
        String host = u.getHost();
        if (host == null || (!host.contains(".") && !host.equals("localhost"))) return "";
        int porta = u.getPort();
        if (redeLocal(host)) return "http://" + host + ":" + (porta > 0 ? porta : 8080);
        return "https://" + host + (porta > 0 ? ":" + porta : "");
    }

    private void salvarServidor(String valor) {
        SharedPreferences.Editor e = getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        e.putString(CHAVE_SERVIDOR, normalizar(valor));
        e.apply();
    }

    private void abrir() {
        mostrandoErro = false;
        web.loadUrl(servidor() + "/");
    }

    private void pedirServidor(boolean primeiraVez) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(22), dp(8), dp(22), 0);
        TextView dica = new TextView(this);
        dica.setText("Digite o endereço do sistema.\n\n"
                + "Pela internet: o link do restaurante.\n"
                + "No Wi-Fi: o endereço que aparece no computador do caixa.");
        box.addView(dica);
        EditText campo = new EditText(this);
        campo.setHint("sistema.reidatilapia.com.br ou 192.168.0.10:8080");
        campo.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        campo.setText(servidor());
        box.addView(campo);

        AlertDialog.Builder b = new AlertDialog.Builder(this)
                .setTitle("Conectar ao sistema")
                .setView(box)
                .setCancelable(!primeiraVez)
                .setPositiveButton("Conectar", (d, w) -> {
                    salvarServidor(campo.getText().toString());
                    if (servidor().isEmpty()) pedirServidor(true); else abrir();
                });
        if (!primeiraVez) b.setNegativeButton("Cancelar", null);
        b.show();
    }

    private void mostrarErro(String detalhe) {
        if (mostrandoErro) return;
        mostrandoErro = true;
        String html = "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>body{font-family:sans-serif;background:#3b2314;color:#fff;display:flex;align-items:center;"
                + "justify-content:center;min-height:90vh;margin:0;padding:20px;text-align:center}"
                + ".c{background:#fffdf9;color:#2a1a10;border-radius:16px;padding:24px;max-width:360px}"
                + "a{display:block;margin-top:12px;padding:14px;border-radius:10px;text-decoration:none;font-weight:bold}"
                + ".p{background:#e8731c;color:#fff}.s{border:1px solid #e6d9c9;color:#2a1a10}</style></head><body>"
                + "<div class='c'><h2>Sem conexão com o caixa</h2>"
                + "<p>Não foi possível acessar <b>" + servidor() + "</b>.</p>"
                + "<p style='font-size:14px;color:#6f5a4b'>Confira se o computador está ligado com o sistema aberto "
                + "e se o celular tem internet (ou está no Wi-Fi do restaurante).</p>"
                + "<a class='p' href='app://tentar'>Tentar novamente</a>"
                + "<a class='s' href='app://config'>Alterar endereço</a></div></body></html>";
        web.loadDataWithBaseURL("app://erro", html, "text/html", "UTF-8", null);
    }

    private class Cliente extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            String url = req.getUrl().toString();
            if (url.startsWith("app://tentar")) { abrir(); return true; }
            if (url.startsWith("app://config")) { pedirServidor(false); return true; }
            String host = req.getUrl().getHost();
            if (host != null && host.equalsIgnoreCase(Uri.parse(servidor()).getHost())) return false;
            startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl()));
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            carregando.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            carregando.setVisibility(View.GONE);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError error) {
            if (req.isForMainFrame()) mostrarErro(String.valueOf(error.getDescription()));
        }
    }

    /** Funções que a página pode chamar: AndroidApp.imprimir() e AndroidApp.alterarServidor(). */
    private class Ponte {
        @JavascriptInterface
        public void imprimir() {
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                PrintDocumentAdapter ad = web.createPrintDocumentAdapter("Comanda Rei da Tilapia");
                pm.print("Comanda", ad, new PrintAttributes.Builder().build());
            });
        }

        @JavascriptInterface
        public void alterarServidor() {
            runOnUiThread(() -> pedirServidor(false));
        }
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack() && !mostrandoErro) {
            web.goBack();
        } else {
            new AlertDialog.Builder(this)
                    .setMessage("Deseja fechar o aplicativo?")
                    .setPositiveButton("Fechar", (d, w) -> finish())
                    .setNegativeButton("Não", null)
                    .show();
        }
    }
}
