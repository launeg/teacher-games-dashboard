import { createContext, useContext } from 'react';

// Kept separate from AppContext.jsx so that file only exports a component (needed for fast refresh).
export const AppContext = createContext();

export function useApp() {
    return useContext(AppContext);
}
