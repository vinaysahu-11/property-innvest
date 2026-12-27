import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Navigates back within the SPA history stack when an in-app previous entry
 * exists, or falls back to an explicit route when opened directly.
 */
export default function useSafeBack(fallbackPath = '/') {
  const navigate = useNavigate();

  return useCallback(() => {
    const historyIdx = window.history?.state?.idx;
    if (typeof historyIdx === 'number' && historyIdx > 0) {
      navigate(-1);
    } else {
      navigate(fallbackPath, { replace: true });
    }
  }, [navigate, fallbackPath]);
}
