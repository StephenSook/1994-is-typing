package typing1994

private val THIS_COMPUTER = Regex("^wss://(10\\.0\\.2\\.2|127\\.0\\.0\\.1|localhost)(?=[:/])")

/** Only in the debug build: the shop for tests on this computer has no encryption. Every other address stays as it is. */
internal fun socketAddress(url: String) = url.replace(THIS_COMPUTER, "ws://$1")
