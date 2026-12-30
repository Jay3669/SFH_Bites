import React from "react";
import { useEffect, useRef } from "react";
import lottie from "lottie-web/build/player/lottie_light";
import loadingAnimation from "../assets/loader.json";

export default function LoadingAnimation() {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!container.current) return;
    const animation = lottie.loadAnimation({
      container: container.current,
      renderer: "svg",
      loop: true,
      autoplay: true,
      animationData: loadingAnimation,
    });
    return () => animation.destroy();
  }, []);

  return <div ref={container} aria-hidden="true" style={{ width: 160, height: 160 }} />;
}
