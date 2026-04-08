const MARKER = '__tn_message';

function asString(value) {
  if (value === null || value === undefined) return '';
  return String(value);
}

export function encodeMessagePayload(payload = {}) {
  return JSON.stringify({
    [MARKER]: true,
    ...payload,
  });
}

export function parseMessageContent(raw) {
  const content = asString(raw);
  if (!content.trim()) return { type: 'text', text: '' };

  try {
    const parsed = JSON.parse(content);
    if (parsed && parsed[MARKER] === true && typeof parsed.type === 'string') {
      return parsed;
    }
  } catch {
    // Keep plain text format if JSON parsing fails.
  }

  return { type: 'text', text: content };
}

export function getMessagePreview(raw) {
  const parsed = parseMessageContent(raw);
  if (parsed.type === 'text') return asString(parsed.text).trim() || 'No messages yet';
  if (parsed.type === 'deleted') return parsed.text || 'Message deleted';
  if (parsed.type === 'image') return `Photo: ${asString(parsed.fileName).trim() || 'Image'}`;
  if (parsed.type === 'file') return `File: ${asString(parsed.fileName).trim() || 'Attachment'}`;
  if (parsed.type === 'location') return `Location: ${asString(parsed.label).trim() || 'Shared location'}`;
  return asString(parsed.text).trim() || 'Message';
}

export function isImageLikeMime(mimeType = '') {
  return asString(mimeType).toLowerCase().startsWith('image/');
}

export function formatFileSize(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
