import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import CategoryQuickLinks from '../../components/home/CategoryQuickLinks';
import { PRODUCT_CATEGORY_OPTIONS } from '../../constants/productCategories';

describe('CategoryQuickLinks', () => {
    it('links every homepage category to the matching product filter', () => {
        render(
            <MemoryRouter>
                <CategoryQuickLinks />
            </MemoryRouter>
        );

        for (const category of PRODUCT_CATEGORY_OPTIONS) {
            const link = screen.getByRole('link', { name: category });
            expect(link).toHaveAttribute(
                'href',
                `/products?category=${encodeURIComponent(category)}`
            );
        }
    });
});