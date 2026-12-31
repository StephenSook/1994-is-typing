// The one file on the phone: the entries that wait, and the few small things that outlive the app.
package typing1994

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteException
import android.database.sqlite.SQLiteOpenHelper
import typing1994.logic.Added
import typing1994.logic.Failed
import typing1994.logic.Keep
import typing1994.logic.Kept
import typing1994.logic.LineStore
import typing1994.logic.Step

class Db(context: Context, name: String = "line.db") : SQLiteOpenHelper(context, name, null, 1), Keep {
    init { setWriteAheadLoggingEnabled(false) }

    override fun onConfigure(db: SQLiteDatabase) {
        // Deleted words are written over with zeros, so that they do not stay behind in the free parts of the file.
        db.rawQuery("PRAGMA secure_delete = ON", null).use { it.moveToFirst() }
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE kept (name TEXT PRIMARY KEY, value TEXT NOT NULL)")
        db.execSQL("CREATE TABLE line (n INTEGER PRIMARY KEY AUTOINCREMENT, shop TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, checking INTEGER NOT NULL DEFAULT 0)")
        db.execSQL("CREATE TABLE failed (n INTEGER PRIMARY KEY AUTOINCREMENT, shop TEXT NOT NULL, body TEXT NOT NULL, reason TEXT NOT NULL)")
        // Which number went out with which words. It outlives the entry, so the same number never carries other words.
        db.execSQL("CREATE TABLE used (shop TEXT NOT NULL, id TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY (shop, id))")
    }

    override fun onUpgrade(db: SQLiteDatabase, from: Int, to: Int) = Unit // There is only the first version.

    private fun <T> all(work: SQLiteDatabase.() -> T): T = writableDatabase.run {
        beginTransaction()
        try { work().also { setTransactionSuccessful() } } finally { endTransaction() }
    }

    override fun get(name: String): String? = readableDatabase.rawQuery("SELECT value FROM kept WHERE name = ?", arrayOf(name)).use { if (it.moveToFirst()) it.getString(0) else null }
    override fun set(name: String, value: String): Boolean = try {
        writableDatabase.execSQL("INSERT INTO kept (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value", arrayOf(name, value))
        true
    } catch (_: SQLiteException) {
        false // The phone is full. The one who asked says so.
    }
    override fun remove(name: String) { writableDatabase.delete("kept", "name = ?", arrayOf(name)) }
    override fun clear() { writableDatabase.delete("kept", null, null) }
    override fun write(values: Map<String, String?>): Boolean = try {
        all { for ((name, value) in values) if (value == null) remove(name) else execSQL("INSERT INTO kept (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value", arrayOf(name, value)) }
        true
    } catch (_: SQLiteException) {
        false // Nothing of it was written.
    }

    fun wipe() = all { for (table in TABLES) delete(table, null, null) }

    fun store(shop: String): LineStore = Store(shop)

    private inner class Store(private val shop: String) : LineStore {
        override fun add(id: String, digest: String, body: String): Added = all {
            val before = rawQuery("SELECT digest FROM used WHERE shop = ? AND id = ?", arrayOf(shop, id)).use { if (it.moveToFirst()) it.getString(0) else null }
            if (before != null) return@all if (before == digest) Added.Same else Added.OtherBody
            insertOrThrow("used", null, ContentValues().apply { put("shop", shop); put("id", id); put("digest", digest) })
            insertOrThrow("line", null, ContentValues().apply { put("shop", shop); put("id", id); put("body", body) })
            Added.New
        }

        override fun first(): Kept? = readableDatabase.rawQuery("SELECT n, body, checking FROM line WHERE shop = ? ORDER BY n LIMIT 1", arrayOf(shop))
            .use { if (it.moveToFirst()) Kept(it.getLong(0), it.getString(1), Step.entries.getOrElse(it.getInt(2)) { Step.Ask }) else null }

        override fun mark(n: Long, step: Step) = writableDatabase.execSQL("UPDATE line SET checking = ? WHERE n = ? AND shop = ?", arrayOf<Any>(step.ordinal, n, shop))
        override fun done(n: Long) = writableDatabase.execSQL("DELETE FROM line WHERE n = ? AND shop = ?", arrayOf<Any>(n, shop))

        override fun fail(n: Long, reason: String) = all {
            execSQL("INSERT INTO failed (shop, body, reason) SELECT shop, body, ? FROM line WHERE n = ? AND shop = ?", arrayOf<Any>(reason, n, shop))
            execSQL("DELETE FROM line WHERE n = ? AND shop = ?", arrayOf<Any>(n, shop))
        }

        override fun count(): Int = readableDatabase.rawQuery("SELECT count(*) FROM line WHERE shop = ?", arrayOf(shop)).use { it.moveToFirst(); it.getInt(0) }
        override fun failed(): List<Failed> = readableDatabase.rawQuery("SELECT body, reason FROM failed WHERE shop = ? ORDER BY n", arrayOf(shop))
            .use { c -> buildList { while (c.moveToNext()) add(Failed(c.getString(0), c.getString(1))) } }

        override fun tried(): Map<String, Step> = readableDatabase.rawQuery("SELECT id, checking FROM line WHERE shop = ? AND checking != 0", arrayOf(shop))
            .use { c -> buildMap { while (c.moveToNext()) put(c.getString(0), Step.entries.getOrElse(c.getInt(1)) { Step.Ask }) } }

        override fun forget() = all { for (table in OF_SHOP) delete(table, "shop = ?", arrayOf(shop)) }.let { }
        override fun forgetOthers() = all { for (table in OF_SHOP) delete(table, "shop != ?", arrayOf(shop)) }.let { }
    }

    private companion object {
        val OF_SHOP = listOf("line", "failed", "used")
        val TABLES = OF_SHOP + "kept"
    }
}
