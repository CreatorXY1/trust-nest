import { createContext, useContext, useEffect, useState } from 'react';
import { getSocket } from '../services/socket';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
    const { isAuthenticated } = useAuth();
    const [connected, setConnected] = useState(false);
    const [socket, setSocket] = useState(null);

    useEffect(() => {
        if (!isAuthenticated) { setConnected(false); setSocket(null); return; }
        // Socket initialized in AuthContext; just observe it
        const s = getSocket();
        if (!s) return;
        setSocket(s);
        setConnected(s.connected);

        const onConnect = () => setConnected(true);
        const onDisconnect = () => setConnected(false);
        s.on('connect', onConnect);
        s.on('disconnect', onDisconnect);
        return () => { s.off('connect', onConnect); s.off('disconnect', onDisconnect); };
    }, [isAuthenticated]);

    return (
        <SocketContext.Provider value={{ socket, connected }}>
            {children}
        </SocketContext.Provider>
    );
}

export const useSocket = () => useContext(SocketContext);