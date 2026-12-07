import { useEffect, useState } from 'react';
import { assetStore } from './assets';

/** URL temporal (`blob:`) de un asset, para mostrarlo en la interfaz (miniaturas). */
export function useAssetUrl(key: string | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    let created: string | undefined;
    void assetStore.get(key).then((asset) => {
      if (!asset || !active) return;
      created = URL.createObjectURL(
        new Blob([asset.bytes as Uint8Array<ArrayBuffer>], { type: asset.mime }),
      );
      setUrl(created);
    });
    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
      setUrl(undefined);
    };
  }, [key]);
  return url;
}
