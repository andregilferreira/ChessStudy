import { ChessStudyDB } from './db';
import { createDexieRepos } from './repositories/dexieRepos';

export const db = new ChessStudyDB();
export const repos = createDexieRepos(db);

export type { Repos } from './repositories/types';
export * from './models';
