import api from '../api/axios';
import { queryClient } from '../lib/queryClient';

export const routeImports = {
  '/': () => import('../pages/HomePage'),
  '/products': () => import('../pages/ProductsPage'),
  '/scratch-card': () => import('../pages/ScratchCardPage'),
  '/team': () => import('../pages/TeamPage'),
  '/account': () => import('../pages/AccountPage'),
  '/account/bank': () => import('../pages/BankAccountsPage'),
  '/account/security': () => import('../pages/SecurityPage'),
  '/support': () => import('../pages/SupportChatPage'),
  '/wallet': () => import('../pages/WalletPage'),
  '/recharge': () => import('../pages/RechargePage'),
  '/withdraw': () => import('../pages/WithdrawPage'),
  '/investments': () => import('../pages/InvestmentsPage'),
  '/login': () => import('../pages/LoginPage'),
  '/register': () => import('../pages/RegisterPage'),
  '/forgot-password': () => import('../pages/ForgotPasswordPage'),
};

const prefetchedChunks = new Set();

/**
 * Retries transient dynamic route chunk failures once (e.g. Vite HMR update
 * or post-deploy stale chunk hash) before bubbling up to ErrorBoundary.
 */
export function lazyWithRetry(loader) {
  return async () => {
    try {
      const mod = await loader();
      sessionStorage.removeItem('pv_chunk_reload');
      return mod;
    } catch (err) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      try {
        return await loader();
      } catch (retryErr) {
        const isChunkFetch = /dynamically imported module|Loading chunk|Failed to fetch/i.test(
          retryErr?.message || ''
        );
        if (isChunkFetch && !sessionStorage.getItem('pv_chunk_reload')) {
          sessionStorage.setItem('pv_chunk_reload', '1');
          window.location.reload();
          return new Promise(() => {});
        }
        throw retryErr;
      }
    }
  };
}

/**
 * Prefetches both the dynamic route JS chunk and cached API data cleanly
 * on hover/touch/focus or idle time for sub-100ms cached route transitions.
 */
export function prefetchRoute(path) {
  const loader = routeImports[path];
  if (loader && !prefetchedChunks.has(path)) {
    prefetchedChunks.add(path);
    loader().catch(() => {
      prefetchedChunks.delete(path);
    });
  }

  const hasToken = Boolean(localStorage.getItem('pv_token'));
  if (!hasToken) return;

  if (path === '/') {
    queryClient.prefetchQuery({
      queryKey: ['plans', 'All'],
      queryFn: () => api.get('/plans').then((r) => r.data),
    });
    queryClient.prefetchQuery({
      queryKey: ['wallet'],
      queryFn: () => api.get('/wallet').then((r) => r.data),
    });
    queryClient.prefetchQuery({
      queryKey: ['announcements'],
      queryFn: () => api.get('/announcements').then((r) => r.data),
    });
    queryClient.prefetchQuery({
      queryKey: ['user-notifications'],
      queryFn: () => api.get('/users/notifications').then((r) => r.data),
    });
  } else if (path === '/products') {
    queryClient.prefetchQuery({
      queryKey: ['plans', 'All'],
      queryFn: () => api.get('/plans').then((r) => r.data),
    });
    queryClient.prefetchQuery({
      queryKey: ['wallet'],
      queryFn: () => api.get('/wallet').then((r) => r.data),
    });
  } else if (path === '/team') {
    queryClient.prefetchQuery({
      queryKey: ['referrals'],
      queryFn: () => api.get('/referrals').then((r) => r.data.referral),
    });
  } else if (path === '/wallet') {
    queryClient.prefetchQuery({
      queryKey: ['wallet'],
      queryFn: () => api.get('/wallet').then((r) => r.data),
    });
    queryClient.prefetchQuery({
      queryKey: ['wallet-transactions', 'all'],
      queryFn: () => api.get('/wallet/transactions', { params: { type: 'all' } }).then((r) => r.data),
    });
  } else if (path === '/withdraw') {
    queryClient.prefetchQuery({
      queryKey: ['withdrawals-config'],
      queryFn: () => api.get('/withdrawals/config').then((r) => r.data),
    });
    queryClient.prefetchQuery({
      queryKey: ['bank-accounts'],
      queryFn: () => api.get('/users/bank-accounts').then((r) => r.data),
    });
    queryClient.prefetchQuery({
      queryKey: ['withdrawals'],
      queryFn: () => api.get('/withdrawals').then((r) => r.data),
    });
  } else if (path === '/investments') {
    queryClient.prefetchQuery({
      queryKey: ['investments', 'all'],
      queryFn: () => api.get('/investments').then((r) => r.data),
    });
  } else if (path === '/scratch-card') {
    queryClient.prefetchQuery({
      queryKey: ['scratch-cards'],
      queryFn: () => api.get('/scratch-cards').then((r) => r.data),
    });
  } else if (path === '/recharge') {
    queryClient.prefetchQuery({
      queryKey: ['recharge-config'],
      queryFn: () => api.get('/recharge/config').then((r) => r.data),
    });
    queryClient.prefetchQuery({
      queryKey: ['recharge-history'],
      queryFn: () => api.get('/recharge/history').then((r) => r.data),
    });
  }
}

export function scheduleIdlePrefetch() {
  const run = () => {
    prefetchRoute('/products');
    prefetchRoute('/team');
  };
  return setTimeout(() => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(run, { timeout: 2000 });
    } else {
      run();
    }
  }, 2000);
}
