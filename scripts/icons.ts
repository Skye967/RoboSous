import sharp from "sharp";

// app/manifest.ts lists the public/ renders; Next serves app/apple-icon.png itself.
for (const [size, out] of [
  [192, "public/icon-192.png"],
  [512, "public/icon-512.png"],
  [180, "app/apple-icon.png"],
] as const) {
  await sharp("app/icon.svg").resize(size).png().toFile(out);
}
