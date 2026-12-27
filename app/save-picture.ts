// Turning a drawing into a file, in the visitor's own browser. Nothing is sent anywhere.
export function save(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = href; link.download = name; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** Draw the SVG onto a canvas as a PNG. */
export async function picture(svg: string, width: number, height: number) {
  const image = new Image(), href = URL.createObjectURL(new Blob([svg.replace(/width="[^"]+" height="[^"]+"/, `width="${width}" height="${height}"`)], { type: "image/svg+xml" }));
  try {
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = href; });
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    canvas.getContext("2d")!.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("No picture")), "image/png"));
  } finally { URL.revokeObjectURL(href); }
}
