// Cut the subject (cat) out of each photo using Apple's Vision framework —
// the same "lift subject" feature as long-pressing a photo in the Photos app.
//
// Usage:  swift tools/cutout.swift photos site/cats
//   Reads every image in `photos/` (jpg, jpeg, png, heic), writes a trimmed,
//   transparent PNG per photo into `site/cats/`, and rewrites site/cats/cats.json.
//
// cats.json entries look like {"src": "cats/x.png", "cut": ["left"]}.
//   cut   - edges where the cat was clipped by the photo frame (hard straight edge);
//           the app keeps those edges hidden. Detected automatically.
//   peek: false   - (set by hand) only show this cat on the Solved card.
//   exclude: true - (set by hand) never show this cat.
// Hand-set options survive re-running this script.
//
// Requires macOS 14+.
import AppKit
import CoreImage
import Foundation
import Vision

let maxSide: CGFloat = 480  // px; shown at ~120–170pt on a 3× phone screen

let args = CommandLine.arguments
guard args.count == 3 else {
    print("usage: swift tools/cutout.swift <photos-dir> <output-dir>")
    exit(1)
}
let inDir = URL(fileURLWithPath: args[1])
let outDir = URL(fileURLWithPath: args[2])
try FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)

let ctx = CIContext()
let exts: Set<String> = ["jpg", "jpeg", "png", "heic"]
let files = try FileManager.default.contentsOfDirectory(at: inDir, includingPropertiesForKeys: nil)
    .filter { exts.contains($0.pathExtension.lowercased()) }
    .sorted { $0.lastPathComponent < $1.lastPathComponent }

func slug(_ url: URL) -> String {
    let base = url.deletingPathExtension().lastPathComponent.lowercased()
    let cleaned = base.map { $0.isLetter || $0.isNumber ? $0 : "-" }
    return String(cleaned).split(separator: "-").joined(separator: "-")
}

/// Edges where the cutout is clipped by the photo frame: many opaque pixels along that border.
func cutEdges(_ url: URL) -> [String] {
    guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
          let cg = CGImageSourceCreateImageAtIndex(src, 0, nil) else { return [] }
    let w = cg.width, h = cg.height
    var buf = [UInt8](repeating: 0, count: w * h * 4)
    guard let bm = CGContext(data: &buf, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                             space: CGColorSpace(name: CGColorSpace.sRGB)!,
                             bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return [] }
    bm.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
    // Bitmap memory row 0 is the top of the image.
    func opaque(_ x: Int, _ y: Int) -> Bool { buf[(y * w + x) * 4 + 3] > 128 }
    func fraction(_ pts: [(Int, Int)]) -> Double {
        Double(pts.filter { opaque($0.0, $0.1) }.count) / Double(max(pts.count, 1))
    }
    // Resizing can leave the outermost pixel row transparent, so also look one pixel in.
    let edges: [(String, [[(Int, Int)]])] = [
        ("top", [0, 1].map { d in (0..<w).map { ($0, d) } }),
        ("bottom", [0, 1].map { d in (0..<w).map { ($0, h - 1 - d) } }),
        ("left", [0, 1].map { d in (0..<h).map { (d, $0) } }),
        ("right", [0, 1].map { d in (0..<h).map { (w - 1 - d, $0) } }),
    ]
    return edges.filter { $0.1.map(fraction).max()! > 0.2 }.map { $0.0 }
}

// Hand-set options from an existing cats.json survive a re-run.
let jsonURL = outDir.appendingPathComponent("cats.json")
var previous: [String: [String: Any]] = [:]
if let data = try? Data(contentsOf: jsonURL),
   let arr = try? JSONSerialization.jsonObject(with: data) as? [Any] {
    for item in arr {
        if let d = item as? [String: Any], let src = d["src"] as? String { previous[src] = d }
    }
}

var written: [[String: Any]] = []
for file in files {
    // Excluded by hand: keep the entry, but don't produce (or keep) an image that would get published.
    let skipName = "\(slug(file)).png"
    if let prev = previous["cats/\(skipName)"], prev["exclude"] as? Bool == true {
        try? FileManager.default.removeItem(at: outDir.appendingPathComponent(skipName))
        written.append(prev)
        print("– \(file.lastPathComponent): excluded, skipped")
        continue
    }
    // Load with EXIF orientation applied, so phone photos come out upright.
    guard let oriented = CIImage(contentsOf: file, options: [.applyOrientationProperty: true]),
          let cg = ctx.createCGImage(oriented, from: oriented.extent) else {
        print("✗ \(file.lastPathComponent): can't read")
        continue
    }
    let handler = VNImageRequestHandler(cgImage: cg, orientation: .up)
    let request = VNGenerateForegroundInstanceMaskRequest()
    do {
        try handler.perform([request])
        guard let obs = request.results?.first, !obs.allInstances.isEmpty else {
            print("✗ \(file.lastPathComponent): no subject found")
            continue
        }
        let buffer = try obs.generateMaskedImage(
            ofInstances: obs.allInstances, from: handler, croppedToInstancesExtent: true)
        var img = CIImage(cvPixelBuffer: buffer)
        let scale = min(1, maxSide / max(img.extent.width, img.extent.height))
        if scale < 1 {
            img = img.applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: scale])
        }
        img = img.transformed(by: CGAffineTransform(translationX: -img.extent.minX, y: -img.extent.minY))
        let name = "\(slug(file)).png"
        try ctx.writePNGRepresentation(
            of: img, to: outDir.appendingPathComponent(name),
            format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
        let outURL = outDir.appendingPathComponent(name)
        let srcPath = "cats/\(name)"
        var entry = previous[srcPath] ?? [:]
        entry["src"] = srcPath
        entry["cut"] = cutEdges(outURL)
        written.append(entry)
        let cut = (entry["cut"] as? [String] ?? []).joined(separator: ",")
        print("✓ \(file.lastPathComponent) → \(name) (\(Int(img.extent.width))×\(Int(img.extent.height)))\(cut.isEmpty ? "" : "  cut: \(cut)")")
    } catch {
        print("✗ \(file.lastPathComponent): \(error.localizedDescription)")
    }
}

if !written.isEmpty {
    let json = try JSONSerialization.data(withJSONObject: written, options: [.prettyPrinted, .sortedKeys])
    try json.write(to: jsonURL)
    print("wrote cats.json with \(written.count) cat(s)")
}
