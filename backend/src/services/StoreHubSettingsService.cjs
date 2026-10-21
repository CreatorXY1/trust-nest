'use strict';

class StoreHubSettingsError extends Error {
    constructor(message, status = 500) { super(message); this.status = status; }
}

const { toProductMediaUrl } = require('../utils/productMediaUrls.cjs');

function withPublicProfileImageUrl(business) {
    if (!business || typeof business !== 'object') return business;
    return {
        ...business,
        profile_image_url: toProductMediaUrl(business.profile_image_url),
    };
}

function clean(value, maxLength, required = false) {
    const result = String(value ?? '').trim();
    if (required && !result) throw new StoreHubSettingsError('Complete all required business profile fields.', 400);
    if (result.length > maxLength) throw new StoreHubSettingsError(`A business profile field exceeds ${maxLength} characters.`, 400);
    return result || null;
}

function validateSettings(body = {}) {
    const email = clean(body.email, 254);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new StoreHubSettingsError('Enter a valid business email address.', 400);
    }
    const website = clean(body.website, 240);
    if (website && !/^(https?:\/\/|www\.)/i.test(website)) {
        throw new StoreHubSettingsError('Enter a website or social link beginning with https:// or www.', 400);
    }
    return {
        displayName: clean(body.displayName, 180, true),
        address: clean(body.address, 240, true),
        barangay: clean(body.barangay, 120, true),
        contactNumber: clean(body.contactNumber, 40, true),
        email,
        website,
    };
}

class StoreHubSettingsService {
    constructor({ repository, uploadFile, uuid }) {
        this.repository = repository;
        this.uploadFile = uploadFile;
        this.uuid = uuid ?? (() => `${Date.now()}`);
    }

    async get({ businessId, actorId }) {
        const business = await this.repository.getBusinessSettings({ businessId, actorId });
        if (!business) throw new StoreHubSettingsError('Business settings were not found.', 404);
        return withPublicProfileImageUrl(business);
    }

    async update({ businessId, actorId, body, requestId }) {
        const settings = validateSettings(body);
        const business = await this.repository.updateBusinessSettings({ businessId, actorId, settings, requestId });
        return withPublicProfileImageUrl(business);
    }

    async uploadProfileImage({ businessId, actorId, file, requestId }) {
        if (!file?.buffer || !file.mimetype?.startsWith('image/')) {
            throw new StoreHubSettingsError('Choose a JPEG, PNG, WebP, or GIF business profile image.', 400);
        }
        if (typeof this.uploadFile !== 'function') {
            throw new StoreHubSettingsError('Business profile image storage is unavailable.', 503);
        }
        // Public profile media is delivered through the existing CloudFront
        // behavior for products/catalog/*; keep business avatars in that
        // allowlisted prefix while preserving business ownership in the key.
        const key = `products/catalog/business-profiles/${businessId}/${Date.now()}-${this.uuid()}`;
        let profileImageUrl;
        try {
            profileImageUrl = await this.uploadFile(file.buffer, file.mimetype, key);
        } catch (error) {
            throw new StoreHubSettingsError('Business profile image could not be stored.', 503);
        }
        if (typeof profileImageUrl !== 'string' || !profileImageUrl.trim()
            || (!profileImageUrl.startsWith('/public_uploads/') && !/^https?:\/\//i.test(profileImageUrl))) {
            throw new StoreHubSettingsError('Business profile image storage returned an invalid URL.', 503);
        }
        const business = await this.repository.updateBusinessProfileImage({
            businessId, actorId, profileImageUrl: profileImageUrl.trim(), requestId,
        });
        return withPublicProfileImageUrl(business);
    }

    async removeProfileImage({ businessId, actorId, requestId }) {
        const business = await this.repository.updateBusinessProfileImage({
            businessId, actorId, profileImageUrl: null, requestId,
        });
        return withPublicProfileImageUrl(business);
    }
}

module.exports = { StoreHubSettingsError, StoreHubSettingsService, validateSettings };
