// Made by apps/ios/words/build.py from the web's list. Do not change it by hand.
import Foundation

public enum Words {
  /// Found in the shop's file.
  public static var add: String { String(localized: "add", table: "Words", bundle: .module) }
  /// {count} new rows.
  public static func added(count: Int) -> String { String(localized: "added \(count)", table: "Words", bundle: .module) }
  /// Point the camera at the screen.
  public static var aim: String { String(localized: "aim", table: "Words", bundle: .module) }
  /// Use the letters your shop uses for names.
  public static var alphabet: String { String(localized: "alphabet", table: "Words", bundle: .module) }
  /// Another entry
  public static var another: String { String(localized: "another", table: "Words", bundle: .module) }
  /// Counter bell
  public static var bell: String { String(localized: "bell", table: "Words", bundle: .module) }
  /// {found} of {total} boxes match
  public static func boxesMatch(found: Int, total: Int) -> String { String(localized: "boxesMatch \(found) \(total)", table: "Words", bundle: .module) }
  /// Add another
  public static var buttonAnother: String { String(localized: "buttonAnother", table: "Words", bundle: .module) }
  /// Open camera
  public static var buttonCamera: String { String(localized: "buttonCamera", table: "Words", bundle: .module) }
  /// Change it
  public static var buttonChange: String { String(localized: "buttonChange", table: "Words", bundle: .module) }
  /// See the 4 checks
  public static var buttonChecks: String { String(localized: "buttonChecks", table: "Words", bundle: .module) }
  /// Close
  public static var buttonClose: String { String(localized: "buttonClose", table: "Words", bundle: .module) }
  /// Cut it
  public static var buttonCut: String { String(localized: "buttonCut", table: "Words", bundle: .module) }
  /// Download
  public static var buttonDownload: String { String(localized: "buttonDownload", table: "Words", bundle: .module) }
  /// Empty the trash
  public static var buttonEmpty: String { String(localized: "buttonEmpty", table: "Words", bundle: .module) }
  /// Use an example
  public static var buttonExample: String { String(localized: "buttonExample", table: "Words", bundle: .module) }
  /// Fill the boxes
  public static var buttonFill: String { String(localized: "buttonFill", table: "Words", bundle: .module) }
  /// Forget everything
  public static var buttonForget: String { String(localized: "buttonForget", table: "Words", bundle: .module) }
  /// Give it back
  public static var buttonGive: String { String(localized: "buttonGive", table: "Words", bundle: .module) }
  /// Hide the 4 checks
  public static var buttonHide: String { String(localized: "buttonHide", table: "Words", bundle: .module) }
  /// Go to the first page
  public static var buttonHome: String { String(localized: "buttonHome", table: "Words", bundle: .module) }
  /// Keep it
  public static var buttonKeep: String { String(localized: "buttonKeep", table: "Words", bundle: .module) }
  /// Leave it on
  public static var buttonLeave: String { String(localized: "buttonLeave", table: "Words", bundle: .module) }
  /// Keep mine
  public static var buttonMine: String { String(localized: "buttonMine", table: "Words", bundle: .module) }
  /// It is not there
  public static var buttonMissing: String { String(localized: "buttonMissing", table: "Words", bundle: .module) }
  /// More
  public static var buttonMore: String { String(localized: "buttonMore", table: "Words", bundle: .module) }
  /// Start a new book
  public static var buttonNewBook: String { String(localized: "buttonNewBook", table: "Words", bundle: .module) }
  /// Put it in the new shop
  public static var buttonNewShop: String { String(localized: "buttonNewShop", table: "Words", bundle: .module) }
  /// Next field
  public static var buttonNext: String { String(localized: "buttonNext", table: "Words", bundle: .module) }
  /// Night
  public static var buttonNight: String { String(localized: "buttonNight", table: "Words", bundle: .module) }
  /// Leave it out
  public static var buttonOmit: String { String(localized: "buttonOmit", table: "Words", bundle: .module) }
  /// Paste a message
  public static var buttonPaste: String { String(localized: "buttonPaste", table: "Words", bundle: .module) }
  /// Power
  public static var buttonPower: String { String(localized: "buttonPower", table: "Words", bundle: .module) }
  /// Start practice, {count} MB
  public static func buttonPractice(count: Int) -> String { String(localized: "buttonPractice \(count)", table: "Words", bundle: .module) }
  /// Load it again
  public static var buttonReload: String { String(localized: "buttonReload", table: "Words", bundle: .module) }
  /// Put it back
  public static var buttonRestore: String { String(localized: "buttonRestore", table: "Words", bundle: .module) }
  /// Try again
  public static var buttonRetry: String { String(localized: "buttonRetry", table: "Words", bundle: .module) }
  /// Save
  public static var buttonSave: String { String(localized: "buttonSave", table: "Words", bundle: .module) }
  /// Sign in
  public static var buttonSignIn: String { String(localized: "buttonSignIn", table: "Words", bundle: .module) }
  /// Sit down
  public static var buttonSit: String { String(localized: "buttonSit", table: "Words", bundle: .module) }
  /// Sound
  public static var buttonSound: String { String(localized: "buttonSound", table: "Words", bundle: .module) }
  /// Stand up
  public static var buttonStand: String { String(localized: "buttonStand", table: "Words", bundle: .module) }
  /// Take the keyboard
  public static var buttonTake: String { String(localized: "buttonTake", table: "Words", bundle: .module) }
  /// Keep theirs
  public static var buttonTheirs: String { String(localized: "buttonTheirs", table: "Words", bundle: .module) }
  /// It is there
  public static var buttonThere: String { String(localized: "buttonThere", table: "Words", bundle: .module) }
  /// Delete
  public static var buttonThrowAway: String { String(localized: "buttonThrowAway", table: "Words", bundle: .module) }
  /// Tidy up
  public static var buttonTidy: String { String(localized: "buttonTidy", table: "Words", bundle: .module) }
  /// Your turn
  public static var buttonTurn: String { String(localized: "buttonTurn", table: "Words", bundle: .module) }
  /// Save it again
  public static var buttonTwice: String { String(localized: "buttonTwice", table: "Words", bundle: .module) }
  /// Undo
  public static var buttonUndo: String { String(localized: "buttonUndo", table: "Words", bundle: .module) }
  /// Use {letter}
  public static func buttonUse(letter: String) -> String { String(localized: "buttonUse \(apart(letter))", table: "Words", bundle: .module) }
  /// The old program lists this name only once, so look for it by its number.
  public static var byNumber: String { String(localized: "byNumber", table: "Words", bundle: .module) }
  /// Changed in {file}
  public static func bytesChanged(file: String) -> String { String(localized: "bytesChanged \(apart(file))", table: "Words", bundle: .module) }
  /// Cannot see the screen.
  public static var cameraLost: String { String(localized: "cameraLost", table: "Words", bundle: .module) }
  /// This phone cannot scan. Type it instead.
  public static var cameraNone: String { String(localized: "cameraNone", table: "Words", bundle: .module) }
  /// The camera is off for this app.
  public static var cameraOff: String { String(localized: "cameraOff", table: "Words", bundle: .module) }
  /// {program} turns plain letters into capitals.
  public static func capitals(program: String) -> String { String(localized: "capitals \(apart(program))", table: "Words", bundle: .module) }
  /// Shop cat
  public static var cat: String { String(localized: "cat", table: "Words", bundle: .module) }
  /// Check the full year.
  public static var century: String { String(localized: "century", table: "Words", bundle: .module) }
  /// {program} changed it to
  public static func changed(program: String) -> String { String(localized: "changed \(apart(program))", table: "Words", bundle: .module) }
  /// Still there after reopening
  public static var checkAgain: String { String(localized: "checkAgain", table: "Words", bundle: .module) }
  /// Checking whether it arrived
  public static var checkArrived: String { String(localized: "checkArrived", table: "Words", bundle: .module) }
  /// The check digit does not match. Compare each letter.
  public static var checkDigit: String { String(localized: "checkDigit", table: "Words", bundle: .module) }
  /// File matches ({found}/{total})
  public static func checkFile(found: Int, total: Int) -> String { String(localized: "checkFile \(found) \(total)", table: "Words", bundle: .module) }
  /// Row count matches
  public static var checkRows: String { String(localized: "checkRows", table: "Words", bundle: .module) }
  /// Screen matches ({shown}/{total})
  public static func checkScreen(shown: Int, total: Int) -> String { String(localized: "checkScreen \(shown) \(total)", table: "Words", bundle: .module) }
  /// Checking the file
  public static var checking: String { String(localized: "checking", table: "Words", bundle: .module) }
  /// Checking your entry.
  public static var checkingEntry: String { String(localized: "checkingEntry", table: "Words", bundle: .module) }
  /// Choose from the list.
  public static var choice: String { String(localized: "choice", table: "Words", bundle: .module) }
  /// Wall clock
  public static var clock: String { String(localized: "clock", table: "Words", bundle: .module) }
  /// Close {title}
  public static func closeWindow(title: String) -> String { String(localized: "closeWindow \(apart(title))", table: "Words", bundle: .module) }
  /// Code
  public static var code: String { String(localized: "code", table: "Words", bundle: .module) }
  /// Coming!
  public static var coming: String { String(localized: "coming", table: "Words", bundle: .module) }
  /// Old computer
  public static var computer: String { String(localized: "computer", table: "Words", bundle: .module) }
  /// Cut the power?
  public static var confirmCut: String { String(localized: "confirmCut", table: "Words", bundle: .module) }
  /// The note says not to. Your entry is checked again when it comes back.
  public static var confirmHint: String { String(localized: "confirmHint", table: "Words", bundle: .module) }
  /// Someone changed this
  public static var conflict: String { String(localized: "conflict", table: "Words", bundle: .module) }
  /// It is not what you opened.
  public static var conflictHint: String { String(localized: "conflictHint", table: "Words", bundle: .module) }
  /// Copy
  public static var copy: String { String(localized: "copy", table: "Words", bundle: .module) }
  /// Country
  public static var country: String { String(localized: "country", table: "Words", bundle: .module) }
  /// The power could not be cut.
  public static var cutFailed: String { String(localized: "cutFailed", table: "Words", bundle: .module) }
  /// Waking up
  public static var database_asleep: String { String(localized: "database_asleep", table: "Words", bundle: .module) }
  /// Check the date.
  public static var date: String { String(localized: "date", table: "Words", bundle: .module) }
  /// Delete everything
  public static var deleteAll: String { String(localized: "deleteAll", table: "Words", bundle: .module) }
  /// Delete your shop and all entries?
  public static var deleteAsk: String { String(localized: "deleteAsk", table: "Words", bundle: .module) }
  /// Ends your shop and clears this phone.
  public static var deleteHint: String { String(localized: "deleteHint", table: "Words", bundle: .module) }
  /// Desk changes recorded.
  public static var desk: String { String(localized: "desk", table: "Words", bundle: .module) }
  /// Desk
  public static var desktop: String { String(localized: "desktop", table: "Words", bundle: .module) }
  /// Sent from
  public static var device: String { String(localized: "device", table: "Words", bundle: .module) }
  /// That did not work. Please try again.
  public static var didNotWork: String { String(localized: "didNotWork", table: "Words", bundle: .module) }
  /// Downloading is not ready yet.
  public static var downloadLater: String { String(localized: "downloadLater", table: "Words", bundle: .module) }
  /// Draft translation
  public static var draft: String { String(localized: "draft", table: "Words", bundle: .module) }
  /// Disk drawer
  public static var drawer: String { String(localized: "drawer", table: "Words", bundle: .module) }
  /// Not typed in
  public static var dropped: String { String(localized: "dropped", table: "Words", bundle: .module) }
  /// This copy of the shop has ended.
  public static var droppedHint: String { String(localized: "droppedHint", table: "Words", bundle: .module) }
  /// Record updated.
  public static var edit: String { String(localized: "edit", table: "Words", bundle: .module) }
  /// Change a record
  public static var editing: String { String(localized: "editing", table: "Words", bundle: .module) }
  /// Empty
  public static var empty: String { String(localized: "empty", table: "Words", bundle: .module) }
  /// Ends at
  public static var endsAt: String { String(localized: "endsAt", table: "Words", bundle: .module) }
  /// This browser has left that shop.
  public static var entryLeft: String { String(localized: "entryLeft", table: "Words", bundle: .module) }
  /// Example
  public static var example: String { String(localized: "example", table: "Words", bundle: .module) }
  /// Your turn ended.
  public static var expired: String { String(localized: "expired", table: "Words", bundle: .module) }
  /// Does not match
  public static var failed: String { String(localized: "failed", table: "Words", bundle: .module) }
  /// Address
  public static var fieldAddress: String { String(localized: "fieldAddress", table: "Words", bundle: .module) }
  /// Birthday
  public static var fieldBirthday: String { String(localized: "fieldBirthday", table: "Words", bundle: .module) }
  /// City
  public static var fieldCity: String { String(localized: "fieldCity", table: "Words", bundle: .module) }
  /// Customer number
  public static var fieldCode: String { String(localized: "fieldCode", table: "Words", bundle: .module) }
  /// Savings group
  public static var fieldGroup: String { String(localized: "fieldGroup", table: "Words", bundle: .module) }
  /// ID card
  public static var fieldId: String { String(localized: "fieldId", table: "Words", bundle: .module) }
  /// Name
  public static var fieldName: String { String(localized: "fieldName", table: "Words", bundle: .module) }
  /// Phone
  public static var fieldPhone: String { String(localized: "fieldPhone", table: "Words", bundle: .module) }
  /// Postcode
  public static var fieldPostcode: String { String(localized: "fieldPostcode", table: "Words", bundle: .module) }
  /// State
  public static var fieldState: String { String(localized: "fieldState", table: "Words", bundle: .module) }
  /// Tax number
  public static var fieldTax: String { String(localized: "fieldTax", table: "Words", bundle: .module) }
  /// No copies yet. The first entry makes one.
  public static var filesEmpty: String { String(localized: "filesEmpty", table: "Words", bundle: .module) }
  /// Find a record
  public static var find: String { String(localized: "find", table: "Words", bundle: .module) }
  /// Name or number
  public static var findLabel: String { String(localized: "findLabel", table: "Words", bundle: .module) }
  /// This record is too large to show here.
  public static var findLarge: String { String(localized: "findLarge", table: "Words", bundle: .module) }
  /// Nothing found.
  public static var findNone: String { String(localized: "findNone", table: "Words", bundle: .module) }
  /// Too many records match. Type more of the name.
  public static var findWide: String { String(localized: "findWide", table: "Words", bundle: .module) }
  /// Will it work for my shop?
  public static var fitAsk: String { String(localized: "fitAsk", table: "Words", bundle: .module) }
  /// No box can hold this.
  public static var fitsNothing: String { String(localized: "fitsNothing", table: "Words", bundle: .module) }
  /// Forget everything on this browser
  public static var forget: String { String(localized: "forget", table: "Words", bundle: .module) }
  /// Forget everything here?
  public static var forgetAsk: String { String(localized: "forgetAsk", table: "Words", bundle: .module) }
  /// Your entries, the practice copy and your settings go. A shop keeps what it has.
  public static var forgetHint: String { String(localized: "forgetHint", table: "Words", bundle: .module) }
  /// Never sent: {count}
  public static func forgetUnsent(count: Int) -> String { String(localized: "forgetUnsent \(count)", table: "Words", bundle: .module) }
  /// This browser has forgotten everything.
  public static var forgotten: String { String(localized: "forgotten", table: "Words", bundle: .module) }
  /// New customer
  public static var formCustomer: String { String(localized: "formCustomer", table: "Words", bundle: .module) }
  /// File holds
  public static var found: String { String(localized: "found", table: "Words", bundle: .module) }
  /// All computers are busy.
  public static var full: String { String(localized: "full", table: "Words", bundle: .module) }
  /// Leave this shop?
  public static var goesAsk: String { String(localized: "goesAsk", table: "Words", bundle: .module) }
  /// What you are writing will be deleted.
  public static var goesDraft: String { String(localized: "goesDraft", table: "Words", bundle: .module) }
  /// Refused by the shop: {count}. They will be deleted.
  public static func goesRefused(count: Int) -> String { String(localized: "goesRefused \(count)", table: "Words", bundle: .module) }
  /// Sent, but no answer: {count}. This phone will forget them.
  public static func goesUnknown(count: Int) -> String { String(localized: "goesUnknown \(count)", table: "Words", bundle: .module) }
  /// Hidden on screen ({count})
  public static func hidden(count: Int) -> String { String(localized: "hidden \(count)", table: "Words", bundle: .module) }
  /// How do you know?
  public static var howKnow: String { String(localized: "howKnow", table: "Words", bundle: .module) }
  /// Ready
  public static var idle: String { String(localized: "idle", table: "Words", bundle: .module) }
  /// If the phone is lost, this is lost too.
  public static var ifLost: String { String(localized: "ifLost", table: "Words", bundle: .module) }
  /// Shop imported.
  public static var `import`: String { String(localized: "import", table: "Words", bundle: .module) }
  /// You write for shop {shop}
  public static func inShop(shop: String) -> String { String(localized: "inShop \(apart(shop))", table: "Words", bundle: .module) }
  /// Fill this in. The old program types it.
  public static var intro: String { String(localized: "intro", table: "Words", bundle: .module) }
  /// From now on, new entries go to the other shop.
  public static var inviteGoes: String { String(localized: "inviteGoes", table: "Words", bundle: .module) }
  /// This phone leaves your own shop.
  public static var inviteLeaveOwn: String { String(localized: "inviteLeaveOwn", table: "Words", bundle: .module) }
  /// This phone leaves shop {shop}.
  public static func inviteLeaveShop(shop: String) -> String { String(localized: "inviteLeaveShop \(apart(shop))", table: "Words", bundle: .module) }
  /// Not sent yet: {count}. They will be deleted.
  public static func inviteLose(count: Int) -> String { String(localized: "inviteLose \(count)", table: "Words", bundle: .module) }
  /// Do not join
  public static var inviteStay: String { String(localized: "inviteStay", table: "Words", bundle: .module) }
  /// The name of that shop is not known.
  public static var inviteUnknown: String { String(localized: "inviteUnknown", table: "Words", bundle: .module) }
  /// Join the shop that invited you?
  public static var invitedAsk: String { String(localized: "invitedAsk", table: "Words", bundle: .module) }
  /// Join the shop
  public static var invitedJoin: String { String(localized: "invitedJoin", table: "Words", bundle: .module) }
  /// Join a shop
  public static var join: String { String(localized: "join", table: "Words", bundle: .module) }
  /// New entries go to the other shop.
  public static var joinGoes: String { String(localized: "joinGoes", table: "Words", bundle: .module) }
  /// This invitation does not work any more.
  public static var joinGone: String { String(localized: "joinGone", table: "Words", bundle: .module) }
  /// Ask the shop for a new one.
  public static var joinGoneHint: String { String(localized: "joinGoneHint", table: "Words", bundle: .module) }
  /// Scan the code that the shop gave you.
  public static var joinHint: String { String(localized: "joinHint", table: "Words", bundle: .module) }
  /// This browser leaves the shop it is in now.
  public static var joinLeaves: String { String(localized: "joinLeaves", table: "Words", bundle: .module) }
  /// There is no invitation here.
  public static var joinNone: String { String(localized: "joinNone", table: "Words", bundle: .module) }
  /// Open the link or scan the code again.
  public static var joinNoneHint: String { String(localized: "joinNoneHint", table: "Words", bundle: .module) }
  /// They stay in this browser.
  public static var joinStays: String { String(localized: "joinStays", table: "Words", bundle: .module) }
  /// Joining the shop
  public static var joining: String { String(localized: "joining", table: "Words", bundle: .module) }
  /// Keep what I am writing
  public static var keepDraft: String { String(localized: "keepDraft", table: "Words", bundle: .module) }
  /// Delete
  public static var keyDelete: String { String(localized: "keyDelete", table: "Words", bundle: .module) }
  /// Down
  public static var keyDown: String { String(localized: "keyDown", table: "Words", bundle: .module) }
  /// Enter
  public static var keyEnter: String { String(localized: "keyEnter", table: "Words", bundle: .module) }
  /// Escape
  public static var keyEsc: String { String(localized: "keyEsc", table: "Words", bundle: .module) }
  /// Function
  public static var keyFunction: String { String(localized: "keyFunction", table: "Words", bundle: .module) }
  /// Insert
  public static var keyInsert: String { String(localized: "keyInsert", table: "Words", bundle: .module) }
  /// Left
  public static var keyLeft: String { String(localized: "keyLeft", table: "Words", bundle: .module) }
  /// Page down
  public static var keyPageDown: String { String(localized: "keyPageDown", table: "Words", bundle: .module) }
  /// Page up
  public static var keyPageUp: String { String(localized: "keyPageUp", table: "Words", bundle: .module) }
  /// Right
  public static var keyRight: String { String(localized: "keyRight", table: "Words", bundle: .module) }
  /// Tab
  public static var keyTab: String { String(localized: "keyTab", table: "Words", bundle: .module) }
  /// Up
  public static var keyUp: String { String(localized: "keyUp", table: "Words", bundle: .module) }
  /// You have the keyboard
  public static var keyboardMine: String { String(localized: "keyboardMine", table: "Words", bundle: .module) }
  /// Someone has the keyboard
  public static var keyboard_taken: String { String(localized: "keyboard_taken", table: "Words", bundle: .module) }
  /// Desk lamp
  public static var lamp: String { String(localized: "lamp", table: "Words", bundle: .module) }
  /// Language
  public static var language: String { String(localized: "language", table: "Words", bundle: .module) }
  /// My last entries
  public static var lastJobs: String { String(localized: "lastJobs", table: "Words", bundle: .module) }
  /// Too long by {over}. {program} has room for {limit}.
  public static func length(over: Int, program: String, limit: Int) -> String { String(localized: "length \(over) \(apart(program)) \(limit)", table: "Words", bundle: .module) }
  /// {program} has no letter {letter}
  public static func letter(program: String, letter: String) -> String { String(localized: "letter \(apart(program)) \(apart(letter))", table: "Words", bundle: .module) }
  /// Letter keys
  public static var letterKeys: String { String(localized: "letterKeys", table: "Words", bundle: .module) }
  /// Letters of the old screen
  public static var licence: String { String(localized: "licence", table: "Words", bundle: .module) }
  /// It needs a hardware key.
  public static var limitKey: String { String(localized: "limitKey", table: "Words", bundle: .module) }
  /// Its letters are not proven yet.
  public static var limitLetters: String { String(localized: "limitLetters", table: "Words", bundle: .module) }
  /// It draws pictures, not letters.
  public static var limitPictures: String { String(localized: "limitPictures", table: "Words", bundle: .module) }
  /// You only rent it.
  public static var limitRented: String { String(localized: "limitRented", table: "Words", bundle: .module) }
  /// Several computers write to the same files.
  public static var limitShared: String { String(localized: "limitShared", table: "Words", bundle: .module) }
  /// Nobody is waiting.
  public static var lineEmpty: String { String(localized: "lineEmpty", table: "Words", bundle: .module) }
  /// The line is paused
  public static var line_paused: String { String(localized: "line_paused", table: "Words", bundle: .module) }
  /// Look
  public static var look: String { String(localized: "look", table: "Words", bundle: .module) }
  /// Delete
  public static var loseButton: String { String(localized: "loseButton", table: "Words", bundle: .module) }
  /// The connection is lost. Trying again.
  public static var lostLine: String { String(localized: "lostLine", table: "Words", bundle: .module) }
  /// There is no page at this address.
  public static var lostPage: String { String(localized: "lostPage", table: "Words", bundle: .module) }
  /// Starting the old computer
  public static var machine_starting: String { String(localized: "machine_starting", table: "Words", bundle: .module) }
  /// The old computer is busy
  public static var machine_wait: String { String(localized: "machine_wait", table: "Words", bundle: .module) }
  /// Follow the pattern {pattern}.
  public static func mask(pattern: String) -> String { String(localized: "mask \(apart(pattern))", table: "Words", bundle: .module) }
  /// Leave out the minus sign.
  public static var minus: String { String(localized: "minus", table: "Words", bundle: .module) }
  /// This takes a moment.
  public static var moment: String { String(localized: "moment", table: "Words", bundle: .module) }
  /// Move {title} with the arrow keys
  public static func moveWindow(title: String) -> String { String(localized: "moveWindow \(apart(title))", table: "Words", bundle: .module) }
  /// Your old practice entries are thrown away.
  public static var newBookHint: String { String(localized: "newBookHint", table: "Words", bundle: .module) }
  /// You are next.
  public static var next: String { String(localized: "next", table: "Words", bundle: .module) }
  /// Next
  public static var nextUp: String { String(localized: "nextUp", table: "Words", bundle: .module) }
  /// No
  public static var no: String { String(localized: "no", table: "Words", bundle: .module) }
  /// The old computer does not answer.
  public static var noAnswer: String { String(localized: "noAnswer", table: "Words", bundle: .module) }
  /// Nothing is changed yet.
  public static var noChange: String { String(localized: "noChange", table: "Words", bundle: .module) }
  /// Its details can no longer be shown here.
  public static var noDetails: String { String(localized: "noDetails", table: "Words", bundle: .module) }
  /// This is not an invitation.
  public static var noInvitation: String { String(localized: "noInvitation", table: "Words", bundle: .module) }
  /// This is an invitation, not a value for this box.
  public static var notAValue: String { String(localized: "notAValue", table: "Words", bundle: .module) }
  /// The old computer is not connected yet.
  public static var notConnected: String { String(localized: "notConnected", table: "Words", bundle: .module) }
  /// not yet
  public static var notYet: String { String(localized: "notYet", table: "Words", bundle: .module) }
  /// Do not turn off
  public static var note: String { String(localized: "note", table: "Words", bundle: .module) }
  /// Noted.
  public static var noted: String { String(localized: "noted", table: "Words", bundle: .module) }
  /// Nothing to type.
  public static var nothing: String { String(localized: "nothing", table: "Words", bundle: .module) }
  /// No entries yet
  public static var nothingYet: String { String(localized: "nothingYet", table: "Words", bundle: .module) }
  /// Enter a number.
  public static var number: String { String(localized: "number", table: "Words", bundle: .module) }
  /// The service is off.
  public static var off: String { String(localized: "off", table: "Words", bundle: .module) }
  /// Your phone is offline
  public static var offline: String { String(localized: "offline", table: "Words", bundle: .module) }
  /// You can still fill in the form.
  public static var offlineHint: String { String(localized: "offlineHint", table: "Words", bundle: .module) }
  /// This page is out of date
  public static var old_app: String { String(localized: "old_app", table: "Words", bundle: .module) }
  /// Open Settings
  public static var openSettings: String { String(localized: "openSettings", table: "Words", bundle: .module) }
  /// Open your own shop
  public static var openShop: String { String(localized: "openShop", table: "Words", bundle: .module) }
  /// A real old computer, only for you. No sign-in.
  public static var openShopHint: String { String(localized: "openShopHint", table: "Words", bundle: .module) }
  /// Open in another tab
  public static var otherTab: String { String(localized: "otherTab", table: "Words", bundle: .module) }
  /// Our check. Not the program's bill.
  public static var ownCheck: String { String(localized: "ownCheck", table: "Words", bundle: .module) }
  /// A part that you cannot see was changed.
  public static var partHidden: String { String(localized: "partHidden", table: "Words", bundle: .module) }
  /// This part cuts the power. Nothing else.
  public static var partPower: String { String(localized: "partPower", table: "Words", bundle: .module) }
  /// This part reads the file. It cannot type.
  public static var partReads: String { String(localized: "partReads", table: "Words", bundle: .module) }
  /// This part types. It never sees the file.
  public static var partTypes: String { String(localized: "partTypes", table: "Words", bundle: .module) }
  /// One message with the details
  public static var pasteLabel: String { String(localized: "pasteLabel", table: "Words", bundle: .module) }
  /// Phone
  public static var phone: String { String(localized: "phone", table: "Words", bundle: .module) }
  /// This phone has no room to keep it.
  public static var phoneFull: String { String(localized: "phoneFull", table: "Words", bundle: .module) }
  /// Only on this phone.
  public static var phoneOnly: String { String(localized: "phoneOnly", table: "Words", bundle: .module) }
  /// Too many decimal places.
  public static var places: String { String(localized: "places", table: "Words", bundle: .module) }
  /// Power is off
  public static var power_cut: String { String(localized: "power_cut", table: "Words", bundle: .module) }
  /// Practice copy
  public static var practice: String { String(localized: "practice", table: "Words", bundle: .module) }
  /// Only the newest book is kept here.
  public static var practiceBook: String { String(localized: "practiceBook", table: "Words", bundle: .module) }
  /// The practice copy did not start.
  public static var practiceBroken: String { String(localized: "practiceBroken", table: "Words", bundle: .module) }
  /// This browser does not let us keep anything.
  public static var practiceClosed: String { String(localized: "practiceClosed", table: "Words", bundle: .module) }
  /// Practice copy in your browser
  public static var practiceCopy: String { String(localized: "practiceCopy", table: "Words", bundle: .module) }
  /// Your practice book is damaged, so nothing is typed into it.
  public static var practiceDamaged: String { String(localized: "practiceDamaged", table: "Words", bundle: .module) }
  /// It is open in another tab.
  public static var practiceElsewhere: String { String(localized: "practiceElsewhere", table: "Words", bundle: .module) }
  /// This copy stays in your browser.
  public static var practiceHint: String { String(localized: "practiceHint", table: "Words", bundle: .module) }
  /// This browser has no room to keep it.
  public static var practiceNoRoom: String { String(localized: "practiceNoRoom", table: "Words", bundle: .module) }
  /// The real old program can run in this browser too. No shop gets what you type.
  public static var practiceOffer: String { String(localized: "practiceOffer", table: "Words", bundle: .module) }
  /// Practice copy. No shop has it.
  public static var practiceReceipt: String { String(localized: "practiceReceipt", table: "Words", bundle: .module) }
  /// Starting the practice copy
  public static var practiceStarting: String { String(localized: "practiceStarting", table: "Words", bundle: .module) }
  /// {program} writes
  public static func preview(program: String) -> String { String(localized: "preview \(apart(program))", table: "Words", bundle: .module) }
  /// Previous field
  public static var previous: String { String(localized: "previous", table: "Words", bundle: .module) }
  /// Receipt printer
  public static var printer: String { String(localized: "printer", table: "Words", bundle: .module) }
  /// The proof of your first entry comes here.
  public static var proofEmpty: String { String(localized: "proofEmpty", table: "Words", bundle: .module) }
  /// This entry is not yours, so its words stay hidden.
  public static var proofHidden: String { String(localized: "proofHidden", table: "Words", bundle: .module) }
  /// You can put the phone down.
  public static var putDown: String { String(localized: "putDown", table: "Words", bundle: .module) }
  /// {count} entries ahead
  public static func queue(count: Int) -> String { String(localized: "queue \(count)", table: "Words", bundle: .module) }
  /// Disk rack
  public static var rack: String { String(localized: "rack", table: "Words", bundle: .module) }
  /// Read back on the screen
  public static var read_back: String { String(localized: "read_back", table: "Words", bundle: .module) }
  /// Receipt
  public static var receipt: String { String(localized: "receipt", table: "Words", bundle: .module) }
  /// Checking again
  public static var refreshing: String { String(localized: "refreshing", table: "Words", bundle: .module) }
  /// The old program said no
  public static var refused: String { String(localized: "refused", table: "Words", bundle: .module) }
  /// Fill in {label}.
  public static func required(label: String) -> String { String(localized: "required \(apart(label))", table: "Words", bundle: .module) }
  /// Copy restored.
  public static var restore: String { String(localized: "restore", table: "Words", bundle: .module) }
  /// Put this copy back?
  public static var restoreAsk: String { String(localized: "restoreAsk", table: "Words", bundle: .module) }
  /// Every change after this copy is taken back.
  public static var restoreHint: String { String(localized: "restoreHint", table: "Words", bundle: .module) }
  /// Check each field.
  public static var reviewPaste: String { String(localized: "reviewPaste", table: "Words", bundle: .module) }
  /// Rows
  public static var rows: String { String(localized: "rows", table: "Words", bundle: .module) }
  /// Your entry is safe.
  public static var safe: String { String(localized: "safe", table: "Words", bundle: .module) }
  /// Saved
  public static var saved: String { String(localized: "saved", table: "Words", bundle: .module) }
  /// Saved at {time}
  public static func saved_at(time: String) -> String { String(localized: "saved_at \(apart(time))", table: "Words", bundle: .module) }
  /// Saved in this browser
  public static var saved_in_browser: String { String(localized: "saved_in_browser", table: "Words", bundle: .module) }
  /// Saved on {date} at {time}
  public static func saved_on(date: String, time: String) -> String { String(localized: "saved_on \(apart(date)) \(apart(time))", table: "Words", bundle: .module) }
  /// Scan
  public static var scan: String { String(localized: "scan", table: "Words", bundle: .module) }
  /// Hold a barcode or a code in front of the camera.
  public static var scanHint: String { String(localized: "scanHint", table: "Words", bundle: .module) }
  /// Keys of the old program
  public static var screenKeys: String { String(localized: "screenKeys", table: "Words", bundle: .module) }
  /// Will send when back online.
  public static var sendLater: String { String(localized: "sendLater", table: "Words", bundle: .module) }
  /// Phone sent
  public static var sent: String { String(localized: "sent", table: "Words", bundle: .module) }
  /// Sent, no answer yet
  public static var sentNoAnswer: String { String(localized: "sentNoAnswer", table: "Words", bundle: .module) }
  /// We stopped trying. The next entry goes on.
  public static var setAsideHint: String { String(localized: "setAsideHint", table: "Words", bundle: .module) }
  /// Set aside
  public static var set_aside: String { String(localized: "set_aside", table: "Words", bundle: .module) }
  /// Settings
  public static var settings: String { String(localized: "settings", table: "Words", bundle: .module) }
  /// Shop
  public static var shopJoined: String { String(localized: "shopJoined", table: "Words", bundle: .module) }
  /// The shop does not answer.
  public static var shopSilent: String { String(localized: "shopSilent", table: "Words", bundle: .module) }
  /// Old screen shows
  public static var shown: String { String(localized: "shown", table: "Words", bundle: .module) }
  /// Could not sign in.
  public static var signInFailed: String { String(localized: "signInFailed", table: "Words", bundle: .module) }
  /// No word for {count} s
  public static func silent(count: Int) -> String { String(localized: "silent \(count)", table: "Words", bundle: .module) }
  /// Go to the form
  public static var skip: String { String(localized: "skip", table: "Words", bundle: .module) }
  /// {count} s so far.
  public static func soFar(count: Int) -> String { String(localized: "soFar \(count)", table: "Words", bundle: .module) }
  /// source
  public static var source: String { String(localized: "source", table: "Words", bundle: .module) }
  /// Order spike
  public static var spike: String { String(localized: "spike", table: "Words", bundle: .module) }
  /// The old computer is on
  public static var stepMachine: String { String(localized: "stepMachine", table: "Words", bundle: .module) }
  /// The old program is open
  public static var stepProgram: String { String(localized: "stepProgram", table: "Words", bundle: .module) }
  /// Your own copy of the shop
  public static var stepShop: String { String(localized: "stepShop", table: "Words", bundle: .module) }
  /// Power strip
  public static var strip: String { String(localized: "strip", table: "Words", bundle: .module) }
  /// White on blue
  public static var themeBlue: String { String(localized: "themeBlue", table: "Words", bundle: .module) }
  /// Blueprint
  public static var themeBlueprint: String { String(localized: "themeBlueprint", table: "Words", bundle: .module) }
  /// Carbon copy
  public static var themeCarbon: String { String(localized: "themeCarbon", table: "Words", bundle: .module) }
  /// Ledger
  public static var themeLedger: String { String(localized: "themeLedger", table: "Words", bundle: .module) }
  /// Night shift
  public static var themeNight: String { String(localized: "themeNight", table: "Words", bundle: .module) }
  /// Black and white
  public static var themePlain: String { String(localized: "themePlain", table: "Words", bundle: .module) }
  /// Shop
  public static var themeShop: String { String(localized: "themeShop", table: "Words", bundle: .module) }
  /// Computer grey
  public static var themeSlate: String { String(localized: "themeSlate", table: "Words", bundle: .module) }
  /// It always comes back.
  public static var trashBack: String { String(localized: "trashBack", table: "Words", bundle: .module) }
  /// The trash is empty.
  public static var trashEmpty: String { String(localized: "trashEmpty", table: "Words", bundle: .module) }
  /// Rewrite, quote 2009.doc
  public static var trashFile: String { String(localized: "trashFile", table: "Words", bundle: .module) }
  /// This file needs a newer computer.
  public static var trashOld: String { String(localized: "trashOld", table: "Words", bundle: .module) }
  /// It may be in already. Save it again?
  public static var twiceAsk: String { String(localized: "twiceAsk", table: "Words", bundle: .module) }
  /// Then there may be two.
  public static var twiceHint: String { String(localized: "twiceHint", table: "Words", bundle: .module) }
  /// Typed
  public static var typed: String { String(localized: "typed", table: "Words", bundle: .module) }
  /// The old program is typing
  public static var typing: String { String(localized: "typing", table: "Words", bundle: .module) }
  /// Typing in {label}
  public static func typingBox(label: String) -> String { String(localized: "typingBox \(apart(label))", table: "Words", bundle: .module) }
  /// {year} is typing
  public static func typingYear(year: String) -> String { String(localized: "typingYear \(apart(year))", table: "Words", bundle: .module) }
  /// Written before this shop: {count}
  public static func unasked(count: Int) -> String { String(localized: "unasked \(count)", table: "Words", bundle: .module) }
  /// {count} old rows the same.
  public static func unchanged(count: Int) -> String { String(localized: "unchanged \(count)", table: "Words", bundle: .module) }
  /// Rows not counted
  public static var uncounted: String { String(localized: "uncounted", table: "Words", bundle: .module) }
  /// Entry undone.
  public static var undo: String { String(localized: "undo", table: "Words", bundle: .module) }
  /// Undo this entry?
  public static var undoAsk: String { String(localized: "undoAsk", table: "Words", bundle: .module) }
  /// This entry cannot be undone.
  public static var undoCannot: String { String(localized: "undoCannot", table: "Words", bundle: .module) }
  /// {count} newer entries are typed again.
  public static func undoLater(count: Int) -> String { String(localized: "undoLater \(count)", table: "Words", bundle: .module) }
  /// Not ready yet. Nothing was changed.
  public static var undoSlow: String { String(localized: "undoSlow", table: "Words", bundle: .module) }
  /// This entry was undone
  public static var undone: String { String(localized: "undone", table: "Words", bundle: .module) }
  /// This format is not supported.
  public static var unsupported: String { String(localized: "unsupported", table: "Words", bundle: .module) }
  /// Could not tell
  public static var unsure: String { String(localized: "unsure", table: "Words", bundle: .module) }
  /// Someone who sees the screen has to look.
  public static var unsureElse: String { String(localized: "unsureElse", table: "Words", bundle: .module) }
  /// Please look at the screen. Is it there?
  public static var unsureHint: String { String(localized: "unsureHint", table: "Words", bundle: .module) }
  /// Unused text
  public static var unused: String { String(localized: "unused", table: "Words", bundle: .module) }
  /// Please update this app.
  public static var updateApp: String { String(localized: "updateApp", table: "Words", bundle: .module) }
  /// Use it here
  public static var useHere: String { String(localized: "useHere", table: "Words", bundle: .module) }
  /// Waiting
  public static var waiting: String { String(localized: "waiting", table: "Words", bundle: .module) }
  /// {count} waiting on this phone
  public static func waiting_on_phone(count: Int) -> String { String(localized: "waiting_on_phone \(count)", table: "Words", bundle: .module) }
  /// Your entry waits.
  public static var waits: String { String(localized: "waits", table: "Words", bundle: .module) }
  /// Which box is it for?
  public static var whichBox: String { String(localized: "whichBox", table: "Words", bundle: .module) }
  /// Shop files
  public static var windowFiles: String { String(localized: "windowFiles", table: "Words", bundle: .module) }
  /// Learn a program
  public static var windowLearn: String { String(localized: "windowLearn", table: "Words", bundle: .module) }
  /// Will not work if
  public static var windowLimits: String { String(localized: "windowLimits", table: "Words", bundle: .module) }
  /// The line
  public static var windowLine: String { String(localized: "windowLine", table: "Words", bundle: .module) }
  /// The old program
  public static var windowProgram: String { String(localized: "windowProgram", table: "Words", bundle: .module) }
  /// Proof
  public static var windowProof: String { String(localized: "windowProof", table: "Words", bundle: .module) }
  /// What just happened
  public static var windowRecent: String { String(localized: "windowRecent", table: "Words", bundle: .module) }
  /// Trash
  public static var windowTrash: String { String(localized: "windowTrash", table: "Words", bundle: .module) }
  /// Windows
  public static var windows: String { String(localized: "windows", table: "Words", bundle: .module) }
  /// These words were not written for this shop.
  public static var wordsElsewhere: String { String(localized: "wordsElsewhere", table: "Words", bundle: .module) }
  /// You can write now.
  public static var writeNow: String { String(localized: "writeNow", table: "Words", bundle: .module) }
  /// {program} wrote
  public static func wrote(program: String) -> String { String(localized: "wrote \(apart(program))", table: "Words", bundle: .module) }
  /// Yes
  public static var yes: String { String(localized: "yes", table: "Words", bundle: .module) }
  /// Your own shop
  public static var yourShop: String { String(localized: "yourShop", table: "Words", bundle: .module) }
  /// Yours
  public static var yours: String { String(localized: "yours", table: "Words", bundle: .module) }
  /// Time zone
  public static var zone: String { String(localized: "zone", table: "Words", bundle: .module) }

  private static func apart(_ text: String) -> String { "\u{2068}\(text)\u{2069}" }
}
