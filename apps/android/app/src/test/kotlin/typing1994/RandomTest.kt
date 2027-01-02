// Random days of one phone, on the real storage, against a small shop that is the truth. After every step the promises of
// docs/spikes/android.md are held against that truth. The same walk as apps/ios/Kit/Tests/KitTests/RandomTests.swift.
//
//   RUNS=5000 FIRST=1 ./gradlew :app:testDebugUnitTest --tests '*RandomTest'      more of them
//   RUNS=1 FIRST=77 TALK=1 ./gradlew :app:testDebugUnitTest --tests '*RandomTest'   one of them, with every step
package typing1994

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import typing1994.contract.JobKind
import typing1994.contract.JobState
import typing1994.contract.UndoPreview
import typing1994.logic.Link
import typing1994.logic.Mine
import typing1994.logic.Reader
import typing1994.logic.Say
import typing1994.logic.Step

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = Application::class)
class RandomTest {
    @Test fun `no day breaks a promise`() {
        val context = ApplicationProvider.getApplicationContext<Application>()
        val env = System.getenv()
        val runs = env["RUNS"]?.toInt() ?: 400
        val first = env["FIRST"]?.toLong() ?: 1
        val bad = sortedMapOf<String, MutableList<Long>>()
        val seen = sortedMapOf<String, Int>()
        var steps = 0
        val at = sortedMapOf<String, Long>()
        // These days hold what happens on few days only. Every longer run plays them too, so "never happened" is a fault of the walk and no bad luck.
        val days = first until first + runs
        for (seed in days + (if (runs >= 60) listOf(15L, 16L, 21L, 34L, 48L, 79L, 108L, 138L) else emptyList()).filter { it !in days }) {
            val walk = Walk(Day(context, seed, env["TALK"] != null))
            walk.run()?.let { bad.getOrPut(it) { mutableListOf() } += seed }
            steps += walk.day.steps
            for ((what, n) in walk.day.seen) { seen[what] = (seen[what] ?: 0) + n; at.putIfAbsent(what, seed) }
            walk.day.clear()
        }
        val sum = "RANDOM runs $runs steps $steps seen $seen"
        println(sum)
        if (env["TALK"] != null) println("RANDOM first seen in $at")
        assertTrue(sum + bad.map { (what, seeds) -> "\n$what: ${seeds.size} runs, seeds ${seeds.take(12)}" }.joinToString(""), bad.isEmpty())
        // A walk that never gets anywhere would find nothing either.
        assertTrue(steps >= runs * 25)
        if (runs >= 60) for (what in listOf("saved", "join", "kill in a write", "lost answer", "full", "undone", "wrong receipt", "older snapshot", "asked before a second one", "old words asked first", "draft came back",
            "a forgotten number went again", "a box twice", "a box too many", "receipt of another job", "answer before the first picture", "picture without a known job", "taken back by somebody else", "two taps on try again", "end in the pause", "looked before the first picture", "checking", "saved without a receipt", "preview not ready", "preview refused", "book moved", "kept while it waited", "out of sight while it waited", "out of sight", "a forgotten number"))
            assertTrue("never happened: $what", (seen[what] ?: 0) > 0)
    }
}

/** What the person, the network and the machine do on such a day. */
private class Walk(val day: Day) {
    private val dice = day.dice
    private val phone get() = day.phone
    private val fuse get() = day.fuse
    private var counter = 0
    /** The words that the phone said it keeps, and the shop where they were written. */
    private var draft: Pair<String, String?>? = null
    /** Words that the person took along into the next shop. */
    private val carried = mutableSetOf<String>()
    /** The person agreed that this shop goes, with all of it. The phone can die before or after. */
    private var leaving: String? = null
    private var replacing: String? = null
    private var deleting = false

    fun run(): String? {
        day.late = 20
        day.start(online = !dice.chance(30))
        day.hears()
        for (i in 0 until 25 + dice.roll(20)) {
            day.steps++
            try {
                step()
                if (!fuse.dead) day.lists()
                if (!fuse.dead && day.flows.chance(4)) day.hides()
                if (!fuse.dead && day.flows.chance(8)) day.forgets()
            } catch (e: Exception) { if (!fuse.dead) throw e }
            if (!fuse.dead) day.rest()
            if (fuse.dead) afterDeath()
            // What was heard is on the disk now, if there is room.
            day.toldBefore = day.toldBefore + day.told.filterKeys { it !in day.soft }
            day.deniedBefore = day.denied.toMap() + day.deniedBefore.filterKeys { it in day.soft }
            if (day.broken == null) day.check()
            if (day.broken != null) break
        }
        return day.broken
    }

    private fun step() {
        when (dice.roll(100)) {
            in 0..15 -> save()
            in 16..20 -> writes()
            in 21..38 -> machine()
            in 39..45 -> { day.trouble += listOf(Bad.AnswerLost, Bad.AnswerLost, Bad.CallLost, Bad.Broken, Bad.Refused, Bad.Old)[dice.roll(6)]; day.say("trouble ${day.trouble}") }
            in 46..51 -> { day.cut(); day.time(1) }
            in 52..59 -> { day.time(listOf(1, 6, 31, 61)[dice.roll(4)]); if (!fuse.dead) pause(); if (!fuse.dead) late() }
            in 60..63 -> { day.say("offline ${!day.offline}"); day.setOffline(!day.offline) }
            in 64..66 -> { day.saw("full"); day.say("full ${!day.full}"); day.setFull(!day.full) }
            in 67..73 -> opens()
            in 74..77 -> joins()
            in 78..79 -> { day.say("the shop ends"); day.here?.end(); day.cut(); day.time(1) }
            in 80..83 -> { day.say("closed and opened"); fuse.blow() }
            in 84..88 -> again()
            in 89..92 -> undo()
            in 93..94 -> delete()
            in 95..96 -> held()
            else -> looks()
        }
    }
    /** The shop ends while an entry waits to go out again. */
    private fun pause() {
        val shop = day.here ?: return
        if (!dice.chance(30) || Step.Again !in day.news.line.values) return
        day.saw("end in the pause"); day.say("the shop ends in the pause")
        shop.end(); day.cut(); day.time(1)
    }
    /** The person looks at a saved entry before the picture is there, somebody takes it back, and then the picture comes. */
    private fun late() {
        val shop = day.here ?: return
        if (!day.early) return
        val id = dice.one(day.news.mine.map { it.id }.filter { shop.holds(it) }) ?: return
        day.saw("looked before the first picture"); day.say("looks before the picture, and then it is taken back")
        day.tap { phone.show(id) } ?: return
        takeBack(shop, id)
        for (i in 0..20) if (shop.work.getValue(id).job.state == JobState.Saved) shop.step(ModelShop.End.Saved).forEach(day::news)
        // Others came after it, so a short list has no place for it.
        if (dice.chance(50)) phone.another()
        day.hears()
    }
    /** Somebody else takes a record back. The phone hears of it only on the line. */
    private fun takeBack(shop: ModelShop, id: String) {
        day.saw("taken back by somebody else"); day.say("somebody takes back ${shop.work.getValue(id).send["name"]}")
        day.news(shop.undo(java.util.UUID.nameUUIDFromBytes("$id by somebody else".encodeToByteArray()).toString(), id))
    }
    /** Now and then the phone dies in the middle of a step. */
    private fun light() {
        if (!dice.chance(15)) return
        day.saw("kill in a write")
        val writes = 1 + dice.roll(5)
        day.say("dies after $writes writes")
        fuse.light(writes)
    }
    private fun over() = day.news.link == Link.Ended
    private fun took(id: String, wish: Wish, replaces: String?) {
        day.wishes[id] = wish
        // The same wish from before, that the shop never got, makes room in the same write.
        if (wish.kind == JobKind.Undo) day.wishes.entries.removeAll { (old, one) -> old != id && one.kind == JobKind.Undo && one.over == wish.over && day.session.mine().none { it.id == old } }
        if (replaces != null && day.session.mine().none { it.id == replaces }) day.wishes -= replaces
    }

    /** The phone died in the middle of something. What was taken before is still there. What was in the middle is there or not, never half. */
    private fun afterDeath() {
        day.say("dead, starts again")
        // Heard at the moment of its death: nobody here knows whether that still got to the disk.
        day.vague += day.soft + day.told.filter { (id, version) -> version != day.toldBefore[id] }.keys
        day.soft.clear()
        // Where the versions began again, the word from the moment of its death can be there or not, so only the lower one is sure.
        val heard = day.told.toMap()
        day.told.clear(); day.told += day.toldBefore
        day.denied += day.deniedBefore.filterKeys { it !in day.denied }
        for ((id, before) in day.toldBefore) if (id in day.denied) day.told[id] = minOf(before, heard[id] ?: before)
        day.trouble.clear()
        val saving = day.saving
        day.stop()
        day.start(!day.offline) { session ->
            val mine = session.mine()
            // In the middle of a change of shop: the phone is in one of the two, with all that belongs there.
            leaving?.let { if (session.last()?.shopId != it) forget(it, mine) }
            if (deleting && mine.isEmpty()) { day.wishes.clear(); day.left.clear(); draft = null }
            if (saving != null) mine.find { it.id !in day.wishes && (it.kind == JobKind.Undo || it.send["name"] == saving.name) }?.let { took(it.id, saving, null) }
            replacing?.let { old -> if (mine.none { it.id == old }) day.wishes -= old }
            session.held()?.draft?.takeIf { !it.isEmpty }.let { left ->
                val name = left?.values?.get("name")
                if (name != null && day.words[name] != null && day.words[name] != left.shopId) { if (name in carried) day.words[name] = left.shopId else day.fail("E a draft is in another shop") }
                draft = name?.let { it to left.shopId }
            }
        }
        day.saving = null
        replacing = null; leaving = null; deleting = false
        if (!dice.chance(30)) day.hears()
    }
    /** What the phone had of its shop before the person left it. */
    private var had = listOf<Mine>()
    private fun ended(entry: Mine) = entry.noted == "there" || entry.facts?.let { it.proven != null && it.doubt == null } == true
    /** The person agreed to it. What no question named and what has no sure end stays. */
    private fun forget(shop: String, mine: List<Mine> = day.session.mine()) {
        for (entry in mine) day.wishes[entry.id]?.let { if (it.shop == shop && (entry.shopId == shop || entry.shopId == "$shop before")) { day.left[entry.id] = it; day.saw("stays after its shop") } }
        for (entry in had) if (day.wishes[entry.id]?.shop == shop && entry.id !in day.left && !ended(entry) && entry.id !in day.vague && entry.id !in day.soft && entry.id !in day.denied) {
            if (entry.facts?.version.let { it != null && it > 0 && it == day.told[entry.id] }) day.fail("D an entry without an end went with its shop, and no question named it")
        }
        day.wishes.values.removeAll { it.shop == shop }
    }

    private fun write() {
        val name = "N${day.seed}A${++counter}"
        phone.change("name", name)
        day.words[name] = phone.draft.shopId
        if (phone.draft.row != null) return
        phone.change("postcode", "13010-000")
        phone.change("state", "SP")
    }
    private fun save() {
        if (dice.chance(40)) day.news.mine.find { it.mayChange && day.news.surelyOver(it.id) }?.let { return again(it.id) }
        light()
        if (phone.shown != null || phone.draft.isEmpty) {
            val row = if (dice.chance(25)) dice.one(day.here?.rows.orEmpty()) else null
            val found = row?.let { day.does { phone.find(it.key) }?.getOrNull()?.firstOrNull() }
            if (fuse.dead) return
            if (found != null) { phone.open(found); if (phone.draft.row == null) return } else phone.another()
            write()
        }
        saveWritten()
    }
    private fun saveWritten() {
        val name = phone.draft.values.getValue("name")
        val edit = phone.draft.row != null
        val replaces = phone.draft.replaces
        replacing = replaces
        day.saving = Wish(name, day.words[name] ?: if (over()) null else day.session.shop()?.shopId, if (edit) JobKind.Edit else JobKind.Add)
        day.say("save $name ${if (edit) "a change " else ""}for ${day.saving!!.shop?.take(4) ?: "no shop"}")
        var good = day.tap { phone.save(Reader()) } ?: return
        if (phone.doubt) {
            day.saw("old words asked first")
            if (dice.chance(30)) day.tap { phone.save(Reader()) } ?: return
            if (!phone.doubt || phone.shown != null) day.fail("C a second tap on Save was taken for a yes")
            if (dice.chance(70)) {
                day.warned[name] = (day.warned[name] ?: 0) + 1
                good = day.tap { phone.saveTwice(Reader()) } ?: return
            }
        }
        val id = phone.shown
        if (good && id != null) {
            if (day.full) day.fail("D it took an entry without room for it")
            took(id, day.saving!!, replaces)
            draft = null
        } else phone.wouldLose?.let { honest(it); day.saw("save after the end"); phone.wouldLose = null } ?: run {
            day.say("not taken: ${phone.trouble} ${phone.ask}")
            if (phone.draft.values["name"] != name) day.fail("D the words of a save that did not work are gone")
        }
        day.saving = null; replacing = null
    }
    /** Writes something and puts the phone away. */
    private fun writes() {
        if (phone.shown != null || phone.draft.isEmpty) { phone.another(); write() }
        val name = phone.draft.values.getValue("name")
        light()
        day.say("writes $name and puts it away")
        val good = day.tap { phone.hold() } ?: return
        if (!good) return
        if (day.full) day.fail("D it says that a draft is kept without room")
        draft = name to phone.draft.shopId
        // The system closes the app now and then.
        if (!dice.chance(50)) return
        fuse.blow()
        afterDeath()
        if (phone.draft.values["name"] == name) day.saw("draft came back") else day.fail("E a draft is lost")
    }
    private fun machine() {
        val shop = day.here ?: return
        if (!shop.over && dice.chance(8)) dice.one(shop.work.entries.filter { it.value.job.kind != JobKind.Undo && it.value.job.state == JobState.Saved }.map { it.key })?.let { takeBack(shop, it) }
        val ends = ModelShop.End.entries.filter { it != ModelShop.End.SetAside && (day.checks || it != ModelShop.End.NoReceipt) } + List(3) { ModelShop.End.Refused }
        for (i in 0..dice.roll(4)) {
            val end = if (dice.chance(60)) ModelShop.End.Saved else ends[dice.roll(ends.size)]
            val news = shop.step(end)
            if (news.isNotEmpty()) day.say("machine ${news.map { it.state }} $end")
            if (news.isNotEmpty() && end.wrong) day.saw("wrong receipt")
            if (news.isNotEmpty()) when (end) { ModelShop.End.Twice -> day.saw("a box twice"); ModelShop.End.Extra -> day.saw("a box too many"); ModelShop.End.OtherJob -> day.saw("receipt of another job"); else -> Unit }
            news.forEach(day::news)
        }
    }

    /** The question tells the numbers as they are. */
    private fun honest(goes: Leaving, everything: Boolean = false) {
        val open = day.news.shopId?.let(day::open).orEmpty().size + if (everything) {
            // Whoever deletes everything also reads of the ones that a shop took and did not end.
            val open = day.news.shopId?.let(day::open).orEmpty()
            day.open(null).size + day.session.mine().count { it.shopId != null && it.id !in open && !ended(it) }
        } else 0
        if (!day.honest(goes.stake.never + goes.stake.unknown + goes.stake.refused, open)) day.fail("F the question tells another number than there is")
        if (goes.writing == Writing.Nothing && !phone.draft.isEmpty && phone.draft.shopId != null) day.fail("F the question says nothing about the words in the form")
    }
    private fun opens() {
        if (!over()) { phone.openShop(); day.rest(); day.hears(); return }
        light()
        day.say("opens a shop")
        val before = day.news.shopId
        had = day.session.mine()
        val open = before?.let(day::open).orEmpty().toSet()
        phone.openShop(); day.rest()
        if (fuse.dead) { leaving = before; return }
        val goes = phone.wouldLose
        if (goes != null) {
            honest(goes)
            val taking = dice.chance(50) && goes.writing == Writing.Words
            if (taking) phone.draft.values["name"]?.let { carried += it }
            leaving = before
            phone.lose(goes, taking); day.rest()
            if (fuse.dead) return
            phone.wouldLose = null
        } else if (day.news.shopId != before && before != null && day.open(before).any { it in open && it !in day.vague }) day.fail("F a shop went away with open entries and nobody was asked")
        if (day.news.shopId != before) { before?.let { forget(it) }; follow() }
        leaving = null
        day.hears()
    }
    /** The words in the form went along, or away. */
    private fun follow() {
        phone.draft.values["name"]?.let { if (phone.shown == null) day.words[it] = day.news.shopId }
        draft = null
    }
    private fun joins() {
        day.say("joins")
        val goes = phone.leaving() ?: return day.fail("F it does not count")
        honest(goes)
        if (dice.chance(25)) return
        // Something is saved while the question stands there. Then it has to be asked again.
        if (dice.chance(20)) { save(); if (fuse.dead) return; day.check() }
        light()
        val before = day.news.shopId
        had = day.session.mine()
        val sends = dice.chance(50)
        val loose = day.open(null).filter { id -> day.session.waiting().any { it.id == id && !it.held } }
        if (sends) day.yes += loose
        // Counted before the join. While it runs, an answer can settle what nobody was sure about.
        val open = before?.let(day::open).orEmpty().size - day.vague.size
        val writing = phone.writing
        leaving = before
        val done = day.does { phone.join("t".repeat(24), sends, goes) }
        if (fuse.dead) return
        leaving = null
        if (day.news.shopId != before) {
            day.saw("join")
            if (done?.getOrNull() != true) day.fail("E it went into another shop and says that it did not")
            if (open > goes.stake.never + goes.stake.unknown + goes.stake.refused) day.fail("F more went away than the person was told")
            if (writing != Writing.Nothing && goes.writing == Writing.Nothing) day.fail("F words in the form went away and nobody was asked")
            before?.let { forget(it) }
            draft = null
            if (!phone.draft.isEmpty) day.fail("E words stay in the form after a join")
        } else if (sends) day.yes -= loose.toSet()
        day.hears()
    }
    /** The person sends an entry that stayed here, or throws it away. */
    private fun held() {
        val entry = day.session.waiting().firstOrNull { it.held } ?: return
        light()
        if (dice.chance(30)) {
            day.say("throws away ${entry.send["name"]}")
            replacing = entry.id
            phone.throwAway(entry); day.rest()
            if (fuse.dead) return
            if (day.session.mine().none { it.id == entry.id }) day.wishes -= entry.id else if (!day.full) day.fail("it was not thrown away")
            replacing = null
            return
        }
        day.say("sends ${entry.send["name"]} that stayed here")
        day.yes += entry.id
        phone.sendHeld(entry); day.rest()
        day.saw("sent one that stayed")
    }
    /** Goes on with one entry: asks, tries once more, or takes the words of a refused one again. */
    private fun again(id: String? = null) {
        // Every second time one that was refused, because only its words go back into the form.
        val old = day.news.mine.filter { it.kind != JobKind.Undo }
        val no = old.filter { day.news.surelyOver(it.id) }
        val entry = (if (id != null) old.find { it.id == id } else dice.one(if (dice.chance(50) && no.isNotEmpty()) no else old)) ?: return
        light()
        day.tap { phone.show(entry.id) }
        if (fuse.dead) return
        val say = day.news.said(entry.id).status.say
        day.say("goes on with ${entry.send["name"]} $say")
        // Nobody can be asked any more, and the words go into the next shop.
        val goesOn = say == Say.Unsure && day.news.link == Link.Ended && entry.kind == JobKind.Add
        if (goesOn || say == Say.Refused || say == Say.Dropped) {
            // The words of an entry of a shop that is over go on without one. The person asked for that.
            entry.send["name"]?.let { carried += it }
            day.tap { phone.changeIt(entry) } ?: return
            if (phone.shown != null) return
            if (goesOn) day.saw("unknown words went along")
            // The person changes the words, or saves the same ones once more. Those can be in the book already.
            if (dice.chance(50) && phone.draft.values["name"] == entry.send["name"]) {
                day.words[entry.send.getValue("name")] = phone.draft.shopId
                saveWritten()
                // The refused one still stands in the list, and it is easy to take it up again.
                if (!fuse.dead && dice.chance(60)) { machine(); day.rest(); again(entry.id) }
                return
            }
            write()
            saveWritten()
        } else if (say == Say.Unsure || say == Say.SetAside) {
            day.tap { phone.ask(entry) } ?: return
            if (!dice.chance(90)) return
            day.tap { phone.note(entry, "missing") } ?: return
            val new = Wish(entry.send["name"].orEmpty(), if (entry.kind == JobKind.Edit) entry.shopId else day.news.shopId, entry.kind)
            day.saving = new
            val known = day.session.mine().map { it.id }.toSet()
            val twice = dice.chance(40)
            if (twice) day.saw("two taps on try again")
            // The second tap comes while the shop is still asked about the first.
            day.tap { phone.tryAgain(entry); if (twice) phone.tryAgain(entry) } ?: return
            if (day.session.mine().count { it.id !in known } > 1) day.fail("C two taps on Try again are two entries")
            if (phone.mayDouble) {
                day.saw("asked before a second one")
                day.warned[new.name] = (day.warned[new.name] ?: 0) + 1
                day.tap { phone.typeTwice(entry) } ?: return
            }
            phone.shown?.let { if (it != entry.id) took(it, new, null) }
            day.saving = null
        }
    }
    /** The phone waits for the preview, and meanwhile the day goes on: the book moves, the app goes out of sight, the person keeps it. */
    private fun waits(id: String): UndoPreview? {
        val line = day.line
        var out: Result<UndoPreview?>? = null
        day.does { out = try { Result.success(line.previewUndo(id)) } catch (e: CancellationException) { throw e } catch (e: Exception) { Result.failure(e) } }
        for (i in 0 until 12) {
            if (out != null || fuse.dead) break
            when (day.undos.roll(12)) {
                0 -> { day.saw("kept while it waited"); day.say("keeps it"); line.stopUndo() }
                1 -> {
                    day.saw("out of sight while it waited"); day.say("out of sight")
                    line.inFront(false)
                    day.rest()
                    val before = day.questions
                    day.time(31)
                    if (day.questions != before) day.fail("C it asks about an undo while nobody looks")
                    line.inFront(true)
                }
                in 2..5 -> moves(id)
                else -> Unit
            }
            if (!fuse.dead) day.time(2)
        }
        if (fuse.dead) return null
        if (out == null) { line.stopUndo(); day.rest() }
        if (out == null) day.fail("C the waiting for a preview does not end")
        val before = day.questions
        day.time(3)
        if (day.questions != before) day.fail("C it asks about an undo after the end")
        return if (fuse.dead) null else out?.getOrNull()
    }
    /** The book goes on, and the phone hears of it only after its next question. */
    private fun moves(id: String) {
        val shop = day.here ?: return
        if (shop.over) return
        if (shop.work.values.none { it.job.state in setOf(JobState.Waiting, JobState.Typing, JobState.Checking) }) day.undos.one(shop.work.keys.filter { it != id && shop.holds(it) })?.let { takeBack(shop, it) }
        val news = (0..2).flatMap { shop.step(ModelShop.End.Saved) }
        day.time(2)
        if (!fuse.dead) news.forEach(day::news)
    }
    private fun undo() {
        val entry = day.news.mine.find { phone.mayUndo(it) } ?: return
        val preview = waits(entry.id) ?: return
        light()
        day.say("takes back ${entry.send["name"]}")
        day.saving = Wish("", entry.shopId, JobKind.Undo, over = entry.id)
        val before = day.wishes.keys.toSet()
        val twice = dice.chance(30)
        suspend fun yes() { try { day.line.undo(preview) } catch (e: CancellationException) { throw e } catch (_: Exception) { } }
        day.does { if (twice) coroutineScope { launch { yes() }; launch { yes() } } else yes() }
        if (fuse.dead) return
        if (day.session.mine().count { it.kind == JobKind.Undo && it.id !in before } > 1) day.fail("C two taps on undo are two jobs")
        for (one in day.session.mine()) if (one.kind == JobKind.Undo && one.id !in day.wishes) took(one.id, day.saving!!, null)
        // A clear no to the first try is forgotten: there is nothing to remember.
        day.wishes.entries.removeAll { (id, wish) -> wish.kind == JobKind.Undo && day.told[id] == null && day.session.mine().none { it.id == id } }
        day.saving = null
    }
    private fun delete() {
        if (!dice.chance(40)) return
        val goes = phone.everything() ?: return day.fail("F it does not count")
        honest(goes, everything = true)
        light()
        day.say("deletes everything")
        deleting = true
        val was = day.here
        if (day.news.link == Link.Ended && was?.over == false) day.saw("deleted what only the phone thinks is over")
        val gone = day.does { day.line.deleteAccount(goes.stake) {}; phone.forget() }
        // It is one write. So there is all of it or nothing.
        if (fuse.dead) return
        deleting = false
        if (gone?.isSuccess != true) return
        day.saw("deleted")
        if (was?.over == false) day.fail("the key still works on the server after everything was deleted")
        day.wishes.clear(); day.left.clear()
        draft = null
        if (!phone.draft.isEmpty) day.fail("E words stay in the form after everything was deleted")
        day.line.look(); day.rest()
    }
    private fun looks() {
        val entry = dice.one(day.news.mine) ?: return
        day.say("looks at ${entry.send["name"] ?: "an undo"}")
        phone.another()
        day.tap { phone.show(entry.id) }
    }
}
