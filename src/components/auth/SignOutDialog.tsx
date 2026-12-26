import { useAuth } from '../../auth/AuthProvider';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface SignOutDialogProps {
  open: boolean;
  onClose: () => void;
  beforeSignOut?: (proceed: () => void) => void;
}

export function SignOutDialog({ open, onClose, beforeSignOut }: SignOutDialogProps) {
  const { signOut } = useAuth();
  function confirm() {
    onClose();
    const proceed = () => { void signOut(); };
    if (beforeSignOut) beforeSignOut(proceed);
    else proceed();
  }

  return (
    <ConfirmDialog open={open} title="Sign out of StudyVerse?" confirmLabel="Sign out" centered
      description="Save any unfinished work first. Your saved library stays on this device. You’ll need an internet connection to sign back in."
      onCancel={onClose} onConfirm={confirm} />
  );
}
