"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useSWRConfig } from "swr"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type Preview = {
  file: File
  url: string
  error?: string
}

export default function UploadDropzone() {
  const [previews, setPreviews] = useState<Preview[]>([])
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const { mutate } = useSWRConfig()

  // sessionStorage is only available on the client. Guard access to avoid SSR errors.
  const targetFolder = useMemo(() => {
    if (typeof window === "undefined") return ""
    return sessionStorage.getItem("selectedFolder") || ""
  }, [])
  const [target, setTarget] = useState<string>(targetFolder)

  useEffect(() => {
    const onFolderChange = () => {
      const next = sessionStorage.getItem("selectedFolder") || ""
      setTarget(next)
    }
    window.addEventListener("folder-change", onFolderChange as EventListener)
    return () => window.removeEventListener("folder-change", onFolderChange as EventListener)
  }, [])

  function onFiles(files: FileList | null) {
    if (!files) return
    const next: Preview[] = []
    for (const f of Array.from(files)) {
      next.push({ file: f, url: URL.createObjectURL(f) })
    }
    setPreviews((p) => [...p, ...next])
  }

  async function onUpload() {
    if (!previews.length) return
    const fd = new FormData()
    for (const p of previews) {
      fd.append("files[]", p.file)
    }
    if (target) fd.append("target", target)

    const res = await fetch("/api/upload", {
      method: "POST",
      body: fd,
    })

    if (!res.ok) {
      console.error("[v0] Upload error:", await res.text())
      return
    }

    const json = await res.json()
    // Invalidate lists for selected folder
    const key = "/api/list?folder=" + encodeURIComponent(target || "")
    mutate(key)
    // Bump a cache-busting version
    sessionStorage.setItem("files-version", String(Date.now()))
    setPreviews([])
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Upload Images</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          className={cn(
            "border-2 border-dashed rounded-lg p-6 text-center cursor-pointer",
            dragOver ? "bg-accent" : "bg-card",
          )}
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            onFiles(e.dataTransfer.files)
          }}
          onClick={() => inputRef.current?.click()}
          role="button"
          aria-label="Upload images by clicking or dragging files"
        >
          <p className="text-sm">Drag and drop images here, or click to select</p>
          <p className="text-xs text-muted-foreground mt-1">
            Allowed: jpeg, png, webp, gif, svg, avif. Max 20 MB each.
          </p>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => onFiles(e.target.files)}
          />
        </div>

        {previews.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {previews.map((p, idx) => (
              <div key={idx} className="border rounded-lg overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url || "/placeholder.svg"} alt="Preview" className="w-full h-32 object-cover" />
                <div className="p-2">
                  <p className="text-xs break-all">{p.file.name}</p>
                  <p className="text-[10px] text-muted-foreground">{(p.file.size / 1024).toFixed(1)} KB</p>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2">
          <Button onClick={onUpload} disabled={!previews.length}>
            Upload {previews.length ? `(${previews.length})` : ""}
          </Button>
          {previews.length > 0 && (
            <Button variant="secondary" onClick={() => setPreviews([])}>
              Clear
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
