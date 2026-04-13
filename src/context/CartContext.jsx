import { createContext, useContext, useState, useEffect, useCallback } from 'react';

const CartContext = createContext(null);

const STORAGE_KEY = 'tn_cart';

const load = () => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); }
    catch { return []; }
};

const save = (items) => localStorage.setItem(STORAGE_KEY, JSON.stringify(items));

export function CartProvider({ children }) {
    const [items, setItems] = useState(load);

    // Persist on change
    useEffect(() => { save(items); }, [items]);

    const addItem = useCallback((product, quantity = 1, variant = null) => {
        setItems((prev) => {
            const key = variant ? `${product.id}_${variant.id}` : `${product.id}`;
            const existing = prev.find((i) => i.key === key);
            if (existing) {
                return prev.map((i) =>
                    i.key === key ? { ...i, quantity: i.quantity + quantity } : i
                );
            }
            return [...prev, {
                key,
                productId: product.id,
                name: product.name,
                price: parseFloat(variant?.sellerPrice ?? variant?.price ?? product.sellerPrice ?? product.price),
                currency: product.sellerCurrency || 'USD',
                image: product.images?.[0] ?? product.image ?? '',
                sellerId: product.sellerId,
                sellerName: product.sellerName,
                variant,
                quantity,
                escrowFeePercent: parseFloat(product.escrowFee ?? 2.5),
            }];
        });
    }, []);

    const removeItem = useCallback((key) => {
        setItems((prev) => prev.filter((i) => i.key !== key));
    }, []);

    const updateQty = useCallback((key, quantity) => {
        if (quantity < 1) return removeItem(key);
        setItems((prev) => prev.map((i) => i.key === key ? { ...i, quantity } : i));
    }, [removeItem]);

    const clearCart = useCallback(() => setItems([]), []);

    const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
    // Calculate escrow fees as percentage of item price
    const escrowFees = items.reduce((s, i) => s + ((i.price * (i.escrowFeePercent / 100)) * i.quantity), 0);
    const totalItems = items.reduce((s, i) => s + i.quantity, 0);

    return (
        <CartContext.Provider value={{
            items, addItem, updateQty, removeItem, clearCart,
            subtotal, escrowFees, totalItems,
            isEmpty: items.length === 0,
        }}>
            {children}
        </CartContext.Provider>
    );
}

export const useCart = () => {
    const ctx = useContext(CartContext);
    if (!ctx) throw new Error('useCart must be used inside CartProvider');
    return ctx;
};
