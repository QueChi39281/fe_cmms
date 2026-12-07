import defaultLogo from '../assets/logo.png'

export const appName = import.meta.env.VITE_APP_NAME?.trim() || 'CMMS Bảo Trì'
export const appLogo = import.meta.env.VITE_APP_LOGO?.trim() || defaultLogo
export const appFavicon = import.meta.env.VITE_APP_FAVICON?.trim()
