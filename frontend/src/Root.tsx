import { useEffect, useState } from "react";
import App from "./App";
import { ClientAnswer } from "./components/ClientAnswer";

/** A client's answer link gets its own page, separate from the workspace. */
export function Root() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onHash = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return hash.startsWith("#answer=") ? <ClientAnswer key={hash} hash={hash} /> : <App />;
}
