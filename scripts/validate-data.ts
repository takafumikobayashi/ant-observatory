import { validateData } from './validation';

const r = validateData();
for (const w of r.warnings) console.warn(`warn  ${w}`);
for (const e of r.errors) console.error(`error ${e}`);
console.log(`${r.files} data files checked, ${r.errors.length} error(s), ${r.warnings.length} warning(s)`);
process.exit(r.errors.length ? 1 : 0);
