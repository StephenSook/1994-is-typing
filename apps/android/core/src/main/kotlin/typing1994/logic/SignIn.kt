// The number of one sign-in. The same as apps/web/src/phone/signIn.ts and apps/ios/Kit/Sources/Kit/Phone/SignIn.swift.
package typing1994.logic

import java.io.File
import java.io.IOException
import java.util.UUID

/**
 * The database tells two phones of one person apart by this number (docs/plan/DATABASE.md, point 73). It gives no right, and a guest has none.
 * It stands in a file of this app that never goes into a backup, because on a second phone it would make one sign-in of two. Each call reads it
 * there. When the phone keeps nothing there is no number. Then the person can do everything but take the keyboard.
 *
 * `begin` belongs right behind the answer to the person's own sign-in, and `end` to signing out. Nobody can sign in on this phone yet.
 */
class SignIn(private val file: File, private val newId: () -> String = { UUID.randomUUID().toString() }) {
    /** False: the phone did not keep it. */
    fun begin(): Boolean {
        // Away with the old one first. That also works where there is no room for a new one.
        end()
        val number = newId()
        try { file.parentFile?.mkdirs(); file.writeText(number) } catch (_: IOException) { end() }
        return number() == number
    }
    fun end() { file.delete() }
    /** The database reads only this form. Of anything else, such as a file that was half written, nothing is sent. */
    fun number(): String? = try { file.readText().takeIf(FORM::matches) } catch (_: IOException) { null }

    companion object {
        /** The only place where the number stands in a call: never in an address, a body or an error. */
        internal const val HEADER = "x-sign-in"
        private val FORM = Regex("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
    }
}
