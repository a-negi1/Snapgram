import axios from "axios";
import { auth } from "./firebase";

const api = axios.create({
  baseURL: import.meta.env.DEV ? "/" : (import.meta.env.VITE_API_URL || "/"),
  allowAbsoluteUrls: false,
  responseType: "text",
  validateStatus: () => true,
});

export async function apiFetch(path, { method = "GET", body, headers, signal } = {}) {
  let token = null;
  try {
    token = await auth.currentUser?.getIdToken();
  } catch (e) {
    console.warn("[apiFetch] Could not get auth token:", e?.message);
  }

  const response = await api.request({
    url: path,
    method,
    data: body,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    signal,
  });

  const data = JSON.parse(response.data);

  if (response.status < 200 || response.status >= 300) {
    const err = new Error(data?.error || `Request failed: ${response.status}`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}
