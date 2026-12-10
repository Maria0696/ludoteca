/** Lado, en píxeles, de la imagen de un logro subida a mano: como las de Steam. */
const SIZE = 64;

/**
 * La imagen de un logro desde un archivo (o una imagen pegada): recortada al centro en un cuadrado de 64 píxeles y guardada
 * dentro del propio logro, como texto (unos pocos KB), para no depender de ninguna web.
 */
export async function iconFromFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Ese archivo no es una imagen.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("No se puede abrir esa imagen.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se puede abrir esa imagen.");
  const side = Math.min(bitmap.width, bitmap.height);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();
  const webp = canvas.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
}

/** Si es un enlace de imagen válido para un logro: una web (http o https) o una imagen guardada dentro. */
export const isIconSource = (value: string) => /^https?:\/\/\S+$/i.test(value) || value.startsWith("data:image/");
