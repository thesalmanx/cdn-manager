import { NextResponse } from "next/server"
import path from "node:path"
import fsp from "node:fs/promises"
import {
  ALLOWED_MIME,
  MAX_FILE_BYTES,
  ensureDir,
  ensureUniqueFileName,
  ensureUploadsRoot,
  resolveSafePath,
  sanitizeName,
  sanitizeSegments,
} from "@/lib/server/fs-utils"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  try {
    await ensureUploadsRoot()
    const form = await req.formData()

    // files[] can be appended as files or files[]
    const files = form.getAll("files[]").concat(form.getAll("files")).filter(Boolean) as File[]
    if (!files.length) {
      return NextResponse.json({ ok: false, error: "No files found in formData (files[])" }, { status: 400 })
    }

    const targetRaw = (form.get("target") as string) || ""
    const targetSegments = sanitizeSegments(targetRaw)

    // Optional per-file paths[] (aligns by index with files[])
    const pathsRaw = form.getAll("paths[]").map((v) => String(v))
    const saved: Array<{ name: string; url: string; size: number }> = []

    for (let i = 0; i < files.length; i++) {
      const file = files[i]

      // Validate size and mime
      if (file.size > MAX_FILE_BYTES) {
        // skip oversized file
        continue
      }
      const mime = (file.type || "").toLowerCase()
      if (!ALLOWED_MIME.has(mime)) {
        // skip disallowed type
        continue
      }

      // Determine subpath (target + optional per-file path)
      const perFilePath = pathsRaw[i]
      const perFileSegments = sanitizeSegments(perFilePath)
      const fullSegments = [...targetSegments, ...perFileSegments]

      const dirAbs = resolveSafePath(fullSegments)
      await ensureDir(dirAbs)

      // Sanitize filename, preserve extension (or derive from mime)
      const orig = file.name || "upload"
      const ext = path.extname(orig) || mimeToExt(mime)
      const base = sanitizeName(path.basename(orig, path.extname(orig)))
      const safeName = await ensureUniqueFileName(dirAbs, base + ext)

      const arrayBuffer = await file.arrayBuffer()
      const buf = Buffer.from(arrayBuffer)
      await fsp.writeFile(path.join(dirAbs, safeName), buf, { flag: "wx" })

      // Build URL like /files/{folder}/{name}
      const urlPath = ["/files", ...fullSegments.map(encodeURIComponent), encodeURIComponent(safeName)].join("/")
      saved.push({ name: safeName, url: urlPath, size: buf.length })
    }

    return NextResponse.json({ ok: true, saved })
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 })
  }
}

function mimeToExt(m: string) {
  switch (m) {
    case "image/jpeg":
    case "image/jpg":
      return ".jpg"
    case "image/png":
      return ".png"
    case "image/webp":
      return ".webp"
    case "image/gif":
      return ".gif"
    case "image/svg+xml":
      return ".svg"
    case "image/avif":
      return ".avif"
    default:
      return ".png"
  }
}
