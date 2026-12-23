import { useEffect } from 'react';
import Modal, { useModalClose } from './Modal';
import { useI18n } from '../i18n';
import { hasNativeShell, showNativeDialog } from '../nativeBridge';

interface Props {
  /** Dialog title; defaults to a generic "Please confirm". */
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
}

// Unified confirmation dialog that replaces the native confirm() popup so
// every destructive action keeps the app's monochrome design and works the
// same way in light and dark themes. Inside the Android shell it uses the
// native Miuix glass dialog instead.
export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
}: Props) {
  const { t } = useI18n();
  const close = useModalClose();
  const native = hasNativeShell();

  useEffect(() => {
    if (!native) return;
    let active = true;
    void showNativeDialog({
      kind: 'confirm',
      title: title ?? t('common.confirmTitle'),
      message,
      confirmLabel: confirmLabel ?? t('common.confirm'),
      cancelLabel: cancelLabel ?? t('common.cancel'),
    }).then((result) => {
      if (!active) return;
      if (result === 'confirm') onConfirm();
      onClose();
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (native) return null;

  return (
    <Modal title={title ?? t('common.confirmTitle')} onClose={onClose}>
      <p className="confirm-msg">{message}</p>
      <div className="row confirm-actions">
        <button
          className="btn primary"
          onClick={() => {
            onConfirm();
            close();
          }}
        >
          {confirmLabel ?? t('common.confirm')}
        </button>
        {/* Cancel is focused by default so an accidental Enter never
            triggers a destructive action. */}
        <button className="btn" onClick={close} autoFocus>
          {cancelLabel ?? t('common.cancel')}
        </button>
      </div>
    </Modal>
  );
}
