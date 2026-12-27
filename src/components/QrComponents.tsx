import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Camera, StopCircle } from 'lucide-react';

export function QrDisplay({ value, size = 220 }: { value: string; size?: number }) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size,
      margin: 2,
      color: { dark: '#0B0C0E', light: '#F4F1EA' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) {
          setDataUrl(url);
          setError('');
        }
      })
      .catch(() => {
        if (active) setError('Unable to render QR code.');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (error) {
    return (
      <div className="w-56 h-56 border border-[#232730] flex items-center justify-center text-xs text-[#9CA3AF] p-4 text-center">
        {error}
      </div>
    );
  }
  if (!dataUrl) {
    return <div className="w-56 h-56 bg-[#16191F] animate-pulse" />;
  }
  return (
    <div className="inline-block p-3 bg-[#F4F1EA] border border-[#232730]">
      <img src={dataUrl} alt="QR identity reference code" width={size} height={size} className="block" />
    </div>
  );
}

export function QrCameraScanner({
  onDetected,
}: {
  onDetected: (code: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const [active, setActive] = useState(false);
  const [camError, setCamError] = useState('');

  const stop = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setActive(false);
  };

  useEffect(() => {
    return () => stop();
  }, []);

  const start = async () => {
    setCamError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError('Camera access is not supported in this browser. Use manual code entry below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      setActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          scanFrame();
        }
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access or paste the code manually below.'
          : 'Could not start camera. Ensure HTTPS is active or use manual code entry below.';
      setCamError(msg);
      stop();
    }
  };

  const scanFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const result = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });
        if (result?.data) {
          stop();
          onDetected(result.data.trim());
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  };

  return (
    <div className="space-y-3">
      {!active ? (
        <button
          type="button"
          onClick={start}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border border-[#232730] bg-[#16191F] text-[#E6E6E9] hover:border-[#C6A259] transition-colors cursor-pointer"
        >
          <Camera className="w-4 h-4 text-[#C6A259]" />
          <span>Open Camera Scanner</span>
        </button>
      ) : (
        <div className="space-y-3">
          <div className="relative max-w-sm border border-[#C6A259]/60 bg-black overflow-hidden">
            <video ref={videoRef} playsInline muted className="w-full aspect-square object-cover" />
          </div>
          <canvas ref={canvasRef} className="hidden" />
          <button
            type="button"
            onClick={stop}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs border border-[#232730] text-[#E6E6E9] hover:bg-[#16191F] cursor-pointer"
          >
            <StopCircle className="w-4 h-4" />
            <span>Stop Camera</span>
          </button>
        </div>
      )}
      {camError && <p className="text-xs text-[#FCA5A5]">{camError}</p>}
    </div>
  );
}
