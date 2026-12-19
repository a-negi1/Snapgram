import axios from "axios";

const CLOUDINARY_CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
const CLOUDINARY_UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

export async function uploadToCloudinary(file, onProgress) {
  const isVideo = file.type.startsWith("video/");
  const resourceType = isVideo ? "video" : "image";

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
  formData.append("folder", "snapgram");

  try {
    const { data } = await axios.post(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`,
      formData,
      {
        onUploadProgress: ({ loaded, total }) => {
          if (total && typeof onProgress === "function") onProgress(Math.round(loaded / total * 100));
        },
      }
    );
    if (!data?.secure_url) throw new Error("Invalid response from Cloudinary");
    return { url: data.secure_url, mediaType: resourceType };
  } catch (err) {
    if (err.response) throw new Error("Cloudinary upload failed", { cause: err });
    if (err.code === "ERR_NETWORK") throw new Error("Network error during upload", { cause: err });
    if (err.code === "ECONNABORTED" || axios.isCancel(err)) {
      throw new Error("Upload aborted", { cause: err });
    }
    throw err;
  }
}

export function timeAgo(ts) {
  if (!ts) return "";
  const now = Date.now();

const date = ts?.toDate ? ts.toDate().getTime() : new Date(ts).getTime();
  const diff = Math.floor((now - date) / 1000);

  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}
