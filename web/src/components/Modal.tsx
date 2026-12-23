import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

interface Props {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
  /** Optional handle so the component rendering the modal can close it. */
  ref?: React.Ref<ModalHandle>;
}

export interface ModalHandle {
  close: () => void;
}

// Lets buttons rendered inside the modal trigger the animated close instead of
// unmounting the modal instantly (which would skip the exit animation).
export const ModalCloseContext = createContext<() => void>(() => {});

// Must stay in sync with the modal exit animation duration in styles.css.
const EXIT_MS = 180;

export default function Modal({ title, onClose, children, wide, ref }: Props) {
  const [closing, setClosing] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Play the exit animation, then ask the parent to actually unmount us.
  const requestClose = useCallback(() => {
    setClosing((prev) => (prev ? prev : true));
  }, []);

  // The provider only reaches children; the owning component needs this handle.
  useImperativeHandle(ref, () => ({ close: requestClose }), [requestClose]);

  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => onCloseRef.current(), EXIT_MS);
    return () => clearTimeout(timer);
  }, [closing]);

  return (
    <div
      className={'modal-backdrop' + (closing ? ' closing' : '')}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={'modal' + (wide ? ' wide' : '') + (closing ? ' closing' : '')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={requestClose}>
            ×
          </button>
        </div>
        <div className="modal-body">
          <ModalCloseContext.Provider value={requestClose}>
            {children}
          </ModalCloseContext.Provider>
        </div>
      </div>
    </div>
  );
}

// Convenience hook for modal contents that need to close the dialog.
export function useModalClose() {
  return useContext(ModalCloseContext);
}
