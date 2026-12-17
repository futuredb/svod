"use client";

import { useEffect, useState } from "react";

export function useAudioLevel(stream: MediaStream | null) {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (!stream) {
      return;
    }

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    const context = new AudioContextClass();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.42;
    source.connect(analyser);

    const values = new Uint8Array(analyser.fftSize);
    let frame = 0;
    let lastFrame = 0;
    let smoothed = 0;

    const sample = (time: number) => {
      if (time - lastFrame >= 33) {
        analyser.getByteTimeDomainData(values);
        let sum = 0;
        for (const value of values) {
          const normalized = (value - 128) / 128;
          sum += normalized * normalized;
        }
        const rms = Math.sqrt(sum / values.length);
        const boosted = Math.min(1, Math.max(0, (rms - 0.006) * 24));
        smoothed += (boosted - smoothed) * (boosted > smoothed ? 0.58 : 0.16);
        setLevel(smoothed);
        lastFrame = time;
      }
      frame = requestAnimationFrame(sample);
    };

    frame = requestAnimationFrame(sample);
    return () => {
      cancelAnimationFrame(frame);
      source.disconnect();
      analyser.disconnect();
      void context.close();
    };
  }, [stream]);

  return stream ? level : 0;
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}
