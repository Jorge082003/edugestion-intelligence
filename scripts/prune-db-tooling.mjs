import { rm } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const dependencies = path.resolve(root, 'db-tooling/node_modules');
if (!dependencies.startsWith(root + path.sep)) throw new Error('Ruta inesperada al limpiar herramientas de compilación.');
await rm(dependencies, { recursive: true, force: true });
console.log('Se retiraron las dependencias temporales de Prisma CLI del paquete de producción.');
