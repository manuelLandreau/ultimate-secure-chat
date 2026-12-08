import { base64ToBytes, bytesToBase64 } from '../crypto/base64';

export async function compressToString(text: string): Promise<string> {
  const stream = new Blob([new TextEncoder().encode(text)])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  return bytesToBase64(bytes);
}

export async function decompressFromString(payload: string): Promise<string> {
  const bytes = base64ToBytes(payload);
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const out = await new Response(stream).arrayBuffer();
  return new TextDecoder().decode(out);
}
