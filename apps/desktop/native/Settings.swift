import AppKit
import SwiftUI

func icon(_ name: String, size: CGFloat = 17) -> NSImage {
  let image = NSImage(data: Data(base64Encoded: iconData[name]!)!)!
  image.size = NSSize(width: size, height: size)
  image.isTemplate = true
  return image
}

private struct Shortcut: Codable, Identifiable {
  let id, label, keys, standard: String
  let playback: Bool
  var modified: Bool { keys != standard }
}

// Match the physical KeyboardEvent.code used by the editor, even with
// Shift, Option or a non-Latin input source active.
enum ShortcutKeys {
  static var workspace = Set<String>()
  static let names: [UInt16: String] = [
    0: "A", 1: "S", 2: "D", 3: "F", 4: "H", 5: "G", 6: "Z", 7: "X", 8: "C", 9: "V",
    11: "B", 12: "Q", 13: "W", 14: "E", 15: "R", 16: "Y", 17: "T",
    18: "1", 19: "2", 20: "3", 21: "4", 22: "6", 23: "5", 24: "=", 25: "9",
    26: "7", 27: "-", 28: "8", 29: "0", 30: "]", 31: "O", 32: "U", 33: "[",
    34: "I", 35: "P", 36: "Return", 37: "L", 38: "J", 39: "'", 40: "K", 41: ";",
    42: "\\", 43: ",", 44: "/", 45: "N", 46: "M", 47: ".", 49: "Space", 50: "`",
    123: "←", 124: "→", 125: "↓", 126: "↑",
  ]
  static func chord(_ event: NSEvent) -> String? {
    guard let key = names[event.keyCode] else { return nil }
    let flags = event.modifierFlags
    var value = ""
    if flags.contains(.control) { value += "⌃" }
    if flags.contains(.option) { value += "⌥" }
    if flags.contains(.shift) { value += "⇧" }
    if flags.contains(.command) { value += "⌘" }
    return value + key
  }
}

private struct DownloadItem: Codable, Identifiable {
  let id, name, url: String
  let size: Int64
  let inUse, keep, present: Bool
}
private struct Storage: Codable {
  let days, message, pending: String
  let items: [DownloadItem]
}
private struct Preferences: Codable {
  var storage: Storage
  struct Reasoning: Codable {
    var automatic, defaultModel, defaultEffort, effort: String
    var options: [String]
  }
  var theme, provider, permissions, model, root, folderError: String
  var choices, older: [String]
  var labels: [String: String]
  var shareExports: Bool
  var shortcuts: [Shortcut]
  var tools: [String: Bool]
  var reasoning: Reasoning
}

private struct Request: Decodable {
  let action: String
  let state: Preferences
  let testing: Bool
  let test: [String]
}

private let pages = ["General", "Agents", "Library", "Storage", "Tools", "Shortcuts"]

private final class SettingsModel: ObservableObject {
  @Published var state: Preferences
  @Published var recording: String?
  @Published var warning = ""
  func record(_ id: String? = nil) {
    warning = ""
    recording = id
  }
  func reset(_ id: String) {
    if let item = state.shortcuts.first(where: { $0.id == id }),
      let other = state.shortcuts.first(where: { $0.id != id && $0.keys == item.standard })
    {
      record(id)
      warning = "Change “" + other.label + "” first to free up " + item.standard + "."
      return
    }
    record()
    send("shortcut." + id, "")
  }
  func handle(_ event: NSEvent) -> Bool {
    guard let item = state.shortcuts.first(where: { $0.id == recording }) else { return false }
    if event.isARepeat { return true }
    if event.keyCode == 53 {
      record()
      return true
    }
    guard let value = ShortcutKeys.chord(event) else {
      warning = "Choose a letter, number, arrow or punctuation key."
      return true
    }
    let reserved: Set<String> = [
      "⌘Q", "⌘W", "⌘H", "⌥⌘H", "⌘M", "⌘,", "⌘`", "⌘A", "⌘C", "⌘V",
      "⌘X", "⌘Z", "⇧⌘Z", "⌥⇧⌘V", "⌘R", "⇧⌘R", "⌥⌘I", "⌃⌘F",
      "⌘0", "⌘=", "⇧⌘=", "⌘-", "⌘Space", "⌘Return", "⌘←", "⌘→", "⌘↑", "⌘↓",
    ]
    if reserved.contains(value) {
      warning = "That shortcut is reserved for macOS or editing."
    } else if !event.modifierFlags.contains(.command) && !(item.id == "quote" && value == "⌥Return")
      && !(item.playback && event.modifierFlags.intersection([.option, .control]).isEmpty
        && event.keyCode != 36)
    {
      warning = "Include Command (⌘) in this shortcut."
    } else if let other = state.shortcuts.first(where: { $0.id != item.id && $0.keys == value }) {
      warning = "Already assigned to “" + other.label + "”."
    } else {
      record()
      send("shortcut." + item.id, value)
    }
    return true
  }
  @Published var history = ["General"]
  @Published var index = 0
  var page: String { history[index] }
  let send: (String, String) -> Void
  init(_ initial: Preferences, send: @escaping (String, String) -> Void) {
    state = initial
    self.send = send
  }
  func visit(_ section: String?) {
    guard let section, section != page, pages.contains(section) else { return }
    record()
    history = Array(history.prefix(index + 1)) + [section]
    index += 1
  }
  func step(_ delta: Int) {
    record()
    if history.indices.contains(index + delta) { index += delta }
  }
  func choice(_ key: String, _ path: KeyPath<Preferences, String>) -> Binding<String> {
    Binding(get: { self.state[keyPath: path] }, set: { self.send(key, $0) })
  }
}

private struct DownloadSettings: View {
  @ObservedObject var model: SettingsModel
  @State private var confirming = false
  private var storage: Storage { model.state.storage }
  private func bytes(_ n: Int64) -> String {
    n == 0 ? "0 bytes" : ByteCountFormatter.string(fromByteCount: n, countStyle: .file)
  }
  private func row(_ item: DownloadItem) -> some View {
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 3) {
        Text(item.name).lineLimit(1).truncationMode(.middle).help(item.name)
        HStack(spacing: 8) {
          Button(URL(string: item.url)?.host ?? "Open link") {
            model.send("storage.open", item.id)
          }.buttonStyle(.link).lineLimit(1).help(item.url)
          if item.present { Text(bytes(item.size)).fixedSize() }
          if item.inUse { Text("In use").fixedSize() }
        }.font(.callout).foregroundStyle(.secondary).lineLimit(1)
      }.frame(maxWidth: .infinity, alignment: .leading)
      if item.present {
        Text("Keep offline").fixedSize()
        Toggle(
          "Keep offline",
          isOn: Binding(
            get: { item.keep },
            set: { model.send($0 ? "storage.keep" : "storage.release", item.id) }
          )
        ).labelsHidden().toggleStyle(.switch).fixedSize()
      } else if storage.pending == item.id {
        ProgressView().controlSize(.small)
        Button("Cancel") { model.send("storage.cancel", item.id) }
      } else {
        if !item.inUse {
          Button("Forget") { model.send("storage.forget", item.id) }
            .help("Remove this link from download history")
        }
        Button("Download again") { model.send("storage.download", item.id) }
          .disabled(!storage.pending.isEmpty)
      }
    }
  }
  var body: some View {
    let local = storage.items.filter(\.present)
    let cleared = storage.items.filter { !$0.present }
    let unused = local.filter { !$0.keep && !$0.inUse }
    let ids = unused.map(\.id).joined(separator: ",")
    Section {
      Picker(
        "Move unused downloads to Trash", selection: model.choice("storage.days", \.storage.days)
      ) {
        Text("After 7 days").tag("7")
        Text("After 30 days").tag("30")
        Text("After 90 days").tag("90")
        Text("Never").tag("0")
      }
      LabeledContent("Downloaded files", value: bytes(local.reduce(0) { $0 + $1.size }))
      HStack {
        Text(bytes(unused.reduce(0) { $0 + $1.size }) + " unused")
        Spacer()
        if confirming {
          Button("Cancel") { confirming = false }
          Button("Move to Trash", role: .destructive) {
            confirming = false
            model.send("storage.clear", ids)
          }
        } else {
          Button("Clear unused downloads…") { confirming = true }
            .disabled(unused.isEmpty || !storage.pending.isEmpty)
        }
      }.onChange(of: ids) { confirming = false }
    } header: {
      Text("Downloads")
    } footer: {
      Text(
        "Cleanup skips drafts and files kept offline. Project media, saved styles and originals stay in place. Shared files may free less space than shown."
      )
      if !storage.message.isEmpty { Text(storage.message).foregroundStyle(.primary) }
    }
    Section("In this library") {
      if local.isEmpty {
        Text("No downloaded files in this library.").foregroundStyle(.secondary)
      }
      ForEach(local) { item in row(item) }
    }
    if !cleared.isEmpty {
      Section {
        ForEach(cleared) { item in row(item) }
      } header: {
        Text("Previous downloads")
      } footer: {
        Text(
          "Links are saved on this Mac. A download may become unavailable if the original is removed."
        )
      }
    }
  }
}

private struct SettingsContent: View {
  @ObservedObject var model: SettingsModel
  @State private var custom = ""
  @State private var showCustom = false
  private var state: Preferences { model.state }
  private func label(_ id: String) -> String { state.labels[id] ?? id }
  private func effort(_ id: String) -> String { id == "xhigh" ? "Extra high" : id.capitalized }
  private var customID: String { custom.trimmingCharacters(in: .whitespacesAndNewlines) }
  private var valid: Bool {
    customID.count <= 120
      && customID.range(of: #"^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$"#, options: .regularExpression) != nil
  }
  private func applyModel() {
    guard valid else { return }
    model.send("model", customID)
    custom = ""
    showCustom = false
  }
  private func modelItem(_ value: String, _ title: String) -> some View {
    Toggle(
      title,
      isOn: Binding(
        get: { self.state.model == value },
        set: { _ in self.model.send("model", value) }
      ))
  }
  @ViewBuilder private var agents: some View {
    let reasoning = state.reasoning
    Section {
      Picker("Default agent", selection: model.choice("provider", \.provider)) {
        Text("Codex").tag("codex")
        Text("Claude Code").tag("claude")
        Text("OpenCode").tag("opencode")
      }.onChange(of: state.provider) {
        custom = ""
        showCustom = false
      }
      LabeledContent("Default model") {
        let inherited =
          reasoning.defaultModel.isEmpty
          ? reasoning.automatic : "Automatic · " + reasoning.defaultModel
        Menu(state.model.isEmpty ? inherited : label(state.model)) {
          modelItem("", inherited)
          ForEach(state.choices, id: \.self) { modelItem($0, label($0)) }
          if !state.older.isEmpty {
            Menu("Older models") {
              ForEach(state.older, id: \.self) { modelItem($0, label($0)) }
            }
          }
          Divider()
          Button("Other model…") { showCustom = true }
        }
      }
      if showCustom {
        HStack {
          TextField("Custom model ID", text: $custom, prompt: Text("CLI model ID")).onSubmit(
            applyModel)
          Button("Cancel") { showCustom = false }
          Button("Use model", action: applyModel).disabled(!valid)
        }
      }
      Picker("Default reasoning", selection: model.choice("effort", \.reasoning.effort)) {
        Text(
          reasoning.defaultEffort.isEmpty
            ? reasoning.automatic : "Automatic · " + effort(reasoning.defaultEffort)
        ).tag("")
        ForEach(reasoning.options, id: \.self) { Text(effort($0)).tag($0) }
      }
    } header: {
      Text("New threads")
    } footer: {
      Text("Use the picker in chat to change the model for just that thread.")
    }
    Section {
      Picker("Permission mode", selection: model.choice("permissions", \.permissions)) {
        Text("Ask first").tag("ask")
        Text("Auto-accept edits").tag("edit")
        Text("Auto").tag("auto")
        Text("Full access").tag("full")
        // Kept for anyone who chose it before the modes above.
        if state.permissions == "quiet" {
          Text("Edits only, deny the rest").tag("quiet")
        }
      }
    } header: {
      Text("Permissions")
    } footer: {
      Text(permissionDetail)
      Text(
        "Changes apply on the next message. Your agent can read local files in every mode. Only open trusted projects."
      )
    }
  }
  private var permissionDetail: String {
    switch state.permissions {
    case "ask": return "The agent asks before running commands or writing files."
    case "edit": return "The agent edits videos in the thread and asks before most commands."
    case "quiet": return "The agent edits videos in the thread. Chop denies every other request."
    case "full":
      return "The agent runs any command and changes any file on this Mac without asking."
    default:
      return "Your agent reviews its own commands, runs routine ones and asks about risky ones."
    }
  }
  private func shortcuts(_ title: String, playback: Bool) -> some View {
    Section(title) {
      ForEach(state.shortcuts.filter { $0.playback == playback }) { item in
        let active = model.recording == item.id
        VStack(alignment: .leading, spacing: 5) {
          HStack {
            Text(item.label)
            Spacer()
            if item.modified && !active {
              Button("Reset") { model.reset(item.id) }
                .buttonStyle(.link)
                .accessibilityLabel("Reset " + item.label)
                .help("Restore " + item.standard)
            }
            Button {
              model.record(active ? nil : item.id)
            } label: {
              Text(active ? "Press keys…" : item.keys).frame(minWidth: 84)
            }
            .accessibilityLabel("Change " + item.label)
            .accessibilityValue(active ? "Recording" : item.keys)
          }
          if active {
            Text(model.warning.isEmpty ? "Press Escape to cancel." : model.warning)
              .font(.callout).foregroundStyle(.secondary)
          }
        }
      }
    }
  }
  @ViewBuilder private var details: some View {
    switch model.page {
    case "General":
      Section {
        Picker("Appearance", selection: model.choice("theme", \.theme)) {
          Text("System").tag("system")
          Text("Dark").tag("dark")
          Text("Light").tag("light")
        }
      }
      Section {
        Toggle(
          "Share anonymous export counts",
          isOn: Binding(
            get: { state.shareExports }, set: { model.send("shareExports", $0 ? "yes" : "no") })
        ).toggleStyle(.switch)
      } header: {
        Text("Privacy")
      } footer: {
        Text(
          "Send only success or failure to Chop after each export. No files, prompts, names or device IDs are included."
        )
      }
    case "Agents": agents
    case "Storage": DownloadSettings(model: model)
    case "Tools":
      Section {
        ForEach(state.tools.keys.sorted(), id: \.self) { name in
          LabeledContent(name, value: state.tools[name] == true ? "Found" : "Not found")
        }
        Button("Check again") { model.send("tools", "") }
      } header: {
        Text("Local tools")
      } footer: {
        Text(
          "Chop uses Chrome for MP4 export or downloads a private renderer on first export. Local transcription downloads an English speech model on first use. Agent detection doesn’t check sign-in."
        )
      }
    case "Library":
      Section {
        Text(state.root).textSelection(.enabled)
        HStack {
          Button("Show in Finder") { model.send("reveal", "") }
          Spacer()
          Button("Switch folder…") { model.send("choose", "") }
        }
      } header: {
        Text("Library folder")
      } footer: {
        Text("Switching leaves projects and saved styles in their current folder.")
        if !state.folderError.isEmpty { Text(state.folderError).foregroundStyle(.red) }
      }
    default:
      Section {
        HStack {
          Text("Select a shortcut, then press new keys.")
          Spacer()
          Button("Reset All") { model.reset("all") }
            .disabled(!state.shortcuts.contains(where: \.modified))
        }
      }
      shortcuts("Workspace", playback: false)
      shortcuts("Playback", playback: true)
      Section("Other controls") {
        LabeledContent("Settings", value: "⌘,")
        LabeledContent("Recent tabs", value: "⌃Tab")
        LabeledContent("Reverse tab order", value: "⌃⇧Tab")
        LabeledContent("Line break", value: "⇧Return")
        LabeledContent("Select a range", value: "⇧Drag")
      }
    }
  }
  var body: some View {
    NavigationSplitView {
      List(pages, id: \.self, selection: Binding<String?>(get: { model.page }, set: model.visit)) {
        page in
        Label {
          Text(page)
        } icon: {
          Image(nsImage: icon(page))
        }.tag(page)
      }
      .listStyle(.sidebar)
      .toolbar(removing: .sidebarToggle)
      .navigationSplitViewColumnWidth(min: 170, ideal: 196, max: 235)
    } detail: {
      Form { details }.formStyle(.grouped).id(model.page)
        .onAppear { if model.page == "Storage" { model.send("storage.refresh", "") } }
        .frame(minWidth: 470, minHeight: 410)
        .navigationTitle(model.page)
        .toolbar {
          ToolbarItemGroup(placement: .navigation) {
            Button("Back", systemImage: "chevron.backward") { model.step(-1) }
              .keyboardShortcut("[", modifiers: .command).disabled(model.index == 0)
            Button("Forward", systemImage: "chevron.forward") { model.step(1) }
              .keyboardShortcut("]", modifiers: .command).disabled(
                model.index + 1 >= model.history.count)
          }
        }
    }
  }
}

private final class Panel: NSWindow, NSWindowDelegate {
  static var current: Panel?
  let model: SettingsModel
  private var monitor: Any?
  private var releaseCallback: (() -> Void)?
  init(_ model: SettingsModel, release: @escaping () -> Void) {
    self.model = model
    self.releaseCallback = release
    super.init(
      contentRect: NSRect(x: 0, y: 0, width: 778, height: 600),
      styleMask: [.titled, .closable, .resizable, .fullSizeContentView], backing: .buffered,
      defer: false)
    delegate = self
    monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
      guard let self, event.window === self, model.handle(event) else { return event }
      return nil
    }
    isReleasedWhenClosed = false
    title = "Settings"
    collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
    toolbarStyle = .unified
    contentViewController = NSHostingController(rootView: SettingsContent(model: model))
    setContentSize(NSSize(width: 778, height: 600))
  }
  func present(from owner: NSWindow?, testing: Bool) {
    // Bring the existing settings page to the workspace's display and Space.
    // Ordinary preference updates must never raise or reposition this window.
    if !testing && isMiniaturized { deminiaturize(nil) }
    if let screen = owner?.screen ?? NSScreen.main {
      let bounds = screen.visibleFrame
      if !isVisible || !isOnActiveSpace || !bounds.contains(frame) {
        let source = owner?.frame ?? bounds
        let width = min(frame.width, bounds.width)
        let height = min(frame.height, bounds.height)
        let x = min(max(source.midX - width / 2, bounds.minX), bounds.maxX - width)
        let y = min(max(source.midY - height / 2, bounds.minY), bounds.maxY - height)
        setFrame(NSRect(x: x, y: y, width: width, height: height), display: false)
      }
    }
    guard !testing else { return }
    if !NSApp.isActive {
      if #available(macOS 14.0, *) {
        NSApp.activate()
      } else {
        NSApp.activate(ignoringOtherApps: true)
      }
    }
    makeKeyAndOrderFront(nil)
  }
  func windowDidResignKey(_ notification: Notification) { model.record() }
  override func performKeyEquivalent(with event: NSEvent) -> Bool {
    if model.handle(event) { return true }
    if event.modifierFlags.intersection(.deviceIndependentFlagsMask) == .command {
      switch event.charactersIgnoringModifiers {
      case "w":
        close()
        return true
      case "[":
        model.step(-1)
        return true
      case "]":
        model.step(1)
        return true
      default: break
      }
    }
    return super.performKeyEquivalent(with: event)
  }
  override func cancelOperation(_ sender: Any?) { close() }
  func windowWillClose(_ notification: Notification) {
    if let monitor { NSEvent.removeMonitor(monitor) }
    Panel.current = nil
    releaseCallback?()
    releaseCallback = nil
  }
}

func capture(_ view: NSView, _ name: String) {
  guard let path = ProcessInfo.processInfo.environment["CHOP_SHOTS"] else { return }
  view.layoutSubtreeIfNeeded()
  let rect = view.bounds
  guard let bitmap = view.bitmapImageRepForCachingDisplay(in: rect) else { return }
  view.cacheDisplay(in: rect, to: bitmap)
  try? bitmap.representation(using: .png, properties: [:])?.write(
    to: URL(fileURLWithPath: path).appendingPathComponent(name + ".png"))
}

@_cdecl("preferences")
public func preferences(
  _ view: UnsafeRawPointer, _ json: UnsafePointer<CChar>, _ context: UnsafeMutableRawPointer,
  _ callback: @escaping @convention(c) (UnsafeMutableRawPointer, UnsafePointer<CChar>?) -> Void
) {
  var retained = false
  defer { if !retained { callback(context, nil) } }
  func send(_ key: String, _ value: String) {
    if let data = try? JSONEncoder().encode([key, value]) {
      String(decoding: data, as: UTF8.self).withCString { callback(context, $0) }
    }
  }
  guard Thread.isMainThread,
    let request = try? JSONDecoder().decode(Request.self, from: Data(String(cString: json).utf8))
  else {
    send("report", "null")
    return
  }
  if request.action == "test", request.testing {
    guard let panel = Panel.current else {
      send("report", "null")
      return
    }
    let model = panel.model
    let args = request.test
    func sidebar(_ view: NSView?) -> NSTableView? {
      guard let view else { return nil }
      if let table = view as? NSTableView, table.numberOfRows == pages.count { return table }
      for child in view.subviews {
        if let table = sidebar(child) { return table }
      }
      return nil
    }
    let table = sidebar(panel.contentView)
    switch args.first {
    case "select":
      if let index = pages.firstIndex(of: args.last ?? "") {
        table?.selectRowIndexes(IndexSet(integer: index), byExtendingSelection: false)
      }
    case "record": model.record(args.last)
    case "reset": model.reset(args.last ?? "all")
    case "shortcut":
      if let key = args.last,
        let event = NSEvent.keyEvent(
          with: .keyDown, location: .zero, modifierFlags: args.count == 3 ? [] : .command,
          timestamp: 0,
          windowNumber: panel.windowNumber, context: nil, characters: key,
          charactersIgnoringModifiers: key, isARepeat: false,
          keyCode: ShortcutKeys.names.first(where: { $0.value.uppercased() == key.uppercased() })?
            .key ?? 53)
      {
        _ = panel.performKeyEquivalent(with: event)
      }

    case "displace":
      let left = NSScreen.screens.map { $0.frame.minX }.min() ?? 0
      panel.setFrameOrigin(NSPoint(x: left - panel.frame.width - 1, y: 0))
    case "visit": model.visit(args.last)
    case "close": panel.cancelOperation(nil)
    case "set" where args.count == 3: model.send(args[1], args[2])
    case "capture":
      if let v = panel.contentView?.superview {
        let name = "settings-" + model.page + "-" + model.state.theme
        capture(v, name)
        if let table {
          capture(table, name + "-list")
        }
      }
    default: break
    }
    let data = try! JSONEncoder().encode(model.state)
    let report: [String: Any] = [
      "recording": model.recording ?? "", "warning": model.warning,
      "page": model.page, "visible": panel.isVisible,
      "onScreen": NSScreen.screens.contains { $0.visibleFrame.contains(panel.frame) },
      "rows": table?.numberOfRows ?? 0,
      "selected": table?.selectedRow ?? -1,
      "toolbar": panel.toolbar != nil,
      "state": try! JSONSerialization.jsonObject(with: data),
    ]
    send(
      "report", String(decoding: try! JSONSerialization.data(withJSONObject: report), as: UTF8.self)
    )
    return
  }
  if request.action == "close" {
    Panel.current?.close()
    return
  }
  if request.action == "show", Panel.current == nil {
    retained = true
    var open = true
    let model = SettingsModel(request.state) { key, value in if open { send(key, value) } }
    Panel.current = Panel(model) {
      open = false
      callback(context, nil)
    }
  }
  ShortcutKeys.workspace = Set(request.state.shortcuts.filter { !$0.playback }.map(\.keys))
  for item in request.state.shortcuts where !item.modified {
    if item.id == "sidebar" { ShortcutKeys.workspace.insert("⌘\\") }
    if item.id == "preview" { ShortcutKeys.workspace.insert("⇧⌘\\") }
  }
  guard let panel = Panel.current else { return }
  panel.appearance =
    request.state.theme == "system"
    ? nil : NSAppearance(named: request.state.theme == "dark" ? .darkAqua : .aqua)
  panel.model.state = request.state
  if request.action == "show" {
    let host = Unmanaged<NSView>.fromOpaque(view).takeUnretainedValue()
    panel.present(from: host.window, testing: request.testing)
  }
}
