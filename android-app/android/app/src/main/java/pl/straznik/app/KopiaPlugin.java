package pl.straznik.app;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Kopia ustawień w pliku (1.8.27, zgłoszenie z FB). WebView Androida nie pobiera plików
 * blob:, więc strona oddaje gotowy JSON tutaj: zapis do pamięci podręcznej aplikacji
 * (katalog cache/kopia/, udostępniany przez FileProvider ścieżką „kopia”) i systemowe
 * okno udostępniania — Dysk, e-mail do siebie, Pliki. Nic nie idzie na serwer.
 *
 * Treść składa i sprawdza frontend (kopia.js); tutaj tylko twarde granice: rozmiar,
 * bezpieczna nazwa pliku, jeden plik w katalogu (poprzednia kopia jest kasowana, żeby
 * stare adresy miejsc nie zalegały w pamięci podręcznej).
 *
 * Odczyt pliku nie potrzebuje wtyczki: &lt;input type="file"&gt; obsługuje
 * BridgeWebChromeClient Capacitora (systemowy wybór pliku, ACTION_GET_CONTENT).
 *
 * Ta sama nazwa i metoda („StraznikKopia”.udostepnij) to punkt rozszerzenia dla iOS.
 */
@CapacitorPlugin(name = "StraznikKopia")
public class KopiaPlugin extends Plugin {

    /** Ten sam limit co przy wczytywaniu (kopia.js MAKS_BAJTOW). */
    static final int MAKS_BAJTOW = 2 * 1024 * 1024;
    static final String KATALOG = "kopia";

    /** Nazwa pliku: tylko litery ASCII, cyfry, kropka, myślnik i podkreślenie; zawsze .json. */
    static String bezpiecznaNazwa(String nazwa) {
        String n = nazwa == null ? "" : nazwa.replaceAll("[^A-Za-z0-9._-]", "");
        while (n.startsWith(".")) n = n.substring(1);
        if (n.toLowerCase(java.util.Locale.ROOT).endsWith(".json")) n = n.substring(0, n.length() - 5);
        if (n.isEmpty()) n = "straznik-ustawienia";
        if (n.length() > 80) n = n.substring(0, 80);
        return n + ".json";
    }

    @PluginMethod
    public void udostepnij(PluginCall call) {
        String tresc = call.getString("tresc");
        if (tresc == null || tresc.isEmpty()) { call.reject("brak treści kopii"); return; }
        byte[] bajty = tresc.getBytes(StandardCharsets.UTF_8);
        if (bajty.length > MAKS_BAJTOW) { call.reject("kopia większa niż 2 MB"); return; }
        String nazwa = bezpiecznaNazwa(call.getString("nazwa"));
        String tytul = call.getString("tytul", "Strażnik");
        Context c = getContext();
        try {
            File katalog = new File(c.getCacheDir(), KATALOG);
            if (!katalog.isDirectory() && !katalog.mkdirs()) throw new java.io.IOException("brak katalogu kopii");
            File[] stare = katalog.listFiles();
            if (stare != null) for (File f : stare) f.delete();
            File plik = new File(katalog, nazwa);
            try (FileOutputStream out = new FileOutputStream(plik)) { out.write(bajty); }
            Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".fileprovider", plik);
            Intent wyslij = new Intent(Intent.ACTION_SEND)
                .setType("application/json")
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            // ClipData: bez niej część aplikacji w oknie wyboru nie dostaje prawa odczytu
            wyslij.setClipData(ClipData.newRawUri(nazwa, uri));
            Intent wybor = Intent.createChooser(wyslij, tytul)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().runOnUiThread(() -> {
                try {
                    getActivity().startActivity(wybor);
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    ret.put("nazwa", nazwa);
                    call.resolve(ret);
                } catch (Exception e) {
                    call.reject("Nie udało się otworzyć udostępniania", e);
                }
            });
        } catch (Exception e) {
            call.reject("Nie udało się zapisać kopii", e);
        }
    }
}
