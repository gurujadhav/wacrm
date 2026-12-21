export const PRIVATE_MEDIA_BUCKETS = ["avatars", "flow-media", "chat-media"] as const;

export type MediaBucket = (typeof PRIVATE_MEDIA_BUCKETS)[number];

export const MEDIA_ROUTE_PREFIX = "/api/media/";

export type MediaOwner =
  | { kind: "account"; id: string }
  | { kind: "user"; id: string };

export interface MediaObjectRef {
  bucket: MediaBucket;
  path: string;
  owner: MediaOwner;
}

const UUID_PATTERN = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const UUID = new RegExp(`^${UUID_PATTERN}$`);
const ACCOUNT_FOLDER = new RegExp(`^account-(${UUID_PATTERN})$`);
const LEGACY_PUBLIC_URL = new RegExp(
  `^https?://[^/?#]+/storage/v1/object/public/([a-z-]+)/((?:account-)?${UUID_PATTERN}/[^?#]+)(?:[?#].*)?$`,
);
const UNSAFE_SEGMENT_CHARS = /[\\/\u0000-\u001f\u007f]/;

export function isMediaBucket(value: string): value is MediaBucket {
  return (PRIVATE_MEDIA_BUCKETS as readonly string[]).includes(value);
}

function ownerOf(bucket: MediaBucket, folder: string): MediaOwner | null {
  const account = ACCOUNT_FOLDER.exec(folder);
  if (account && bucket !== "avatars") {
    return { kind: "account", id: account[1].toLowerCase() };
  }
  if (UUID.test(folder) && bucket !== "chat-media") {
    return { kind: "user", id: folder.toLowerCase() };
  }
  return null;
}

export function parseMediaObject(
  bucket: string,
  segments: readonly string[],
): MediaObjectRef | null {
  if (!isMediaBucket(bucket) || segments.length < 2) return null;
  const decoded: string[] = [];
  for (const raw of segments) {
    let segment: string;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      return null;
    }
    if (
      segment === "" ||
      segment === "." ||
      segment === ".." ||
      UNSAFE_SEGMENT_CHARS.test(segment)
    ) {
      return null;
    }
    decoded.push(segment);
  }
  const owner = ownerOf(bucket, decoded[0]);
  if (!owner) return null;
  return { bucket, path: decoded.join("/"), owner };
}

function splitPath(path: string): string[] {
  return path.split("/");
}

export function mediaProxyUrl(bucket: MediaBucket, path: string): string {
  return `${MEDIA_ROUTE_PREFIX}${bucket}/${splitPath(path).map(encodeURIComponent).join("/")}`;
}

export function parseMediaUrl(url: string | null | undefined): MediaObjectRef | null {
  if (!url) return null;
  const value = url.trim();
  if (value.startsWith(MEDIA_ROUTE_PREFIX)) {
    const [bucket, ...segments] = splitPath(
      value.slice(MEDIA_ROUTE_PREFIX.length).split(/[?#]/)[0],
    );
    return parseMediaObject(bucket, segments);
  }
  const legacy = LEGACY_PUBLIC_URL.exec(value);
  if (!legacy) return null;
  return parseMediaObject(legacy[1], splitPath(legacy[2]));
}

export function isSendableMediaUrl(value: string): boolean {
  if (parseMediaUrl(value)) return true;
  try {
    const { protocol } = new URL(value);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Restrict rendered media `<a href>` / navigation targets to safe schemes
 * (`http:`, `https:`, `blob:`) or same-origin `/api/` paths, blocking
 * `javascript:`, `data:`, and protocol-relative `//` URLs.
 */
export function safeMediaHref(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (trimmed.startsWith("/api/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const { protocol } = new URL(trimmed);
    if (protocol === "https:" || protocol === "http:" || protocol === "blob:") {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}
