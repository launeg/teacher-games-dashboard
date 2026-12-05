import { useState, useEffect, type ReactNode } from 'react';
import { slugify } from '../lib/slug';
import { AppContext, type ClassRoom, type CurrentUser, type Game } from './useApp';

function loadSaved<T>(key: string, fallback: T): T {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
}

export function AppProvider({ children }: { children: ReactNode }) {
    // Load initial state from localStorage or use defaults
    const [classes, setClasses] = useState<ClassRoom[]>(() => loadSaved<ClassRoom[]>('classes', []));

    const [games, setGames] = useState<Game[]>(() => loadSaved<Game[]>('games', [
            { id: 1, title: 'Verbo Run', description: 'Practice verb conjugations in this infinite runner.', type: 'Platformer' },
            { id: 2, title: 'Palabra Match', description: 'Match Spanish words with their English meanings.', type: 'Puzzle' }
    ]));

    const [currentUser, setCurrentUser] = useState<CurrentUser | null>(() =>
        loadSaved<CurrentUser | null>('currentUser', null));

    // Save to localStorage whenever state changes
    useEffect(() => {
        localStorage.setItem('classes', JSON.stringify(classes));
    }, [classes]);

    useEffect(() => {
        localStorage.setItem('games', JSON.stringify(games));
    }, [games]);

    useEffect(() => {
        if (currentUser) {
            localStorage.setItem('currentUser', JSON.stringify(currentUser));
        } else {
            localStorage.removeItem('currentUser');
        }
    }, [currentUser]);

    // Actions
    const addClass = (className: string) => {
        const safeName = className.trim();
        const newClass: ClassRoom = {
            id: Date.now().toString(),
            name: safeName,
            slug: slugify(safeName),
            games: []
        };
        setClasses([...classes, newClass]);
    };

    const addGame = (game: Omit<Game, 'id'>) => {
        const newGame: Game = { ...game, id: Date.now() };
        setGames([...games, newGame]);
    };

    const assignGameToClass = (gameId: number, classId: string) => {
        setClasses(classes.map(cls => {
            // Find the class by name (since we use name/slug loosely here, but ideally ID)
            // For MVP we matched by name in the modal, let's support match by Name or ID if passed.
            if (cls.name === classId || cls.id === classId) {
                // Avoid duplicates
                const alreadyExists = cls.games.some(g => g.id === gameId);
                if (alreadyExists) return cls;

                const gameToAdd = games.find(g => g.id === gameId);
                if (!gameToAdd) return cls;
                return { ...cls, games: [...cls.games, gameToAdd] };
            }
            return cls;
        }));
    };

    const loginStudent = (name: string, classNameSlug: string) => {
        // Find class to validation
        const targetClass = classes.find(c => c.slug === classNameSlug);
        if (targetClass) {
            setCurrentUser({ name, role: 'student', classId: targetClass.id, className: targetClass.name });
            return true;
        }
        return false;
    };

    const logout = () => {
        setCurrentUser(null);
    };

    return (
        <AppContext.Provider value={{
            classes,
            games,
            currentUser,
            addClass,
            addGame,
            assignGameToClass,
            loginStudent,
            logout
        }}>
            {children}
        </AppContext.Provider>
    );
}
