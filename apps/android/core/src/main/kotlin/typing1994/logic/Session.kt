// What this phone keeps: its shop, the entries, and what the person is writing. Everything that belongs together is one write.
package typing1994.logic

import java.time.Instant
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import typing1994.contract.*

/** The phone has no room, or cannot write. Nothing of the step was kept. */
class NoRoom(cause: Throwable? = null) : Exception("The phone keeps nothing more", cause)

/** Small things that outlive the app. set is false when the phone is full. */
interface Keep {
    fun get(name: String): String?
    fun set(name: String, value: String): Boolean
    fun remove(name: String)
    /** Everything on this phone goes in one step: these values, and every line. */
    fun clear()
    /** All of these or none, in one step. Null takes a name away. */
    fun write(values: Map<String, String?>): Boolean
    /** All that this work writes, here and in the lines, stands on the disk after it, or nothing of it. NoRoom when it cannot be written. */
    fun <T> step(work: () -> T): T
    /**
     * May this phone show what it keeps of a book? It stands in a small file of its own. To take the right away that file is deleted, and
     * that needs no room, so it also works on a full phone. Without the file the answer is no. It is never given while a step is open.
     */
    val mayShow: Boolean
    fun show(may: Boolean)
}

private const val LAST_JOBS = 12
/** Why an entry was never sent, beside the codes of the shop. */
internal const val INCOMPLETE = "incomplete"

/** Locks the key of the shop, so that the file of the app alone opens nothing. Null when it cannot. */
interface Safe { fun seal(plain: String): String?; fun open(sealed: String): String?; fun forget() }

/** What goes away with a shop. Three numbers, because they mean three things to the person. */
data class Stake(
    /** Never left the phone. */
    val never: Int = 0,
    /** Went out, and nobody knows what became of it. */
    val unknown: Int = 0,
    /** Refused by the shop. */
    val refused: Int = 0,
) {
    val isNone get() = this == Stake()
    /** More than the person agreed to, in any of the three. */
    fun exceeds(agreed: Stake) = never > agreed.never || unknown > agreed.unknown || refused > agreed.refused
}
/** Leaving the shop would take these entries away. The person has to agree to the numbers first. */
class WouldLose(val stake: Stake) : Exception("More would go than the person was told")

/** What the person is doing: the words that nobody saved yet, and the entry on the screen. */
@Serializable data class Held(val draft: DraftEntry = DraftEntry(), val shown: String? = null)

class Session(private val keep: Keep, private val safe: Safe, private val now: () -> Long, private val stores: (shopId: String) -> LineStore, private val newId: () -> String, private val form: Form) {
    private fun <T> read(name: String, type: KSerializer<T>): T? = keep.get(name)?.let { runCatching { Contract.json.decodeFromString(type, it) }.getOrNull() }
    private fun <T> json(type: KSerializer<T>, value: T) = Contract.json.encodeToString(type, value)
    private fun put(values: Map<String, String?>) { if (!keep.write(values)) throw NoRoom() }

    /** The number of this phone. It throws when it cannot be kept, because another one next time would make other words of the same entry. */
    val deviceId: String get() = read("device", String.serializer()) ?: newId().also { if (!keep.set("device", json(String.serializer(), it))) throw NoRoom() }

    fun store(shopId: String) = stores(shopId)

    // ---------- the shop ----------

    /** The last shop, also when its time is over. Its key is still sealed here. */
    fun last(): GuestShop? = read("shop", GuestShop.serializer())
    /** The shop of this phone, while it still runs. */
    fun shop(): GuestShop? = withKey()?.takeIf { runCatching { Instant.parse(it.endsAt).toEpochMilli() }.getOrDefault(0) > now() }
    /** The last shop with its key, whatever the clock of this phone says. Null when there is no key that can be opened. */
    fun withKey(): GuestShop? {
        val at = last() ?: return null
        // A key that cannot be opened any more is the end of this shop for this phone. The person is told, as with every end.
        val key = opened?.takeIf { it.first == at.guestCredential }?.second ?: safe.open(at.guestCredential)?.also { opened = at.guestCredential to it } ?: return null
        return at.copy(guestCredential = key)
    }
    /** The system's safe is slow, so it opens each key once. */
    private var opened: Pair<String, String>? = null
    private val mines = ListSerializer(Mine.serializer())

    /** True for the shop of somebody else, that this phone joined with an invitation. The form says so all the time. */
    fun joined(): Boolean = last()?.let { it.shopId == read("joined", String.serializer()) } == true
    /** A shop has no name in the contract. The start of its number tells two shops apart. */
    fun shopName(): String? = last()?.shopId?.take(4)?.uppercase()

    /**
     * The only way into a shop: the shop, and what becomes of everything that belongs to the one before, in one step. It counts inside of it.
     * With more than the person agreed to, it throws and nothing is changed. Entries without a shop stay. sendLoose is what the person said
     * about them before going to the shop of somebody else, null = this phone opened the shop itself. takesDraft = the words in the form come along.
     */
    fun enter(shop: GuestShop, sendLoose: Boolean? = null, losing: Stake = Stake(), takesDraft: Boolean = false) {
        val sealed = safe.seal(shop.guestCredential) ?: throw NoRoom()
        keep.step {
            val old = last()?.shopId?.takeIf { it != shop.shopId }
            if (old != null) stake(old).let { if (it.exceeds(losing)) throw WouldLose(it) }
            val stay = waiting().filter { it.shopId == null || it.shopId != old }.map {
                if (it.shopId != null || it.held || sendLoose == null) it else if (sendLoose) it.copy(shopId = shop.shopId) else it.copy(held = true)
            }
            val draft = held()?.draft?.takeIf { takesDraft && it.row == null && !it.isEmpty }?.copy(shopId = shop.shopId, replaces = null)
            val shown = held()?.shown?.takeIf { id -> stay.any { it.id == id } }
            put(mapOf(
                "shop" to json(GuestShop.serializer(), shop.copy(guestCredential = sealed)), "joined" to if (sendLoose == null) null else json(String.serializer(), shop.shopId),
                "waiting" to json(mines, stay), "mine" to json(mines, stay.reversed()), "held" to if (draft == null && shown == null) null else json(Held.serializer(), Held(draft ?: DraftEntry(), shown)),
                // The number of the rights belongs to one shop.
                "rights" to if (old == null) keep.get("rights") else null,
            ))
            if (old != null) stores(old).forget()
        }
    }

    /** What would go away if the phone left this shop now. It throws when it cannot count, and then nothing may be deleted. */
    fun stake(shopId: String): Stake {
        val line = stores(shopId).steps()
        val failed = stores(shopId).failed()
        val waiting = strictly("waiting").filter { it.shopId == shopId && it.id !in line }
        // Also a wish to take something back, or to insist on it, whose answer got lost. It stands only among the last entries.
        val wishes = strictly("mine").count { m -> m.shopId == shopId && !m.known && m.id !in line && waiting.none { it.id == m.id } && failed.none { it.id == m.id } }
        return Stake(waiting.size + line.count { !it.value.wentOut }, line.count { it.value.wentOut } + wishes, failed.size)
    }
    /** What goes with "delete everything": also the entries that no shop has yet. */
    fun everything(): Stake = (last()?.let { stake(it.shopId) } ?: Stake()).let { s -> s.copy(never = s.never + strictly("waiting").count { it.shopId == null }) }
    private fun strictly(name: String): List<Mine> {
        val all = keep.get(name)?.let { Contract.json.decodeFromString(JsonArray.serializer(), it) } ?: return emptyList()
        return all.map { checkNotNull(entry(it)) { "An entry without a number" } }
    }

    // ---------- the draft ----------

    /** One small real write, so that a phone without room is found before somebody types. The word means nothing. */
    fun keeps(): Boolean = keep.write(mapOf("room" to "1"))

    fun held(): Held? = read("held", Held.serializer())?.let { if (keep.mayShow) it else it.letGo() }
    private fun Held.letGo() = copy(draft = draft.letGo(form))
    /** Null = nobody is doing anything. False = the phone is full, and the person has to know. */
    fun hold(held: Held?): Boolean {
        try { ofBook(held?.draft?.row) } catch (_: NoRoom) { return false }
        return keep.write(mapOf("held" to held?.let { json(Held.serializer(), it) }))
    }

    // ---------- the entries ----------

    /** Entries that are in no line yet, the oldest first. */
    fun waiting(): List<Mine> = entries("waiting").seen()
    /** The last jobs of this phone in its present shop, the newest first. */
    fun mine(): List<Mine> = entries("mine").seen()
    /** One by one: an entry that nobody can read takes no other with it. It stays in the list, and nobody can tell what became of it. */
    private fun entries(name: String): List<Mine> = (read(name, JsonArray.serializer()) ?: return emptyList()).mapNotNull(::entry)
    private fun entry(value: JsonElement): Mine? {
        val good = runCatching { Contract.json.decodeFromJsonElement(Mine.serializer(), value) }.getOrNull()
        if (good != null) return good.mark?.let { m -> good.copy(last = good.last?.copy(rights = m.rights, torn = m.torn)) } ?: good
        fun word(key: String) = ((value as? JsonObject)?.get(key) as? JsonPrimitive)?.takeIf { it.isString }?.content
        return word("id")?.let { Mine(it, JobKind.Add, "", 0, shopId = word("shopId"), unread = true) }
    }
    private fun List<Mine>.seen() = if (keep.mayShow) this else map(Mine::letGo)
    private fun lists(waiting: List<Mine>, mine: List<Mine>) = put(mapOf("waiting" to json(mines, waiting), "mine" to json(mines, mine)))
    /** An entry of which nobody knows whether the shop has it is never pushed out by newer ones: its words can be nowhere else. */
    private fun List<Mine>.with(entry: Mine) = (listOf(entry) + filter { it.id != entry.id }).filterIndexed { i, e -> i < LAST_JOBS || !e.known }

    /**
     * Kept on this phone before anything goes out. The draft with the same words goes away in the same step, or it would come back as a second
     * entry. The refused one whose words these were makes room, but never one that can have reached the shop. Every entry with these words
     * learns the new number in this step too, so before that number goes out.
     */
    fun keep(entry: Mine) { ofBook(entry.record); keep.step { keepNow(entry) } }
    private fun keepNow(entry: Mine) {
        var (waiting, mine) = waiting() to mine()
        val store = last()?.let { stores(it.shopId) }
        entry.replaces?.let { old ->
            val step = store?.steps()?.get(old)
            if (step?.wentOut == true) return@let
            if (step != null || waiting.any { it.id == old } || store?.failed().orEmpty().any { it.id == old }) {
                waiting = waiting.filter { it.id != old }
                mine = mine.filter { it.id != old }
                store?.forget(old)
            }
        }
        val family = entry.kin?.let { kin -> mine.family(kin).map { it.id } }.orEmpty().toSet()
        fun List<Mine>.told() = map { if (it.id in family) it.copy(kin = entry.kin, heirs = entry.heirs) else it }
        lists(waiting.filter { it.id != entry.id }.told() + entry, mine.told().with(entry))
        put(mapOf("held" to json(Held.serializer(), Held(shown = entry.id))))
    }

    /** From the waiting list into the line, in one step, so it is never in both and never in none. From here on it is of this shop and of no other. */
    fun intoLine(entry: Mine, shopId: String, incomplete: Boolean) {
        val body = Contract.JOB.write(bodyOf(entry, shopId, deviceId))
        keep.step {
            val store = stores(shopId)
            if (incomplete) store.refuse(entry.id, body.toString(), INCOMPLETE)
            else check(store.add(entry.id, digest(body), body.toString()) != Added.OtherBody) { "Job number used again with another body" }
            lists(waiting().filter { it.id != entry.id }, mine().map { if (it.id == entry.id) it.copy(shopId = shopId, held = false) else it })
        }
    }

    /** Written without a shop, and now this phone is in the shop of somebody else. Nobody said that it may go there. */
    fun unasked(entry: Mine) = entry.shopId == null && !entry.held && joined()
    fun holdBack() {
        fun List<Mine>.back() = map { if (it.shopId == null) it.copy(held = true) else it }
        lists(waiting().back(), mine().map { m -> if (waiting().any { it.id == m.id && it.shopId == null }) m.copy(held = true) else m })
    }

    /** The person sends one that stayed here. */
    fun give(id: String, shopId: String) {
        fun List<Mine>.given() = map { if (it.id == id) it.copy(shopId = shopId, held = false) else it }
        lists(waiting().given(), mine().given())
    }

    /** The person threw it away, or the shop said a clear no to a wish that was only remembered. */
    fun drop(id: String) = lists(waiting().filter { it.id != id }, mine().filter { it.id != id })
    /** A wish that goes out now. The same wish from before, that the shop never got, makes room for it. */
    fun remember(entry: Mine) { ofBook(entry.record); put(mapOf("mine" to json(mines, mine().filterNot { it.id != entry.id && it.kind == entry.kind && it.over != null && it.over == entry.over && !it.known }.with(entry)))) }
    /** Since when the form could say Saved. Null = it cannot any more. */
    fun prove(id: String, at: Long?) = put(mapOf("mine" to json(mines, mine().map { if (it.id == id) it.copy(proven = at) else it })))

    // ---------- what came out of a book ----------

    /**
     * This person may not see the book any more, so nothing that came out of it stays. First the right goes, and that always works: from here on
     * every read leaves those boxes out. Then they are erased. When the phone is full that is owed, and every refresh and every start tries again.
     */
    fun letGo(shopId: String? = null, rights: Long = 0) {
        keep.show(false)
        // Before the erase, so that nothing older counts after the next start.
        if (shopId != null && rights > 0 && last()?.shopId == shopId) put(mapOf("rights" to json(Rights.serializer(), Rights(shopId, maxOf(rights, rights(shopId))))))
        erase()
    }
    /** Erases what was not erased yet. NoRoom when it still cannot. The person's own words stay: of a change the boxes that they wrote in. */
    fun erase() {
        if (keep.mayShow) return
        // The text is compared, because one that nobody can read can hold anything.
        val less = mapOf("waiting" to less("waiting"), "mine" to less("mine"), "held" to held()?.let { json(Held.serializer(), it) })
        val owed = less.filter { (name, text) -> keep.get(name).let { it != null && it != text } }
        if (owed.isNotEmpty()) put(owed)
    }
    /** A list without what came out of a book. Of a part that nobody can read all goes, and a null in its place says that something was there. So nobody counts it as nothing. */
    private fun less(name: String): String {
        val all = if (keep.get(name) == null) emptyList() else read(name, JsonArray.serializer()) ?: listOf(JsonNull)
        return json(JsonArray.serializer(), JsonArray(all.map { one -> entry(one)?.let { Contract.json.encodeToJsonElement(Mine.serializer(), it.letGo()) } ?: JsonNull }))
    }
    /**
     * Before something of a book is written. What had to go is erased first, or it could be seen again together with the new one. Never inside of
     * a step: the mark is a file of its own, so it would stay when the step fails and the erased words come back.
     */
    private fun ofBook(record: RecordRow?) = ofBook(record?.values?.isNotEmpty() == true)
    private fun ofBook(holds: Boolean) { if (holds && !keep.mayShow) { erase(); keep.show(true) } }
    fun note(id: String, noted: String) = put(mapOf("mine" to json(mines, mine().map { if (it.id == id) it.copy(noted = noted) else it })))

    @Serializable private data class Rights(val shopId: String, val n: Long)
    /** The highest number of this person's rights in this shop that was ever named. 0 = nobody knows. */
    fun rights(shopId: String?): Long = read("rights", Rights.serializer())?.takeIf { it.shopId == shopId }?.n ?: 0

    /**
     * Whatever the shop says about an entry: it has it. So the entry waits for nothing here, an earlier refusal was not the last word, and the
     * highest version stays beside it, whatever comes late and after every restart.
     */
    fun hear(job: JobInSnapshot, at: Long) = hear(job.id) { it.hears(job, at) }
    // It can have been on its way to the disk while the rights changed.
    private fun Mine.hears(job: JobInSnapshot, at: Long) = heard(job, at).let { if ((it.mark?.rights ?: 0) < rights(it.shopId)) it.forget() else it }
    /** The same for what this phone had no room for before. Its receipt is gone, so weighing it once more would take Saved away. */
    fun catchUp(entry: Mine) = hear(entry.id) { it.take(entry) }
    /** Nobody could read the receipt, so the entry stays where it is, and only the version and the state are kept. */
    fun noted(job: JobInSnapshot) = put(mapOf("mine" to json(mines, mine().map { if (it.id == job.id) it.noted(job) else it })))
    fun ended(id: String) = put(mapOf("mine" to json(mines, mine().map { if (it.id == id) it.ended() else it })))
    private fun hear(id: String, with: (Mine) -> Mine) { ofReason(id, with); keep.step { heard(id, with) } }
    /** A reason can be a line of the old screen, and this one was said under the rights of now. */
    private fun ofReason(id: String, with: (Mine) -> Mine) = ofBook(mine().find { it.id == id }?.let(with)?.last?.reason != null)
    private fun heard(id: String, with: (Mine) -> Mine) {
        lists(waiting().filter { it.id != id }, mine().map { if (it.id == id) with(it) else it })
        last()?.let { stores(it.shopId).forget(id) }
    }

    /**
     * The answer to a send, and the end of its place in the line. Two phones can send one draft, and then the shop answers with the job that came
     * first, under another number. This entry is followed under that one. Its receipt says whether these words are what stands in the book.
     */
    fun finish(shopId: String, n: Long, id: String, job: JobInSnapshot, at: Long) {
        ofReason(id) { it.hears(job, at) }
        keep.step { finished(shopId, n, id, job, at) }
    }
    private fun finished(shopId: String, n: Long, id: String, job: JobInSnapshot, at: Long) {
        if (job.id != id) lists(waiting().filter { it.id != id }, mine().filter { it.id != job.id }.map { if (it.id == id) it.copy(id = job.id) else it })
        heard(job.id) { it.hears(job, at) }
        stores(shopId).done(n)
    }

    /** Everything goes, also the number of this phone. The key goes last: without the file it opens nothing. */
    fun clear() { keep.step { keep.clear() }; keep.show(false); opened = null; safe.forget() }
}
