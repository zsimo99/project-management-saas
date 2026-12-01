const PHOTO_SIZE = 256;
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';

/**
 * Crops the middle square and scales it down before uploading. Drawing it again also drops
 * hidden data such as where the photo was taken. Throws a message meant for the user.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  if (!PHOTO_ACCEPT.split(',').includes(file.type)) {
    throw new Error('Choose a JPEG, PNG or WebP image.');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error('Choose an image smaller than 15 MB.');
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This image could not be read. Try another one.');
  }

  try {
    const canvas = document.createElement('canvas');
    canvas.width = PHOTO_SIZE;
    canvas.height = PHOTO_SIZE;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Your browser could not process the image.');
    }
    const side = Math.min(bitmap.width, bitmap.height);
    context.fillStyle = '#fff'; // JPEG has no transparency
    context.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      PHOTO_SIZE,
      PHOTO_SIZE,
    );
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9),
    );
    if (!blob) {
      throw new Error('Your browser could not process the image.');
    }
    return blob;
  } finally {
    bitmap.close();
  }
}
