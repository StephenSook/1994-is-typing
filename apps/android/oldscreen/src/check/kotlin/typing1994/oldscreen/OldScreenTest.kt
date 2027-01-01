package typing1994.oldscreen

import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.util.zip.InflaterInputStream

/**
 * The real Rust library, called from Kotlin, on a computer and on an emulator.
 * All pictures are drawn by crates/mobile/examples/pictures.rs, none is from a camera.
 */
class OldScreenTest {
    private fun file(name: String) = checkNotNull(javaClass.classLoader?.getResourceAsStream(name)) { name }
    private val script = file("script.json").use { Json.parseToJsonElement(it.readBytes().decodeToString()).jsonObject }
    private fun text(name: String) = script.getValue(name).jsonPrimitive.content
    private val width = text("width").toInt()
    private val height = text("height").toInt()
    private val inks = script.getValue("inks").jsonArray.map { i -> i.jsonArray.map { it.jsonPrimitive.int.toUByte() }.let { (a, f, b) -> InkLevels(a, f, b) } }
    private val letters = ShopLetters.Drawn(script.getValue("letters").jsonArray.map { it.jsonPrimitive.int.toByte() }.toByteArray())

    private fun picture(name: String): GreyPicture {
        val bytes = InflaterInputStream(file(name.replace(".grey", ".z"))).use { it.readBytes() }
        return checkNotNull(greyPicture(ByteBuffer.wrap(bytes), width, height, width))
    }
    private fun reader() = ScreenReader(text("table"), text("tableSha"), 25u, letters, inks)
    private fun session(job: String = text("job"), mode: WriteMode = WriteMode.OLD_PC) =
        Session.start(text("map"), job, mode, WalkRules(true, script.getValue("passAfter").jsonArray.map { it.jsonPrimitive.content }), text("pictures"))
    private inline fun <reified T : Throwable> throws(crossinline call: () -> Unit) { assertThrows(T::class.java) { call() } }

    @Test fun one_job_from_pictures_to_read_back() {
        val eye = reader()
        val session = session()
        val steps = script.getValue("steps").jsonArray.map { it.jsonObject }
        assertTrue(steps.size > 20)
        var taken = 0uL
        for (step in steps) {
            val picture = picture(step.getValue("picture").jsonPrimitive.content)
            var action: Action = Action.Wait
            var looks = 0
            while (action == Action.Wait && looks++ < 20) {
                val seen = eye.look(picture, ++taken)
                if (seen is Seen.Clear) assertEquals(step.getValue("lines").jsonArray.map { it.jsonPrimitive.content }, seen.screen.lines())
                action = session.see(seen)
                seen.destroy()
            }
            val press = step.getValue("press") as? JsonObject
            when (val end = action) {
                is Action.Send -> when (val key = end.press) {
                    is Press.Named -> assertEquals(press?.get("key")?.jsonPrimitive?.content, key.key)
                    is Press.Text -> assertEquals(press?.get("text")?.jsonPrimitive?.content, key.text)
                }
                is Action.ReadBack -> {
                    assertNull(press)
                    assertEquals("Read back on the screen", end.says)
                    val fields = script.getValue("fields").jsonArray.map { f -> f.jsonObject.getValue("key").jsonPrimitive.content to f.jsonObject.getValue("shown").jsonPrimitive.content }
                    assertEquals(fields, end.fields.map { it.key to it.shown })
                }
                else -> fail("${step["picture"]} gave $end")
            }
            if (press != null) session.keySent(taken)
            eye.startAgain()
        }
    }

    @Test fun glare_gives_the_cells_and_no_key() {
        val eye = reader()
        val session = session()
        val glare = picture("glare.grey")
        for (taken in 1uL..8uL) {
            val seen = eye.look(glare, taken) as Seen.NotSure
            assertEquals(Doubt.CELLS, seen.doubt)
            assertTrue(Place(12u, 41u) in seen.cells)
            assertEquals(Action.Unsure, session.see(seen))
        }
    }

    @Test fun a_size_that_lies_throws() {
        val eye = reader()
        for ((w, h, row) in listOf(Triple(UInt.MAX_VALUE, UInt.MAX_VALUE, UInt.MAX_VALUE), Triple(1440u, 960u, 1440u), Triple(0u, 0u, 0u), Triple(1440u, 960u, 1u)))
            throws<CoreException.BadPicture> { eye.look(GreyPicture(ByteArray(100), w, h, row), 1u) }
    }

    @Test fun only_a_job_for_an_old_computer_starts() {
        throws<CoreException.NotForAnOldPc> { session(text("cloudJob")) }
        throws<CoreException.NotForAnOldPc> { session(mode = WriteMode.CLOUD) }
        throws<CoreException.BadJob> { session("{") }
    }

    @Test fun rows_of_a_camera_are_longer_than_the_picture() {
        val plain = picture("00.grey").bytes
        val row = width + 64
        val padded = ByteBuffer.allocateDirect(row * (height - 1) + width)
        for (y in 0 until height) { padded.position(y * row); padded.put(plain, y * width, width) }
        val eye = reader()
        val seen = (1uL..3uL).map { eye.look(checkNotNull(greyPicture(padded, width, height, row)), it) }.last() as Seen.Clear
        assertTrue(seen.screen.lines().joinToString("").contains("Clientes"))
        assertNull(greyPicture(padded, width, height + 1, row))
        assertNull(greyPicture(padded, width, height, width - 1))
        assertNull(greyPicture(padded, Int.MAX_VALUE, Int.MAX_VALUE, Int.MAX_VALUE))
    }
}
