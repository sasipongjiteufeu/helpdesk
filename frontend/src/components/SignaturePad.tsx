import { Ref, useEffect, useImperativeHandle, useRef, useState } from "react";

/** What a parent can do with the pad. */
export interface SignaturePadHandle {
  /** Clears the drawing. */
  clear: () => void;
  /** The drawing as a PNG with a transparent background, or null when nothing was drawn. */
  toBlob: () => Promise<Blob | null>;
}

/**
 * Draw a signature with mouse, pen or finger (pointer events, no extra library). The canvas is scaled
 * for the screen's pixel density so lines stay sharp; `onChange(hasInk)` reports whether anything is drawn.
 */
export default function SignaturePad({
  ref,
  onChange,
}: {
  ref?: Ref<SignaturePadHandle>;
  onChange?: (hasInk: boolean) => void;
}) {
  // The drawing surface.
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // True while the pointer is pressed.
  const drawing = useRef(false);
  // Last point drawn, to connect line segments.
  const last = useRef<{ x: number; y: number } | null>(null);
  // True once at least one stroke exists.
  const [hasInk, setHasInk] = useState(false);

  // Sizes the canvas buffer to its displayed size × device pixel ratio.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f2a6b";
  }, []);

  function setInk(value: boolean) {
    setHasInk(value);
    onChange?.(value);
  }

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    last.current = point(event);
    // A tap draws a dot.
    const ctx = event.currentTarget.getContext("2d");
    if (ctx && last.current) {
      ctx.beginPath();
      ctx.arc(last.current.x, last.current.y, 1.1, 0, Math.PI * 2);
      ctx.fillStyle = "#0f2a6b";
      ctx.fill();
    }
    if (!hasInk) setInk(true);
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return;
    const ctx = event.currentTarget.getContext("2d");
    if (!ctx) return;
    const next = point(event);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    last.current = next;
  }

  function end() {
    drawing.current = false;
    last.current = null;
  }

  useImperativeHandle(ref, () => ({
    clear() {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
      }
      setInk(false);
    },
    toBlob() {
      const canvas = canvasRef.current;
      if (!canvas || !hasInk) return Promise.resolve(null);
      return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));
    },
  }));

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={end}
      aria-label="พื้นที่วาดลายเซ็น"
      className="block h-40 w-full touch-none rounded-xl border border-dashed border-slate-300 bg-white"
    />
  );
}
