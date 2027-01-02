package typing1994

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * The build stops for a package that no line names. It cannot see what a package has from others inside, so that is named here.
 * Nobody but a person finds it: read the source of the new version, what its build takes in, and the notices in those files.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = Application::class)
class LicenceTest {
    private val shown by lazy { ApplicationProvider.getApplicationContext<Application>().assets.open("licences.txt").bufferedReader().use { it.readText() } }

    /** The words of each notice, by what it is for. They stand on the screen under the name of the package that carries them. */
    private val inside = mapOf(
        // zueci.c of zxing-cpp 3.2.3, which its CMakeLists.txt puts into every reader, and the decoder in that file.
        "io.github.zxing-cpp:android" to listOf(
            "libzueci - an open source UTF-8 ECI library adapted from libzint\nCopyright (C) 2022 gitlost\n",
            "Redistributions in binary form must reproduce the above copyright",
            "Copyright (c) 2008-2009 Bjoern Hoehrmann",
            "The above copyright notice and this permission notice shall be included in all copies or substantial portions\nof the Software.",
        ),
        "androidx.camera:camera-core" to listOf("Copyright 2011 The LibYuv Project Authors. All rights reserved."),
        "com.squareup.okhttp3:okhttp-android" to listOf("https://publicsuffix.org/list/public_suffix_list.dat"),
    )

    @Test fun `what a package has from others inside stands there too`() {
        // One part is the names of the packages, and then the notice that they are under.
        val parts = shown.split("\n\n\n")
        assertTrue("${parts.size} parts", parts.size > 8)
        for ((name, words) in inside) for (word in words) {
            assertTrue("$name: $word", parts.any { part -> word in part && name in part.substringBefore("\n\n").lines() })
        }
    }

    /** Another version can have other code inside. Read it, and then write the new number here. */
    @Test fun `the version of the scanner is the one that was read`() {
        val lines = java.io.File("../gradle/libs.versions.toml").readLines().filter { it.startsWith("zxingCpp") }
        assertEquals(listOf("zxingCpp = \"3.2.3\""), lines)
    }
}
