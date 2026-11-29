const net = require('node:net');

const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
const EMAIL_RE =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const HOSTNAME_RE =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
const WEAK_CIPHER_RE = /\b(SSLv2|SSLv3|TLSv1|TLSv1\.1|RC4|DES|3DES|MD5|NULL|EXPORT|aNULL|eNULL)\b/i;
const DANGEROUS_HTML_RE = /<script\b|javascript\s*:|\bon[a-z]+\s*=/i;

const MAX_EMAIL_LENGTH = 254;
const MAX_SUBJECT_LENGTH = 998;
const MAX_HTML_BYTES = 1024 * 1024;

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function hasControlChars(value) {
  return typeof value === 'string' && CONTROL_CHARS_RE.test(value);
}

function isValidEmailAddress(value) {
  if (!isNonEmptyString(value) || hasControlChars(value)) {
    return false;
  }
  const trimmed = value.trim();
  return trimmed.length <= MAX_EMAIL_LENGTH && EMAIL_RE.test(trimmed);
}

function isPrivateOrLoopbackHost(host) {
  const normalized = host.trim().toLowerCase();
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal')
  ) {
    return true;
  }

  const ipVersion = net.isIP(normalized);
  if (ipVersion === 4) {
    const octets = normalized.split('.').map(Number);
    const [a, b] = octets;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }

  if (ipVersion === 6) {
    return (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80:')
    );
  }

  return false;
}

function isValidHost(host) {
  if (!isNonEmptyString(host) || hasControlChars(host)) {
    return false;
  }
  const trimmed = host.trim();
  return net.isIP(trimmed) !== 0 || HOSTNAME_RE.test(trimmed);
}

function isWeakCipherSpec(ciphers) {
  return typeof ciphers === 'string' && WEAK_CIPHER_RE.test(ciphers);
}

function assertSafeHtml(html, maxBytes = MAX_HTML_BYTES) {
  if (!isNonEmptyString(html)) {
    throw new Error('EmailMessage requires a non-empty "html" body');
  }
  if (Buffer.byteLength(html, 'utf8') > maxBytes) {
    throw new Error(`EmailMessage "html" body exceeds maximum size of ${maxBytes} bytes`);
  }
  if (DANGEROUS_HTML_RE.test(html)) {
    throw new Error('EmailMessage "html" contains disallowed active script content');
  }
}

module.exports = {
  MAX_SUBJECT_LENGTH,
  MAX_HTML_BYTES,
  isNonEmptyString,
  hasControlChars,
  isValidEmailAddress,
  isPrivateOrLoopbackHost,
  isValidHost,
  isWeakCipherSpec,
  assertSafeHtml
};
