import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { initPwaInstallListener, registerPwaServiceWorker } from './utils/pwaInstall'

initPwaInstallListener()
registerPwaServiceWorker()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
