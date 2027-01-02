package typing1994

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.work.WorkManager
import java.io.File
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import typing1994.logic.Found
import typing1994.logic.Link
import typing1994.logic.Say
import typing1994.logic.Stake
import typing1994.logic.Step

private const val WHO = "Zebulon Quartermain"
/** What the old program needs beside a name. */
private val NEEDED = mapOf("postcode" to "13010-000", "state" to "sp")

/** The main path and the promises around it, with the real app, its real file and the test shop, on the oldest and on a new Android. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [29, 36], qualifiers = "en-w412dp-h915dp-420dpi")
class WayTest {
    @get:Rule(order = 0) val shop = TestShop()
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()

    private val parts get() = shop.parts
    private val now get() = parts.line.news.value
    private fun word(id: Int, vararg with: Any) = rule.activity.getString(id, *with)
    private fun write(key: String, text: String) = rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-$key"))).performScrollTo().performTextReplacement(text)
    /** A name and everything else that the old program needs. */
    private fun person(name: String) { write("name", name); for ((key, value) in NEEDED) write(key, value) }
    private fun tap(id: Int) = rule.onNodeWithText(word(id)).performClick()
    private fun open() = rule.until("open") { now.link == Link.Open }
    private fun say() = parts.phone.shown?.let { Words(rule.activity).told(now, it, parts.program).say }
    private fun says(what: Say) = rule.until("$what") { say() == what }
    private fun offline(yes: Boolean) { shop.set("""{"net":"${if (yes) "down" else "good"}"}"""); rule.runOnUiThread { parts.line.setOnline(!yes) }; rule.waitForIdle() }
    private fun later(work: suspend () -> Unit) = rule.runOnUiThread { parts.scope.launchIn { try { work() } catch (_: java.io.IOException) { } catch (_: typing1994.logic.UnclearAnswer) { } } }
    /** Every file that this app has on the phone. */
    private fun onPhone(words: String) = rule.activity.run { listOf(File(applicationInfo.dataDir), cacheDir, codeCacheDir, filesDir, noBackupFilesDir, getDatabasePath("test.db").parentFile!!) }.flatMap { it.walk() }.filter(File::isFile).any { it.readBytes().toString(Charsets.ISO_8859_1).contains(words, ignoreCase = true) }

    @Test fun `write, save, see it typed, and the shop has it once`() {
        open()
        person(WHO)
        tap(R.string.buttonMore)
        write("phone", "00195550101")
        tap(R.string.buttonSave)
        says(Say.Saved)
        rule.onNodeWithText("Saved").assertIsDisplayed()
        // Nobody writes the notice again when it changes, so Saved stands there with its time also while the line is open (rule 12).
        fun notice() = LiveUpdate.note(rule.activity, parts, typing1994.logic.LockCard(now.mine.first().id, typing1994.contract.JobState.Saved, 0), now).extras.run { "${getString("android.title")}, ${getString("android.text")}" }
        assertEquals("the control: no time on the screen of the app", null, now.said(now.mine.first().id).before)
        assertTrue(notice(), Regex("Saved, \\d{1,2}:\\d\\d.*").matches(notice()))
        val job = shop.jobs().single()
        assertEquals("saved", job.getValue("state").jsonPrimitive.content)
        assertEquals(mapOf("name" to "ZEBULON QUARTERMAIN", "address" to "", "city" to "", "postcode" to "13010000", "state" to "SP", "phone" to "00195550101", "rg" to "", "cic" to "", "birthday" to "", "group" to "N"), job.getValue("values").jsonObject.mapValues { it.value.jsonPrimitive.content })
        assertEquals(1, shop.asked().count { it.endsWith("/add_job") })
        tap(R.string.buttonUndo)
        rule.until("the question") { rule.onAllNodesWithTextCount(word(R.string.undoAsk)) == 1 }
        tap(R.string.buttonUndo)
        rule.until("two jobs") { shop.jobs().size == 2 && shop.jobs().first().getValue("state").jsonPrimitive.content == "undone" }
        rule.until("it says so") { rule.onAllNodesWithTextCount(word(R.string.undone)) == 1 }
        assertTrue(notice(), Regex("${word(R.string.undone)}, \\d{1,2}:\\d\\d.*").matches(notice()))
        assertEquals("nothing says Saved after an undo", 0, rule.onAllNodesWithTextCount(word(R.string.saved)))
    }

    /** The question of the phone would cover the typing and the word Saved. */
    @Test fun `the phone asks about notes only after the first saved entry is left`() {
        val asked = { shadowOf(rule.activity).lastRequestedPermission?.requestedPermissions?.toList() }
        open()
        person(WHO)
        tap(R.string.buttonSave)
        says(Say.Saved)
        assertNull(asked())
        tap(R.string.buttonAnother)
        rule.waitForIdle()
        assertEquals(if (Build.VERSION.SDK_INT >= 33) listOf(Manifest.permission.POST_NOTIFICATIONS) else null, asked())
        assertEquals(1, parts.phone.finished)
        assertEquals(if (Build.VERSION.SDK_INT >= 33) "1" else null, parts.db.get("asked_notes"))
    }

    @Test fun `each box that 1994 needs asks for itself, and nothing goes out before`() {
        open()
        for (key in listOf("code", "group")) rule.onNode(hasTestTag("box-$key")).assertDoesNotExist()
        tap(R.string.buttonMore)
        for (key in listOf("code", "group")) rule.onNode(hasTestTag("box-$key")).assertDoesNotExist()
        write("city", "Campinas")
        for ((key, value) in mapOf("name" to WHO) + NEEDED) {
            tap(R.string.buttonSave)
            assertNull(parts.phone.shown)
            assertEquals(key, parts.phone.ask.key)
            write(key, value)
        }
        assertEquals(0, now.unanswered)
        assertTrue(shop.jobs().isEmpty() && shop.asked().none { it.endsWith("/add_job") })
        tap(R.string.buttonSave)
        says(Say.Saved)
    }

    @Test fun `an entry of an older app without such a box comes back into the form on Try again`() {
        open()
        val old = typing1994.logic.Mine("7f1c1f0e-3f5c-4d7a-9a43-0c5a3f1f0a09", typing1994.contract.JobKind.Add, "customer", 1, mapOf("name" to WHO), mapOf("name" to "ZEBULON QUARTERMAIN"), shopId = now.shopId)
        typing1994.logic.Session(parts.db, shop.safe, System::currentTimeMillis, parts.db::store, { "x" }, parts.form).remember(old)
        rule.until("the first picture") { now.page?.needSnapshot == false }
        // The line reads its list again with every word that it writes, and this entry came past it.
        rule.runOnUiThread { parts.line.note(old, "seen"); parts.line.look(); parts.phone.show(old.id); parts.phone.tryAgain(old) }
        rule.until("the shop does not know it, ${parts.phone.trouble} ${shop.asked()}") { parts.phone.ask.key != null }
        assertNull(parts.phone.shown)
        assertEquals("postcode", parts.phone.ask.key)
        assertEquals(WHO, parts.phone.draft.values["name"])
        assertEquals(0, now.unanswered)
        assertTrue(shop.asked().none { it.endsWith("/add_job") })
    }

    @Test fun `a forgotten entry of an older app without such a box never goes out as it is`() {
        open()
        val facts = typing1994.logic.Facts(3, typing1994.contract.JobState.SetAside, 1)
        val old = typing1994.logic.Mine("7f1c1f0e-3f5c-4d7a-9a43-0c5a3f1f0a09", typing1994.contract.JobKind.Add, "customer", 1, mapOf("name" to WHO), mapOf("name" to "ZEBULON QUARTERMAIN"), shopId = now.shopId, facts = facts)
        typing1994.logic.Session(parts.db, shop.safe, System::currentTimeMillis, parts.db::store, { "x" }, parts.form).remember(old)
        rule.until("the first picture") { now.page?.needSnapshot == false }
        rule.runOnUiThread { parts.line.note(old, "seen"); parts.line.look(); parts.phone.show(old.id) }
        // The note wishes for a new picture, and that one does not name the entry.
        rule.until("the shop forgot it") { now.isForgotten(old.id) }
        rule.runOnUiThread { parts.phone.ask(now.mine.single { it.id == old.id }) }
        rule.until("the question") { parts.phone.mayDouble }
        rule.runOnUiThread { parts.phone.typeTwice(now.mine.single { it.id == old.id }) }
        rule.until("the box asks") { parts.phone.ask.key != null }
        assertEquals("postcode" to WHO, parts.phone.ask.key to parts.phone.draft.values["name"])
        assertTrue(shop.asked().none { it.endsWith("/add_job") })
    }

    @Test fun `a letter that 1994 does not have is changed with one tap`() {
        open()
        write("name", "Mari\u0142a")
        rule.onNodeWithText(Words(rule.activity).t(R.string.buttonUse, "l")).performClick()
        assertEquals("Marila", parts.phone.draft.values["name"])
        rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-name")) and androidx.compose.ui.test.hasText("Marila")).assertExists()
    }

    /** The box would go from under the finger, and the keyboard with it. */
    @Test fun `a box behind More stays when what was wrong in it is right`() {
        open()
        tap(R.string.buttonMore)
        write("city", "S\u0142a")
        tap(R.string.buttonMore)
        rule.onNode(hasTestTag("box-city")).assertExists()
        rule.onNode(hasTestTag("box-address")).assertExists()
        write("city", "Sla")
        rule.onNode(hasTestTag("box-city")).assertExists()
        // A tap puts them away, because nothing is wrong any more.
        tap(R.string.buttonMore)
        rule.onNode(hasTestTag("box-city")).assertDoesNotExist()
    }

    @Test fun `an answer that gets lost or cannot be read does not make a second record`() {
        open()
        for (net in listOf("unclear", "garbled")) {
            shop.set("""{"reset":true,"net":"$net"}""")
            val before = shop.jobs().size
            person(WHO)
            tap(R.string.buttonSave)
            rule.until("it arrived") { shop.jobs().size == before + 1 }
            shop.set("""{"net":"good"}""")
            says(Say.Saved)
            rule.until("nothing waits") { now.unanswered == 0 }
            assertEquals(net, before + 1, shop.jobs().size)
            assertEquals("$net: ${shop.asked()}", 1, shop.asked().count { it.endsWith("/add_job") })
            tap(R.string.buttonAnother)
        }
    }

    @Test fun `without a network it waits and says so, then goes out`() {
        open()
        offline(true)
        person(WHO)
        tap(R.string.buttonSave)
        says(Say.WaitingOnPhone)
        assertTrue(onPhone(WHO))
        assertTrue(shop.jobs().isEmpty())
        offline(false)
        says(Say.Saved)
        assertEquals(1, shop.jobs().size)
    }

    @Test fun `delete warns with the number of unsent entries and then nothing is left`() {
        open()
        offline(true)
        person(WHO)
        tap(R.string.buttonSave)
        says(Say.WaitingOnPhone)
        shop.set("""{"net":"good"}""")
        tap(R.string.buttonAnother)
        rule.onNodeWithText(word(R.string.buttonMore)).performClick()
        rule.onNodeWithText(word(R.string.settings)).performScrollTo().performClick()
        tap(R.string.deleteAll)
        rule.onNodeWithText(word(R.string.leaveUnsent, 1)).assertIsDisplayed()
        // Something of an entry on the lock screen.
        val app = rule.activity.application
        shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val shade = app.getSystemService(NotificationManager::class.java)
        val card = typing1994.logic.LockCard(now.mine.first().id, typing1994.contract.JobState.Waiting, 0)
        LiveUpdate.show(app, LiveUpdate.note(app, parts, card, now))
        assertEquals(1, shade.activeNotifications.size)
        assertFalse("no words of a customer", shade.activeNotifications.single().notification.toString().plus(shade.activeNotifications.single().notification.extras).contains("Zebulon"))
        tap(R.string.buttonDelete)
        rule.until("empty") { !onPhone(WHO) && now.mine.isEmpty() }
        // The words are gone first. The shop and the lock screen come a moment after them, and on a slow computer that moment is long.
        rule.until("the shop was told") { shop.asked().any { it.endsWith("/end_guest_shop") } }
        rule.until("nothing on the lock screen") { shade.activeNotifications.isEmpty() }
        assertEquals("told once", 1, shop.asked().count { it.endsWith("/end_guest_shop") })
        assertTrue(shop.jobs().isEmpty())
    }

    @Test fun `delete reaches everything, and the next entry comes from a new phone`() {
        open()
        person(WHO)
        tap(R.string.buttonSave)
        says(Say.Saved)
        val old = shop.devices().single()
        val at = parts.db.get("shop")!!
        val shopId = kotlinx.serialization.json.Json.parseToJsonElement(at).jsonObject.getValue("shopId").jsonPrimitive.content
        val credential = shop.credentials().single()
        assertFalse("sealed", onPhone(credential))
        // Saved can come over the live line before the answer to the send is written down, and below the first of the line is taken.
        rule.until("nothing waits") { now.unanswered == 0 }
        offline(true)
        // One that waits, one that must be read back and one that was refused, as the line writes them.
        parts.db.store(shopId).run {
            add("a", "a", """{"id":"a","name":"$WHO"}"""); fail(first()!!.n, "22000")
            add("b", "b", """{"id":"b","name":"$WHO"}"""); mark(first()!!.n, Step.Ask)
        }
        tap(R.string.buttonAnother)
        person("$WHO again")
        tap(R.string.buttonSave)
        says(Say.WaitingOnPhone)
        tap(R.string.buttonAnother)
        write("name", "$WHO draft")
        rule.waitForIdle()
        rule.runOnUiThread { parts.phone.hold() }
        val app = rule.activity.application
        shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val shade = app.getSystemService(NotificationManager::class.java)
        LiveUpdate.show(app, LiveUpdate.note(app, parts, typing1994.logic.LockCard(now.mine.first().id, typing1994.contract.JobState.Waiting, 0), now))
        SendLater.plan(app)
        File(app.cacheDir, "probe").writeText("the walk below sees the caches")
        for (words in listOf("the walk below sees", old, shopId, "$WHO draft", "$WHO again")) assertTrue(words, onPhone(words))
        for (table in listOf("line", "failed", "used", "kept")) assertTrue(table, rows(table) > 0)

        shop.set("""{"net":"good"}""")
        settings(R.string.deleteAll)
        tap(R.string.buttonDelete)
        rule.until("empty") { !now.shop && now.mine.isEmpty() && rows("kept") == 0 }

        rule.until("nothing on the lock screen") { shade.activeNotifications.isEmpty() }
        for (table in listOf("line", "failed", "used", "kept")) assertEquals(table, 0, rows(table))
        for (words in listOf(WHO, old, shopId, credential)) assertFalse(words, onPhone(words))
        assertNull("the key in the safe", shop.safe.key)
        now.run { assertTrue(entries.isEmpty() && failed.isEmpty() && page == null && unanswered == 0 && stake == Stake() && shopName == null) }
        parts.phone.let { assertTrue(it.draft.isEmpty && it.shown == null && it.unused == null) }
        assertEquals(0, shade.activeNotifications.size)
        assertNull("the service of the lock screen", shadowOf(app).nextStartedService.takeIf { parts.following })
        assertTrue(WorkManager.getInstance(app).getWorkInfosForUniqueWork("send").get().all { it.state.isFinished })
        rule.runOnUiThread { parts.phone.hold() }
        assertFalse("nor does the form write it back", onPhone(WHO))
        rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-name"))).assert(!androidx.compose.ui.test.hasText(WHO, substring = true))

        rule.runOnUiThread { parts.line.setOnline(true) }
        person("Next Person")
        tap(R.string.buttonSave)
        rule.until("the new one is there") { shop.devices().isNotEmpty() }
        assertNotEquals(old, shop.devices().single())
    }
    private fun rows(table: String) = parts.db.readableDatabase.rawQuery("SELECT count(*) FROM $table", null).use { it.moveToFirst(); it.getInt(0) }

    @Test fun `deleted while a send is on its way, and nothing comes back whatever the answer is`() {
        for (answer in listOf("good", "down", "unclear")) {
            rule.runOnUiThread { parts.line.look() }
            open()
            shop.set("""{"reset":true,"net":"slow","slow":0.4}""")
            person(WHO)
            tap(R.string.buttonSave)
            rule.until("it is on its way") { shop.asked().any { it.endsWith("/add_job") } }
            assertTrue(onPhone(WHO))
            later { parts.deleteEverything(parts.phone.everything()!!) }
            shop.set("""{"net":"$answer"}""")
            val end = System.nanoTime() + 1_500_000_000L
            rule.until("a while") { System.nanoTime() > end }
            if (answer == "down") { shop.set("""{"net":"good"}"""); later { parts.deleteEverything(parts.phone.everything()!!) }; rule.until("asked again") { now.mine.isEmpty() } }
            rule.until("the way back is over: $answer") { !onPhone(WHO) }
            assertTrue(answer, now.mine.isEmpty())
            val app = rule.activity.applicationContext
            assertTrue("nothing in the work of the phone", WorkManager.getInstance(app).getWorkInfosForUniqueWork("send").get().all { it.state.isFinished && it.outputData.keyValueMap.isEmpty() && it.progress.keyValueMap.isEmpty() })
            assertEquals("nothing on the lock screen", 0, app.getSystemService(NotificationManager::class.java).activeNotifications.size)
        }
    }

    @Test fun `joining another shop asks about both kinds of entries, and the entry of this shop never goes there`() {
        open()
        offline(true)
        person(WHO)
        tap(R.string.buttonSave)
        says(Say.WaitingOnPhone)
        val first = parts.db.get("shop")
        assertEquals(1, now.stake!!.let { it.never + it.unknown })
        shop.set("""{"net":"good"}""")
        later { parts.phone.join("invitation-of-another-shop", false, parts.phone.leaving()!!) }
        rule.until("the other shop") { parts.db.get("shop") != first && parts.db.get("shop") != null }
        rule.runOnUiThread { parts.line.setOnline(true) }
        open()
        assertEquals(0, now.unanswered)
        assertFalse(onPhone(WHO.uppercase()))
        assertTrue(shop.jobs().isEmpty())
        assertNotEquals(first, parts.db.get("shop"))
    }

    /** The apps of earlier tests still look for their own shop, and the system gives an address out again. So a stranger may knock here first. */
    @Test fun `an answer that never ends is cut off, and says nothing about the entry`() {
        val far = java.net.ServerSocket(0)
        val mine = java.util.UUID.randomUUID().toString()
        val hungUp = java.util.concurrent.CountDownLatch(1)
        fun answer(s: java.net.Socket) = s.use {
            if (s.getInputStream().bufferedReader().readLine()?.contains(mine) != true) return@use
            val out = s.getOutputStream()
            out.write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n".toByteArray())
            try { while (true) out.write(ByteArray(65536) { ' '.code.toByte() }) } catch (_: java.io.IOException) { hungUp.countDown() }
        }
        kotlin.concurrent.thread(isDaemon = true) {
            try { while (true) far.accept().let { s -> kotlin.concurrent.thread(isDaemon = true) { answer(s) } } } catch (_: java.io.IOException) { }
        }
        java.net.Socket("127.0.0.1", far.localPort).use {
            val reply = kotlinx.coroutines.runBlocking { Net(parts.scope).call("GET", "http://127.0.0.1:${far.localPort}/$mine", emptyMap(), null) }
            assertTrue(reply.body.length > typing1994.contract.LONGEST_ANSWER)
        }
        assertTrue("it hung up", hungUp.await(5, java.util.concurrent.TimeUnit.SECONDS))
        far.close()
    }

    private fun restarted() = Parts(rule.activity.applicationContext, null, "test.db", shop.safe)

    @Test fun `after a restart the form shows the entry that went out, and no second draft of it`() {
        open()
        offline(true)
        person(WHO)
        rule.runOnUiThread { parts.phone.hold() } // The app was hidden once while the form was being filled in.
        tap(R.string.buttonSave)
        rule.waitForIdle()
        val again = restarted() // Killed here, without going out of sight first.
        assertEquals(parts.phone.shown, again.phone.shown)
        assertTrue("${again.phone.draft}", again.phone.draft.isEmpty)
        again.db.close()
    }

    @Test fun `Change it after a refused change is still a change of the same record, as the person saw it`() {
        open()
        val seen = typing1994.contract.RecordRow(41, parts.form.id, "7", 3, "a".repeat(64), mapOf("name" to "OLD NAME", "city" to "CAMPINAS"), "c".repeat(64))
        rule.runOnUiThread {
            parts.phone.open(Found(seen, now.shopId!!, now.turn, now.rights)); parts.phone.change("name", WHO)
            shop.set("""{"net":"refuse"}""")
            assertTrue(parts.phone.save(Words(rule.activity).reader))
            val entry = now.mine.single { it.id == parts.phone.shown }
            parts.phone.changeIt(entry)
            assertEquals("it can still be typed in, so its words are not used twice", entry.id, parts.phone.shown)
        }
        rule.until("refused") { now.mine.single().id in now.failed }
        rule.runOnUiThread {
            val entry = now.mine.single()
            parts.phone.changeIt(entry)
            // At once and without the network, and with the version that the person had seen.
            assertNull(parts.phone.shown)
            assertEquals(seen, parts.phone.draft.row)
            assertEquals(mapOf("name" to WHO, "city" to "CAMPINAS"), parts.phone.draft.values)
            assertTrue(parts.phone.save(Words(rule.activity).reader))
            val next = now.mine.single { it.id == parts.phone.shown }
            assertNotEquals(entry.id, next.id)
            assertEquals(typing1994.contract.JobKind.Edit, next.kind)
            assertEquals(typing1994.contract.EditsRow("7", 3, "a".repeat(64)), next.row)
            // Taking back an entry is no entry that could go out once more.
            parts.phone.tryAgain(next.copy(kind = typing1994.contract.JobKind.Undo, row = null))
            assertEquals("the refused one made room", 1, now.mine.size)
        }
    }

    @Test fun `on a full phone the words stay in the form and nothing is said to be kept`() {
        open()
        person(WHO)
        parts.db.writableDatabase.execSQL("CREATE TRIGGER full BEFORE INSERT ON kept WHEN NEW.name = 'waiting' BEGIN SELECT RAISE(ABORT, 'full'); END")
        tap(R.string.buttonSave)
        rule.waitForIdle()
        assertNull(parts.phone.shown)
        assertEquals(WHO, parts.phone.draft.values["name"])
        assertEquals(Trouble.Full, parts.phone.trouble)
        assertTrue(now.mine.isEmpty())
        assertTrue(shop.jobs().isEmpty())
    }

    private var hold: (String) -> Unit = {}
    private fun camera() { shadowOf(rule.activity.application).grantPermissions(android.Manifest.permission.CAMERA); parts.eye = { hold = it } }
    private fun held(code: String) { rule.waitForIdle(); rule.runOnUiThread { hold(code) }; val end = System.nanoTime() + 200_000_000L; rule.until("it is drawn") { System.nanoTime() > end } }
    private fun settings(id: Int) { tap(R.string.buttonMore); rule.onNodeWithText(word(R.string.settings)).performScrollTo().performClick(); rule.onNodeWithText(word(id)).performScrollTo().performClick(); rule.waitForIdle() }
    private val sticker = "https://1994.example/join#" + "s".repeat(24)
    private fun joins() = shop.asked().count { it.endsWith("/join_guest_shop") }

    @Test fun `a sticker with an invitation cannot move the phone while it scans for a box`() {
        camera(); open()
        write("name", WHO)
        val before = parts.db.get("shop")
        rule.onNodeWithContentDescription(word(R.string.scan)).performClick()
        held(sticker)
        rule.activity.picture("large", "28-stray")
        rule.onNodeWithText(word(R.string.scanInvitation)).assertIsDisplayed()
        rule.activity.picture("large", "28-stray")
        assertEquals(0, rule.onAllNodesWithTextCount(word(R.string.buttonJoin)))
        held(sticker) // Again and again, as a camera does.
        assertEquals(0, joins())
        assertEquals(before, parts.db.get("shop"))
        assertEquals(mapOf("name" to WHO), parts.phone.draft.values.filterValues { it.isNotEmpty() })
        rule.onNodeWithText(word(R.string.buttonRetry)).performClick()
        held("1994 Ltd")
        rule.onNodeWithText("1994 Ltd").assertIsDisplayed()
    }

    @Test fun `an invitation waits for a tap, back changes nothing, and a joined shop is named on the form`() {
        camera(); open()
        offline(true)
        person(WHO)
        tap(R.string.buttonSave)
        says(Say.WaitingOnPhone)
        shop.set("""{"net":"good"}""")
        tap(R.string.buttonAnother)
        val own = now.shopName!!
        val before = parts.db.get("shop")
        settings(R.string.join)
        for (bad in listOf("4006381333931", sticker.replace("https", "http"), sticker.replace("1994.example", "other.example"), sticker.substringBefore('#') + "#")) {
            held(bad)
            rule.onNodeWithText(word(R.string.scanNoInvitation)).assertIsDisplayed()
            assertEquals(0, rule.onAllNodesWithTextCount(word(R.string.joinAsk)))
        }
        held(sticker)
        rule.activity.picture("large", "26-join")
        for (line in listOf(Words(rule.activity).t(R.string.joinHint, own), word(R.string.joinNew), word(R.string.joinNameless), word(R.string.leaveUnsent, 1))) rule.onNodeWithText(line).assertIsDisplayed()
        val end = System.nanoTime() + 1_000_000_000L
        rule.until("a while") { System.nanoTime() > end }
        assertEquals("nothing is asked before the tap", 0, joins())
        rule.onNodeWithText(word(R.string.back)).performClick()
        rule.waitForIdle()
        assertEquals(before, parts.db.get("shop"))
        assertEquals(1, now.stake!!.never)
        assertTrue(onPhone(WHO))
        assertEquals(0, joins())

        held(sticker)
        tap(R.string.buttonJoin)
        rule.until("joined, and back on the form") { now.joined && rule.onAllNodesWithTextCount(word(R.string.joinAsk)) == 0 }
        assertEquals(1, joins())
        rule.onNodeWithText(Words(rule.activity).t(R.string.joinedShop, now.shopName!!)).assertIsDisplayed()
        assertNotEquals(own, now.shopName)
        write("name", "Someone")
        rule.onNodeWithText(Words(rule.activity).t(R.string.joinedShop, now.shopName!!)).assertIsDisplayed()
        rule.activity.picture("large", "27-joined")
    }

    @Test fun `a code typed by hand is only the token, and it waits for the same tap`() {
        camera(); open()
        val before = parts.db.get("shop")
        settings(R.string.join)
        rule.onNodeWithText(word(R.string.buttonJoin)).assertIsNotEnabled()
        rule.activity.picture("large", "29-by-hand")
        for (bad in listOf(sticker, "short")) {
            rule.onNode(hasSetTextAction()).performTextReplacement(bad)
            tap(R.string.buttonJoin)
            rule.onNodeWithText(word(R.string.scanNoInvitation)).assertIsDisplayed()
            rule.onNode(hasSetTextAction() and androidx.compose.ui.test.hasText(bad)).assertExists()
        }
        rule.onNode(hasSetTextAction()).performTextReplacement(" " + "s".repeat(24))
        tap(R.string.buttonJoin)
        rule.onNodeWithText(word(R.string.joinAsk)).assertIsDisplayed()
        assertEquals(0, joins())
        assertEquals(before, parts.db.get("shop"))
        tap(R.string.buttonJoin)
        rule.until("joined") { now.joined }
        assertEquals(1, joins())
    }

    @Test fun `an ended shop warns before its entries go`() {
        open()
        offline(true)
        person(WHO)
        tap(R.string.buttonSave)
        says(Say.WaitingOnPhone)
        // One that was refused before is still here too.
        parts.db.store(now.shopId!!).refuse("7f1c1f0e-3f5c-4d7a-9a43-0c5a3f1f0a08", "{}", "23514")
        shop.set("""{"net":"good","door":"ended","cut":true}""")
        rule.runOnUiThread { parts.line.setOnline(true) }
        rule.until("ended") { now.link == Link.Ended }
        rule.runOnUiThread { parts.phone.another() }
        shop.set("""{"door":"aws"}""")
        val goes = parts.phone.leaving()!!
        assertEquals(1, goes.stake.refused)
        val before = now.shopId
        tap(R.string.buttonReload)
        for (line in Words(rule.activity).goes(goes)) rule.onNodeWithText(line).assertIsDisplayed()
        assertEquals("nothing goes before the second tap", before, now.shopId)
        tap(R.string.buttonDelete)
        open()
        assertEquals(0, now.unanswered)
    }

    @Test fun `what is half written survives the end of the app`() {
        open()
        write("name", WHO)
        rule.waitForIdle()
        rule.activityRule.scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED)
        val again = Parts(rule.activity.applicationContext as Context, null, "test.db", shop.safe)
        assertEquals(WHO, again.phone.draft.values["name"])
        again.db.close()
    }

    @Test fun `an empty message cannot fill the form, a real one does`() {
        open()
        tap(R.string.buttonMore)
        rule.onNodeWithText(word(R.string.buttonPaste)).performScrollTo().performClick()
        rule.onNodeWithText(word(R.string.buttonFill)).assertIsNotEnabled()
        rule.onNode(hasSetTextAction()).performTextReplacement("Name: $WHO\nPhone: 0019 555 0101")
        rule.onNodeWithText(word(R.string.buttonFill)).assertIsEnabled().performClick()
        assertEquals(WHO, parts.phone.draft.values["name"])
        assertTrue(shop.jobs().isEmpty())
    }
}

/** An entry from before there was a shop, and a person who does not want to give it to the shop of somebody else. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [29, 36], qualifiers = "en-w412dp-h915dp-420dpi")
class HeldTest {
    @get:Rule(order = 0) val shop = TestShop(net = "down")
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()
    private val now get() = shop.parts.line.news.value
    private fun tap(id: Int) = rule.onNodeWithText(rule.activity.getString(id)).assertIsDisplayed().performClick()

    private fun refused() {
        for ((key, value) in mapOf("name" to WHO) + NEEDED) rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-$key"))).performScrollTo().performTextReplacement(value)
        rule.onNodeWithText(rule.activity.getString(R.string.buttonSave)).performClick()
        rule.until("kept") { now.waiting == 1 }
        shop.set("""{"net":"good"}""")
        rule.runOnUiThread { shop.parts.scope.launchIn { shop.parts.line.join("invitation-of-another-shop", false) } }
        rule.until("the other shop") { now.link == Link.Open }
        rule.until("it stays") { now.held == 1 }
        assertTrue(shop.jobs().isEmpty())
    }

    @Test fun `thrown away only after a question`() {
        refused()
        rule.activity.picture("large", "26-held")
        tap(R.string.buttonDelete)
        rule.onNodeWithText(rule.activity.getString(R.string.leaveUnsent, 1)).assertIsDisplayed()
        tap(R.string.buttonKeep)
        assertEquals(1, now.held)
        tap(R.string.buttonDelete); tap(R.string.buttonDelete)
        rule.until("gone") { now.held == 0 && now.mine.isEmpty() }
        assertTrue(shop.jobs().isEmpty())
    }

    @Test fun `sent to the shop of now only with a tap`() {
        refused()
        tap(R.string.buttonNewShop)
        rule.until("typed") { shop.jobs().size == 1 }
        assertEquals(0, now.held)
    }
}

/** Notes what the app tells the system about its picture among the last apps. */
@org.robolectric.annotation.Implements(android.app.Activity::class)
class WatchedActivity : org.robolectric.shadows.ShadowActivity() {
    @org.robolectric.annotation.Implementation(minSdk = 33) fun setRecentsScreenshotEnabled(yes: Boolean) { recents += yes }
    companion object { val recents = mutableListOf<Boolean>() }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33, 36], shadows = [WatchedActivity::class])
class LastAppsTest {
    @get:Rule(order = 0) val shop = TestShop(before = { WatchedActivity.recents.clear() })
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()

    @Test fun `the picture among the last apps shows no customer, and a normal picture is still allowed`() {
        rule.waitForIdle()
        assertEquals(listOf(false), WatchedActivity.recents)
        assertEquals(0, rule.activity.window.attributes.flags and android.view.WindowManager.LayoutParams.FLAG_SECURE)
    }
}

/** A build without addresses, as it is until the backend is live. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "en-w412dp-h915dp-420dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class NotConnectedTest {
    @get:Rule(order = 0) val shop = TestShop(connected = false)
    @get:Rule(order = 1) val rule = createAndroidComposeRule<MainActivity>()

    @Test fun `it says so plainly and keeps the entry`() {
        rule.onNodeWithText(rule.activity.getString(R.string.notConnected)).assertIsDisplayed()
        for ((key, value) in mapOf("name" to WHO) + NEEDED) rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("box-$key"))).performTextReplacement(value)
        rule.onNodeWithText(rule.activity.getString(R.string.buttonSave)).performClick()
        rule.waitForIdle()
        rule.activity.picture("large", "25-not-connected")
        assertEquals(1, shop.parts.line.news.value.waiting)
        assertTrue(shop.asked().isEmpty())
        assertEquals(0, rule.onAllNodesWithTextCount("Saved"))
        val again = Parts(rule.activity.applicationContext, null, "test.db", shop.safe)
        assertEquals(1, again.line.news.value.waiting)
        again.db.close()
    }
}
