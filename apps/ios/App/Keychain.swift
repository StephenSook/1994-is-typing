// The key of the guest's shop. It stays on this phone, and a send in the background can read it while the phone is locked.
import Foundation
import Kit
import Security

struct Keychain: ShopKeeping {
  private let what: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "app.oldtyping.shop", kSecAttrAccount: "shop", kSecUseDataProtectionKeychain: true]

  func read() throws -> [KeptShop] {
    var found: CFTypeRef?
    let status = SecItemCopyMatching(what.merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 } as CFDictionary, &found)
    // Only this one says that there is nothing. Before the first unlock the phone says that it may not ask.
    if status == errSecItemNotFound { return [] }
    guard status == errSecSuccess, let data = found as? Data else { throw NotKept(status: status) }
    // An app from before wrote one shop alone.
    return try (try? JSONDecoder().decode([KeptShop].self, from: data)) ?? [JSONDecoder().decode(KeptShop.self, from: data)]
  }
  func write(_ shops: [KeptShop]) throws {
    if shops.isEmpty {
      let gone = SecItemDelete(what as CFDictionary)
      if gone != errSecSuccess, gone != errSecItemNotFound { throw NotKept(status: gone) }
      return
    }
    let data = try JSONEncoder().encode(shops)
    // One step: a phone that dies here has the old shop or the new one, never none.
    let new: [CFString: Any] = [kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
    var status = SecItemUpdate(what as CFDictionary, new as CFDictionary)
    if status == errSecItemNotFound { status = SecItemAdd(what.merging(new) { $1 } as CFDictionary, nil) }
    if status != errSecSuccess { throw NotKept(status: status) }
  }
  struct NotKept: Error { let status: OSStatus }
}
