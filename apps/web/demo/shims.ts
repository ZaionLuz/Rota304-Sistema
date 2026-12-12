/* Substitutos de módulos de Node usados pelo servidor, para o modo demo. */
const unavailable = () => { throw new Error('Indisponível no modo demo'); };
export const fs = { writeFileSync: unavailable, mkdirSync: () => {}, existsSync: () => false, rmSync: () => {}, readFileSync: unavailable };
export const path = { resolve: (...p: string[]) => p.join('/'), join: (...p: string[]) => p.join('/') };
export default {};
