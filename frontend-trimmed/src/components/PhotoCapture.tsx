import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Camera, RotateCcw, Upload, X } from "lucide-react";

export function PhotoCapture({
  onCapture,
  label = "Take check-in selfie",
  initialPreview = null,
}: {
  onCapture: (dataUrl: string) => void;
  label?: string;
  initialPreview?: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [preview, setPreview] = useState<string | null>(initialPreview);
  const [live, setLive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    return () => stopStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function stopStream() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  async function startLive() {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      setLive(true);
      // Wait a tick for the <video> to mount, then attach the stream.
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError("Couldn't access your camera — you can upload a photo instead.");
    }
  }

  function cancelLive() {
    stopStream();
    setLive(false);
  }

  function capture() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const size = Math.min(video.videoWidth, video.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Crop to a centered square and mirror it, like a selfie preview.
    const sx = (video.videoWidth - size) / 2;
    const sy = (video.videoHeight - size) / 2;
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, size, size, 0, 0, size, size);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    stopStream();
    setLive(false);
    setPreview(dataUrl);
    onCapture(dataUrl);
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setPreview(dataUrl);
      onCapture(dataUrl);
    };
    reader.readAsDataURL(file);
  }

  if (live) {
    return (
      <div className="space-y-2">
        <div className="relative h-40 w-40 overflow-hidden rounded-full border border-border bg-foreground/5">
          <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover [transform:scaleX(-1)]" />
        </div>
        <div className="flex gap-2">
          <Button type="button" size="sm" onClick={capture}>
            <Camera className="h-4 w-4 mr-1" /> Capture
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={cancelLive}>
            <X className="h-4 w-4 mr-1" /> Cancel
          </Button>
        </div>
      </div>
    );
  }

  if (preview) {
    return (
      <div className="flex items-center gap-3">
        <img src={preview} alt="" className="h-16 w-16 rounded-full object-cover border" />
        <Button type="button" variant="outline" size="sm" onClick={startLive}>
          <RotateCcw className="h-4 w-4 mr-1" /> Retake
        </Button>
        <input ref={inputRef} type="file" accept="image/*" capture="user" className="hidden" onChange={handleFile} />
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={startLive}>
          <Camera className="h-4 w-4 mr-2" /> {label}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => inputRef.current?.click()}>
          <Upload className="h-4 w-4 mr-1" /> Upload instead
        </Button>
      </div>
      {cameraError && <p className="text-xs text-destructive">{cameraError}</p>}
      <input ref={inputRef} type="file" accept="image/*" capture="user" className="hidden" onChange={handleFile} />
    </div>
  );
}
