import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { format, parseISO } from "date-fns";
import { store } from "@/app/store";

/** An ISO time as a datetime-local value, in the browser's time. */
export const toLocalInput = (value: string | Date | null | undefined): string =>
  value ? format(typeof value === "string" ? parseISO(value) : value, "yyyy-MM-dd'T'HH:mm") : "";

export const fromLocalInput = (value: string): string => new Date(value).toISOString();

/**
 * A key per distinct request: sending the same details again (after a lost
 * connection, say) can't register the visitor twice, and changed details count
 * as a new request.
 */
export const useIdempotencyKey = () => {
  const last = useRef({ payload: "", key: "" });
  return (payload: unknown): string => {
    const json = JSON.stringify(payload);
    if (last.current.payload !== json) last.current = { payload: json, key: newUuid() };
    return last.current.key;
  };
};

/** crypto.randomUUID exists only on https and localhost. */
const newUuid = (): string => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/** A photo served by the reception API (`photos/{id}` or `requests/{id}/photo`), as an object URL. */
export const useReceptionPhoto = (path: string | null) => {
  const [photo, setPhoto] = useState<{ path: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!path) return;
    let url: string | null = null;
    let active = true;
    const token = store.getState().auth.token;
    axios
      .get(`${import.meta.env.VITE_API_BASE_URL}/vms/reception/${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        responseType: "blob",
      })
      .then((response) => {
        if (!active) return;
        url = URL.createObjectURL(response.data as Blob);
        setPhoto({ path, url });
      })
      .catch(() => active && setPhoto({ path, url: null }));
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);

  const current = path && photo?.path === path ? photo : null;
  return { url: current?.url ?? null, loading: Boolean(path) && !current, failed: Boolean(current && !current.url) };
};

/** The VMS takes photos up to 300 KB. */
const MAX_PHOTO_BYTES = 300 * 1024;

/** Draw a picture at most 800 px on its long side and save it as a JPEG under the VMS's limit. */
export const toVisitorJpeg = async (source: CanvasImageSource, width: number, height: number): Promise<Blob> => {
  const scale = Math.min(1, 800 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't process photos.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);

  for (const quality of [0.88, 0.75, 0.6, 0.4]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= MAX_PHOTO_BYTES) return blob;
  }
  throw new Error("The photo is too large. Try another one.");
};
