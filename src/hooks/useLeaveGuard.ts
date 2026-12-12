import { useCallback, useEffect, useRef, useState } from 'react';

/** F5, Ctrl+R / Cmd+R (with or without Shift), Ctrl+F5. */
export function isReloadKey(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'>): boolean {
  return e.key === 'F5' || ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R'));
}

/**
 * Everything lives in this tab, so a reload loses the work. While `active`:
 * - the first reload shortcut is blocked and `warning` turns on (the page shows
 *   why); pressing it again while the warning is up reloads;
 * - the browser's reload button, closing the tab or leaving the site get the
 *   browser's own "Leave site?" prompt (browsers don't allow custom text there).
 */
export function useLeaveGuard(active: boolean) {
  const [warning, setWarning] = useState(false);
  const warningRef = useRef(false);
  const releasedRef = useRef(false);
  warningRef.current = warning;

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && warningRef.current) return setWarning(false);
      if (!isReloadKey(e) || releasedRef.current) return;
      if (warningRef.current) {
        // second press: they mean it
        releasedRef.current = true;
        return;
      }
      e.preventDefault();
      setWarning(true);
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (releasedRef.current) return;
      e.preventDefault();
      e.returnValue = ''; // older browsers need this to show the prompt
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [active]);

  const dismiss = useCallback(() => setWarning(false), []);
  const reloadAnyway = useCallback(() => {
    releasedRef.current = true;
    location.reload();
  }, []);

  return { warning, dismiss, reloadAnyway };
}
