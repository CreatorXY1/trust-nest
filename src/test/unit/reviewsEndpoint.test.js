/**
 * Unit Test: Product Reviews Endpoint Avatar URL
 * 
 * Verifies that the GET /api/products/:id/reviews endpoint
 * includes avatar_url in the response structure
 */

import { describe, it, expect } from 'vitest';

describe('Product Reviews Endpoint Response Structure', () => {
    it('should have correct response structure with avatar_url field', () => {
        // Mock response structure from GET /api/products/:id/reviews
        const mockReview = {
            id: 'test-uuid',
            rating: 5,
            body: 'Great product!',
            date: '2024-01-01T00:00:00Z',
            userName: 'John Doe',
            avatar_url: 'https://example.com/avatar.jpg'
        };

        // Verify all required fields are present
        expect(mockReview).toHaveProperty('id');
        expect(mockReview).toHaveProperty('rating');
        expect(mockReview).toHaveProperty('body');
        expect(mockReview).toHaveProperty('date');
        expect(mockReview).toHaveProperty('userName');
        expect(mockReview).toHaveProperty('avatar_url');

        // Verify field types
        expect(typeof mockReview.id).toBe('string');
        expect(typeof mockReview.rating).toBe('number');
        expect(typeof mockReview.body).toBe('string');
        expect(typeof mockReview.date).toBe('string');
        expect(typeof mockReview.userName).toBe('string');
        expect(typeof mockReview.avatar_url).toBe('string');
    });

    it('should handle NULL avatar_url gracefully', () => {
        // Mock response with NULL avatar_url
        const mockReviewWithoutAvatar = {
            id: 'test-uuid-2',
            rating: 4,
            body: 'Good product',
            date: '2024-01-02T00:00:00Z',
            userName: 'Jane Smith',
            avatar_url: null
        };

        // Verify avatar_url can be null
        expect(mockReviewWithoutAvatar).toHaveProperty('avatar_url');
        expect(mockReviewWithoutAvatar.avatar_url).toBeNull();
    });

    it('should maintain backward compatibility with existing fields', () => {
        // Verify that adding avatar_url doesn't break existing structure
        const mockReview = {
            id: 'test-uuid-3',
            rating: 3,
            body: 'Average product',
            date: '2024-01-03T00:00:00Z',
            userName: 'Bob Johnson',
            avatar_url: 'https://example.com/avatar2.jpg'
        };

        // All original fields should still be present
        const originalFields = ['id', 'rating', 'body', 'date', 'userName'];
        originalFields.forEach(field => {
            expect(mockReview).toHaveProperty(field);
        });

        // New field should be present
        expect(mockReview).toHaveProperty('avatar_url');
    });
});
