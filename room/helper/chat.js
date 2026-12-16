// Phone Line chat: your chat as a real Mac window, like Slack, opened by the phoneline-room mod.
//
// Plain JavaScript for macOS's built-in script runner (JavaScript for Automation), like Ask Notch's
// card: nothing is compiled.
//
//   /usr/bin/osascript -l JavaScript helper/chat.js <helper folder>
//
// It reads ~/.phoneline/chat-window.json ({room, title?, invite?}; written by the mod, removed here),
// shows chat.html in a window, and keeps this window's own member token in
// ~/.phoneline/chat-token.json ({room, token}, readable by you alone). The page talks to the relay
// itself, as you: the first time, it calls your chat with the invite and your Mac rings with its code.
// Only one window opens: a second launch brings the first forward.

ObjC.import('AppKit')
ObjC.import('WebKit')
ObjC.import('stdlib')

var HOME = $.NSHomeDirectory().js
var DIR = HOME + '/.phoneline'
var fm = $.NSFileManager.defaultManager

function readText(path) {
  var d = $.NSData.dataWithContentsOfFile($(path))
  if (!d || d.isNil()) return null
  var s = $.NSString.alloc.initWithDataEncoding(d, 4)
  return s.isNil() ? null : s.js
}
function readJson(path) { try { return JSON.parse(readText(path) || 'null') } catch (e) { return null } }
function writePrivate(path, text) {
  fm.createDirectoryAtPathWithIntermediateDirectoriesAttributesError($(DIR), true, $(), $())
  $(text).writeToFileAtomicallyEncodingError($(path), true, 4, $())
  fm.setAttributesOfItemAtPathError($({ NSFilePosixPermissions: 384 /* 0600 */ }), $(path), $())
}

var keep = {}   // the window, its delegate and the bridge must outlive run()

function run(argv) {
  var helper = argv && argv[0] ? String(argv[0]) : ''
  var pidPath = DIR + '/chat-window.pid'

  // Already open: bring it forward and leave.
  var old = Number(readText(pidPath) || 0)
  if (old > 0) {
    var other = $.NSRunningApplication.runningApplicationWithProcessIdentifier(old)
    var bid = other && !other.isNil() && !other.bundleIdentifier.isNil() ? other.bundleIdentifier.js : ''
    if (other && !other.isNil() && !other.terminated && (!bid || bid === 'com.apple.osascript')) { other.activateWithOptions(2); return }
  }

  var specPath = DIR + '/chat-window.json'
  var spec = readJson(specPath) || {}
  fm.removeItemAtPathError($(specPath), $())
  var saved = readJson(DIR + '/chat-token.json') || {}
  var room = String(spec.room || saved.room || '')
  var cfg = {
    room: room,
    token: saved.room === room ? String(saved.token || '') : '',
    invite: String(spec.invite || ''),
  }

  var html = readText(helper + '/chat.html')
  if (!html) { console.log('chat.html not found in ' + helper); $.exit(2) }
  html = html.replace('/*CFG*/', 'window.CFG=' + JSON.stringify(cfg).replace(/</g, '\\u003c') + ';')

  var app = $.NSApplication.sharedApplication
  app.setActivationPolicy(0)   // a normal app: Dock icon and ⌘-Tab, like Slack

  // Menus: Quit, and an Edit menu so copy, paste and dictation reach the text box.
  var bar = $.NSMenu.alloc.init
  var appItem = $.NSMenuItem.alloc.init
  bar.addItem(appItem)
  var appMenu = $.NSMenu.alloc.init
  appMenu.addItem($.NSMenuItem.alloc.initWithTitleActionKeyEquivalent('Close Phone Line', 'performClose:', 'w'))
  appMenu.addItem($.NSMenuItem.alloc.initWithTitleActionKeyEquivalent('Quit Phone Line', 'terminate:', 'q'))
  appItem.submenu = appMenu
  var editItem = $.NSMenuItem.alloc.init
  bar.addItem(editItem)
  var edit = $.NSMenu.alloc.initWithTitle('Edit')
  ;[['Undo', 'undo:', 'z'], ['Redo', 'redo:', 'Z'], ['Cut', 'cut:', 'x'], ['Copy', 'copy:', 'c'], ['Paste', 'paste:', 'v'], ['Select All', 'selectAll:', 'a']]
    .forEach(function (i) { edit.addItem($.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(i[0], i[1], i[2])) })
  editItem.submenu = edit
  app.mainMenu = bar

  ObjC.registerSubclass({
    name: 'PLChatDelegate', superclass: 'NSObject', protocols: ['NSWindowDelegate'],
    methods: {
      'windowWillClose:': { types: ['void', ['id']], implementation: function () { fm.removeItemAtPathError($(pidPath), $()); $.exit(0) } },
    },
  })
  // The page hands over its member token once your Mac answers: kept here so the next window is in at once.
  ObjC.registerSubclass({
    name: 'PLChatBridge', superclass: 'NSObject', protocols: ['WKScriptMessageHandler'],
    methods: {
      'userContentController:didReceiveScriptMessage:': {
        types: ['void', ['id', 'id']],
        implementation: function (uc, msg) {
          try {
            var o = JSON.parse(ObjC.unwrap(msg.body))
            if (!o || o.room !== room) return
            if (o.token) writePrivate(DIR + '/chat-token.json', JSON.stringify({ room: room, token: String(o.token) }))
            else fm.removeItemAtPathError($(DIR + '/chat-token.json'), $())
          } catch (e) {}
        },
      },
    },
  })

  var W = 1040, H = 700
  var mask = 1 | 2 | 4 | 8 | (1 << 15)   // titled, closable, miniaturizable, resizable, content under the title bar
  var win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(0, 0, W, H), mask, 2, false)
  win.title = 'Phone Line'
  win.titlebarAppearsTransparent = true
  win.titleVisibility = 1   // hidden: the sidebar starts under the traffic lights
  win.minSize = $.NSMakeSize(640, 420)
  win.releasedWhenClosed = false
  win.center
  win.setFrameAutosaveName('PhoneLineChat')

  var conf = $.WKWebViewConfiguration.alloc.init
  var bridge = $.PLChatBridge.alloc.init
  conf.userContentController.addScriptMessageHandlerName(bridge, 'pl')
  var web = $.WKWebView.alloc.initWithFrameConfiguration($.NSMakeRect(0, 0, W, H), conf)
  web.autoresizingMask = 18   // follows the window's width and height
  win.contentView = web
  var delegate = $.PLChatDelegate.alloc.init
  win.delegate = delegate
  keep = { win: win, web: web, bridge: bridge, delegate: delegate, conf: conf }

  web.loadHTMLStringBaseURL($(html), $.NSURL.URLWithString('https://phoneline.dev/'))
  writePrivate(pidPath, String($.NSProcessInfo.processInfo.processIdentifier))
  win.makeKeyAndOrderFront($())
  app.activateIgnoringOtherApps(true)
  app.run
}
