package com.sitetracestation;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.WritableArray;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** All local I/O runs on the station's single database executor. */
final class StationDatabase extends SQLiteOpenHelper {
  private static final String ALIAS = "sitetrace.timed.station.v1";
  private SecretKey key;

  StationDatabase(Context context) {
    super(context, "timed-station-v1.sqlite", null, 2);
  }

  @Override
  public void onCreate(SQLiteDatabase db) {
    db.execSQL("CREATE TABLE station(id INTEGER PRIMARY KEY CHECK(id=1), state BLOB NOT NULL)");
    createFrames(db);
  }

  private static void createFrames(SQLiteDatabase db) {
    db.execSQL(
        "CREATE TABLE frames(attempt TEXT NOT NULL, slot INTEGER NOT NULL CHECK(slot >= 0),"
            + " utc INTEGER NOT NULL, jpeg BLOB NOT NULL, PRIMARY KEY(attempt,slot))");
  }

  @Override
  public void onUpgrade(SQLiteDatabase db, int before, int after) {
    if (before != 1 || after != 2) throw new IllegalStateException("Missing station migration");
    // SQLiteOpenHelper wraps this in a transaction. Preserve encrypted bytes and slot IDs.
    db.execSQL("ALTER TABLE frames RENAME TO frames_v1");
    createFrames(db);
    db.execSQL("INSERT INTO frames(attempt,slot,utc,jpeg) SELECT attempt,slot,utc,jpeg FROM frames_v1");
    db.execSQL("DROP TABLE frames_v1");
  }

  private SecretKey key() throws Exception {
    if (key != null) return key;
    KeyStore store = KeyStore.getInstance("AndroidKeyStore");
    store.load(null);
    key = (SecretKey) store.getKey(ALIAS, null);
    if (key == null) {
      KeyGenerator gen =
          KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
      gen.init(
          new KeyGenParameterSpec.Builder(
                  ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
              .setKeySize(256)
              .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
              .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
              .build());
      key = gen.generateKey();
    }
    return key;
  }

  private byte[] pack(String name, byte[] clear) throws Exception {
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.ENCRYPT_MODE, key());
    cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
    byte[] iv = cipher.getIV(), sealed = cipher.doFinal(clear);
    if (iv.length != 12) throw new IllegalStateException("Unexpected IV size");
    return ByteBuffer.allocate(iv.length + sealed.length).put(iv).put(sealed).array();
  }

  private byte[] open(String name, byte[] sealed) throws Exception {
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Arrays.copyOf(sealed, 12)));
    cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
    return cipher.doFinal(sealed, 12, sealed.length - 12);
  }

  String read() throws Exception {
    try (Cursor c = getReadableDatabase().rawQuery("SELECT state FROM station WHERE id=1", null)) {
      return c.moveToFirst()
          ? new String(open("state", c.getBlob(0)), StandardCharsets.UTF_8)
          : null;
    }
  }

  void write(String json) throws Exception {
    byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
    if (bytes.length > 1400000) throw new IllegalStateException("Local queue full");
    ContentValues values = new ContentValues();
    values.put("id", 1);
    values.put("state", pack("state", bytes));
    if (getWritableDatabase().replaceOrThrow("station", null, values) != 1)
      throw new IllegalStateException("Snapshot not stored");
  }

  WritableArray times(String attempt) {
    WritableArray result = Arguments.createArray();
    try (Cursor c =
        getReadableDatabase()
            .rawQuery(
                "SELECT slot,utc FROM frames WHERE attempt=? ORDER BY slot",
                new String[] {attempt})) {
      int i = 0;
      while (c.moveToNext()) {
        if (c.getInt(0) != i++) throw new IllegalStateException("Missing photo");
        result.pushDouble(c.getLong(1));
      }
    }
    return result;
  }

  private static String[] args(String attempt, int slot) {
    return new String[] {attempt, Integer.toString(slot)};
  }

  long insert(String attempt, int slot, long time, byte[] jpeg) throws Exception {
    SQLiteDatabase db = getWritableDatabase();
    try (Cursor c =
        db.rawQuery("SELECT utc FROM frames WHERE attempt=? AND slot=?", args(attempt, slot))) {
      if (c.moveToFirst()) return c.getLong(0);
    }
    ContentValues values = new ContentValues();
    values.put("attempt", attempt);
    values.put("slot", slot);
    values.put("utc", time);
    values.put("jpeg", pack(attempt + ":" + slot, jpeg));
    db.insertOrThrow("frames", null, values);
    return time;
  }

  byte[] photo(String attempt, int slot) throws Exception {
    try (Cursor c =
        getReadableDatabase()
            .rawQuery("SELECT jpeg FROM frames WHERE attempt=? AND slot=?", args(attempt, slot))) {
      if (!c.moveToFirst()) throw new IllegalStateException("Missing photo");
      return open(attempt + ":" + slot, c.getBlob(0));
    }
  }

  void purge(String attempt) {
    getWritableDatabase().delete("frames", "attempt=?", new String[] {attempt});
  }
}
