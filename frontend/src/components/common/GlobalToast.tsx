import { Snackbar, Alert } from '@mui/material';
import { useToastStore, type ToastMessage } from '../../stores/toastStore';

/** 全局 Toast 容器，挂载在 App 顶层 */
export function GlobalToast() {
  const toasts = useToastStore((s: { toasts: ToastMessage[] }) => s.toasts);
  const removeToast = useToastStore((s: { removeToast: (id: string) => void }) => s.removeToast);

  return (
    <>
      {toasts.map((toast) => (
        <Snackbar
          key={toast.id}
          open
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
          sx={{ position: 'fixed', bottom: 24 + toasts.indexOf(toast) * 60 }}
        >
          <Alert
            severity={toast.severity}
            variant="filled"
            onClose={() => removeToast(toast.id)}
            sx={{ width: '100%', maxWidth: 480 }}
          >
            {toast.message}
          </Alert>
        </Snackbar>
      ))}
    </>
  );
}
