// The key of the guest's shop. It stays on this phone, and a send in the background can read it while the phone is locked.
import Foundation
import Kit
import Security

struct Keychain: ShopKeeping {
  private let what: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "app.oldtyping.shop", kSecAttrAccount: "shop", kSecUseDataProtectionKeychain: true]

  func read() -> KeptShop? {
    var found: CFTypeRef?
    guard SecItemCopyMatching(what.merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 } as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
    return try? JSONDecoder().decode(KeptShop.self, from: data)
  }
  func write(_ shop: KeptShop?) {
    guard let shop, let data = try? JSONEncoder().encode(shop) else {
      SecItemDelete(what as CFDictionary)
      return
    }
    // One step: a phone that dies here has the old shop or the new one, never none.
    let new: [CFString: Any] = [kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
    if SecItemUpdate(what as CFDictionary, new as CFDictionary) == errSecItemNotFound { SecItemAdd(what.merging(new) { $1 } as CFDictionary, nil) }
  }
}
