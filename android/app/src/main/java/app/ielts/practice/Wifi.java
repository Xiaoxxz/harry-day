package app.ielts.practice;

import android.content.Context;
import android.net.Uri;
import android.util.AtomicFile;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.*;
import javax.net.ssl.*;
import org.json.JSONObject;

// Pair only after a local confirmation. The QR pins the exact computer certificate.
final class Wifi {
    private final AtomicFile file;
    Wifi(Context context) {
        file = new AtomicFile(new File(context.getNoBackupFilesDir(), "paired-computer.json"));
    }
    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder();
        for(byte b: bytes) out.append(String.format(java.util.Locale.US,"%02x",b & 255));
        return out.toString();
    }
    static String post(String ip, String pin, String key, String route, String body) throws Exception {
        if (!ip.matches("[0-9]{1,3}([.][0-9]{1,3}){3}") || !InetAddress.getByName(ip).isSiteLocalAddress()
                || !pin.matches("[a-f0-9]{64}") || !key.matches("[a-f0-9]{32,64}")) throw new IOException("invalid");
        X509TrustManager trust = new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] chain,String type) throws CertificateException { throw new CertificateException(); }
            public void checkServerTrusted(X509Certificate[] chain,String type) throws CertificateException {
                if(chain==null || chain.length==0) throw new CertificateException();
                chain[0].checkValidity();
                try {
                    String actual=hex(MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded()));
                    if(!pin.equals(actual)) throw new CertificateException("wrong computer");
                } catch(NoSuchAlgorithmException e){throw new CertificateException(e);}
            }
        };
        SSLContext ssl=SSLContext.getInstance("TLS");
        ssl.init(null,new TrustManager[]{trust},null);
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://"+ip+":18778/"+route).openConnection(Proxy.NO_PROXY);
        try {
            c.setSSLSocketFactory(ssl.getSocketFactory());
            c.setHostnameVerifier((host,session)->host.equals(ip));
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(4000); c.setReadTimeout(20000);
            c.setRequestMethod("POST"); c.setDoOutput(true);
            c.setRequestProperty("Authorization","Bearer "+key);
            byte[] data=body.getBytes(StandardCharsets.UTF_8);
            if(data.length>16000000) throw new IOException("too large");
            c.setFixedLengthStreamingMode(data.length);
            try(OutputStream out=c.getOutputStream()){out.write(data);}
            int status=c.getResponseCode();
            if(status!=200) throw new IOException("HTTP "+status);
            try(InputStream in=c.getInputStream(); ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[16384]; int n;
                while((n=in.read(buf))!=-1) {
                    if(out.size()+n>16000000) throw new IOException("too large");
                    out.write(buf,0,n);
                }
                return out.toString("UTF-8");
            }
        } finally { c.disconnect(); }
    }
    synchronized String run(String action,String input) throws Exception {
        if(action.equals("off")){ FileOutputStream out=file.startWrite(); file.finishWrite(out); }
        if(action.equals("pair")){
            Uri uri=Uri.parse(input);
            String ip=uri.getPathSegments().get(0),pin=uri.getPathSegments().get(1);
            String secret=new JSONObject(post(ip,pin,uri.getPathSegments().get(2),"pair","{}")).getString("key");
            JSONObject saved=new JSONObject().put("ip",ip).put("pin",pin).put("key",secret);
            FileOutputStream out=file.startWrite();
            try {out.write(saved.toString().getBytes(StandardCharsets.UTF_8)); file.finishWrite(out);}
            catch(IOException e){file.failWrite(out);throw e;}
        }
        if(!action.equals("exchange")) return file.getBaseFile().length()>0?"{\"paired\":true}":"{}";
        JSONObject saved=new JSONObject(new String(file.readFully(),StandardCharsets.UTF_8));
        return post(saved.getString("ip"),saved.getString("pin"),saved.getString("key"),"exchange",input);
    }
}

