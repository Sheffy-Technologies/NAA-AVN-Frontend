import { useEffect, useRef, useState } from "react";
import { Icon } from "@iconify/react";
import { cn } from "@/shared/utils/cn";
import { useTheme } from "@/context/ThemeContext";
import { SecondaryButton } from "@/features/safety/components/sqUi";
import { apiError } from "@/features/generators/generatorHelpers";
import { useUploadVisitorPhotoMutation } from "./receptionApi";
import { toVisitorJpeg, useReceptionPhoto } from "./receptionHelpers";

/** Take a visitor's photo with the camera, or choose a file. It's uploaded at once; `value` is its VMS id. */
export const PhotoCapture = ({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) => {
  const { isDark } = useTheme();
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  // Our own copy of a photo just taken, so it isn't fetched back.
  const [taken, setTaken] = useState<{ id: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [upload, { isLoading }] = useUploadVisitorPhotoMutation();
  const local = value && taken?.id === value ? taken.url : null;
  const saved = useReceptionPhoto(value && !local ? `photos/${value}` : null);
  const url = local ?? saved.url;

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
    return () => stream?.getTracks().forEach((track) => track.stop());
  }, [stream]);

  useEffect(
    () => () => {
      if (taken) URL.revokeObjectURL(taken.url);
    },
    [taken],
  );

  const openCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("The camera needs a secure (https) connection. Choose a file instead.");
      return;
    }
    try {
      setStream(await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } } }));
    } catch {
      setError("The camera couldn't be opened. Allow it in the browser, or choose a file.");
    }
  };

  const save = async (source: CanvasImageSource, width: number, height: number) => {
    setError(null);
    try {
      const blob = await toVisitorJpeg(source, width, height);
      const { id } = await upload(blob).unwrap();
      setTaken({ id, url: URL.createObjectURL(blob) });
      onChange(id);
      setStream(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : apiError(err, "The photo could not be saved."));
    }
  };

  const chooseFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      await save(bitmap, bitmap.width, bitmap.height);
      bitmap.close();
    } catch {
      setError("That file isn't a picture this browser can read.");
    }
  };

  return (
    <div className="flex items-start gap-3">
      <div
        className={cn(
          "flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border",
          isDark ? "border-[#0A4D66]/60 bg-[#001219]" : "border-slate-300 bg-slate-50",
        )}
      >
        {stream ? (
          <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
        ) : url ? (
          <img src={url} alt="Visitor" className="h-full w-full object-cover" />
        ) : (
          <Icon icon={saved.loading ? "mdi:loading" : "mdi:account-box-outline"} className={cn("h-10 w-10 opacity-40", saved.loading && "animate-spin")} />
        )}
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          {stream ? (
            <>
              <SecondaryButton
                icon="mdi:camera"
                disabled={isLoading}
                onClick={() => {
                  const video = videoRef.current;
                  if (video?.videoWidth) void save(video, video.videoWidth, video.videoHeight);
                }}
              >
                {isLoading ? "Saving…" : "Take photo"}
              </SecondaryButton>
              <SecondaryButton onClick={() => setStream(null)}>Close camera</SecondaryButton>
            </>
          ) : (
            <>
              <SecondaryButton icon="mdi:camera-outline" onClick={openCamera} disabled={isLoading}>
                {value ? "Retake" : "Use camera"}
              </SecondaryButton>
              <SecondaryButton icon="mdi:upload-outline" onClick={() => fileRef.current?.click()} disabled={isLoading}>
                {isLoading ? "Saving…" : "Choose file"}
              </SecondaryButton>
              {value && <SecondaryButton onClick={() => onChange(null)}>Remove</SecondaryButton>}
            </>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png"
          className="hidden"
          onChange={(e) => {
            void chooseFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {error && <p className="text-[11px] text-red-500">{error}</p>}
      </div>
    </div>
  );
};
