import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initOfflinePwa} from './pwa/pwaRegistration';

createRoot(document.getElementById('root')!).render(<App />);

initOfflinePwa();
