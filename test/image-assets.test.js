import test from 'node:test';
import assert from 'node:assert/strict';
import { createImageAssets } from '../src/image-assets.js';

test('startup preloading and texture variants share requests, decoded images and GPU sources',async t=>{
  const requests = new Map();
  class MockImage {
    set src(url) {
      assert.ok(!requests.has(url),`Duplicate request for ${url}`);
      requests.set(url,this);
    }
    async decode() {}
  }
  const previousDocument=globalThis.document, previousImage=globalThis.Image;
  globalThis.document={baseURI:'https://dcbz.github.io/orbit/'};
  globalThis.Image=MockImage;
  t.after(()=>{
    globalThis.document=previousDocument;
    globalThis.Image=previousImage;
  });

  const assets = createImageAssets();
  const url = new URL('textures/reef.webp',document.baseURI).href;
  const art = new URL('textures/title-reef.webp',document.baseURI).href;
  const texture = assets.load('textures/reef.webp');
  const progress = [];
  const ready = assets.preload([url,art,url],(...step)=>progress.push(step));
  assert.equal(requests.size,2);
  assert.equal(texture.image,null);
  await assets.settled(0);
  await requests.get(url).onload();
  requests.get(art).onerror();
  await ready;
  assert.deepEqual(progress,[[1,2],[2,2]]);
  const repeated = assets.load(url);
  assert.equal(repeated.source,texture.source);
  assert.equal(repeated.image,requests.get(url));
  assert.ok(texture.version>0 && repeated.version>0);
  assert.equal(requests.size,2);
});
