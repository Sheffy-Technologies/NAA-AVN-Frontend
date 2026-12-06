import React from "react";
import ReactDOM from "react-dom/client";
import { Provider } from "react-redux";
import { RouterProvider } from "react-router-dom";
import { store } from "@/app/store";
import { router } from "@/app/router/routes";
import { ToastContainer } from "@/shared/ui/toast/ToastContainer";
import { UpdateBanner } from "@/shared/components/UpdateBanner";
import { ThemeProvider } from "@/context/ThemeContext";
import "@/shared/styles/tailwind.css";

const DEVICE_ID_KEY = "naavn_device_id";
const DEVICE_REGISTERED_KEY = "naavn_device_registered";
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

const ensureDeviceId = (): string | null => {
  if (typeof window === "undefined") return null;

  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;

    const randomSegment = () => Math.random().toString(36).slice(2, 10);
    const newId = `${Date.now().toString(36)}-${randomSegment()}-${randomSegment()}`;

    window.localStorage.setItem(DEVICE_ID_KEY, newId);
    return newId;
  } catch (error) {
    console.error(error);
    return null;
  }
};

const registerDeviceIfNeeded = async () => {
  if (typeof window === "undefined") return;

  const deviceId = ensureDeviceId();
  if (!deviceId || !API_BASE_URL) return;

  try {
    const alreadyRegistered = window.localStorage.getItem(
      DEVICE_REGISTERED_KEY,
    );
    if (alreadyRegistered === "true") return;

    const response = await fetch(`${API_BASE_URL}/auth/register/device`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ device_code: deviceId }),
    });

    if (response.ok) {
      window.localStorage.setItem(DEVICE_REGISTERED_KEY, "true");
    }
  } catch (error) {
    console.error(error);
  }
};

registerDeviceIfNeeded();

// After a redeploy, a tab opened earlier asks for code chunks that no longer
// exist (Firebase answers with index.html), so lazy pages and on-demand code
// such as the PDF exporter fail to load. Reload once to pick up the new build;
// the timestamp stops a reload loop if the chunk is genuinely broken.
const RELOAD_KEY = "naavn_chunk_reload_at";
window.addEventListener("vite:preloadError", (event) => {
  const last = Number(window.sessionStorage.getItem(RELOAD_KEY) || 0);
  if (Date.now() - last < 60_000) return;
  event.preventDefault();
  window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  window.location.reload();
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider>
      <Provider store={store}>
        <RouterProvider router={router} />
        <ToastContainer />
        <UpdateBanner />
      </Provider>
    </ThemeProvider>
  </React.StrictMode>,
);
