import { useEffect, useState } from "react";

// Phones and touch screens get still visuals: layered 3D and endless animation flicker on many mobile GPUs.
const QUERY = "(max-width: 767px), (pointer: coarse)";

export function useCalm() {
  const [calm, setCalm] = useState(() => window.matchMedia(QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia(QUERY);
    const update = () => setCalm(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return calm;
}
