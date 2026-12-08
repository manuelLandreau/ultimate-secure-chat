import QrScanner from 'qr-scanner';

export interface QrScanHandle {
  stop(): void;
}

export async function startQrScanner(
  video: HTMLVideoElement,
  onResult: (text: string) => void,
  onError?: (err: Error) => void,
): Promise<QrScanHandle> {
  const scanner = new QrScanner(
    video,
    (result) => onResult(result.data),
    { highlightScanRegion: true, highlightCodeOutline: true, returnDetailedScanResult: true },
  );
  try {
    await scanner.start();
  } catch (err) {
    onError?.(err as Error);
    throw err;
  }
  return {
    stop() {
      scanner.stop();
      scanner.destroy();
    },
  };
}
