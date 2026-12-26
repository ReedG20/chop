import AppKit

struct SearchOptions: Decodable {
  let id, value, label, placeholder: String
  let maxLength: Int?
  let revision: Int
  let focused: Bool
  let scale: CGFloat
}

// The field editor, icons and clear button live inside the glass. The web
// document owns the query and the tab order, AppKit owns editing and IME.
final class Search: NSView, NSTextFieldDelegate {
  private class Field: NSTextField {
    var onFocus: (() -> Void)?
    override func becomeFirstResponder() -> Bool {
      guard super.becomeFirstResponder() else { return false }
      onFocus?()
      return true
    }
  }
  private let input = Field()
  private let magnifier = NSImageView()
  private let clear = NSButton()
  private var monitor: Any?
  private weak var renderer: NSResponder?
  private var send: ((String?) -> Void)?
  private var options: SearchOptions
  private var revision = 0
  var id: String { options.id }

  init(_ options: SearchOptions, window: NSWindow?) {
    self.options = options
    revision = options.revision
    renderer = window?.firstResponder
    super.init(frame: .zero)
    input.isBezeled = false
    input.drawsBackground = false
    input.focusRingType = .none
    input.usesSingleLineMode = true
    input.lineBreakMode = .byTruncatingTail
    input.stringValue = options.value
    input.delegate = self
    input.onFocus = { [weak self] in self?.notify(focus: true) }
    input.setAccessibilitySubrole(.searchField)
    magnifier.contentTintColor = .secondaryLabelColor
    clear.bezelStyle = .regularSquare
    clear.isBordered = false
    clear.imagePosition = .imageOnly
    clear.contentTintColor = .secondaryLabelColor
    clear.target = self
    clear.action = #selector(clearQuery)
    clear.setAccessibilityLabel("Clear query")
    clear.isHidden = options.value.isEmpty
    addSubview(magnifier)
    addSubview(input)
    addSubview(clear)
    configure(options)
    // Give the original event back to the web view for page navigation.
    // Leave text commands, dead keys and marked text with the field editor.
    monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
      guard let self else { return event }
      return self.route(event)
    }
  }

  private func route(_ event: NSEvent) -> NSEvent? {
    guard event.window === window, let editor, !editor.hasMarkedText() else { return event }
    if event.keyCode == 53 && !input.stringValue.isEmpty {
      clearQuery()
      return nil
    }
    let shortcut = ShortcutKeys.chord(event) ?? ""
    if event.keyCode == 48 || event.keyCode == 53 || ShortcutKeys.workspace.contains(shortcut)
      || shortcut == "⌘,"
    {
      restore()
    }
    return event
  }

  required init?(coder: NSCoder) { nil }

  func configure(_ next: SearchOptions) {
    if magnifier.image == nil || next.scale != options.scale {
      let scale = next.scale
      magnifier.image = icon("search", size: 18 * scale)
      clear.image = icon("clearSearch", size: 14 * scale)
      input.font = .systemFont(ofSize: 14 * scale)
      needsLayout = true
    }
    options = next
    input.placeholderString = next.placeholder
    input.setAccessibilityLabel(next.label)
  }

  override func layout() {
    super.layout()
    let s = options.scale
    let mid = bounds.midY
    magnifier.frame = NSRect(x: 15 * s, y: mid - 9 * s, width: 18 * s, height: 18 * s)
    clear.frame = NSRect(x: bounds.width - 36 * s, y: mid - 14 * s, width: 28 * s, height: 28 * s)
    let height = input.intrinsicContentSize.height
    input.frame = NSRect(
      x: 40 * s, y: mid - height / 2, width: max(0, bounds.width - 78 * s), height: height)
  }

  override func mouseDown(with event: NSEvent) { focus() }

  private var editor: NSTextView? {
    guard let view = input.currentEditor() as? NSTextView, window?.firstResponder === view
    else { return nil }
    return view
  }
  func focus() {
    if editor == nil { window?.makeFirstResponder(input) }
  }
  private func restore() {
    if editor != nil { window?.makeFirstResponder(renderer) }
  }

  func close() {
    if let monitor { NSEvent.removeMonitor(monitor) }
    monitor = nil
    restore()
    send?(nil)
    send = nil
  }

  func observe(id: String, callback: @escaping (String?) -> Void) {
    guard options.id == id else {
      callback(nil)
      return
    }
    send?(nil)
    send = callback
  }

  @objc private func clearQuery() {
    input.stringValue = ""
    editor?.string = ""
    changed()
    focus()
  }

  private func changed() {
    let value = input.stringValue
    clear.isHidden = value.isEmpty
    revision += 1
    notify(focus: false)
  }

  private func notify(focus: Bool) {
    let change: [String: Any] = ["value": input.stringValue, "revision": revision, "focus": focus]
    if let data = try? JSONSerialization.data(withJSONObject: change) {
      send?(String(decoding: data, as: UTF8.self))
    }
  }

  func controlTextDidChange(_ notification: Notification) {
    guard editor?.hasMarkedText() != true else { return }
    if let limit = options.maxLength, input.stringValue.utf16.count > limit {
      var value = input.stringValue
      while value.utf16.count > limit { value.removeLast() }
      input.stringValue = value
      editor?.string = value
    }
    changed()
  }

  // An echo from React must never replace a newer keystroke or the selection.
  func update(_ id: String, value: String, revision: Int, focus: Bool) {
    guard options.id == id else { return }
    if revision == self.revision && input.stringValue != value {
      input.stringValue = value
      editor?.string = value
      clear.isHidden = value.isEmpty
    }
    if focus { self.focus() }
  }

  func test(_ action: String) -> Bool {
    guard CommandLine.arguments.contains("--chop-test") else { return false }
    switch action {
    case "focused": return editor != nil
    case "clear": clear.performClick(nil)
    case "tab", "palette", "escape", "type":
      // NSApp routes key presses to a key window. Our window stays hidden,
      // so run the same monitor and deliver to its responder chain directly.
      guard let window, !window.isVisible, editor != nil else { return false }
      let (code, text): (UInt16, String)
      switch action {
      case "tab": (code, text) = (48, "\t")
      case "palette": (code, text) = (40, "k")
      case "escape": (code, text) = (53, "\u{1b}")
      default: (code, text) = (7, "x")
      }
      guard
        let event = NSEvent.keyEvent(
          with: .keyDown, location: .zero, modifierFlags: action == "palette" ? .command : [],
          timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
          context: nil, characters: text, charactersIgnoringModifiers: text,
          isARepeat: false, keyCode: code)
      else { return false }
      if let key = route(event) { window.sendEvent(key) }
    default:
      if action.hasPrefix("label:") { return options.label == String(action.dropFirst(6)) }
      if action.hasPrefix("placeholder:") {
        return input.placeholderString == String(action.dropFirst(12))
      }
      if action.hasPrefix("value:") { return input.stringValue == String(action.dropFirst(6)) }
      if action.hasPrefix("fill:") {
        focus()
        guard let editor else { return false }
        editor.selectAll(nil)
        let value = String(action.dropFirst(5))
        if value.isEmpty {
          editor.deleteBackward(nil)
        } else {
          editor.insertText(value, replacementRange: editor.selectedRange())
        }
        return input.stringValue == value
      }
      return false
    }
    return true
  }
}
