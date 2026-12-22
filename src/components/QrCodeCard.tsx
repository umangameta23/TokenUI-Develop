import { useEffect, useState } from "react";
import QRCode from "qrcode";

interface QrCodeCardProps {
  value: string;
  label: string;
  subtitle?: string;
  size?: number;
  compact?: boolean;
}

export function QrCodeCard({
  value,
  label,
  subtitle,
  size = 180,
  compact = false,
}: QrCodeCardProps) {
  const [dataUrl, setDataUrl] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(value, {
      width: size,
      margin: 1,
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl("");
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "tenant"}-qr.png`;
    link.click();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  if (!dataUrl) {
    return (
      <div className="flex h-28 w-28 items-center justify-center rounded-xl border border-slate-800 bg-slate-950 text-xs text-slate-500">
        Generating QR...
      </div>
    );
  }

  if (compact) {
    return (
      <img
        src={dataUrl}
        alt={`QR code for ${label}`}
        width={size}
        height={size}
        className="rounded-lg border border-slate-700 bg-white p-1"
      />
    );
  }

  return (
    <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-center">
      <img
        src={dataUrl}
        alt={`Scan to join ${label}`}
        width={size}
        height={size}
        className="rounded-xl bg-white p-2"
      />
      <div>
        <p className="text-sm font-medium text-slate-100">{label}</p>
        {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={handleDownload}
          className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
        >
          Download QR
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
        >
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </div>
  );
}
