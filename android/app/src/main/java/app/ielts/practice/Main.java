package app.ielts.practice;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;

/** 网页外壳：网页与资源都在安装包里；朗读、语音识别、文字识别、文件收发由安卓系统提供。 */
public class Main extends Activity {
    private static final String HOME = "https://appassets.androidplatform.net/index.html";
    private static final int PICK = 1, MIC_WEB = 2, MIC_STT = 3, SPEECH_DIALOG = 4;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private WebView web;
    private ValueCallback<Uri[]> picking;
    private PermissionRequest micAsk;
    private Uri photo;
    private Intent incoming;
    private boolean pageReady, listening, noLocal;      // noLocal：离线识别没有英文，改用系统识别
    private TextToSpeech tts;
    private int ttsState = -9;                     // -9 正在启动，0 可用，其他不可用
    private String speaking = "";
    private SpeechRecognizer stt;
    private TextRecognizer ocr;

    private void js(String f, Object... a) {
        StringBuilder s = new StringBuilder("window." + f + "&&window." + f + "(");
        for (int i = 0; i < a.length; i++) s.append(i > 0 ? "," : "").append(a[i] instanceof String ? JSONObject.quote((String) a[i]) : String.valueOf(a[i]));
        ui.post(() -> web.evaluateJavascript(s.append(")").toString(), null));
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        web.setBackgroundColor(0xFFEDF1F0);
        setContentView(web);
        web.setOnApplyWindowInsetsListener((v, in) -> {      // 新系统默认铺满全屏，给状态栏、导航栏、键盘留出位置
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                ((View) v.getParent()).setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
            return in;
        });
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        WebViewAssetLoader assets = new WebViewAssetLoader.Builder().addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { WebResourceResponse asset = assets.shouldInterceptRequest(r.getUrl());
                return asset != null ? asset : new WebResourceResponse("text/plain","utf-8",new java.io.ByteArrayInputStream(new byte[0])); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) { pick(cb, p.isCaptureEnabled()); return true; }
            @Override public void onPermissionRequest(PermissionRequest r) {
                ui.post(() -> {
                    if (mic()) { r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); return; }
                    micAsk = r; requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC_WEB);
                });
            }
        });
        web.addJavascriptInterface(new Bridge(), "Native");
        incoming = getIntent();
        startTts();
        web.loadUrl(HOME);
    }

    private boolean mic() { return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED; }

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] g) {
        boolean ok = mic();
        if (code == MIC_WEB && micAsk != null) { if (ok) micAsk.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else micAsk.deny(); micAsk = null; }
        if (code == MIC_STT) { if (ok) { if (listening) startStt(); } else endStt("没有麦克风权限，请在系统设置里允许"); }
    }

    // ---- 选文件、拍照、接收别的应用传来的文件 ----
    private File share(String name) { File d = new File(getCacheDir(), "share"); d.mkdirs(); return new File(d, name); }

    private void pick(ValueCallback<Uri[]> cb, boolean camera) {
        if (picking != null) picking.onReceiveValue(null);
        picking = cb;
        Intent i;
        if (camera) {
            photo = FileProvider.getUriForFile(this, "io.github.xiaoxxz.harryday.files", share("photo_" + System.currentTimeMillis() + ".jpg"));
            i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(ClipData.newRawUri("", photo));
        } else {
            photo = null;
            i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }
        try { startActivityForResult(i, PICK); } catch (Exception e) { picking.onReceiveValue(null); picking = null; }
    }

    @Override protected void onActivityResult(int code, int result, Intent d) {
        if (code == SPEECH_DIALOG) {
            String id = dialogId; dialogId = null;
            ArrayList<String> words = result == RESULT_OK && d != null ? d.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
            if (id != null) js("nativeDone", id, true, words == null || words.isEmpty() ? "" : words.get(0));
            return;
        }
        if (code != PICK || picking == null) return;
        ArrayList<Uri> u = new ArrayList<>();
        if (result == RESULT_OK) {
            if (photo != null) u.add(photo);
            else if (d != null && d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) u.add(d.getClipData().getItemAt(i).getUri());
            else if (d != null && d.getData() != null) u.add(d.getData());
        }
        picking.onReceiveValue(u.isEmpty() ? null : u.toArray(new Uri[0]));
        picking = null;
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); incoming = i; if (pageReady) receive(); }

    private void receive() {
        Intent i = incoming; incoming = null;
        if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        if (Intent.ACTION_VIEW.equals(i.getAction()) && "harrydaycommunity".equals(i.getScheme())) {
            js("pairComputer",i.getDataString()); return;
        }
        Uri u = Intent.ACTION_VIEW.equals(i.getAction()) ? i.getData() : Intent.ACTION_SEND.equals(i.getAction()) ? (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM) : null;
        if (u == null || !"content".equals(u.getScheme())) return;
        new Thread(() -> {
            try (InputStream in = getContentResolver().openInputStream(u)) {
                String name = "";
                try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst()) name = c.getString(0); }
                if (name == null || name.isEmpty()) name = String.valueOf(u.getLastPathSegment());
                ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] buf = new byte[65536]; int n;
                while ((n = in.read(buf)) > 0) { o.write(buf, 0, n); if (o.size() > 80_000_000) throw new Exception("文件超过 80 MB"); }
                js("nativeFile", name, Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP));
            } catch (Exception e) { js("toast", "文件打不开：" + e.getMessage()); }
        }).start();
    }

    // ---- 朗读 ----
    private String accent = "", voiceLocale = "";
    private int attempt;
    private String playing = "";
    private void startTts() {
        tts = new TextToSpeech(this, s -> ui.post(() -> {
            ttsState = s;
            if (s != TextToSpeech.SUCCESS) return;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { complete(id, true); }
                @Override public void onStop(String id, boolean x) { complete(id, false); }
                @Override public void onError(String id) { complete(id, false); }
            });
        }));
    }

    private Runnable alternate;
    private void complete(String request, boolean success) {
        ui.post(() -> {
            if (!request.equals(playing) || speaking.isEmpty()) return;
            playing = "";
            if (!success && alternate != null) {
                Runnable retry = alternate;
                alternate = null;
                retry.run();
                return;
            }
            js("nativeDone", speaking, success, success ? voiceLocale : "英文语音不可用，请在系统文字转语音设置中下载英文语音包");
            speaking = "";
            alternate = null;
        });
    }

    private int priority(android.speech.tts.Voice v, Locale target) {
        int locale = v.getLocale().equals(target) ? 3000 :
                (Locale.UK.equals(v.getLocale()) || Locale.US.equals(v.getLocale()) ? 1500 : 0);
        return (v.isNetworkConnectionRequired() ? 0 : 10000) + locale + v.getQuality() - v.getLatency()/4;
    }

    private void speakNow(String text, float rate, float pitch, String id, int tries) {
        if (!id.equals(speaking)) { js("nativeDone", id, true, ""); return; }
        if (ttsState == -9 && tries < 25) { ui.postDelayed(() -> speakNow(text, rate, pitch, id, tries + 1), 200); return; }
        String error = "请在系统的文字转语音设置中选择英文引擎并下载英语语音包";
        if (ttsState != 0) { js("nativeDone", id, false, error); return; }
        Locale target = "en-US".equals(accent) ? Locale.US : Locale.UK;
        java.util.List<android.speech.tts.Voice> available = new java.util.ArrayList<>();
        try {
            java.util.Set<android.speech.tts.Voice> voices = tts.getVoices();
            if (voices != null) for (android.speech.tts.Voice v : voices) {
                if (!"en".equals(v.getLocale().getLanguage())) continue;
                if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                if (v.isNetworkConnectionRequired() && accent.isEmpty()) continue;
                available.add(v);
            }
            available.sort((a,b) -> Integer.compare(priority(b,target), priority(a,target)));
            if (available.isEmpty()) {
                if (tts.setLanguage(target)<0 && tts.setLanguage(target.equals(Locale.US)?Locale.UK:Locale.US)<0) {
                    js("nativeDone", id, false, error); return;
                }
                android.speech.tts.Voice current = tts.getVoice();
                if (current!=null && (!"en".equals(current.getLocale().getLanguage()) ||
                        (current.isNetworkConnectionRequired() && accent.isEmpty()))) {
                    js("nativeDone", id, false, error); return;
                }
                available.add(current);
            }
            // 重试只用不同的本地语音，避免在后台切到联网引擎。
            if (available.size()>1 && !available.get(1).isNetworkConnectionRequired()) {
                alternate = () -> playVoice(available.get(1),text,rate,pitch,id);
            }
            playVoice(available.get(0),text,rate,pitch,id);
        } catch (RuntimeException ex) { js("nativeDone", id, false, error); }
    }

    private void playVoice(android.speech.tts.Voice v, String text, float rate, float pitch, String id) {
        if (!id.equals(speaking)) return;
        String request = id + "-" + (++attempt);
        playing = request;
        try {
            if (v!=null && tts.setVoice(v)!=TextToSpeech.SUCCESS) { complete(request,false); return; }
            voiceLocale = v==null ? "en" : v.getLocale().toLanguageTag();
            tts.setSpeechRate(rate);
            tts.setPitch(pitch);
            if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, request)!=TextToSpeech.SUCCESS) complete(request,false);
        } catch (RuntimeException ex) { complete(request,false); }
    }


    // ---- 语音转文字：说话停顿后系统会结束一段，自动接着听 ----
    // Each callback belongs to one recognizer and one utterance.
    private String session, dialogId;
    private int generation, retries;
    private boolean stopping, running;
    private Runnable pendingStart, stopDeadline;

    private Intent speechIntent() {
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
    }
    private void releaseStt() {
        generation++;
        if (pendingStart != null) ui.removeCallbacks(pendingStart);
        if (stopDeadline != null) ui.removeCallbacks(stopDeadline);
        pendingStart = stopDeadline = null;
        SpeechRecognizer old = stt;
        stt = null;
        running = false;
        if (old != null) {
            try { old.cancel(); } catch (RuntimeException ignored) {}
            try { old.destroy(); } catch (RuntimeException ignored) {}
        }
    }
    private void endStt(String message) {
        String id = session;
        session = null;
        listening = stopping = false;
        releaseStt();
        if (id != null) js("nativeSttEnd", id, message);
    }
    private void startStt() { scheduleStt(180); }
    private void scheduleStt(long delay) {
        if (!listening || stopping) return;
        releaseStt();
        final int ticket = generation;
        pendingStart = () -> {
            if (ticket != generation || !listening || stopping) return;
            pendingStart = null;
            boolean local = false;
            try {
                local = !noLocal && Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(this);
                stt = local ? SpeechRecognizer.createOnDeviceSpeechRecognizer(this) : SpeechRecognizer.createSpeechRecognizer(this);
                beginSegment(ticket, local);
            } catch (RuntimeException ex) {
                if (ticket == generation) speechError(SpeechRecognizer.ERROR_CLIENT, local);
            }
        };
        ui.postDelayed(pendingStart, delay);
    }
    private void beginSegment(int ticket, boolean local) {
        stt.setRecognitionListener(new RecognitionListener() {
            private boolean active() { return ticket == generation && listening; }
            private String text(Bundle b) {
                ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                return l == null || l.isEmpty() || l.get(0) == null ? "" : l.get(0).trim();
            }
            @Override public void onResults(Bundle b) {
                if (!active()) return;
                String value = text(b);
                if (!value.isEmpty()) {
                    retries = 0;
                    js("nativeStt", session, value, "");
                }
                if (stopping) endStt(""); else scheduleStt(400);
            }
            @Override public void onPartialResults(Bundle b) {
                if (active() && !text(b).isEmpty()) js("nativeStt", session, "", text(b));
            }
            @Override public void onError(int e) { if (active()) speechError(e,local); }
            @Override public void onReadyForSpeech(Bundle b) { }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int t, Bundle b) { }
        });
        running = true;
        stt.startListening(speechIntent().putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true));
    }
    private void speechError(int e, boolean local) {
        if (stopping) { endStt(""); return; }
        if (e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
            scheduleStt(600); return;
        }
        boolean transientError = e == SpeechRecognizer.ERROR_CLIENT || e == SpeechRecognizer.ERROR_RECOGNIZER_BUSY;
        if (local && (transientError || e == 12 || e == 13) && SpeechRecognizer.isRecognitionAvailable(this)) {
            noLocal = true;
            scheduleStt(800); return;
        }
        if (transientError && retries++ == 0) { scheduleStt(1000); return; }
        if (e == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) endStt("请在系统设置中允许麦克风权限。");
        else if (e == 12 || e == 13) endStt("当前识别服务不支持英语或缺少英语语音包，请试试系统语音输入。");
        else if (e == SpeechRecognizer.ERROR_NETWORK || e == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) endStt("语音服务连接失败，请检查网络或使用键盘语音输入。");
        else endStt("语音识别中断（" + e + "）。可点“接着说”或“系统语音输入”，也可以用键盘麦克风。");
    }
    private void finishSpeech(String id) {
        if (!id.equals(session) || stopping) return;
        if (!running || stt == null) { endStt(""); return; }
        stopping = true;
        stopDeadline = () -> { if (id.equals(session)) endStt(""); };
        ui.postDelayed(stopDeadline, 1800);
        try { stt.stopListening(); } catch (RuntimeException ex) { endStt(""); }
    }
    @Override protected void onPause() {
        super.onPause();
        if (tts != null) tts.stop();
        if (listening && mic()) endStt("已暂停，点“接着说”继续。");
    }
    @Override protected void onDestroy() {
        listening = false;
        releaseStt();
        if (tts != null) tts.shutdown();
        if (ocr != null) ocr.close();
        web.destroy(); super.onDestroy();
    }
    @Override public void onBackPressed() { web.evaluateJavascript("window.appBack?appBack():false", r -> { if (!"true".equals(r)) moveTaskToBack(true); }); }

    /** 网页可调用的功能，网页那边统一由 host.js 使用 */
    private class Bridge {
        private final Wifi wifi = new Wifi(Main.this);
        @JavascriptInterface public void wifi(String action,String input,String id) {
            new Thread(()->{
                try { js("nativeDone",id,true,wifi.run(action,input)); }
                catch(Exception e) { js("nativeDone",id,false,"HTTP 403".equals(e.getMessage())?"配对已失效，请重新扫码":"too large".equals(e.getMessage())?"同步内容超过 16 MB":"连接失败，请检查同一 Wi-Fi、电脑端和防火墙"); }
            }).start();
        }
        @JavascriptInterface public void ready() { ui.post(() -> { pageReady = true; receive(); }); }
        @JavascriptInterface public void setAccent(String value) { ui.post(() -> accent = value == null ? "" : value); }
        @JavascriptInterface public void speak(String text, float rate, float pitch, String id) { ui.post(() -> { alternate = null; playing = ""; speaking = id; speakNow(text, rate, pitch, id, 0); }); }
        @JavascriptInterface public void stopSpeak() { ui.post(() -> { speaking = ""; playing = ""; alternate = null; if (tts != null) tts.stop(); }); }
        @JavascriptInterface public boolean canListen() {
            return SpeechRecognizer.isRecognitionAvailable(Main.this) || Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(Main.this);
        }
        @JavascriptInterface public void listen(String id) {
            ui.post(() -> {
                if (listening) endStt("");
                session = id; listening = true; retries = 0;
                if (mic()) startStt();
                else requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC_STT);
            });
        }
        @JavascriptInterface public void stopListen(String id) { ui.post(() -> finishSpeech(id)); }
        @JavascriptInterface public void speechDialog(String id) {
            ui.post(() -> {
                if (dialogId != null) { js("nativeDone",id,false,"请先结束上一次输入"); return; }
                dialogId = id;
                try { startActivityForResult(speechIntent(), SPEECH_DIALOG); }
                catch (RuntimeException ex) {
                    dialogId = null;
                    js("nativeDone",id,false,"手机没有可用的系统语音窗口，请点回答框，使用输入法的英文语音输入。");
                }
            });
        }

        @JavascriptInterface public void ocr(String b64, String id) {
            try {
                byte[] d = Base64.decode(b64, Base64.DEFAULT);
                Bitmap bmp = BitmapFactory.decodeByteArray(d, 0, d.length);
                if (ocr == null) ocr = TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
                ocr.process(InputImage.fromBitmap(bmp, 0)).addOnSuccessListener(t -> {
                    JSONArray out = new JSONArray();
                    for (Text.TextBlock k : t.getTextBlocks()) for (Text.Line l : k.getLines()) {
                        Rect r = l.getBoundingBox();
                        if (r != null) out.put(new JSONArray().put(r.left).put(r.top).put(r.right).put(r.bottom).put(l.getText()));
                    }
                    js("nativeDone", id, true, out.toString());
                }).addOnFailureListener(e -> js("nativeDone", id, false, "图片识别失败：" + e.getMessage()));
            } catch (Exception e) { js("nativeDone", id, false, "图片识别失败：" + e.getMessage()); }
        }

        @JavascriptInterface public void saveFile(String name, String text) {
            try {
                File f = share(name.replaceAll("[\\\\/:*?\"<>|]", "_"));
                try (FileOutputStream o = new FileOutputStream(f)) { o.write(text.getBytes(StandardCharsets.UTF_8)); }
                Uri u = FileProvider.getUriForFile(Main.this, "io.github.xiaoxxz.harryday.files", f);
                Intent i = new Intent(Intent.ACTION_SEND).setType("application/octet-stream").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                i.setClipData(ClipData.newRawUri("", u));
                ui.post(() -> startActivity(Intent.createChooser(i, "把进度发到")));
            } catch (Exception e) { js("toast", "导出失败：" + e.getMessage()); }
        }
    }
}
