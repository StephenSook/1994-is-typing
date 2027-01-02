package typing1994.logic

import java.io.File
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import typing1994.contract.*

@OptIn(ExperimentalCoroutinesApi::class)
/** The number of a sign-in. The same cases as apps/web/test/phone/sign-in.test.ts and apps/ios/Kit/Tests/KitTests/SignInTests.swift. */
class SignInTest {
    @get:Rule val folder = TemporaryFolder()
    private class Asked(val url: String, val headers: Map<String, String>, val body: String?)
    private val asked = mutableListOf<Asked>()
    private val guest = Contract.GUEST.read(Recorded.value("requests/guest-shop"))
    private val job = Recorded.snapshot.jobs.first { it.id == Recorded.add.id }
    private fun file() = File(folder.root, "shop/sign-in")
    /** What the server does with a question. */
    private var answer: (String) -> Reply = { url -> Reply(200, when (url.substringAfterLast('/')) {
        "wake" -> Recorded.value("requests/wake-answer").toString()
        "door" -> Recorded.value("requests/door-answer-aws").toString()
        "find_records" -> "[]"
        "open_guest_shop", "join_guest_shop" -> Recorded.value("requests/guest-shop").toString()
        else -> answerOf(job, Recorded.add.shopId).toString()
    }) }
    private fun TestScope.api(signIn: SignIn?, credential: String? = null) = Backend(
        Addresses("https://db.example.org", "publishable", "https://gate.example.org"),
        { _, url, headers, body -> asked += Asked(url, headers, body); answer(url) }, backgroundScope, DoorRequest(CONTRACT_VERSION, Recorded.add.shopId, credential), signIn = signIn,
    )
    private suspend fun TestScope.askAll(api: Backend) { api.addJob(Recorded.add); api.readJob(job.id); api.findRecords("customer", "Maria"); api.door(); api.wake(); runCurrent() }
    private fun numbers() = asked.map { it.headers["x-sign-in"] }

    @Test fun `one number goes with every database call and to the Gatekeeper, also after a restart`() = runTest {
        val signIn = SignIn(file())
        assertTrue(signIn.begin())
        val number = signIn.number()!!
        assertEquals("a random one in the form that the database reads", 4, UUID.fromString(number).version())
        askAll(api(SignIn(file())))
        assertTrue("${numbers()}", asked.size >= 5 && numbers().all { it == number })
        assertFalse("only in the header", asked.any { number in it.url || number in it.body.orEmpty() || it.headers.any { (name, value) -> name != "x-sign-in" && number in value } })
    }

    @Test fun `each sign-in has its own number, and after signing out there is none`() = runTest {
        val signIn = SignIn(file())
        val api = api(signIn)
        val all = List(2) { signIn.begin(); api.findRecords("customer", "Maria"); signIn.number()!! }
        assertNotEquals(all[0], all[1])
        assertEquals(all, numbers())
        signIn.end()
        askAll(api)
        assertTrue(numbers().drop(2).all { it == null } && asked.size > 2)
        assertFalse("it is gone from the phone", folder.root.walk().any { it.isFile })
    }

    @Test fun `a guest sends none, and nobody does who opens, joins or leaves the shop of a guest`() = runTest {
        val signIn = SignIn(file())
        signIn.begin()
        askAll(api(signIn, guest.guestCredential))
        val api = api(signIn)
        api.openGuestShop(); api.endGuestSession(); api.endGuestShop()
        api(signIn).joinShop("good-invitation-0123456789")
        assertTrue(asked.size >= 9 && numbers().all { it == null })
    }

    @Test fun `a phone that keeps nothing sends none`() = runTest {
        File(folder.root, "shop").writeText("a file where the folder has to be")
        val signIn = SignIn(file())
        assertFalse(signIn.begin())
        assertNull(signIn.number())
        askAll(api(signIn))
        assertTrue(asked.isNotEmpty() && numbers().all { it == null })
    }

    @Test fun `what is not a number of a sign-in is never sent`() = runTest {
        file().parentFile!!.mkdirs()
        for (text in listOf("", "x", UUID.randomUUID().toString().dropLast(1), UUID.randomUUID().toString().uppercase() + "A", UUID.randomUUID().toString() + "\nx: y")) {
            file().writeText(text)
            askAll(api(SignIn(file())))
        }
        assertTrue(asked.isNotEmpty() && numbers().all { it == null })
    }

    @Test fun `no error says the number`() = runTest {
        val signIn = SignIn(file())
        signIn.begin()
        val number = signIn.number()!!
        val answers = listOf<(String) -> Reply>({ throw IOException("offline") }, { Reply(401, """{"code":"X","message":"$number","details":"$number"}""") }, { Reply(200, "{") }, { Reply(200, "[]") })
        var errors = 0
        for (next in answers) {
            answer = next
            val api = api(signIn)
            for (ask in listOf<suspend () -> Unit>({ api.addJob(Recorded.add) }, { api.findRecords("customer", "a") }, { api.door() }, { api.wake() })) {
                try { ask() } catch (e: Exception) { errors++; assertFalse("${e.javaClass}", generateSequence<Throwable>(e) { it.cause }.any { number in it.toString() }) }
            }
        }
        assertEquals(15, errors)
        assertFalse(signIn.toString().contains(number))
    }

    @Test fun `deleting everything takes it away`() = runTest {
        val signIn = SignIn(file())
        signIn.begin()
        val keep = MemoryKeep()
        val safe = object : Safe { override fun seal(plain: String) = plain; override fun open(sealed: String) = sealed; override fun forget() = Unit }
        Line(null, Session(keep, safe, { 0 }, keep::store, { Recorded.add.deviceId }, CUSTOMER), CUSTOMER, SCCV, backgroundScope, { _, _, _, _ -> throw OFFLINE }, { _, _, _ -> throw OFFLINE }, { 0 }, { "" }, signIn = signIn).deleteAccount { }
        assertNull(signIn.number())
    }
}
