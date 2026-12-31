package typing1994

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.google.zxing.BarcodeFormat
import com.google.zxing.MultiFormatWriter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import typing1994.logic.BadVin
import typing1994.logic.CUSTOMER
import typing1994.logic.Join
import typing1994.logic.OpenRecord
import typing1994.logic.Reader
import typing1994.logic.Site
import typing1994.logic.StrayInvitation
import typing1994.logic.scanned

/** The real reader on a real processor. Another program draws the codes, so the reader does not check itself. */
@RunWith(AndroidJUnit4::class)
class ScannerTest {
    private fun drawn(text: String, kind: BarcodeFormat, w: Int, h: Int): Bitmap {
        val m = MultiFormatWriter().encode(text, kind, w, h)
        val pixels = IntArray(m.width * m.height) { if (m[it % m.width, it / m.width]) Color.BLACK else Color.WHITE }
        val page = Bitmap.createBitmap(m.width + 200, m.height + 200, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.WHITE) }
        page.setPixels(pixels, 0, m.width, 100, 100, m.width, m.height)
        return page
    }
    private fun read(picture: Bitmap, turn: Int = 0) = codeReader().read(picture, Rect(), turn).firstOrNull()?.text
    private fun use(text: String, joins: Boolean = false) = scanned(text, CUSTOMER, CUSTOMER.fields, Reader(), Site.of("https://1994.example"), joins)

    @Test fun carNumberFromADoorLabel() {
        val vin = "1M8GDM9AXKP042788" // The well known example of the check digit, no real car of a customer.
        for (kind in listOf(BarcodeFormat.CODE_39, BarcodeFormat.CODE_128, BarcodeFormat.QR_CODE)) {
            val square = kind == BarcodeFormat.QR_CODE
            assertEquals("$kind", vin, read(drawn(vin, kind, if (square) 400 else 1000, if (square) 400 else 160)))
        }
        assertEquals("the phone is held on its side", vin, read(drawn(vin, BarcodeFormat.CODE_39, 1000, 160), 90))
        assertTrue(use("1M8GDM9A1KP042788") is BadVin)
    }

    @Test fun shelfCode() = assertEquals("4006381333931", read(drawn("4006381333931", BarcodeFormat.EAN_13, 500, 200)))

    @Test fun ownLabelAndInvitation() {
        assertEquals(OpenRecord("customer", "23"), use(read(drawn("1994:record:customer:23", BarcodeFormat.QR_CODE, 300, 300))!!))
        val invitation = read(drawn("https://1994.example/join#abcdefghijklmnopqrstuvwxyz", BarcodeFormat.QR_CODE, 400, 400))!!
        assertTrue(use(invitation) is StrayInvitation)
        assertTrue(use(invitation, joins = true) is Join)
    }

    @Test fun whitePaperIsNoCode() = assertEquals(null, read(Bitmap.createBitmap(400, 400, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.WHITE) }))
}
