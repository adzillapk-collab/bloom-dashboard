/** Pulls the file id out of the common Google Drive link shapes. */
export function parseDriveFileId(url: string): string {
  const u = url.trim();
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]{10,})/,
    /[?&]id=([a-zA-Z0-9_-]{10,})/,
    /\/d\/([a-zA-Z0-9_-]{10,})/,
  ];
  for (const p of patterns) {
    const m = u.match(p);
    if (m) return m[1];
  }
  return "";
}

/** Folder id from a ".../drive/folders/<id>" link (also "?id=" share links). */
export function parseDriveFolderId(url: string): string {
  const m = url.trim().match(/\/folders\/([a-zA-Z0-9_-]{10,})/) ?? url.trim().match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  return m ? m[1] : "";
}

export function driveFolderUrl(folderId: string) {
  return `https://drive.google.com/drive/folders/${folderId}`;
}

export function isDriveFolderUrl(url: string) {
  return /\/folders\//.test(url);
}

export function drivePreviewUrl(fileId: string) {
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

export function driveViewUrl(fileId: string) {
  return `https://drive.google.com/file/d/${fileId}/view`;
}

export function driveThumbnailUrl(fileId: string, size = 480) {
  return `https://drive.google.com/thumbnail?id=${fileId}&sz=w${size}`;
}
