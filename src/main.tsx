import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initOfflinePwa} from './pwa/pwaRegistration';
import {initPwaInstall} from './pwa/installState';

initPwaInstall();
createRoot(document.getElementById('root')!).render(<App />);

initOfflinePwa();
