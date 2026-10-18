'use strict';

class StoreHubSettingsError extends Error {
    constructor(message, status = 500) { super(message); this.status = status; }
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
    constructor({ repository }) { this.repository = repository; }

    async get({ businessId, actorId }) {
        const business = await this.repository.getBusinessSettings({ businessId, actorId });
        if (!business) throw new StoreHubSettingsError('Business settings were not found.', 404);
        return business;
    }

    async update({ businessId, actorId, body, requestId }) {
        const settings = validateSettings(body);
        return this.repository.updateBusinessSettings({ businessId, actorId, settings, requestId });
    }
}

module.exports = { StoreHubSettingsError, StoreHubSettingsService, validateSettings };
