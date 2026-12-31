// Browser-side file handling for uploads in demo mode: images are downscaled so they fit in
// this browser's storage; other files (PDF menus) are kept as data URLs when small enough.
// With Supabase connected, files go to Storage instead (see supabase-adapter.ts).

const MAX_SIDE = 1400;

export async function fileToStoredUrl(file: File): Promise<string> {
  if (file.type.startsWith("image/") && file.type !== "image/svg+xml") return downscale(file);
  if (file.size > 1_500_000) return URL.createObjectURL(file); // preview only, not saved after reload
  return readAsDataUrl(file);
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function downscale(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return readAsDataUrl(file);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}
