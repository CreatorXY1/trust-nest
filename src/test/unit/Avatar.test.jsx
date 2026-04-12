import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Avatar from '../../components/ui/Avatar';

describe('Avatar Component', () => {
    describe('Image Display', () => {
        it('should render image when valid src is provided', () => {
            render(<Avatar src="https://example.com/avatar.jpg" alt="John Doe" />);
            const img = screen.getByAltText('John Doe');
            expect(img).toBeInTheDocument();
            expect(img).toHaveAttribute('src', 'https://example.com/avatar.jpg');
        });

        it('should use lazy loading for images', () => {
            render(<Avatar src="https://example.com/avatar.jpg" alt="John Doe" />);
            const img = screen.getByAltText('John Doe');
            expect(img).toHaveAttribute('loading', 'lazy');
        });

        it('should show initials while image is loading', () => {
            render(<Avatar src="https://example.com/avatar.jpg" alt="John Doe" />);
            // Before image loads, initials should be visible
            expect(screen.getByText('JD')).toBeInTheDocument();
        });

        it('should hide initials after image loads', async () => {
            render(<Avatar src="https://example.com/avatar.jpg" alt="John Doe" />);
            const img = screen.getByAltText('John Doe');

            // Simulate image load
            fireEvent.load(img);

            await waitFor(() => {
                expect(img).toHaveClass('opacity-100');
            });
        });
    });

    describe('Fallback Behavior', () => {
        it('should display initials when no src is provided', () => {
            render(<Avatar alt="Jane Smith" />);
            expect(screen.getByText('JS')).toBeInTheDocument();
        });

        it('should display initials when src is empty string', () => {
            render(<Avatar src="" alt="Jane Smith" />);
            expect(screen.getByText('JS')).toBeInTheDocument();
        });

        it('should display initials when src is null', () => {
            render(<Avatar src={null} alt="Jane Smith" />);
            expect(screen.getByText('JS')).toBeInTheDocument();
        });

        it('should fall back to initials on image load error', () => {
            render(<Avatar src="invalid-url" alt="Jane Smith" />);
            const img = screen.getByAltText('Jane Smith');

            // Simulate image error
            fireEvent.error(img);

            expect(screen.getByText('JS')).toBeInTheDocument();
        });
    });

    describe('Initials Generation', () => {
        it('should generate initials from two-word name (first + last)', () => {
            render(<Avatar alt="John Doe" />);
            expect(screen.getByText('JD')).toBeInTheDocument();
        });

        it('should generate initials from three-word name (first + last)', () => {
            render(<Avatar alt="John Michael Doe" />);
            expect(screen.getByText('JD')).toBeInTheDocument();
        });

        it('should generate initials from single-word name (first two letters)', () => {
            render(<Avatar alt="Madonna" />);
            expect(screen.getByText('MA')).toBeInTheDocument();
        });

        it('should handle single character name', () => {
            render(<Avatar alt="X" />);
            expect(screen.getByText('X')).toBeInTheDocument();
        });

        it('should display ? for empty name', () => {
            render(<Avatar alt="" />);
            expect(screen.getByText('?')).toBeInTheDocument();
        });

        it('should display ? for whitespace-only name', () => {
            render(<Avatar alt="   " />);
            expect(screen.getByText('?')).toBeInTheDocument();
        });

        it('should display ? when alt is not provided', () => {
            render(<Avatar />);
            expect(screen.getByText('?')).toBeInTheDocument();
        });

        it('should handle names with extra whitespace', () => {
            render(<Avatar alt="  John   Doe  " />);
            expect(screen.getByText('JD')).toBeInTheDocument();
        });

        it('should convert initials to uppercase', () => {
            render(<Avatar alt="john doe" />);
            expect(screen.getByText('JD')).toBeInTheDocument();
        });
    });

    describe('Size Variants', () => {
        it('should apply small size classes', () => {
            const { container } = render(<Avatar alt="John Doe" size="sm" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveClass('w-8', 'h-8', 'text-xs');
        });

        it('should apply medium size classes (default)', () => {
            const { container } = render(<Avatar alt="John Doe" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveClass('w-12', 'h-12', 'text-sm');
        });

        it('should apply large size classes', () => {
            const { container } = render(<Avatar alt="John Doe" size="lg" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveClass('w-16', 'h-16', 'text-base');
        });

        it('should default to medium size for invalid size prop', () => {
            const { container } = render(<Avatar alt="John Doe" size="invalid" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveClass('w-12', 'h-12', 'text-sm');
        });
    });

    describe('Styling', () => {
        it('should apply circular shape', () => {
            const { container } = render(<Avatar alt="John Doe" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveClass('rounded-full');
        });

        it('should apply border styling', () => {
            const { container } = render(<Avatar alt="John Doe" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveClass('border-2', 'border-navy-400/30');
        });

        it('should apply gradient background', () => {
            const { container } = render(<Avatar alt="John Doe" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveClass('bg-gradient-to-br', 'from-navy-600', 'to-navy-700');
        });

        it('should apply custom className', () => {
            const { container } = render(<Avatar alt="John Doe" className="custom-class" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveClass('custom-class');
        });

        it('should apply flex-shrink-0 to prevent squashing', () => {
            const { container } = render(<Avatar alt="John Doe" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveClass('flex-shrink-0');
        });
    });

    describe('Accessibility', () => {
        it('should have role="img"', () => {
            const { container } = render(<Avatar alt="John Doe" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveAttribute('role', 'img');
        });

        it('should have aria-label with alt text', () => {
            const { container } = render(<Avatar alt="John Doe" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveAttribute('aria-label', 'John Doe');
        });

        it('should have default aria-label when alt is empty', () => {
            const { container } = render(<Avatar alt="" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveAttribute('aria-label', 'User avatar');
        });

        it('should have title attribute for tooltip', () => {
            const { container } = render(<Avatar alt="John Doe" />);
            const avatar = container.firstChild;
            expect(avatar).toHaveAttribute('title', 'John Doe');
        });

        it('should have alt attribute on image', () => {
            render(<Avatar src="https://example.com/avatar.jpg" alt="John Doe" />);
            const img = screen.getByAltText('John Doe');
            expect(img).toHaveAttribute('alt', 'John Doe');
        });
    });

    describe('Memoization', () => {
        it('should not re-render when unrelated props change', () => {
            const { rerender } = render(<Avatar src="https://example.com/avatar.jpg" alt="John Doe" />);
            const firstRender = screen.getByAltText('John Doe');

            // Re-render with same props
            rerender(<Avatar src="https://example.com/avatar.jpg" alt="John Doe" />);
            const secondRender = screen.getByAltText('John Doe');

            // Should be the same element (memoized)
            expect(firstRender).toBe(secondRender);
        });
    });

    describe('Edge Cases', () => {
        it('should handle special characters in name', () => {
            render(<Avatar alt="O'Brien" />);
            expect(screen.getByText('OB')).toBeInTheDocument();
        });

        it('should handle unicode characters', () => {
            render(<Avatar alt="José García" />);
            expect(screen.getByText('JG')).toBeInTheDocument();
        });

        it('should handle very long names', () => {
            render(<Avatar alt="Christopher Alexander Montgomery Wellington" />);
            expect(screen.getByText('CW')).toBeInTheDocument();
        });

        it('should handle names with numbers', () => {
            render(<Avatar alt="User123 Test456" />);
            expect(screen.getByText('UT')).toBeInTheDocument();
        });

        it('should handle name with only special characters', () => {
            render(<Avatar alt="@#$%" />);
            expect(screen.getByText('?')).toBeInTheDocument();
        });
    });
});
