// The one file on the phone: the entries that wait, and the few small things that outlive the app.
package typing1994

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteException
import android.database.sqlite.SQLiteOpenHelper
import java.io.File
import java.io.FileOutputStream
import typing1994.logic.Added
import typing1994.logic.Failed
import typing1994.logic.Keep
import typing1994.logic.Kept
import typing1994.logic.LineStore
import typing1994.logic.NoRoom
import typing1994.logic.Step

class Db(context: Context, name: String = FILE) : SQLiteOpenHelper(context, name, null, VERSION), Keep {
    private val path = context.getDatabasePath(name)
    /** While it stands and is not empty, what came out of a book may be shown. */
    private val mark = File(path.path + ".shows")
    /** Set when the mark could be neither deleted nor emptied. Then only this run of the app knows it. */
    private var hidden = false
    override val mayShow get() = !hidden && mark.length() > 0
    override fun show(may: Boolean) {
        // A step can still fail and bring back what it erased, and this file would stay.
        if (may && at.inTransaction()) return
        if (may) hidden = runCatching { mark.writeText("1") }.isFailure
        else if (!mark.delete() && mark.exists()) hidden = runCatching { FileOutputStream(mark).close() }.isFailure
    }
    init { setWriteAheadLoggingEnabled(false) }

    override fun onConfigure(db: SQLiteDatabase) {
        // Deleted words are written over with zeros, so that they do not stay behind in the free parts of the file.
        db.rawQuery("PRAGMA secure_delete = ON", null).use { it.moveToFirst() }
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE kept (name TEXT PRIMARY KEY, value TEXT NOT NULL)")
        db.execSQL("CREATE TABLE line (n INTEGER PRIMARY KEY AUTOINCREMENT, shop TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, checking INTEGER NOT NULL DEFAULT 0, refusal TEXT)")
        db.execSQL("CREATE TABLE failed (n INTEGER PRIMARY KEY AUTOINCREMENT, shop TEXT NOT NULL, id TEXT, body TEXT NOT NULL, reason TEXT NOT NULL)")
        // Which number went out with which words. It outlives the entry, so the same number never carries other words.
        db.execSQL("CREATE TABLE used (shop TEXT NOT NULL, id TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY (shop, id))")
    }

    /** There is no older file of this name. Whoever keeps something else gives the file another name. */
    override fun onUpgrade(db: SQLiteDatabase, from: Int, to: Int) = Unit

    /** Only for tests: called when something stands on the disk for good. A phone can die at each of these moments. */
    internal var written: () -> Unit = {}
    /** Only for tests: a phone that is dead reads and writes nothing more. */
    internal var dead: () -> Boolean = { false }
    /** Only for tests: the disk fails at this write, and that can be in the middle of a step. */
    internal var fails: () -> Boolean = { false }
    private val at: SQLiteDatabase get() { if (dead()) throw SQLiteException("dead"); return writableDatabase }
    /**
     * A phone that takes nothing more still shows what it kept. The helper of Android cannot open such a file for reading alone: it also asks
     * to make the file, and that is a wish to write. So it is opened here, and given back as soon as the file takes something again.
     */
    private val open: SQLiteDatabase @Synchronized get() = try {
        at.also { onlyRead?.close(); onlyRead = null }
    } catch (e: SQLiteException) {
        if (dead()) throw e
        onlyRead ?: readOnly(e).also { onlyRead = it }
    }
    private var onlyRead: SQLiteDatabase? = null
    private fun readOnly(why: SQLiteException): SQLiteDatabase {
        val file = SQLiteDatabase.openDatabase(path.path, null, SQLiteDatabase.OPEN_READONLY)
        if (file.version == VERSION) return file
        file.close()
        throw why
    }
    @Synchronized override fun close() { onlyRead?.close(); onlyRead = null; super.close() }

    override fun <T> step(work: () -> T): T = all { work() }
    private fun <T> all(work: SQLiteDatabase.() -> T): T = try {
        at.run {
            if (fails()) throw SQLiteException("the disk fails")
            beginTransaction()
            val out = try { work().also { setTransactionSuccessful() } } finally { endTransaction() }
            if (!inTransaction()) written()
            out
        }
    } catch (e: SQLiteException) {
        throw NoRoom(e)
    }

    override fun get(name: String): String? = open.rawQuery("SELECT value FROM kept WHERE name = ?", arrayOf(name)).use { if (it.moveToFirst()) it.getString(0) else null }
    override fun set(name: String, value: String): Boolean = write(mapOf(name to value))
    override fun remove(name: String) = all { delete("kept", "name = ?", arrayOf(name)); Unit }
    override fun clear() = all { for (table in TABLES) delete(table, null, null) }
    override fun write(values: Map<String, String?>): Boolean = try {
        all { for ((name, value) in values) if (value == null) delete("kept", "name = ?", arrayOf(name)) else execSQL("INSERT INTO kept (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value", arrayOf(name, value)) }
        true
    } catch (_: NoRoom) {
        false // Nothing of it was written. The one who asked says so.
    }

    fun store(shop: String): LineStore = Store(shop)

    private inner class Store(private val shop: String) : LineStore {
        override fun add(id: String, digest: String, body: String): Added = all {
            val before = rawQuery("SELECT digest FROM used WHERE shop = ? AND id = ?", arrayOf(shop, id)).use { if (it.moveToFirst()) it.getString(0) else null }
            if (before != null) return@all if (before == digest) Added.Same else Added.OtherBody
            insertOrThrow("used", null, ContentValues().apply { put("shop", shop); put("id", id); put("digest", digest) })
            insertOrThrow("line", null, ContentValues().apply { put("shop", shop); put("id", id); put("body", body) })
            Added.New
        }

        override fun first(besides: Set<Long>): Kept? = open.rawQuery("SELECT n, body, checking FROM line WHERE shop = ? ORDER BY n", arrayOf(shop))
            .use { c -> while (c.moveToNext()) if (c.getLong(0) !in besides) return@use Kept(c.getLong(0), c.getString(1), Step.entries.getOrElse(c.getInt(2)) { Step.Ask }); null }

        override fun mark(n: Long, step: Step) = all { execSQL("UPDATE line SET checking = ? WHERE n = ? AND shop = ?", arrayOf<Any>(step.ordinal, n, shop)) }
        override fun done(n: Long) = all { execSQL("DELETE FROM line WHERE n = ? AND shop = ?", arrayOf<Any>(n, shop)) }
        override fun doubt(n: Long, reason: String) = all { execSQL("UPDATE line SET checking = ?, refusal = ? WHERE n = ? AND shop = ?", arrayOf<Any>(Step.Ask.ordinal, reason, n, shop)) }
        override fun refusal(n: Long): String? = open.rawQuery("SELECT refusal FROM line WHERE n = $n AND shop = ?", arrayOf(shop)).use { if (it.moveToFirst()) it.getString(0) else null }
        override fun refuse(id: String, body: String, reason: String) = all { execSQL("INSERT INTO failed (shop, id, body, reason) VALUES (?, ?, ?, ?)", arrayOf(shop, id, body, reason)) }
        override fun forget(id: String) = all { for (table in listOf("line", "failed")) delete(table, "shop = ? AND id = ?", arrayOf(shop, id)) }

        override fun fail(n: Long, reason: String) = all {
            execSQL("INSERT INTO failed (shop, id, body, reason) SELECT shop, id, body, ? FROM line WHERE n = ? AND shop = ?", arrayOf<Any>(reason, n, shop))
            execSQL("DELETE FROM line WHERE n = ? AND shop = ?", arrayOf<Any>(n, shop))
        }

        override fun count(): Int = open.rawQuery("SELECT count(*) FROM line WHERE shop = ?", arrayOf(shop)).use { it.moveToFirst(); it.getInt(0) }
        override fun failed(): List<Failed> = open.rawQuery("SELECT id, body, reason FROM failed WHERE shop = ? ORDER BY n", arrayOf(shop))
            .use { c -> buildList { while (c.moveToNext()) add(Failed(c.getString(0), c.getString(1), c.getString(2))) } }

        override fun steps(): Map<String, Step> = open.rawQuery("SELECT id, checking FROM line WHERE shop = ? ORDER BY n", arrayOf(shop))
            .use { c -> buildMap { while (c.moveToNext()) put(c.getString(0), Step.entries.getOrElse(c.getInt(1)) { Step.Ask }) } }

        override fun forget() = all { for (table in OF_SHOP) delete(table, "shop = ?", arrayOf(shop)) }
    }

    companion object {
        /** The name goes up when something else is kept than before. What the version before kept is deleted whole, before anything is read. */
        const val FILE = "line-2.db"
        fun forgetOlder(context: Context) { for (old in listOf("line.db", "line.db-journal", "line.db-wal", "line.db-shm", "line.db.shows")) context.getDatabasePath(old).delete() }
        private const val VERSION = 1
        private val OF_SHOP = listOf("line", "failed", "used")
        private val TABLES = OF_SHOP + "kept"
    }
}
