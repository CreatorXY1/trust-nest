import Modal from '../ui/Modal';

/**
 * SaveDeviceModal — shown after Google Sign-In OTP verification.
 *
 * Prompts the user to register the current device as trusted so that
 * future Google sign-ins on this device skip the OTP step.
 *
 * @param {object}   props
 * @param {boolean}  props.isOpen  - Whether the modal is visible
 * @param {Function} props.onYes   - Called when the user confirms device save
 * @param {Function} props.onNo    - Called when the user skips (also fires on
 *                                   backdrop click and Escape key, req. 2.6)
 * @param {string}   props.portal  - 'buyer' | 'seller'
 */
export default function SaveDeviceModal({ isOpen, onYes, onNo, portal }) {
  const portalLabel = portal === 'seller' ? 'seller' : 'buyer';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onNo}
      title="Do you want to save this account to this device?"
      size="sm"
    >
      <p className="text-slate-600 mb-6">
        Do you want to save this <span className="font-medium">{portalLabel}</span> account to this
        device so future Google sign-ins skip the verification code step?
      </p>

      {/* Button order matches visual order for correct focus flow (req. 2.6 / a11y) */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onNo}
          className="px-4 py-2 rounded-lg text-sm text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors"
        >
          No
        </button>
        <button
          type="button"
          onClick={onYes}
          className="px-5 py-2 rounded-lg text-sm font-medium bg-gold-400 hover:bg-gold-500 text-white transition-colors"
        >
          Yes
        </button>
      </div>
    </Modal>
  );
}
