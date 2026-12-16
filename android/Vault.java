package app.atlet.personal;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import static java.nio.charset.StandardCharsets.UTF_8;

final class Vault {
    private static final String NAME = "atlet.garmin";
    private final SharedPreferences prefs;
    Vault(Context context) { prefs = context.getSharedPreferences(NAME, Context.MODE_PRIVATE); }
    boolean connected() { return prefs.contains("key"); }

    private SecretKey secret(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!create || store.containsAlias(NAME)) return (SecretKey) store.getKey(NAME, null);
        KeyGenerator generator = KeyGenerator.getInstance("AES", "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(NAME,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
        return generator.generateKey();
    }
    void write(String key) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, secret(true));
        String encrypted = Base64.encodeToString(c.doFinal(key.getBytes(UTF_8)), Base64.NO_WRAP);
        if (!prefs.edit().putString("iv", Base64.encodeToString(c.getIV(), Base64.NO_WRAP))
                .putString("key", encrypted).commit()) throw new java.io.IOException();
    }
    String read() throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, secret(false), new GCMParameterSpec(128,
            Base64.decode(prefs.getString("iv",""), Base64.NO_WRAP)));
        return new String(c.doFinal(Base64.decode(prefs.getString("key",""), Base64.NO_WRAP)), UTF_8);
    }
    boolean clear() { return prefs.edit().clear().commit(); }
}
