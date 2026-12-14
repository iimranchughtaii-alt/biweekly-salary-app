import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

interface DeviceDownloadsPlugin {
  saveToDownloads(options: {
    filename: string;
    base64Data: string;
    mimeType?: string;
  }): Promise<{
    uri: string;
    filename: string;
    location: string;
  }>;
}

const DeviceDownloads = registerPlugin<DeviceDownloadsPlugin>('DeviceDownloads');

export interface DeviceSaveResult {
  savedToDevice: boolean;
  location: string;
  uri?: string;
  viaShareSheet?: boolean;
}

export interface WhatsAppShareResult {
  shared: boolean;
  method: 'native-share' | 'web-share' | 'downloaded' | 'whatsapp-link' | 'cancelled';
}

export function stripDataUrlPrefix(dataUrl: string): string {
  const commaIndex = dataUrl.indexOf(',');
  return commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
}

function inferMimeType(filename: string, explicitMimeType?: string): string {
  if (explicitMimeType) return explicitMimeType;
  const lower = filename.toLowerCase();
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return 'application/octet-stream';
}

export function triggerWebBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
}

export function openWhatsAppLink(messageText: string): void {
  const url = `https://wa.me/?text=${encodeURIComponent(messageText)}`;
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function saveFileToDevice(options: {
  filename: string;
  blob: Blob;
  base64Data: string;
  mimeType?: string;
}): Promise<DeviceSaveResult> {
  const { filename, blob, base64Data } = options;
  const mimeType = inferMimeType(filename, options.mimeType);

  if (Capacitor.isNativePlatform()) {
    try {
      const dlRes = await DeviceDownloads.saveToDownloads({
        filename,
        base64Data,
        mimeType,
      });
      return {
        savedToDevice: true,
        location: dlRes.location || `Download/${dlRes.filename || filename}`,
        uri: dlRes.uri,
      };
    } catch {
      // Fall back to Capacitor Filesystem Documents or Share sheet
    }

    try {
      const perm = await Filesystem.checkPermissions();
      if (perm.publicStorage !== 'granted') {
        await Filesystem.requestPermissions().catch(() => undefined);
      }
    } catch {
      // Android 11+ scoped storage does not require legacy storage permission for app-created Documents files
    }

    try {
      const relPath = `Payroll/${filename}`;
      const res = await Filesystem.writeFile({
        path: relPath,
        data: base64Data,
        directory: Directory.Documents,
        recursive: true,
      });
      return {
        savedToDevice: true,
        location: `Documents/${relPath}`,
        uri: res.uri,
      };
    } catch {
      // Fallback: write to Cache and open native Android Save/Share sheet
      const cacheRes = await Filesystem.writeFile({
        path: filename,
        data: base64Data,
        directory: Directory.Cache,
        recursive: true,
      });
      await Share.share({
        title: filename,
        files: [cacheRes.uri],
        dialogTitle: 'Save File',
      });
      return {
        savedToDevice: true,
        location: filename,
        uri: cacheRes.uri,
        viaShareSheet: true,
      };
    }
  }

  triggerWebBlobDownload(blob, filename);
  return {
    savedToDevice: false,
    location: filename,
  };
}

export async function shareSlipToWhatsApp(options: {
  filename: string;
  blob: Blob;
  base64Data: string;
  mimeType: string;
  title?: string;
  text?: string;
  imageOnly?: boolean;
}): Promise<WhatsAppShareResult> {
  const {
    filename,
    blob,
    base64Data,
    mimeType,
    title,
    text = '',
    imageOnly = false,
  } = options;

  if (Capacitor.isNativePlatform()) {
    const cacheRes = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });

    try {
      await Share.share(
        imageOnly
          ? {
              files: [cacheRes.uri],
              dialogTitle: 'Share Salary Slip to WhatsApp',
            }
          : {
              title,
              text,
              files: [cacheRes.uri],
              dialogTitle: 'Share Salary Slip to WhatsApp',
            }
      );
      return { shared: true, method: 'native-share' };
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('cancel') || msg.includes('abort')) {
        return { shared: false, method: 'cancelled' };
      }
      if (imageOnly || !text) {
        await saveFileToDevice({ filename, blob, base64Data });
        return { shared: true, method: 'downloaded' };
      }
      openWhatsAppLink(text);
      return { shared: true, method: 'whatsapp-link' };
    }
  }

  const file = new File([blob], filename, { type: mimeType });
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };

  const webShareData: ShareData = imageOnly
    ? { files: [file] }
    : { title, text, files: [file] };

  if (
    typeof nav.share === 'function' &&
    (!nav.canShare || nav.canShare({ files: [file] }))
  ) {
    try {
      await nav.share(webShareData);
      return { shared: true, method: 'web-share' };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'AbortError') {
        return { shared: false, method: 'cancelled' };
      }
      // Fall through when Web Share is blocked (e.g. iframe)
    }
  }

  triggerWebBlobDownload(blob, filename);
  if (imageOnly || !text) {
    return { shared: true, method: 'downloaded' };
  }
  openWhatsAppLink(text);
  return { shared: true, method: 'whatsapp-link' };
}
