import { Platform } from 'react-native';
import { createApi } from '@shared/api';
import { createRequest } from '@shared/http';

// Set in mobile/.env (see .env.example). Expo inlines it when the app is bundled.
const configured = process.env.EXPO_PUBLIC_API_BASE_URL;

export const API_BASE =
  configured || (Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000');

export const api = createApi(
  createRequest({
    baseUrl: API_BASE,
    defaultTimeoutMs: 15000,
    timeoutMessage: `Request timed out. Check backend at ${API_BASE} and that the device is on the same network.`,
    networkErrorMessage: `Cannot reach backend at ${API_BASE}. Ensure backend runs on 0.0.0.0:8000 and EXPO_PUBLIC_API_BASE_URL is your PC LAN IP.`,
  }),
);
