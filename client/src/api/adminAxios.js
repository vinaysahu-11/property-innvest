import axios from 'axios';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  'https://oqgrlcbetyyljlrdnjgo.supabase.co/functions/v1/api';

const adminApi = axios.create({
  baseURL: `${API_BASE_URL}/admin`,
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('pv_admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

adminApi.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 || error.response?.status === 403) {
      if (window.location.pathname !== '/login') {
        localStorage.removeItem('pv_admin_token');
        window.dispatchEvent(new CustomEvent('pv:admin_unauthorized'));
      }
    }
    return Promise.reject(error);
  }
);

export default adminApi;
