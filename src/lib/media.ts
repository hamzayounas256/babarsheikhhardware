/** Public URL of an object in the public catalog bucket. */
export function mediaUrl(storagePath: string | null | undefined): string | null {
  if (!storagePath) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  return `${base}/storage/v1/object/public/catalog-media/${storagePath
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

export type MediaRef = {
  id: string;
  storage_path: string;
  alt_text: string | null;
  alt_text_ur?: string | null;
  width: number | null;
  height: number | null;
  mime_type?: string;
  caption?: string | null;
};

export const MEDIA_COLUMNS = "id, storage_path, alt_text, alt_text_ur, width, height, mime_type, caption";
