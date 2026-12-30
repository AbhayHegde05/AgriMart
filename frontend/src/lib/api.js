// Shared by the HTTP endpoints and KisanVani WebSocket.
export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '')
