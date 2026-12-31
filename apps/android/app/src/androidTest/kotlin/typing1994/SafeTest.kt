package typing1994

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.security.KeyStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** The real safe of the system, with a key of its own name so that the app's key is not touched. */
@RunWith(AndroidJUnit4::class)
class SafeTest {
    private fun has(name: String) = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.containsAlias(name)

    @Test fun sealsOpensAndForgets() {
        val safe = KeystoreSafe("test")
        val sealed = safe.seal("the key of a shop")!!
        assertFalse(sealed.contains("shop"))
        assertNotEquals("never the same twice", sealed, safe.seal("the key of a shop"))
        assertEquals("the key of a shop", KeystoreSafe("test").open(sealed))
        assertNull("changed on the way", safe.open("A" + sealed.drop(1).dropLast(4) + "AAA="))
        assertNull("not sealed", safe.open("plain"))
        assertTrue(has("test"))
        safe.forget()
        assertFalse(has("test"))
        assertNull(safe.open(sealed))
    }
}
