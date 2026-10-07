import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { isBuyerUser } from '../../utils/authSession';
import Button from '../ui/Button';
import Modal from '../ui/Modal';

/**
 * Protects actions that move an authenticated buyer into the seller account
 * context. Seller authorization remains backend-owned; this only handles the
 * buyer session transition at the navigation boundary.
 */
export function useBuyerSellerTransition(destination) {
  const navigate = useNavigate();
  const { isAuthenticated, user, logout, storeHubContext } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');
  const cancelRef = useRef(null);

  const isAuthenticatedBuyer = isAuthenticated && isBuyerUser(user, storeHubContext);

  const requestTransition = useCallback((event) => {
    event?.preventDefault();
    setError('');
    if (isAuthenticatedBuyer) {
      setIsOpen(true);
      return;
    }
    navigate(destination);
  }, [destination, isAuthenticatedBuyer, navigate]);

  const closeDialog = useCallback(() => {
    if (!loggingOut) {
      setError('');
      setIsOpen(false);
    }
  }, [loggingOut]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const previouslyFocused = document.activeElement;
    cancelRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') closeDialog();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [closeDialog, isOpen]);

  const confirmLogout = useCallback(async () => {
    try {
      setLoggingOut(true);
      setError('');
      await logout();
      setIsOpen(false);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err?.message ?? 'We could not log you out. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  }, [destination, logout, navigate]);

  const dialog = (
    <Modal
      isOpen={isOpen}
      onClose={closeDialog}
      title="Seller Portal Access Restricted"
      size="sm"
      className="seller-transition-dialog"
    >
      <div className="seller-transition-dialog__icon" aria-hidden="true">
        <i className="ti ti-building-store" />
      </div>
      <p className="seller-transition-dialog__lead">Seller Portal Access Restricted</p>
      <p className="seller-transition-dialog__body">
        You must logout your account first before going to the seller login portal page.
      </p>
      {error ? <p className="seller-transition-dialog__error" role="alert">{error}</p> : null}
      <div className="seller-transition-dialog__actions">
        <button
          ref={cancelRef}
          type="button"
          onClick={closeDialog}
          disabled={loggingOut}
          className="seller-transition-dialog__cancel"
        >
          Cancel
        </button>
        <Button type="button" onClick={confirmLogout} loading={loggingOut}>
          Logout
        </Button>
      </div>
    </Modal>
  );

  return { isAuthenticatedBuyer, isOpen, requestTransition, dialog };
}

export default function BuyerSellerTransitionGuard({ destination, children }) {
  const transition = useBuyerSellerTransition(destination);

  return (
    <>
      {children(transition.requestTransition)}
      {transition.dialog}
    </>
  );
}
