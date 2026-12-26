import AppKit

private struct Options: Decodable {
  let name, project: String
  let projects: [String]
  let x, y, width, height: CGFloat
  let testing: Bool
}

// Keep the full 36-point field clickable around the centered native editor.
private final class FieldBox: NSBox {
  weak var editor: NSTextField?
  override func mouseDown(with event: NSEvent) { editor?.selectText(nil) }
}
private final class MediaEditor: NSViewController, NSPopoverDelegate, NSTextFieldDelegate {
  private let nameBox = FieldBox()
  private func focus(_ focused: Bool) {
    nameBox.borderColor = .keyboardFocusIndicatorColor
    nameBox.borderWidth = focused ? 2 : 0
  }
  func controlTextDidBeginEditing(_ notification: Notification) { focus(true) }
  func controlTextDidEndEditing(_ notification: Notification) { focus(false) }
  func control(_ control: NSControl, textView: NSTextView, doCommandBy selector: Selector) -> Bool {
    if selector == #selector(insertNewline(_:)) {
      saveItem()
      return true
    }
    if selector == #selector(cancelOperation(_:)) {
      finish("null")
      return true
    }
    return false
  }

  private let field = NSTextField()
  private let folder = NSPopUpButton()
  private let popover = NSPopover()
  private var complete: ((String) -> Void)?
  private static var current: MediaEditor?

  func open(_ options: Options, in host: NSView, done: @escaping (String) -> Void) {
    Self.current?.finish("null")
    Self.current = self
    complete = done
    let panel = NSView(frame: NSRect(x: 0, y: 0, width: 380, height: 214))
    view = panel
    func place(_ control: NSView, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) {
      control.frame = NSRect(x: x, y: y, width: w, height: h)
      panel.addSubview(control)
    }
    let heading = NSTextField(labelWithString: "Media details")
    heading.font = .boldSystemFont(ofSize: 16)
    place(heading, 14, 175, 340, 22)
    func ink(_ opacity: CGFloat) -> NSColor {
      NSColor(name: nil) { appearance in
        (appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
          ? NSColor.white : NSColor.black).withAlphaComponent(opacity)
      }
    }
    let fill = ink(0.095)
    let accent = ink(0.86)
    let font = NSFont.systemFont(ofSize: 13, weight: .medium)
    func tile(_ box: NSBox, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ color: NSColor) {
      box.boxType = .custom
      box.cornerRadius = 10
      box.borderWidth = 0
      box.fillColor = color
      place(box, x, y, w, 36)
    }
    tile(nameBox, 82, 122, 282, fill)
    tile(NSBox(), 82, 72, 282, fill)
    nameBox.editor = field
    field.stringValue = options.name
    field.delegate = self
    field.isBezeled = false
    field.drawsBackground = false
    field.focusRingType = .none
    field.usesSingleLineMode = true
    field.lineBreakMode = .byTruncatingTail
    field.font = font
    field.target = self
    field.action = #selector(saveItem)
    folder.isBordered = false
    folder.font = font
    folder.alignment = .left
    (folder.cell as? NSPopUpButtonCell)?.arrowPosition = .noArrow
    for project in options.projects {
      let item = NSMenuItem(title: project.isEmpty ? "Global media" : project, action: nil, keyEquivalent: "")
      item.representedObject = project
      folder.menu?.addItem(item)
      if project == options.project { folder.select(item) }
    }
    folder.lineBreakMode = .byTruncatingTail
    folder.imagePosition = .noImage
    for (title, y) in [("Name", CGFloat(131)), ("Project", CGFloat(81))] {
      let label = NSTextField(labelWithString: title)
      label.textColor = ink(0.78)
      label.font = font
      place(label, 14, y, 66, 18)
    }
    field.setAccessibilityLabel("Name")
    folder.setAccessibilityLabel("Project")
    place(field, 96, 131, 254, 18)
    place(NSImageView(image: icon("disclosure", size: 14)), 335, 83, 14, 14)
    place(folder, 90, 72, 259, 36)
    let remove = NSButton(title: "Remove", target: self, action: #selector(removeItem))
    let save = NSButton(title: "Done", target: self, action: #selector(saveItem))
    save.image = NSImage(systemSymbolName: "return", accessibilityDescription: nil)
    save.imagePosition = .imageTrailing
    save.imageHugsTitle = true
    save.contentTintColor = NSColor(name: nil) {
      $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? .black : .white
    }
    save.keyEquivalent = "\r"
    for button in [remove, save] {
      button.isBordered = false
      button.font = .systemFont(ofSize: 13)
      button.setButtonType(.momentaryChange)
      let x: CGFloat = button === save ? 284 : 16
      tile(NSBox(), x, 16, 80, button === save ? accent : fill)
      place(button, x, 16, 80, 36)
    }
    popover.behavior = .transient
    popover.delegate = self
    popover.contentViewController = self
    if options.testing {
      for theme in ["dark", "light"] {
        let window = NSWindow(
          contentRect: panel.bounds, styleMask: .borderless, backing: .buffered, defer: false)
        window.appearance = NSAppearance(named: theme == "dark" ? .darkAqua : .aqua)
        window.contentView = panel
        window.backgroundColor =
          theme == "dark" ? NSColor(white: 0.18, alpha: 1) : NSColor(white: 0.96, alpha: 1)
        focus(true)
        capture(panel, "details-" + theme)
        window.contentView = nil
      }
      save.performClick(nil)
      return
    }
    let y = host.isFlipped ? options.y : host.bounds.height - options.y - options.height
    let rect = NSRect(x: options.x, y: y, width: options.width, height: options.height)
    popover.show(relativeTo: rect, of: host, preferredEdge: .minY)
    if !popover.isShown {
      finish("null")
      return
    }
    field.selectText(nil)
    focus(true)
  }

  @objc private func removeItem() { finish(#"{"to":null}"#) }
  @objc private func saveItem() {
    let title = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !title.isEmpty, !title.contains("/"), !title.contains("\\"), title.utf16.count <= 255,
      let project = folder.selectedItem?.representedObject as? String,
      let data = try? JSONEncoder().encode(["title": title, "to": project])
    else {
      field.selectText(nil)
      NSSound.beep()
      return
    }
    finish(String(decoding: data, as: UTF8.self))
  }
  func popoverDidClose(_ notification: Notification) { finish("null") }
  private func finish(_ result: String) {
    guard let done = complete else { return }
    complete = nil
    Self.current = nil
    popover.close()
    popover.contentViewController = nil
    done(result)
  }
}

@_cdecl("editMedia")
public func editMedia(
  _ view: UnsafeRawPointer, _ json: UnsafePointer<CChar>,
  _ context: UnsafeMutableRawPointer,
  _ callback: @escaping @convention(c) (UnsafeMutableRawPointer, UnsafePointer<CChar>) -> Void
) {
  guard Thread.isMainThread,
    let options = try? JSONDecoder().decode(Options.self, from: Data(String(cString: json).utf8))
  else {
    callback(context, "null")
    return
  }
  let host = Unmanaged<NSView>.fromOpaque(view).takeUnretainedValue()
  MediaEditor().open(options, in: host) { result in
    result.withCString { callback(context, $0) }
  }
}
