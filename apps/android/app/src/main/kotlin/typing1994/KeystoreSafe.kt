// The key of the shop is locked with a key that never leaves the safe of the phone. The file of the app alone opens nothing.
package typing1994

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.io.IOException
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.ProviderException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import typing1994.logic.Safe

class KeystoreSafe(private val name: String = "shop") : Safe {
    private fun store() = KeyStore.getInstance(STORE).apply { load(null) }
    private fun key(): SecretKey? = store().getKey(name, null) as SecretKey?
    private fun newKey(): SecretKey = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply {
        init(KeyGenParameterSpec.Builder(name, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
    }.generateKey()

    /** Some phones have a safe that fails. Then there is no shop, and the app says that the line is lost. */
    private fun <T> careful(work: () -> T?): T? = try { work() } catch (_: GeneralSecurityException) { null } catch (_: ProviderException) { null } catch (_: IOException) { null } catch (_: IllegalArgumentException) { null }

    override fun seal(plain: String) = careful {
        val c = Cipher.getInstance(WAY).apply { init(Cipher.ENCRYPT_MODE, key() ?: newKey()) }
        Base64.encodeToString(c.iv + c.doFinal(plain.toByteArray()), Base64.NO_WRAP)
    }

    override fun open(sealed: String) = careful {
        val all = Base64.decode(sealed, Base64.NO_WRAP)
        require(all.size > IV)
        key()?.let { k -> String(Cipher.getInstance(WAY).apply { init(Cipher.DECRYPT_MODE, k, GCMParameterSpec(128, all, 0, IV)) }.doFinal(all, IV, all.size - IV)) }
    }

    override fun forget() { careful { store().deleteEntry(name) } }

    private companion object { const val STORE = "AndroidKeyStore"; const val WAY = "AES/GCM/NoPadding"; const val IV = 12 }
}
