import XCTest

final class Driver: XCTestCase {
  let directory = ProcessInfo.processInfo.environment["DRIVER_DIRECTORY"]!
  let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  func point(_ x: Double, _ y: Double) -> XCUICoordinate {
    springboard.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
  }

  func run(_ command: [String: Any]) -> String {
    func number(_ key: String, _ fallback: Double = 0) -> Double {
      (command[key] as? NSNumber)?.doubleValue ?? fallback
    }

    let app = XCUIApplication(bundleIdentifier: command["app"] as! String)

    switch command["do"] as! String {
    case "drag":
      point(number("x"), number("y")).press(
        forDuration: 0.02,
        thenDragTo: point(number("x2"), number("y2")),
        withVelocity: XCUIGestureVelocity(number("speed", 900)),
        thenHoldForDuration: number("hold")
      )
    case "find":
      let label = command["label"] as! String
      let element = app.descendants(matching: .any)
        .matching(NSPredicate(format: "label == %@ OR identifier == %@", label, label))
        .element(boundBy: Int(number("index")))

      guard element.waitForExistence(timeout: 5) else { return "missing" }

      let frame = element.frame

      guard !frame.isEmpty, springboard.frame.contains(CGPoint(x: frame.midX, y: frame.midY)) else {
        return "hidden"
      }

      if command["tap"] as? Bool == true {
        point(frame.midX, frame.midY).tap()
      }

      return "\(frame.minX) \(frame.minY) \(frame.width) \(frame.height)"
    case "home":
      XCUIDevice.shared.press(.home)
    case "pinch":
      app.windows.firstMatch.pinch(withScale: number("scale", 2), velocity: number("scale", 2) < 1 ? -1.5 : 1.5)
    case "press":
      point(number("x"), number("y")).press(forDuration: number("seconds", 0.8))
    case "rotate":
      XCUIDevice.shared.orientation = command["to"] as! String == "landscape" ? .landscapeLeft : .portrait
    case "tap":
      point(number("x"), number("y")).tap()
    case "terminate":
      app.terminate()
    case "tree":
      return app.debugDescription
    case "type":
      guard app.keyboards.firstMatch.waitForExistence(timeout: 3) else { return "nothing is focused" }

      app.typeText(command["text"] as! String)
    default:
      return "unknown"
    }

    return "ok"
  }

  func testDrive() throws {
    continueAfterFailure = true
    executionTimeAllowance = 100_000

    try "".write(toFile: directory + "/up", atomically: true, encoding: .utf8)

    var index = 0

    while true {
      guard
        let data = FileManager.default.contents(atPath: directory + "/\(index).json"),
        let command = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
      else {
        RunLoop.current.run(until: Date().addingTimeInterval(0.05))
        continue
      }

      let stop = command["do"] as? String == "stop"

      try (stop ? "ok" : run(command)).write(
        toFile: directory + "/\(index).out", atomically: true, encoding: .utf8)

      if stop { return }

      index += 1
    }
  }
}
