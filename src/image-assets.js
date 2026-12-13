import * as THREE from 'three';

export function textureURL(name) {
  return new URL(import.meta.env.BASE_URL+'textures/'+name+'.webp',document.baseURI).href;
}

// Each URL has one HTML image shared by the preloader and all texture variants.
export function createImageAssets() {
  const records = new Map();
  function request(url) {
    const existing = records.get(url);
    if (existing) return existing;
    const image = new Image();
    const asset = {source:new THREE.Source(null)};
    asset.ready = new Promise(resolve=>{
      image.onload = async ()=>{
        // Decode title art before revealing it. A browser may still display an
        // image when its explicit decode request fails.
        try { await image.decode(); } catch {}
        asset.source.data = image;
        resolve();
      };
      image.onerror = ()=>resolve();
    });
    records.set(url,asset);
    image.src = url;
    return asset;
  }
  return {
    load(url) {
      const asset = request(new URL(url,document.baseURI).href);
      const texture = new THREE.Texture();
      texture.source = asset.source;
      const attach = ()=>{
        if (asset.source.data) texture.needsUpdate = true;
      };
      if (asset.source.data) attach();
      else asset.ready.then(attach);
      return texture;
    },
    async preload(urls,onProgress) {
      let done = 0;
      const batch = [...new Set(urls)].map(request);
      await Promise.all(batch.map(({ready})=>ready.then(()=>onProgress(++done,batch.length))));
    },
    async settled(timeoutMs) {
      let timeout;
      try {
        await Promise.race([
          Promise.all([...records.values()].map(asset=>asset.ready)),
          new Promise(resolve=>{ timeout=setTimeout(resolve,timeoutMs); }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
