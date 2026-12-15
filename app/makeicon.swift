// Zeichnet das App-Icon (Dartscheibe) in allen Größen in einen .iconset-Ordner.
import AppKit

let outDir = CommandLine.arguments[1]
let specs: [(String, Int)] = [
    ("icon_16x16", 16), ("icon_16x16@2x", 32), ("icon_32x32", 32), ("icon_32x32@2x", 64),
    ("icon_128x128", 128), ("icon_128x128@2x", 256), ("icon_256x256", 256), ("icon_256x256@2x", 512),
    ("icon_512x512", 512), ("icon_512x512@2x", 1024),
]

func drawIcon(_ s: CGFloat) {
    // abgerundetes Quadrat (macOS-Stil)
    let inset = s * 0.09
    let bg = NSRect(x: inset, y: inset, width: s - 2*inset, height: s - 2*inset)
    let bgPath = NSBezierPath(roundedRect: bg, xRadius: bg.width * 0.225, yRadius: bg.width * 0.225)
    NSGradient(starting: NSColor(calibratedRed: 0.13, green: 0.15, blue: 0.19, alpha: 1),
               ending: NSColor(calibratedRed: 0.05, green: 0.06, blue: 0.08, alpha: 1))!.draw(in: bgPath, angle: -90)

    let c = NSPoint(x: s/2, y: s/2 - s*0.02)
    let R = bg.width * 0.40
    let red = NSColor(calibratedRed: 0.85, green: 0.16, blue: 0.16, alpha: 1)
    let green = NSColor(calibratedRed: 0.10, green: 0.55, blue: 0.28, alpha: 1)
    let black = NSColor(calibratedWhite: 0.08, alpha: 1)
    let cream = NSColor(calibratedRed: 0.96, green: 0.91, blue: 0.78, alpha: 1)

    func ring(_ r: CGFloat, _ col: NSColor) {
        col.setFill(); NSBezierPath(ovalIn: NSRect(x: c.x-r, y: c.y-r, width: 2*r, height: 2*r)).fill()
    }
    func segments(_ r: CGFloat, _ a: NSColor, _ b: NSColor) {
        for i in 0..<20 {
            let start = CGFloat(i) * 18 - 9 + 90
            let p = NSBezierPath(); p.move(to: c)
            p.appendArc(withCenter: c, radius: r, startAngle: start, endAngle: start + 18)
            p.close(); (i % 2 == 0 ? a : b).setFill(); p.fill()
        }
    }
    ring(R * 1.08, NSColor(calibratedWhite: 0.02, alpha: 1))      // Rand
    segments(R, red, green)                                       // Double
    segments(R * 0.92, black, cream)                              // äußeres Single
    segments(R * 0.62, red, green)                                // Triple
    segments(R * 0.55, black, cream)                              // inneres Single
    ring(R * 0.16, green)                                         // Bull
    ring(R * 0.07, red)                                           // Bullseye

    // Pfeil, der im Bull steckt
    if s >= 32 {
        let ctx = NSGraphicsContext.current!.cgContext
        ctx.saveGState()
        ctx.translateBy(x: c.x, y: c.y)
        ctx.rotate(by: .pi / 4.2)
        let w = s * 0.035
        NSColor(calibratedWhite: 0.85, alpha: 1).setFill()                       // Spitze/Barrel
        NSBezierPath(roundedRect: NSRect(x: -w/2, y: 0, width: w, height: s*0.30), xRadius: w/2, yRadius: w/2).fill()
        NSColor(calibratedRed: 0.95, green: 0.75, blue: 0.10, alpha: 1).setFill() // Flights
        let f = NSBezierPath()
        f.move(to: NSPoint(x: 0, y: s*0.26)); f.line(to: NSPoint(x: -s*0.07, y: s*0.38))
        f.line(to: NSPoint(x: 0, y: s*0.35)); f.line(to: NSPoint(x: s*0.07, y: s*0.38)); f.close(); f.fill()
        ctx.restoreGState()
    }
}

for (name, px) in specs {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                               colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = NSSize(width: px, height: px)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    drawIcon(CGFloat(px))
    NSGraphicsContext.restoreGraphicsState()
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(outDir)/\(name).png"))
}
print("ok")
