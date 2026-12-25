import axios from 'axios';

const axiosClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8080/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

axiosClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = 'Bearer ' + token;
  }
  return config;
});

axiosClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const reqUrl = String(error?.config?.url || '');
    const status = error?.response?.status;
    const isPublicAuth = /\/auth\/(login|register|google|forgot-password|reset-password)(\/|$|\?)/.test(reqUrl);
    const isAdminRoute = /\/admin(\/|$|\?)/.test(reqUrl);

    if (!isPublicAuth && (status === 401 || (status === 403 && !isAdminRoute && !localStorage.getItem('token')))) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.dispatchEvent(new Event('auth:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export default axiosClient;
