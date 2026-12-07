import { FileTextIcon } from "lucide-react";

// pathOf in actions.ts names a PDF page .pdf.
export function isPdfPage(url: string) {
  return url.endsWith(".pdf");
}

// A saved page: its photo, or a PDF's mark, since the browser can't draw a
// PDF as an image.
export function PageImage({
  url,
  className = "size-full object-cover",
}: {
  url: string;
  className?: string;
}) {
  if (isPdfPage(url)) return <PdfMark />;
  return (
    // Not next/image: its optimizer keeps its own copy of each photo, and
    // the route would have to be allowed in next.config.ts.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/order/count/photo?url=${encodeURIComponent(url)}`}
      alt=""
      className={className}
    />
  );
}

export function PdfMark() {
  return (
    <span className="flex flex-col items-center gap-1 text-[13px] font-bold text-muted-foreground">
      <FileTextIcon aria-hidden="true" className="size-7" />
      PDF
    </span>
  );
}
