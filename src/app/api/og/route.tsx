import { ImageResponse } from "next/og";
import { getSettings } from "@/lib/data/public";

/**
 * Default social-share image (WhatsApp, Facebook, X, Google Discover) built from the owner's business
 * settings. Used only when no share image has been uploaded in Admin → Settings → SEO.
 */
export async function GET() {
  const { business } = await getSettings();
  const image = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "linear-gradient(135deg, #142334 0%, #0b1622 60%, #3a2414 100%)", color: "white", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div style={{ width: 96, height: 96, borderRadius: 22, background: "#0b1622", border: "3px solid rgba(255,255,255,0.15)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44, fontWeight: 800, position: "relative" }}>
            BS
            <div style={{ position: "absolute", bottom: 14, left: 18, right: 18, height: 6, borderRadius: 6, background: "#F97316" }} />
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, color: "rgba(255,255,255,0.8)" }}>{`${business.city}, Pakistan`}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>{business.name}</div>
          {business.tagline && <div style={{ marginTop: 20, fontSize: 38, color: "rgba(255,255,255,0.82)" }}>{business.tagline}</div>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ width: 64, height: 8, borderRadius: 8, background: "#F97316" }} />
          <div style={{ fontSize: 28, color: "rgba(255,255,255,0.75)" }}>{business.address ?? ""}</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
  image.headers.set("Cache-Control", "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800");
  return image;
}
