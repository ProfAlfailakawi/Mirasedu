import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createMirasUploadLive } from "../src/native-live";

test("only measured, throttled progress and one terminal event leave the page", () => {
  const messages: any[] = [];
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const oldCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const oldNow = Date.now;
  let now = 10000;
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, value: { webkit: { messageHandlers: { nativeShell: { postMessage: (m: unknown) => messages.push(m) } } } } });
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { language: "en-US" } });
    Date.now = () => now;
    const upload = createMirasUploadLive(2 * 1024 * 1024);
    upload.progress(512 * 1024);
    upload.progress(1024 * 1024);
    now += 3000;
    upload.progress(1024 * 1024);
    upload.progress(2 * 1024 * 1024);
    upload.finish(true);
    upload.finish(false);
    assert.deepEqual(messages.map(m => [m.phase, m.percent]), [["uploading", 25], ["uploading", 50], ["securing", 100], ["done", 100]]);
    assert.equal(new Set(messages.map(m => m.id)).size, 1);
    assert.ok(messages.every(m => Object.keys(m).sort().join(",") === "id,kind,locale,percent,phase"));
    createMirasUploadLive(42).progress(42);
    assert.equal(messages.length, 4);
  } finally {
    Date.now = oldNow;
    for (const [key, descriptor] of [["window", oldWindow], ["crypto", oldCrypto], ["navigator", oldNavigator]] as const) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
