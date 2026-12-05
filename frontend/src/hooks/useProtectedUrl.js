import { useEffect, useState } from "react";
import { fetchProtectedFileUrl } from "@/services/api";

export function useProtectedUrl(filePath) {
  const [url, setUrl] = useState(null);

  useEffect(() => {
    if (!filePath) {
      setUrl(null);
      return;
    }
    let active = true;
    let objectUrl = null;
    fetchProtectedFileUrl(filePath)
      .then((u) => {
        if (active) {
          objectUrl = u;
          setUrl(u);
        } else if (u) {
          URL.revokeObjectURL(u);
        }
      })
      .catch(() => {
        if (active) setUrl(null);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [filePath]);

  return url;
}
