import { createContext, useContext } from 'react';

export interface Game {
    id: number;
    title: string;
    description: string;
    type: string;
}

export interface ClassRoom {
    id: string;
    name: string;
    /** URL-safe name used in the student join link: /class/:slug */
    slug: string;
    games: Game[];
}

export interface CurrentUser {
    name: string;
    role: 'student';
    classId: string;
    className: string;
}

export interface AppContextValue {
    classes: ClassRoom[];
    games: Game[];
    currentUser: CurrentUser | null;
    addClass: (className: string) => void;
    addGame: (game: Omit<Game, 'id'>) => void;
    /** classIdOrName matches a class by id or by exact name. */
    assignGameToClass: (gameId: number, classIdOrName: string) => void;
    loginStudent: (name: string, classSlug: string) => boolean;
    logout: () => void;
}

// Kept separate from AppContext.tsx so that file only exports a component (needed for fast refresh).
export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
    const value = useContext(AppContext);
    if (!value) throw new Error('useApp must be used inside <AppProvider>');
    return value;
}
