"use client";

import { useEffect } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import type { ConnectionState } from "@/lib/types";

interface ReactiveOrbProps {
  level: number;
  state?: ConnectionState | "processing";
  compact?: boolean;
  minimal?: boolean;
}

export function ReactiveOrb({ level, state = "idle", compact = false, minimal = false }: ReactiveOrbProps) {
  const reducedMotion = useReducedMotion();
  const inputLevel = useMotionValue(0);
  const spring = useSpring(inputLevel, { stiffness: 310, damping: 27, mass: 0.42 });
  const primaryScale = useTransform(spring, [0, 1], [0.97, reducedMotion ? 1.035 : minimal ? 1.16 : 1.28]);
  const secondaryScale = useTransform(spring, [0, 1], [1, reducedMotion ? 1.025 : minimal ? 1.2 : 1.38]);
  const tertiaryScale = useTransform(spring, [0, 1], [0.99, reducedMotion ? 1.03 : minimal ? 1.12 : 1.22]);
  const pulseScale = useTransform(spring, [0, 1], [0.82, reducedMotion ? 0.94 : minimal ? 1.08 : 1.18]);
  const pulseOpacity = useTransform(spring, [0, 0.08, 1], [0.04, 0.12, minimal ? 0.32 : 0.55]);
  const layerOpacity = useTransform(spring, [0, 1], [0.68, 1]);
  const drift = useTransform(spring, [0, 1], [0, reducedMotion ? 2 : minimal ? 4 : 32]);
  const secondaryDrift = useTransform(drift, (value) => -value * 0.7);
  const primaryRadius = useTransform(spring, [0, 1], ["48% 52% 58% 42%", "38% 62% 43% 57%"]);
  const secondaryRadius = useTransform(spring, [0, 1], ["58% 42% 45% 55%", "66% 34% 58% 42%"]);
  const isDisconnected = ["offline", "error", "reconnecting"].includes(state);
  const isProcessing = state === "processing";

  useEffect(() => {
    inputLevel.set(isDisconnected ? 0 : level);
  }, [inputLevel, isDisconnected, level]);

  return (
    <div
      className={`orb ${compact ? "orb--compact" : ""} ${minimal ? "orb--minimal" : ""} ${isDisconnected ? "orb--disconnected" : ""}`}
      aria-hidden="true"
    >
      <motion.div
        className="orb__layer orb__layer--one"
        style={{ scale: primaryScale, x: drift, opacity: layerOpacity, borderRadius: primaryRadius }}
        animate={
          reducedMotion || isDisconnected || !isProcessing
            ? undefined
            : { rotate: [0, 7, -4, 0], borderRadius: ["48% 52% 58% 42%", "56% 44% 46% 54%", "44% 56% 52% 48%"] }
        }
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="orb__layer orb__layer--two"
        style={{ scale: secondaryScale, x: secondaryDrift, borderRadius: secondaryRadius }}
        animate={reducedMotion || isDisconnected || !isProcessing ? undefined : { rotate: [0, -9, 5, 0] }}
        transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="orb__layer orb__layer--three"
        style={{ scale: tertiaryScale, y: drift }}
        animate={reducedMotion || isDisconnected || !isProcessing ? undefined : { rotate: [0, 12, 0] }}
        transition={{ duration: 7.2, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div className="orb__pulse" style={{ scale: pulseScale, opacity: pulseOpacity }} />
      <motion.div className="orb__light" style={{ scale: tertiaryScale, opacity: layerOpacity }} />
    </div>
  );
}
