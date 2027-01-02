// What this phone keeps: its shop, the entries, and what the person is writing. Everything that belongs together is one write.
package typing1994.logic

import java.security.MessageDigest
import java.time.Instant
import java.util.Base64
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import typing1994.contract.*

/** The shop has no record with this key any more. */
class NoRecord : Exception("No such record")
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

    /**
     * Entries belong to the person in the shop, and another one neither sees nor sends them. Of a guest that is the session, and here stands only
     * the digest of its key. Whoever brings a sign-in puts the number of the user here.
     */
    private fun personOf(shop: GuestShop) = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(shop.guestCredential.encodeToByteArray()))
    /** Is this the shop of now, and the same person in it? */
    fun isHere(shop: GuestShop) = last()?.shopId == shop.shopId && read("person", String.serializer()) == personOf(shop)

    /** True for the shop of somebody else, that this phone joined with an invitation. The form says so all the time. */
    fun joined(): Boolean = last()?.let { it.shopId == read("joined", String.serializer()) } == true
    /** A shop has no name in the contract. The start of its number tells two shops apart. */
    fun shopName(): String? = last()?.shopId?.take(4)?.uppercase()

    /**
     * The only way into a shop: the shop, and what becomes of everything that belongs to the one before, in one step. It counts inside of it.
     * With more than the person agreed to, it throws and nothing is changed. Entries without a shop stay. sendLoose is what the person said
     * about them before going to the shop of somebody else, null = this phone opened the shop itself. takesDraft = the words in the form come along.
     * Another person in the same shop is a change like every other one. What the person before sent there stays under another name of the shop, so that
     * nobody asks about it as this one.
     */
    fun enter(shop: GuestShop, sendLoose: Boolean? = null, losing: Stake = Stake(), takesDraft: Boolean = false) {
        val sealed = safe.seal(shop.guestCredential) ?: throw NoRoom()
        keep.step {
            val old = last()?.shopId?.takeIf { !isHere(shop) }
            if (old != null) stake(old).let { if (it.exceeds(losing)) throw WouldLose(it) }
            val stay = waiting().filter { it.shopId == null || it.shopId != old }.map {
                if (it.shopId != null || it.held || sendLoose == null) it else if (sendLoose) it.copy(shopId = shop.shopId) else it.copy(held = true)
            }
            val draft = held()?.draft?.takeIf { takesDraft && it.row == null && !it.isEmpty }?.copy(shopId = shop.shopId, replaces = null)
            val left = left(old).map { if (it.shopId == shop.shopId && old != null) it.copy(shopId = "${it.shopId} before") else it }
            val shown = held()?.shown?.takeIf { id -> stay.any { it.id == id } }
            put(mapOf(
                "shop" to json(GuestShop.serializer(), shop.copy(guestCredential = sealed)), "person" to json(String.serializer(), personOf(shop)), "joined" to if (sendLoose == null) null else json(String.serializer(), shop.shopId),
                "waiting" to json(stay), "mine" to json(stay.reversed() + left.filter { l -> stay.none { it.id == l.id } }), "held" to if (draft == null && shown == null) null else json(Held.serializer(), Held(draft ?: DraftEntry(), shown)),
                // What this phone knows of the book belongs to one shop, and the rights to one person in it.
                "rights" to if (old == null) keep.get("rights") else null, "operations" to if (old == null) keep.get("operations") else null,
            ))
            if (old != null) stores(old).forget()
        }
    }

    /** What would go away if the phone left this shop now. It throws when it cannot count, and then nothing may be deleted. */
    fun stake(shopId: String): Stake {
        val line = stores(shopId).steps()
        val failed = stores(shopId).failed()
        val waiting = strictly("waiting").filter { it.shopId == shopId && it.id !in line }
        // Also a wish to take something back, or to insist on it, whose answer got lost, and an entry that waits for a yes and of which the shop never said
        // more than that it has no such number. They stand only among the last entries.
        val wishes = strictly("mine").count { m -> m.shopId == shopId && m.isUnanswered && m.id !in line && waiting.none { it.id == m.id } && failed.none { it.id == m.id } }
        return Stake(waiting.size + line.count { !it.value.wentOut }, line.count { it.value.wentOut } + wishes, failed.size)
    }
    /**
     * The entries that stay in the list when the phone leaves this shop: no number of `stake` names them, and they are not surely at their end. The person
     * deletes them. So nothing ever goes without a word. Null = the phone does not leave a shop.
     */
    private fun left(shopId: String?): List<Mine> {
        val counted = shopId?.let { stores(it) }?.let { at -> at.steps().keys + at.failed().mapNotNull { it.id } }.orEmpty() + waiting().map { it.id }
        return mine().filter { it.shopId != null && (it.shopId != shopId || !it.isSettled && !it.isUnanswered && it.id !in counted) }
    }
    /** What goes with "delete everything": also the entries that no shop has yet, and the ones that a shop took and did not end. */
    fun everything(): Stake {
        val at = last()
        val (refused, open) = left(at?.shopId).filter { !it.isSettled }.partition { it.state?.isNotIn == true }
        return (at?.let { stake(it.shopId) } ?: Stake()).let { s -> s.copy(never = s.never + strictly("waiting").count { it.shopId == null }, unknown = s.unknown + open.size, refused = s.refused + refused.size) }
    }
    private fun strictly(name: String): List<Mine> {
        val all = keep.get(name)?.let { Contract.json.decodeFromString(JsonArray.serializer(), it) } ?: return emptyList()
        return all.map { checkNotNull(entry(it)) { "An entry without a number" } }
    }

    // ---------- the draft ----------

    /** One small real write, so that a phone without room is found before somebody types. The word means nothing. */
    fun keeps(): Boolean = keep.write(mapOf("room" to "1"))

    fun held(): Held? = read("held", Held.serializer())
    /** Null = nobody is doing anything. False = the phone is full, and the person has to know. */
    fun hold(held: Held?): Boolean = keep.write(mapOf("held" to held?.let { json(Held.serializer(), it.copy(draft = it.draft.letGo(form))) }))

    // ---------- the entries ----------

    /** Entries that are in no line yet, the oldest first. */
    fun waiting(): List<Mine> = entries("waiting")
    /** The last jobs of this phone in its present shop, the newest first. */
    fun mine(): List<Mine> = entries("mine")
    /** One by one: an entry that nobody can read takes no other with it. It stays in the list, and nobody can tell what became of it. */
    private fun entries(name: String): List<Mine> = (read(name, JsonArray.serializer()) ?: return emptyList()).mapNotNull(::entry)
    private fun entry(value: JsonElement): Mine? {
        val good = runCatching { Contract.json.decodeFromJsonElement(Mine.serializer(), value) }.getOrNull()
        if (good != null) return good
        fun word(key: String) = ((value as? JsonObject)?.get(key) as? JsonPrimitive)?.takeIf { it.isString }?.content
        return word("id")?.let { Mine(it, JobKind.Add, "", 0, shopId = word("shopId"), unread = true) }
    }
    /** The one way of an entry to the disk, and the draft has one of its own. What came out of a book is only ever in memory. */
    private fun json(all: List<Mine>) = json(mines, all.map(Mine::letGo))
    private fun lists(waiting: List<Mine>, mine: List<Mine>) = put(mapOf("waiting" to json(waiting), "mine" to json(mine)))
    private fun change(id: String, with: (Mine) -> Mine) = put(mapOf("mine" to json(mine().map { if (it.id == id) with(it) else it })))
    /**
     * Only an entry that is surely saved or surely undone, or that the person found in the book, is pushed out by newer ones and goes with its shop. With
     * every other one the person has something to do still.
     */
    private val Mine.isSettled get() = noted == "there" || facts?.let { it.proven != null && it.doubt == null } == true
    /** It went out, and no shop ever said more than that it has no such number. */
    private val Mine.isUnanswered get() = facts.let { it == null || it.gone && it.state == null }
    private fun List<Mine>.with(entry: Mine) = (listOf(entry) + filter { it.id != entry.id }).filterIndexed { i, e -> i < LAST_JOBS || !e.isSettled }

    /**
     * Kept on this phone before anything goes out. The draft with the same words goes away in the same step, or it would come back as a second
     * entry. The refused one whose words these were makes room, but never one that can have reached the shop. Every entry with these words
     * learns the new number in this step too, so before that number goes out.
     */
    fun keep(entry: Mine) = keep.step { keepNow(entry) }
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

    /** See LineStore.again. */
    fun sendAgain(entry: Mine, shopId: String) {
        val body = Contract.JOB.write(bodyOf(entry, shopId, deviceId))
        keep.step {
            check(stores(shopId).again(entry.id, digest(body), body.toString())) { "Job number used again with another body" }
            change(entry.id) { it.copy(facts = null, noted = null) }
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
    /** Nothing of it stays, also not in the line. */
    fun throwAway(id: String) = keep.step { drop(id); last()?.let { stores(it.shopId).forget(id) } }
    /** A wish that goes out now. The same wish from before, that the shop never got, makes room for it. */
    fun remember(entry: Mine) = put(mapOf("mine" to json(mine().filterNot { it.id != entry.id && it.kind == entry.kind && it.over != null && it.over == entry.over && !it.known }.with(entry))))
    fun note(id: String, noted: String) = change(id) { it.copy(noted = noted) }

    // ---------- what is known of the book ----------

    @Serializable private data class OfShop(val shopId: String, val rights: Long = 0, val operations: Map<String, Long> = emptyMap())
    private fun ofShop(name: String, shopId: String?) = read(name, OfShop.serializer())?.takeIf { it.shopId == shopId }
    /** The highest number of this person's rights in this shop that was ever named. 0 = nobody knows. */
    fun rights(shopId: String?): Long = ofShop("rights", shopId)?.rights ?: 0
    /** Nothing that was said under older rights counts, also after the next start. */
    fun raise(shopId: String, to: Long) { if (last()?.shopId == shopId) put(mapOf("rights" to json(OfShop.serializer(), OfShop(shopId, maxOf(to, rights(shopId)))))) }
    /** The undos and restores that disturbed the entries already, each with its version. So each disturbs only once, also after the next start. */
    fun operations(shopId: String?): Map<String, Long> = ofShop("operations", shopId)?.operations.orEmpty()
    fun operations(shopId: String, all: Map<String, Long>) { if (last()?.shopId == shopId) put(mapOf("operations" to json(OfShop.serializer(), OfShop(shopId, operations = all)))) }

    /** What is known of an entry now, as one piece. Once the shop has it, it waits for nothing here, and an earlier refusal was not the last word. */
    fun keep(id: String, facts: Facts) = keep.step {
        if (facts.version == 0L && !facts.gone) return@step change(id) { it.copy(facts = facts) }
        lists(waiting().filter { it.id != id }, mine().map { if (it.id == id) it.copy(facts = facts) else it })
        last()?.let { stores(it.shopId).forget(id) }
    }

    /**
     * The answer to a send, and the end of its place in the line. Two phones can send one draft, and then the shop answers with the job that came
     * first, under another number. This entry is followed under that one. Its receipt says whether these words are what stands in the book.
     */
    fun finish(shopId: String, n: Long, id: String, now: String) = keep.step {
        if (now != id) lists(waiting().filter { it.id != id }, mine().filter { it.id != now }.map { if (it.id == id) it.copy(id = now) else it })
        stores(shopId).done(n)
    }

    /** Everything goes, also the number of this phone. The key goes last: without the file it opens nothing. */
    fun clear() { keep.step { keep.clear() }; opened = null; safe.forget() }
}
