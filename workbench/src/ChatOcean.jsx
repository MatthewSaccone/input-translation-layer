import { useEffect, useRef } from 'react';
import './chat-ocean.css';

const SHARKS = [
  { kind: 'hammerhead', size: 0.85 },
  { kind: 'classic', size: 0.65 },
];

export function ChatOcean() {
  const canvasRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let engine;

    void import('./vendor/ascii-sharks/engine').then(({ OceanEngine }) => {
      if (!cancelled && canvasRef.current) {
        engine = new OceanEngine(canvasRef.current, SHARKS);
      }
    }).catch(() => {
      // The chat remains usable if the browser cannot render the decoration.
    });

    return () => {
      cancelled = true;
      engine?.destroy();
    };
  }, []);

  return (
    <div className="ac-chat-ocean" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
