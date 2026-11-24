import { io } from "socket.io-client";
import { auth } from "./firebase";

const BASE_URL = import.meta.env.DEV
  ? window.location.origin
  : (import.meta.env.VITE_API_URL || window.location.origin);

let socket = null;
let socketUid = null;

export async function getSocket() {
  const user = auth.currentUser;
  if (!user) throw new Error("Not authenticated");
  if (socket && socketUid === user.uid) return socket;

  disconnectSocket();
  socketUid = user.uid;
  socket = io(BASE_URL, {
    auth: (done) => {
      user.getIdToken().then((token) => done({ token })).catch(() => done({}));
    },
    transports: ["websocket"],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
  });
  socket.on("connect_error", (err) => console.warn("Socket error:", err.message));
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
  socketUid = null;
}

export function getRawSocket() {
  return socket;
}
