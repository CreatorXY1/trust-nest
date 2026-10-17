'use strict';

const CATALOG_MEDIA_PREFIX = '/products/catalog/';

function configuredCdnDomain(value = process.env.PRODUCT_IMAGE_CDN_DOMAIN) {
    const domain = String(value ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/$/, '');
    if (!domain) return null;
    if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]+$/i.test(domain)) return null;
    return domain.toLowerCase();
}

function toProductMediaUrl(value, { cdnDomain = configuredCdnDomain(), bucketName = process.env.AWS_S3_BUCKET } = {}) {
    if (!cdnDomain || !bucketName || typeof value !== 'string' || !value.trim()) return value;

    let source;
    try {
        source = new URL(value);
    } catch {
        return value;
    }

    const bucket = String(bucketName).trim().toLowerCase();
    const sourceHost = source.hostname.toLowerCase();
    const s3Suffix = '.amazonaws.com';
    const regionalHostParts = [`${bucket}.s3.`, `${bucket}.s3-`];
    const regionalPart = regionalHostParts
        .map((prefix) => sourceHost.startsWith(prefix) && sourceHost.endsWith(s3Suffix)
            ? sourceHost.slice(prefix.length, -s3Suffix.length)
            : null)
        .find((part) => part !== null);
    const isRegionalBucketS3Host = typeof regionalPart === 'string'
        && /^(?:dualstack[.-])?[a-z0-9-]+$/.test(regionalPart);
    const isBucketS3Host = sourceHost === `${bucket}.s3.amazonaws.com` || isRegionalBucketS3Host;
    if (!isBucketS3Host || !source.pathname.startsWith(CATALOG_MEDIA_PREFIX)) return value;

    return `https://${cdnDomain}${source.pathname}${source.search}`;
}

function mapProductMediaUrls(value, options) {
    if (!Array.isArray(value)) return value;
    return value.map((url) => toProductMediaUrl(url, options));
}

module.exports = { configuredCdnDomain, mapProductMediaUrls, toProductMediaUrl };
