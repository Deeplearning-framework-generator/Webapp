import { useEffect, useState } from "react";

function useIsDark(): boolean {
  const get = (): boolean => document.documentElement.classList.contains("dark");
  const [dark, setDark] = useState<boolean>(get);

  useEffect(() => {
    const obs = new MutationObserver(() => setDark(get()));
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => obs.disconnect();
  }, []);

  return dark;
}