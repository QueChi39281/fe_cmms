import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { appFavicon, appName } from './config/branding.js'
import { AuthProvider } from './context/AuthContext.jsx'
import ToastProvider from './components/feedback/ToastProvider.jsx'
import './index.css'
import App from './App.jsx'

document.title = `${appName} | Quản lý thiết bị và sửa chữa`
if (appFavicon) {
  let faviconLink = document.querySelector('link[rel~="icon"]')
  if (!faviconLink) {
    faviconLink = document.createElement('link')
    faviconLink.rel = 'icon'
    document.head.append(faviconLink)
  }
  faviconLink.href = appFavicon
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </ToastProvider>
  </StrictMode>,
)
